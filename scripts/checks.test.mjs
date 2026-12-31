import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { checksFor } from './checks.mjs';
import { workspace } from './select/select.mjs';

const repo = fileURLToPath(new URL('..', import.meta.url));
const packages = workspace(repo);
const of = (...files) => checksFor(files, packages);

void describe('the checks of the changed paths', () => {
  void it('check the examples for a page of the site, an example and a sample', () => {
    for (const file of ['docs/guide/viewer.md', 'docs/examples/a.uml.yaml', 'samples/a.er.yaml']) {
      assert.deepEqual(of(file), ['examples'], file);
    }
  });

  void it('check the viewer for itself and for a package it needs', () => {
    assert.deepEqual(of('packages/viewer/src/define.ts'), ['viewer']);
    assert.deepEqual(of('packages/format/src/read.ts'), ['viewer']);
  });

  void it('check nothing for a package the viewer does not need, or a file that is no page', () => {
    assert.deepEqual(of('packages/editor/src/index.ts', 'docs/adr/0001-x.md', 'AGENTS.md'), []);
  });

  void it('check nothing without a change', () => {
    assert.deepEqual(of(), []);
  });

  void it('check both for changes of both', () => {
    assert.deepEqual(of('samples/a.er.yaml', 'packages/uml/src/index.ts'), ['examples', 'viewer']);
  });
});

void describe('the command', () => {
  const root = mkdtempSync(join(tmpdir(), 'checks-'));
  after(() => rmSync(root, { recursive: true, force: true }));
  const write = (path, text) => {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), text);
  };
  const git = (...args) =>
    execFileSync(
      'git',
      ['-c', 'user.name=t', '-c', 'user.email=t@localhost', '-c', 'commit.gpgsign=false', ...args],
      { cwd: root, stdio: 'ignore' },
    );
  const run = (name) =>
    spawnSync(process.execPath, [join(repo, 'scripts/checks.mjs'), name], {
      cwd: root,
      encoding: 'utf8',
    });
  // A stand-in for the script of the check, which fails.
  write('apps/site/scripts/check-examples.mjs', "console.error('broken'); process.exit(1);\n");
  // And one that passes only when it starts in the folder of the viewer.
  write(
    'packages/viewer/scripts/build.mjs',
    "process.exit(process.cwd().endsWith('viewer') ? 0 : 1);\n",
  );
  git('init');
  git('add', '.');
  git('commit', '-m', 'base');

  void it('runs the check when there is no base to compare with', () => {
    assert.equal(run('examples').status, 1);
  });

  void it('does nothing when nothing it reads changed', () => {
    git('update-ref', 'refs/remotes/origin/release/next', 'HEAD');
    const { status, stdout } = run('examples');
    assert.equal(status, 0);
    assert.match(stdout, /left out/);
  });

  void it('fails with the fault and what to do about it for a new file', () => {
    write('samples/new.er.yaml', '');
    const { status, stderr } = run('examples');
    assert.equal(status, 1);
    assert.match(stderr, /broken[^]*examples: Make each example/);
  });

  void it('builds the viewer in its own folder', () => {
    write('packages/viewer/src/define.ts', '');
    assert.equal(run('viewer').status, 0);
  });

  void it('refuses a name it does not know', () => {
    assert.equal(run('nothing').status, 2);
  });
});
