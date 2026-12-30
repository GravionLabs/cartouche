// The tests of scripts/action-diff.mjs in temporary git repositories, with a stand-in for the command, so that they
// need no release. scripts/action.test.sh runs them.

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';

const script = join(dirname(fileURLToPath(import.meta.url)), 'action-diff.mjs');
const root = mkdtempSync(join(tmpdir(), 'action-diff.'));
after(() => rmSync(root, { recursive: true, force: true }));

// The command: the text of a file is its diagram. "uncomparable" cannot be compared, "broken" cannot be read.
const cli = join(root, 'cli.js');
writeFileSync(
  cli,
  `const { readFileSync, writeFileSync } = require('node:fs');
const [command, ...args] = process.argv.slice(2);
const files = args.filter((a) => !a.startsWith('--'));
const texts = files.map((f) => readFileSync(f, 'utf8'));
const bad = texts.findIndex((t) => t.startsWith('broken'));
if (bad >= 0) {
  console.error(files[bad] + ':1:1: error format: not a diagram');
  process.exit(command === 'diff' ? 2 : 1);
}
if (command === 'diff' && texts.some((t) => t.startsWith('uncomparable'))) {
  console.error('cartouche: Diagrams of the kind "c4" cannot be compared.\\n\\nUsage: …');
  process.exit(2);
}
const out = args.find((a) => a.startsWith('--out='));
if (out) writeFileSync(out.slice(6), JSON.stringify([command, args.filter((a) => a !== out), texts]));
else if (texts[0] !== texts[1]) console.log('changed class "' + texts[1].trim() + '"');
`,
);

let count = 0;

/** A repository whose base has the files `base`; `change` makes the commit of the pull request. */
function repository(base, change) {
  const folder = join(root, `repo${++count}`);
  mkdirSync(folder);
  const git = (...args) => {
    const result = spawnSync(
      'git',
      ['-c', 'user.name=t', '-c', 'user.email=t@localhost', '-c', 'commit.gpgsign=false', ...args],
      { cwd: folder, encoding: 'utf8' },
    );
    assert.equal(result.status, 0, result.stderr);
    return result.stdout.trim();
  };
  const write = (path, text) => {
    mkdirSync(dirname(join(folder, path)), { recursive: true });
    writeFileSync(join(folder, path), text);
  };
  const commit = () => {
    git('add', '-A');
    git('commit', '-qm', 'x', '--allow-empty');
    return git('rev-parse', 'HEAD');
  };
  git('init', '-q', '-b', 'main');
  for (const [path, text] of Object.entries(base)) write(path, text);
  const fork = commit();
  git('checkout', '-qb', 'branch');
  change({ folder, write, git });
  const head = commit();
  return { folder, fork, head, git, write, commit };
}

/** Runs the script; `event` is the event of the run, by default that of the pull request. */
function run(repo, { files = 'docs/**/*.uml.yaml', event, env = {}, cwd = repo.folder } = {}) {
  const temp = mkdtempSync(join(root, 'runner.'));
  const eventPath = join(temp, 'event.json');
  const output = join(temp, 'output');
  writeFileSync(
    eventPath,
    JSON.stringify(
      event ?? { pull_request: { base: { sha: repo.fork }, head: { sha: repo.head } } },
    ),
  );
  writeFileSync(output, '');
  const result = spawnSync(process.execPath, [script], {
    cwd,
    encoding: 'utf8',
    env: {
      ...process.env,
      CARTOUCHE_CLI: cli,
      INPUT_FILES: files,
      INPUT_THEME: '',
      EVENT_PATH: eventPath,
      RUNNER_TEMP: temp,
      GITHUB_OUTPUT: output,
      ...env,
    },
  });
  const outputs = Object.fromEntries(
    readFileSync(output, 'utf8')
      .split('\n')
      .filter(Boolean)
      .map((line) => line.split(/=(.*)/s).slice(0, 2)),
  );
  return {
    status: result.status,
    log: result.stdout + result.stderr,
    report: outputs.report ? readFileSync(outputs.report, 'utf8') : undefined,
    pictures: outputs.pictures ? readdirSync(outputs.pictures).sort() : [],
    picture: (name) => JSON.parse(readFileSync(join(outputs.pictures, name), 'utf8')),
    left: readdirSync(temp).filter((name) => name.startsWith('cartouche-diff.')),
  };
}

