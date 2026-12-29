// scripts/release-folders-hint.mjs names the release tags without a folder, and never fails.
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { hintLines, missingFolders, run } from './release-folders-hint.mjs';

const script = fileURLToPath(new URL('./release-folders-hint.mjs', import.meta.url));
const scratch = mkdtempSync(join(tmpdir(), 'release-folders-hint-'));
after(() => rmSync(scratch, { recursive: true, force: true }));

const git = (repo, ...args) =>
  execFileSync(
    'git',
    ['-C', repo, '-c', 'user.name=test', '-c', 'user.email=test@example.invalid', ...args],
    { encoding: 'utf8' },
  );

/** A repository with one empty commit, tagged with each of `tags`, and the folders `folders` of testdata/. */
function repository(name, { tags = [], folders = [] }) {
  const repo = join(scratch, name);
  mkdirSync(repo, { recursive: true });
  git(repo, 'init', '-q', '-b', 'main');
  git(repo, 'commit', '-q', '--allow-empty', '-m', 'start');
  for (const tag of tags) git(repo, 'tag', tag);
  for (const folder of folders) mkdirSync(join(repo, 'testdata', folder), { recursive: true });
  return repo;
}

void test('names nothing when every release has its folder', () => {
  assert.deepEqual(missingFolders(['v0.1.0', 'v0.2.0'], ['v0.1.0', 'v0.2.0', 'action']), []);
});

void test('names the releases without a folder, the oldest first', () => {
  assert.deepEqual(missingFolders(['v0.4.0', 'v0.2.0', 'v0.10.0', 'v0.1.0'], ['v0.1.0']), [
    'v0.2.0',
    'v0.4.0',
    'v0.10.0',
  ]);
});

void test('names nothing without tags', () => {
  assert.deepEqual(missingFolders([], ['v0.1.0']), []);
  assert.deepEqual(missingFolders([], []), []);
});

void test('names no tag that is no release', () => {
  const tags = ['v1.0.0-rc.1', 'candidate/0.5.0', 'v0.5', 'v0.5.0.1', 'release-0.6.0'];
  assert.deepEqual(missingFolders(tags, []), []);
});

void test('writes a warning annotation in GitHub Actions, a hint elsewhere, with the command', () => {
  const [warning] = hintLines(['v0.2.0'], { github: true });
  assert.match(warning, /^::warning::release v0\.2\.0 has no folder testdata\/v0\.2\.0\//);
  assert.match(warning, /node scripts\/release-testdata\.mjs v0\.2\.0/);

  const [hint] = hintLines(['v0.2.0'], { github: false });
  assert.match(hint, /^hint: release v0\.2\.0 has no folder/);
});

void test('reads the tags and folders of a repository', () => {
  const repo = repository('missing', {
    tags: ['v0.1.0', 'v0.2.0', 'v1.0.0-rc.1'],
    folders: ['v0.1.0'],
  });
  const lines = run(repo, { github: true });
  assert.equal(lines.length, 1);
  assert.match(lines[0], /^::warning::release v0\.2\.0 /);
});

void test('says nothing without tags, and does not fail outside a repository', () => {
  assert.deepEqual(run(repository('untagged', {}), { github: true }), []);
  assert.deepEqual(run(join(scratch, 'not-a-repository'), { github: true }), []);
});

void test('ends with 0 in every case, also when git fails', () => {
  const cases = [
    repository('exit-missing', { tags: ['v0.2.0'] }),
    repository('exit-untagged', {}),
    join(scratch, 'exit-not-a-repository'),
  ];
  for (const repo of cases) {
    const result = spawnSync(process.execPath, [script, repo], { encoding: 'utf8' });
    assert.equal(result.status, 0, result.stderr);
  }
});
