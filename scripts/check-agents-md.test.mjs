// The check of the size of AGENTS.md and its reference files, on repositories made for it.
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(new URL('check-agents-md.mjs', import.meta.url));
const sandbox = mkdtempSync(join(tmpdir(), 'agents-md-'));
after(() => rmSync(sandbox, { recursive: true, force: true }));

/** Runs the check on a new repository that holds these files. */
function check(files) {
  const repo = mkdtempSync(join(sandbox, 'repo-'));
  execFileSync('git', ['init', '-q'], { cwd: repo });
  for (const [file, text] of Object.entries(files)) {
    mkdirSync(dirname(join(repo, file)), { recursive: true });
    writeFileSync(join(repo, file), text);
  }
  return spawnSync(process.execPath, [script, repo], { encoding: 'utf8' });
}

const naming = 'Before a release, read `docs/agents-md-refs/release.md`.\n';
const ref = 'docs/agents-md-refs/release.md';

void test('files of 8,000 characters that are named pass', () => {
  const { status, stderr } = check({
    'AGENTS.md': naming.padEnd(8000, 'é'),
    [ref]: '𝄞'.repeat(8000),
    'packages/a/AGENTS.md': naming,
    [`packages/a/${ref}`]: 'x',
  });
  assert.equal(status, 0, stderr);
});

void test('an AGENTS.md or a reference file over the limit fails and says what to do', () => {
  const long = 'x'.repeat(8001);
  for (const [file, todo] of [
    ['AGENTS.md', /Move what only some tasks need to docs\/agents-md-refs\/<topic>\.md/],
    ['packages/a/AGENTS.md', /Move what only some tasks need/],
    [ref, /Split it by topic/],
  ]) {
    const files = { 'AGENTS.md': naming, [ref]: 'x' };
    files[file] = file === 'AGENTS.md' ? naming + long : long;
    const { status, stderr } = check(files);
    assert.equal(status, 1, file);
    assert.ok(stderr.includes(`error: ${file} has `), stderr);
    assert.match(stderr, /at most 8000 are allowed/);
    assert.match(stderr, todo);
  }
});

void test('a reference file that its AGENTS.md does not name fails and says what to do', () => {
  const nested = `packages/a/${ref}`;
  for (const { files, message } of [
    {
      files: { 'AGENTS.md': 'No file named.\n', [ref]: 'x' },
      message: `AGENTS.md does not name ${ref}.`,
    },
    // The file of a nested one with the same name is another file.
    {
      files: { 'AGENTS.md': `read ${nested}\n`, [ref]: 'x' },
      message: `AGENTS.md does not name ${ref}.`,
    },
    {
      files: { 'AGENTS.md': 'x', 'packages/a/AGENTS.md': 'x', [nested]: 'x' },
      message: `packages/a/AGENTS.md does not name ${nested}.`,
    },
  ]) {
    const { status, stderr } = check(files);
    assert.equal(status, 1, stderr);
    assert.ok(stderr.includes(`error: ${message} Add the line "Before`), stderr);
  }
});

void test('a repository without AGENTS.md fails', () => {
  const { status, stderr } = check({ 'README.md': 'x' });
  assert.equal(status, 1);
  assert.match(stderr, /AGENTS\.md is missing/);
});

void test('AGENTS.md names the gate of .agents/config.json', () => {
  const read = (file) => readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
  const { gate } = JSON.parse(read('.agents/config.json'));
  const lines = read('AGENTS.md').split('\n');
  assert.ok(lines.some((line) => /\bgate\b/.test(line) && line.includes(`\`${gate}\``)));
});