const long = (name) => `${name}\n${'the same line of a diagram\n'.repeat(20)}`;

void test('changed, new, renamed, deleted and uncomparable diagrams', () => {
  const repo = repository(
    {
      'docs/changed.uml.yaml': 'A',
      'docs/old name.uml.yaml': long('R'),
      'docs/deleted.uml.yaml': 'D',
      'docs/kind.uml.yaml': 'uncomparable 1',
      'docs/unreadable.uml.yaml': 'broken',
      'docs/untouched.uml.yaml': 'U',
      'other/outside.uml.yaml': 'O',
    },
    ({ folder, write }) => {
      write('docs/changed.uml.yaml', 'B');
      renameSync(join(folder, 'docs/old name.uml.yaml'), join(folder, 'docs/renamed.uml.yaml'));
      write('docs/renamed.uml.yaml', long('S'));
      rmSync(join(folder, 'docs/deleted.uml.yaml'));
      write('docs/added.uml.yaml', 'N');
      write('docs/kind.uml.yaml', 'uncomparable 2');
      write('docs/unreadable.uml.yaml', 'fine now');
      write('other/outside.uml.yaml', 'P');
      write('docs/notes.md', 'no diagram');
    },
  );
  const { status, log, report, pictures, picture, left } = run(repo);
  assert.equal(status, 0, log);
  assert.deepEqual(pictures, [
    '001-docs-added.png',
    '002-docs-changed.png',
    '005-docs-renamed.png',
  ]);
  assert.match(report, /docs\/added\.uml\.yaml: new\n {2}picture: 001-/);
  assert.match(
    report,
    /docs\/changed\.uml\.yaml: changed\n {2}picture: 002-.*\n {2}changed class "B"/,
  );
  assert.match(report, /docs\/deleted\.uml\.yaml: deleted\n\n/);
  assert.match(report, /docs\/renamed\.uml\.yaml: renamed from docs\/old name\.uml\.yaml\n/);
  assert.match(report, /kind "c4" cannot be compared\./);
  assert.match(report, /old:1:1: error format: not a diagram/);
  assert.doesNotMatch(report, /untouched|outside|notes|Usage/);
  // A new diagram is drawn as it is, the others against their old file.
  assert.equal(picture(pictures[0])[0], 'export');
  assert.deepEqual(picture(pictures[1]), [
    'diff',
    ['old', 'new', '--to=png', '--exit-zero'],
    ['A', 'B'],
  ]);
  assert.deepEqual(picture(pictures[2])[2], [long('R'), long('S')]);
  assert.deepEqual(left, []);
});

void test('compared with the commit at which the branch left the base', () => {
  const repo = repository({ 'docs/a.uml.yaml': 'A' }, ({ write }) => write('docs/b.uml.yaml', 'B'));
  // The base moves on afterwards.
  repo.git('checkout', '-q', 'main');
  repo.write('docs/a.uml.yaml', 'A2');
  const base = repo.commit();
  const { report } = run(repo, {
    event: { pull_request: { base: { sha: base }, head: { sha: repo.head } } },
  });
  assert.match(report, /b\.uml\.yaml: new/);
  assert.doesNotMatch(report, /a\.uml\.yaml/);
});

void test('patterns as the command reads them: theme, lines, plain paths, a folder below the root', () => {
  const repo = repository({ 'sub/a.uml.yaml': 'A', 'sub/[x].uml.yaml': 'X' }, ({ write }) => {
    write('sub/a.uml.yaml', 'B');
    write('sub/[x].uml.yaml', 'Y');
    write('sub/node_modules/n.uml.yaml', 'N');
    write('sub/.hidden/h.uml.yaml', 'H');
  });
  const all = run(repo, {
    files: '  ./sub/**/*.uml.yaml \r\n\nsub/[x].uml.yaml\n',
    env: { INPUT_THEME: 'dark' },
  });
  assert.equal(all.pictures.length, 2, all.report);
  assert.ok(all.picture(all.pictures[0])[1].includes('--theme=dark'));
  // The pictures are PNG, which the command refuses for `auto`.
  const auto = run(repo, { files: 'sub/a.uml.yaml', env: { INPUT_THEME: 'auto' } });
  assert.ok(!auto.picture(auto.pictures[0])[1].some((arg) => arg.startsWith('--theme')));
  const below = run(repo, { files: '*.uml.yaml', cwd: join(repo.folder, 'sub') });
  assert.match(below.report, /^a\.uml\.yaml: changed/m);
});

