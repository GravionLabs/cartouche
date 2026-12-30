// The part of the action for a pull request (scripts/action.sh runs it, and .github/workflows/diagrams.yml with the command of the
// checkout): finds the diagrams among the input "files" that
// the pull request changes, draws each against the commit at which its branch left the base, and writes the list of them.
// It runs in the folder of the diagrams and reads them from the git objects, never from the working tree, so that a link
// of the branch leads nowhere. It reads CARTOUCHE_CLI (the path of the command), INPUT_FILES, INPUT_THEME, EVENT_PATH (the
// event of the run) and RUNNER_TEMP; it writes "report" and "pictures" to GITHUB_OUTPUT.
//
// Names and texts of the branch are untrusted: nothing of them is printed to the log, they reach the command only as the
// content of files with fixed names, and the report holds them escaped in one <pre> block.

import { spawnSync } from 'node:child_process';
import {
  appendFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { isAbsolute, join, posix, relative } from 'node:path';

const HISTORY =
  'The history of the base is missing in the checkout; set "fetch-depth: 0" in the step actions/checkout.';
/** The report is part of the job summary, which GitHub limits to 1 MiB. */
const MAX_REPORT = 500_000;
const MAX_LINES = 100;
const MAX_LINE = 500;

const {
  CARTOUCHE_CLI: cli = '',
  INPUT_FILES: input = '',
  INPUT_THEME: theme = '',
  EVENT_PATH: eventPath = '',
  GITHUB_OUTPUT: output = '',
} = process.env;
const temp = process.env.RUNNER_TEMP || tmpdir();

const run = (command, args, options = {}) =>
  spawnSync(command, args, { maxBuffer: 64 * 1024 * 1024, ...options });
const git = (...args) => run('git', args);

/** The commits of the pull request of this run, or undefined when it has none. */
function pullRequest() {
  if (!eventPath) return undefined;
  const { pull_request: pull } = JSON.parse(readFileSync(eventPath, 'utf8'));
  const commits = [pull?.base?.sha, pull?.head?.sha];
  return commits.every((sha) => /^[0-9a-f]{40,64}$/.test(sha ?? '')) ? commits : undefined;
}

/** Whether a path, relative to the folder, is one that "files" names; read as `lint` reads it. */
function matcher() {
  const patterns = input
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => posix.normalize(isAbsolute(line) ? relative(process.cwd(), line) : line));
  return (path) =>
    patterns.some(
      (pattern) =>
        path === pattern ||
        (!path.split('/').includes('node_modules') && posix.matchesGlob(path, pattern)),
    );
}

/** The changed diagrams from the commit `base` to `head`. */
function changedDiagrams(base, head) {
  const diff = git('diff', '--name-status', '-z', '-M', '-l0', '--relative', base, head, '--');
  if (diff.status !== 0) throw new Error('git diff failed.');
  const fields = diff.stdout.toString('utf8').split('\0');
  const named = matcher();
  const changes = [];
  for (let at = 0; at + 1 < fields.length;) {
    const status = fields[at++][0];
    const before = fields[at++];
    const after = status === 'R' || status === 'C' ? fields[at++] : before;
    if (status === 'D') {
      if (named(before)) changes.push({ kind: 'deleted', path: before });
    } else if (status === 'A' || status === 'C') {
      if (named(after)) changes.push({ kind: 'new', path: after });
    } else if (named(after)) {
      changes.push({ kind: status === 'R' ? 'renamed' : 'changed', path: after, before });
    } else if (status === 'R' && named(before)) {
      // It left the files of the action, which is a deletion to them.
      changes.push({ kind: 'renamed out of "files"', path: after, before });
    }
  }
  return changes;
}

function blob(commit, path, file) {
  const result = git('cat-file', 'blob', `${commit}:./${path}`);
  if (result.status !== 0) return false;
  writeFileSync(file, result.stdout);
  return true;
}

const lines = (buffer) => buffer.toString('utf8').split('\n').filter(Boolean);

/** Why the command failed; its usage, which follows a blank line, is left out. */
const reason = ({ stderr }) =>
  lines(Buffer.from(stderr.toString('utf8').split('\n\n')[0])).map((line) =>
    line.replace(/^cartouche: /, ''),
  );

