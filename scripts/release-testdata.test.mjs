// scripts/release-testdata.mjs makes a release folder from the samples at its tag, and refuses what it must.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { makeReleaseFolder } from './release-testdata.mjs';

const scratch = mkdtempSync(join(tmpdir(), 'release-testdata-'));
after(() => rmSync(scratch, { recursive: true, force: true }));

const git = (repo, ...args) => execFileSync('git', ['-C', repo, ...args], { encoding: 'utf8' });

/** A repository with the samples of 0.5.0 tagged `v0.5.0`, and a later change that the tag does not have. */
function repository(name) {
  const repo = join(scratch, name);
  mkdirSync(join(repo, 'samples'), { recursive: true });
  git(repo, 'init', '-q', '-b', 'main');
  writeFileSync(join(repo, 'samples/one.uml.yaml'), 'kind: state-diagram\nname: one\n');
  writeFileSync(join(repo, 'samples/two.mindmap.yaml'), 'kind: mindmap\nname: two\n');
  writeFileSync(join(repo, 'samples/notes.txt'), 'not a sample\n');
  git(repo, 'add', '.');
  git(
    repo,
    '-c',
    'user.name=test',
    '-c',
    'user.email=test@example.invalid',
    'commit',
    '-q',
    '-m',
    'samples',
  );
  git(repo, 'tag', 'v0.5.0');
  writeFileSync(join(repo, 'samples/one.uml.yaml'), 'kind: state-diagram\nname: changed\n');
  git(
    repo,
    '-c',
    'user.name=test',
    '-c',
    'user.email=test@example.invalid',
    'commit',
    '-qam',
    'later',
  );
  return repo;
}

void test('makes files, expected and README from the samples at the tag', () => {
  const repo = repository('happy');
  const testdata = join(repo, 'testdata');

  makeReleaseFolder('v0.5.0', { repo, testdata });

  const folder = join(testdata, 'v0.5.0');
  assert.equal(
    readFileSync(join(folder, 'files/one.uml.yaml'), 'utf8'),
    'kind: state-diagram\nname: one\n',
  );
  assert.equal(
    readFileSync(join(folder, 'files/two.mindmap.yaml'), 'utf8'),
    'kind: mindmap\nname: two\n',
  );
  assert.equal(
    readFileSync(join(folder, 'expected/one.uml.yaml'), 'utf8'),
    'kind: state-diagram\nname: one\n',
  );
  assert.equal(
    readFileSync(join(folder, 'expected/two.mindmap.yaml'), 'utf8'),
    'kind: mindmap\nname: two\n',
  );
  assert.match(
    readFileSync(join(folder, 'README.md'), 'utf8'),
    /^# Diagram files of release 0\.5\.0/m,
  );
  assert.throws(() => readFileSync(join(folder, 'files/notes.txt')), /ENOENT/);
});

void test('refuses an existing folder and leaves it as it is', () => {
  const repo = repository('existing');
  const testdata = join(repo, 'testdata');
  const folder = join(testdata, 'v0.5.0');
  mkdirSync(folder, { recursive: true });
  writeFileSync(join(folder, 'README.md'), 'kept\n');

  assert.throws(() => makeReleaseFolder('v0.5.0', { repo, testdata }), /exists/);
  assert.equal(readFileSync(join(folder, 'README.md'), 'utf8'), 'kept\n');
  assert.throws(() => readFileSync(join(folder, 'files/one.uml.yaml')), /ENOENT/);
});

void test('refuses a tag that does not exist, and writes nothing', () => {
  const repo = repository('unknown');
  const testdata = join(repo, 'testdata');

  assert.throws(() => makeReleaseFolder('v0.6.0', { repo, testdata }), /no tag v0\.6\.0/);
  assert.throws(() => readFileSync(join(testdata, 'v0.6.0/README.md')), /ENOENT/);
});

void test('refuses a name that is not a release tag', () => {
  const repo = repository('name');
  const testdata = join(repo, 'testdata');

  assert.throws(() => makeReleaseFolder('0.5.0', { repo, testdata }), /not a release tag/);
  assert.throws(() => makeReleaseFolder('v0.5', { repo, testdata }), /not a release tag/);
  assert.throws(() => makeReleaseFolder('v0.5.0/../x', { repo, testdata }), /not a release tag/);
});