void test('the name of a picture leaves the ending of the kind out', () => {
  const repo = repository({}, ({ write }) => {
    write('docs/a.flow.yaml', 'F');
    write('docs/b.flow.json', 'F');
    write('docs/c.mindmap.yaml', 'M');
    write('docs/d.dfd.yaml', 'F');
  });
  const { pictures } = run(repo, { files: 'docs/*' });
  assert.deepEqual(pictures, [
    '001-docs-a.png',
    '002-docs-b.png',
    '003-docs-c.png',
    '004-docs-d.png',
  ]);
});

void test('a rename out of the files is only named', () => {
  const repo = repository({ 'docs/a.uml.yaml': long('A') }, ({ folder }) =>
    renameSync(join(folder, 'docs/a.uml.yaml'), join(folder, 'docs/a.txt')),
  );
  const { report, pictures } = run(repo);
  assert.match(report, /docs\/a\.txt: renamed out of "files" from docs\/a\.uml\.yaml/);
  assert.deepEqual(pictures, []);
});

void test('no changed diagram: no pictures, and the report says so', () => {
  const repo = repository({ 'docs/a.uml.yaml': 'A' }, ({ write }) => write('readme', 'x'));
  const { status, report, pictures } = run(repo);
  assert.equal(status, 0);
  assert.equal(report, 'This pull request changes no diagram of `files`.\n');
  assert.deepEqual(pictures, []);
});

void test('a run that is not for a pull request is left out with a notice', () => {
  const repo = repository({}, () => {});
  const { status, log, report } = run(repo, { event: { ref: 'refs/heads/main' } });
  assert.equal(status, 0);
  assert.match(log, /^::notice::.*not for a pull request/);
  assert.equal(report, undefined);
});

void test('a missing history fails and says what to set', () => {
  const repo = repository({}, ({ write }) => write('docs/a.uml.yaml', 'A'));
  const { status, log, report } = run(repo, {
    event: { pull_request: { base: { sha: '1'.repeat(40) }, head: { sha: repo.head } } },
  });
  assert.equal(status, 1);
  assert.match(log, /::error::.*fetch-depth: 0/);
  assert.match(report, /fetch-depth: 0/);
});

void test('names and texts of the branch are no commands, links or markup', () => {
  const name = 'docs/\n::error::x ##[warning]y </pre> [l](http:e) $(touch pwned) `z`&.uml.yaml';
  const repo = repository({ [name]: 'A' }, ({ write }) => write(name, '</pre><img src=x>\u202e'));
  const { status, log, report, pictures } = run(repo);
  assert.equal(status, 0, log);
  assert.equal(log, 'changed diagrams: 1\n');
  assert.equal(report.match(/<\/pre>/g).length, 1);
  assert.doesNotMatch(report, /<img|\u202e|^::/m);
  assert.match(report, /docs\/\\u\{a\}::error::x/);
  assert.match(report, /&lt;\/pre&gt;&lt;img src=x&gt;\\u\{202e\}/);
  assert.match(pictures[0], /^001-[A-Za-z0-9._-]+\.png$/);
  assert.ok(!existsSync(join(repo.folder, 'pwned')));
});

void test('a link of the branch is not followed', () => {
  const secret = join(root, 'secret');
  writeFileSync(secret, 'SECRET');
  const repo = repository({ 'docs/a.uml.yaml': 'A' }, ({ folder }) =>
    symlinkSync(secret, join(folder, 'docs/link.uml.yaml')),
  );
  const { report, picture, pictures } = run(repo);
  assert.doesNotMatch(report, /SECRET/);
  assert.deepEqual(picture(pictures[0])[2], [secret]);
});