/** The words and the picture of one diagram. `old` and `new` are the names that messages of the command use. */
function draw({ kind, path, before }, [base, head], work, picture) {
  const command = (...args) => run(process.execPath, [cli, ...args], { cwd: work });
  // The pictures are PNG, which `auto` is not for; without a theme they are light.
  const options = theme && theme !== 'auto' ? [`--theme=${theme}`] : [];
  if (!blob(head, path, join(work, 'new'))) return { failed: ['The new file cannot be read.'] };
  let words = [];
  let drawn;
  if (kind === 'new') {
    drawn = command('export', 'new', '--to=png', `--out=${picture}`, ...options);
  } else {
    if (!blob(base, before, join(work, 'old'))) return { failed: ['The old file cannot be read.'] };
    const said = command('diff', 'old', 'new', '--exit-zero');
    if (said.status !== 0) return { failed: reason(said) };
    words = lines(said.stdout);
    if (words.length === 0) words = ['no change of the diagram'];
    drawn = command(
      'diff',
      'old',
      'new',
      '--to=png',
      `--out=${picture}`,
      '--exit-zero',
      ...options,
    );
  }
  return drawn.status === 0 ? { words, drawn: true } : { words, failed: reason(drawn) };
}

/** Text of the branch as text of HTML, on one line: no markup, no control or direction characters. */
const escape = (text) =>
  text
    .slice(0, MAX_LINE)
    .replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, (c) => `\\u{${c.codePointAt(0).toString(16)}}`)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;');

/** A file name that an artifact takes. */
const pictureName = (index, path) =>
  `${String(index + 1).padStart(3, '0')}-${path
    .replace(/(\.(uml|er|c4|mindmap|flow|dfd))?\.(ya?ml|json)$/i, '')
    .replace(/[^A-Za-z0-9._-]+/g, '-')
    .slice(-80)}.png`;

function entry(change, commits, folders, index) {
  const { kind, path, before } = change;
  const from = before !== undefined && before !== path ? ` from ${before}` : '';
  const head = `${path}: ${kind}${from}`;
  if (kind === 'deleted' || kind.startsWith('renamed out')) return { text: [head] };
  const name = pictureName(index, path);
  const work = join(folders.work, String(index));
  mkdirSync(work);
  const { words = [], failed, drawn } = draw(change, commits, work, join(folders.pictures, name));
  const details = [
    ...(drawn ? [`picture: ${name}`] : []),
    ...words,
    ...(failed ? [`no ${words.length > 0 ? 'picture' : 'comparison or picture'}:`, ...failed] : []),
  ];
  if (details.length > MAX_LINES) {
    details.splice(MAX_LINES, details.length, `and ${details.length - MAX_LINES} more lines`);
  }
  return { text: [head, ...details.map((line) => `  ${line}`)], drawn };
}

function report(commits) {
  const [base, head] = commits;
  const fork = git('merge-base', base, head);
  if (fork.status !== 0) return { error: HISTORY };
  const left = fork.stdout.toString('utf8').trim();
  const changes = changedDiagrams(left, head);
  if (changes.length === 0) {
    return { body: 'This pull request changes no diagram of `files`.\n', count: 0 };
  }

  const pictures = mkdtempSync(join(temp, 'cartouche-pictures.'));
  const work = mkdtempSync(join(temp, 'cartouche-diff.'));
  const text = [];
  let size = 0;
  let drawings = 0;
  let omitted = 0;
  try {
    changes.forEach((change, index) => {
      const result = entry(change, [left, head], { pictures, work }, index);
      if (result.drawn) drawings += 1;
      const block = result.text.map(escape).join('\n');
      size += Buffer.byteLength(block);
      if (size > MAX_REPORT) omitted += 1;
      else text.push(block);
    });
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
  if (omitted > 0) text.push(`and ${omitted} more diagrams`);
  return {
    body: `<pre>\n${text.join('\n\n')}\n</pre>\n`,
    count: changes.length,
    pictures: drawings > 0 ? pictures : undefined,
  };
}

const commits = pullRequest();
if (!commits) {
  console.log(
    '::notice::Cartouche: this run is not for a pull request, so no changed diagram is drawn.',
  );
} else {
  const { error, body, count, pictures } = report(commits);
  const file = join(mkdtempSync(join(temp, 'cartouche-report.')), 'report.md');
  writeFileSync(file, error ? `**Cartouche:** ${error}\n` : body);
  if (output) appendFileSync(output, `report=${file}\npictures=${pictures ?? ''}\n`);
  if (error) {
    console.log(`::error::${error}`);
    process.exitCode = 1;
  } else {
    console.log(`changed diagrams: ${count}`);
  }
}
