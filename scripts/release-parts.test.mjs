// What a run of .github/workflows/release.yml builds, and that the workflow follows scripts/release-parts.mjs.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { everything, files, installers, partsFor, workflow } from './release-parts.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const release = readFileSync(join(root, workflow), 'utf8');
const label = readFileSync(join(root, '.github/workflows/installers-label.yml'), 'utf8');

const nothing = { desktop: [], vsix: false, cli: false, image: false };
const of = (...changed) => partsFor(changed, release, release);
const targets = (parts) => parts.desktop.map(({ target }) => target);

void test('the source builds nothing', () => {
  assert.deepEqual(
    of(
      'apps/desktop/src-tauri/src/main.rs',
      'apps/desktop/src-tauri/Cargo.lock',
      'apps/desktop/files/src/lib.rs',
      'apps/vscode/src/extension.ts',
      'packages/cartouche/src/cli.ts',
      'pnpm-lock.yaml',
      'docs/releasing.md',
    ),
    nothing,
  );
});

void test('a change of the packaging builds the installers it concerns', () => {
  const src = 'apps/desktop/src-tauri';
  assert.deepEqual(of(`${src}/tauri.conf.json`), installers);
  assert.deepEqual(of(`${src}/icons/icon.ico`), installers);
  assert.deepEqual(targets(of(`${src}/tauri.macos.conf.json`)), [
    'aarch64-apple-darwin',
    'x86_64-apple-darwin',
  ]);
  assert.deepEqual(targets(of(`${src}/tauri.linux.conf.json`)), ['x86_64-unknown-linux-gnu']);
  assert.deepEqual(targets(of(`${src}/tauri.windows.conf.json`)), ['x86_64-pc-windows-msvc']);
  for (const file of [
    'linux/cartouche.desktop',
    'linux/cartouche-uml.xml',
    'scripts/check-deb.mjs',
  ]) {
    const parts = of(`apps/desktop/${file}`);
    assert.deepEqual(targets(parts), ['x86_64-unknown-linux-gnu'], file);
    assert.deepEqual({ ...parts, desktop: [] }, nothing, file);
  }
});

void test('image, extension and command are built alone', () => {
  for (const file of ['Dockerfile', '.dockerignore', 'compose.yaml', 'scripts/test-image.sh']) {
    assert.deepEqual(of(file), { ...nothing, image: true }, file);
  }
  assert.deepEqual(of('apps/vscode/.vscodeignore'), { ...nothing, vsix: true });
  assert.deepEqual(of('apps/vscode/scripts/package.mjs'), { ...nothing, vsix: true });
  assert.deepEqual(of('packages/cartouche/package.mjs'), { ...nothing, cli: true });
});

void test('a change of the workflow builds the parts of the jobs that changed', () => {
  const changed = (text) => {
    assert.ok(release.includes(text), text);
    return partsFor([workflow], release, release.replace(text, `${text} #`));
  };
  assert.deepEqual(changed('- name: Collect the installers'), installers);
  assert.deepEqual(changed('- run: scripts/test-image.sh'), { ...nothing, image: true });
  assert.deepEqual(changed('name: release-vsix'), { ...nothing, vsix: true });
  assert.deepEqual(changed('- name: Unpack it and run it'), { ...nothing, cli: true });
  assert.deepEqual(changed('- name: Write the checksums'), nothing);
  assert.deepEqual(changed('# Before the long build.'), nothing);
});

const sandbox = mkdtempSync(join(tmpdir(), 'release-parts-'));
after(() => rmSync(sandbox, { recursive: true, force: true }));

/** The output of the script for a merge commit whose branch changed `file`. */
function run(file, env) {
  const cwd = mkdtempSync(join(sandbox, 'repo-'));
  const git = (...args) =>
    execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...args], {
      cwd,
      stdio: ['ignore', 'ignore', 'pipe'],
    });
  const commit = (path, text) => {
    mkdirSync(dirname(join(cwd, path)), { recursive: true });
    writeFileSync(join(cwd, path), text);
    git('add', '.');
    git('commit', '-qm', path);
  };
  git('init', '-q', '-b', 'next');
  commit(workflow, release);
  git('checkout', '-qb', 'topic');
  commit(file, 'changed\n');
  git('checkout', '-q', 'next');
  // Came to the base after the branch: not a change of the pull request.
  commit('Dockerfile', 'FROM scratch\n');
  git('merge', '-q', '--no-ff', '-m', 'merge', 'topic');
  const output = execFileSync(process.execPath, [join(root, 'scripts/release-parts.mjs')], {
    cwd,
    encoding: 'utf8',
    env: { ...process.env, INSTALLERS_ONLY: '', ...env },
  });
  const lines = output.trim().split('\n');
  return Object.fromEntries(
    lines.map((line) => [line.split('=')[0], JSON.parse(line.replace(/^\w+=/, ''))]),
  );
}

void test('the script reads the files of a pull request from its merge commit', () => {
  const env = { EVENT: 'pull_request' };
  assert.deepEqual(run('compose.yaml', env), { ...nothing, image: true });
  assert.deepEqual(run('README.md', env), nothing);
});

void test('a release builds everything, a run by hand everything or the installers', () => {
  assert.deepEqual(run('README.md', { EVENT: 'push', INSTALLERS_ONLY: 'true' }), everything);
  const env = { EVENT: 'workflow_dispatch' };
  assert.deepEqual(run('README.md', { ...env, INSTALLERS_ONLY: 'false' }), everything);
  assert.deepEqual(run('README.md', { ...env, INSTALLERS_ONLY: 'true' }), installers);
});

void test('the workflow starts on the files of the list and builds the parts of the script', () => {
  const paths = /^ {4}paths:\n((?: {6}- .*\n)+)/m.exec(release)[1];
  assert.deepEqual(
    [...paths.matchAll(/- '(.*)'/g)].map(([, path]) => path),
    [workflow, ...Object.keys(files)],
  );
  const job = (id) => new RegExp(`^ {2}${id}:\\n(?:(?! {2}[\\w-]+:$).*\\n)*`, 'm').exec(release)[0];
  for (const [id, condition] of [
    ['desktop', "desktop != '[]'"],
    ['vsix', "vsix == 'true'"],
    ['cli', "cli == 'true'"],
    ['image-test', "image == 'true'"],
  ]) {
    assert.match(job(id), /^ {4}needs: version$/m);
    assert.ok(job(id).includes(`    if: needs.version.outputs.${condition}\n`), id);
  }
  // The default shell has no pipefail: `| tee` would hide that the script failed.
  assert.match(
    job('version'),
    /^ {8}shell: bash .*\n {8}run: node scripts\/release-parts\.mjs \|/m,
  );
  // A skipped `version` skips all of them: the release pull request.
  assert.ok(
    job('version').includes(
      "    if: ${{ !(github.head_ref == 'release/next' || startsWith(github.head_ref, 'partition/release-')) }}\n",
    ),
  );
});

void test('only the label build:installers starts the installers, in a group of its own', () => {
  assert.match(label, /^on:\n {2}pull_request:\n {4}types: \[labeled\]\n/m);
  assert.deepEqual(label.match(/^ {4}if: .*$/gm), [
    "    if: github.event.label.name == 'build:installers'",
  ]);
  assert.match(label, /^ {2}group: installers-label-.*github\.event\.label\.name \}\}$/m);
  assert.match(label, /gh workflow run release\.yml .* -f installers-only=true$/m);
  assert.doesNotMatch(release, /labeled/);
});
