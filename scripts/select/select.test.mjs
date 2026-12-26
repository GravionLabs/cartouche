// The selection of `scripts/verify.sh --changed`: recorded lists of changed files against the packages and rules of
// this repository. verify.sh runs these tests in every form.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, posix } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { matches, plan, report, select, workspace } from './select.mjs';

const root = fileURLToPath(new URL('../..', import.meta.url));
const rules = JSON.parse(readFileSync(join(root, 'scripts/changed-paths.json'), 'utf8'));
const packages = workspace(root);
const tracked = execFileSync('git', ['ls-files', '-z'], { cwd: root, encoding: 'utf8' })
  .split('\0')
  .filter(Boolean);
const of = (files, options) => select(files, packages, rules, options);
const all = (step) => [...packages].filter(([, p]) => p.scripts.includes(step)).map(([d]) => d);

void test('a change of the docs runs the site, which is built from them', () => {
  const files = ['docs/adr/0001-stack-workspace-and-packages.md', 'docs/guide/README.md'];
  for (const local of [false, true]) {
    const selection = of(files, { local });
    assert.deepEqual(selection.build, ['apps/site']);
    assert.deepEqual(selection.typecheck, ['apps/site']);
    assert.deepEqual(selection.test, ['apps/site']);
    assert.deepEqual(selection.perf, []);
    assert.deepEqual(selection.e2e, []);
    assert.equal(selection.rust, false);
  }
});

void test('one leaf package runs alone', () => {
  const selection = of(['apps/site/src/lib/sidebar.ts']);
  assert.deepEqual(selection.build, ['apps/site']);
  assert.deepEqual(selection.test, ['apps/site']);
  assert.deepEqual([...selection.reached], []);
  assert.deepEqual(selection.e2e, []);
});

const DRAWING_DEPENDENTS = [
  'apps/site',
  'apps/vscode',
  'apps/web',
  'packages/c4',
  'packages/cartouche',
  'packages/editor',
  'packages/er',
  'packages/mindmap',
  'packages/uml',
  'packages/viewer',
];

void test('packages/drawing reaches every package that depends on it', () => {
  const selection = of(['packages/drawing/src/theme.ts']);
  assert.deepEqual([...selection.changed.keys()], ['packages/drawing']);
  assert.deepEqual(
    [...selection.reached.keys()].toSorted((a, b) => a.localeCompare(b)),
    DRAWING_DEPENDENTS,
  );
  const expected = [...DRAWING_DEPENDENTS, 'packages/drawing'].toSorted((a, b) =>
    a.localeCompare(b),
  );
  assert.deepEqual(
    [...selection.build].toSorted((a, b) => a.localeCompare(b)),
    expected,
  );
  for (const step of ['typecheck', 'test', 'perf']) {
    assert.deepEqual(
      [...selection[step]].toSorted((a, b) => a.localeCompare(b)),
      all(step)
        .filter((dir) => expected.includes(dir))
        .toSorted((a, b) => a.localeCompare(b)),
    );
  }
  assert.deepEqual(
    [...selection.e2e].toSorted((a, b) => a.localeCompare(b)),
    ['apps/vscode', 'apps/web'],
  );
});

void test('--local tests the changed package only and leaves the browser tests to CI', () => {
  const selection = of(['packages/drawing/src/theme.ts'], { local: true });
  assert.deepEqual(selection.test, ['packages/drawing']);
  assert.deepEqual(selection.perf, []);
  assert.deepEqual(selection.e2e, []);
  // Types and builds of the reached packages are still checked.
  assert.equal(selection.build.length, DRAWING_DEPENDENTS.length + 1);
});

void test('--local runs the browser tests that changed themselves', () => {
  assert.deepEqual(of(['apps/web/e2e/fit.spec.ts'], { local: true }).e2e, ['apps/web']);
  assert.deepEqual(of(['apps/vscode/test/editor.e2e.ts'], { local: true }).e2e, ['apps/vscode']);
  assert.deepEqual(of(['apps/web/src/main.ts'], { local: true }).e2e, []);
  assert.deepEqual(of(['apps/web/src/main.ts']).e2e, ['apps/web']);
});

void test('every package with browser tests names their folder', () => {
  assert.deepEqual(
    Object.keys(rules.browser_tests).toSorted((a, b) => a.localeCompare(b)),
    all('e2e').toSorted((a, b) => a.localeCompare(b)),
  );
  for (const folder of Object.values(rules.browser_tests)) {
    assert.ok(existsSync(join(root, folder)), folder);
  }
});

void test('the lockfile, shared configuration, the workflows, the gate and the selection run everything', () => {
  for (const file of [
    'pnpm-lock.yaml',
    'package.json',
    'pnpm-workspace.yaml',
    'tsconfig.base.json',
    '.oxlintrc.json',
    '.oxfmtrc.json',
    'lint/cartouche.mjs',
    '.github/workflows/ci.yml',
    'scripts/verify.sh',
    'scripts/select/select.mjs',
    'scripts/changed-paths.json',
  ]) {
    for (const local of [false, true]) {
      const selection = of(['docs/index.md', file], { local });
      assert.match(
        selection.all ?? '',
        new RegExp(`^${file.replaceAll('.', '\\.')} changed`),
        file,
      );
      assert.equal(plan(selection, packages), 'all=1\nend\n');
      assert.match(report(selection, packages), /^everything runs: /);
    }
  }
});

void test('an unknown path runs everything, also in a folder of packages', () => {
  for (const file of ['something/new.txt', 'new.toml', 'packages/gone/src/index.ts', 'apps/x']) {
    assert.equal(of([file]).all, `no rule and no package covers ${file}`);
  }
});

void test('files outside of a package select the packages that read them', () => {
  const sample = of(['samples/shop.er.yaml']);
  assert.deepEqual([...sample.changed.keys()], ['packages/editor']);
  assert.ok(sample.test.includes('packages/uml') && sample.test.includes('apps/web'));
  // Only the tests read it: what depends on a reader is not reached.
  const fixture = of(['testdata/class-diagram/order-domain.svg']);
  assert.deepEqual(fixture.test, ['packages/uml']);
  assert.deepEqual(of(['testdata/saga-kind/adapter.ts'], { local: true }).test, [
    'packages/format',
  ]);
  assert.equal(of(['apps/web/src/app/host/host.ts'], { local: true }).rust, true);
  assert.equal(of(['packages/drawing/src/theme.ts']).rust, false);
});

void test('nothing changed selects nothing', () => {
  const selection = of([]);
  assert.deepEqual([selection.build, selection.test, selection.e2e], [[], [], []]);
  assert.equal(plan(selection, packages), 'all=0\nrust=0\nend\n');
});

void test('the plan and the report name what runs, what is left out and why', () => {
  const selection = of(['packages/er/src/index.ts'], { local: true });
  assert.match(plan(selection, packages), /^all=0\n/);
  assert.match(plan(selection, packages), /\ntest=@gravionlabs\/cartouche-er\n.*rust=0\nend\n$/s);
  const text = report(selection, packages, { local: true });
  assert.match(text, /changed: packages\/er \(packages\/er\/src\/index\.ts\)/);
  assert.match(text, /reached: apps\/web \(depends on packages\//);
  assert.match(text, /left out: packages\/format \(nothing it has, reads or depends on changed\)/);
  assert.match(text, /left to CI \(--local\)/);
});

void test('rules that are not understood are an error', () => {
  const bad = (rule) => () => select([], packages, { ...rules, rules: [rule] });
  assert.throws(bad({ paths: ['a'], why: 'x', tests: ['packages/gone'] }), /no package/);
  assert.throws(bad({ paths: ['a'], why: 'x', only: [] }), /unknown key/);
  assert.throws(bad({ paths: ['a'] }), /reason/);
});

void test('every file of the repository is covered, and every pattern matches one', () => {
  // A rule that no longer matches is stale; a file without one makes each change of it run everything.
  const unknown = tracked.filter((file) => of([file]).all?.startsWith('no rule'));
  assert.deepEqual(unknown, []);
  const stale = [...rules.everything, ...rules.rules]
    .flatMap((rule) => rule.paths)
    .filter((pattern) => !tracked.some((file) => matches(pattern, file)));
  assert.deepEqual(stale, []);
});

void test('a file a package names outside of its folder selects that package', () => {
  const missed = [];
  for (const source of tracked) {
    const own = source.split('/').slice(0, 2).join('/');
    // Screenshots and packing for a release are no steps of the gate.
    if (!packages.has(own) || !/\.(ts|mjs|js|json|rs)$/.test(source)) continue;
    if (/\/(capture|scripts\/package\.mjs)/.test(source)) continue;
    const text = readFileSync(join(root, source), 'utf8');
    for (const [, path] of text.matchAll(/['"`]((?:\.\.\/)+[\w./-]+)/g)) {
      // Relative to the file, or to the folder of its package.
      for (const from of [posix.dirname(source), own]) {
        const target = posix.join(from, path);
        if (target.startsWith(`${own}/`) || !tracked.includes(target)) continue;
        const selection = of([target]);
        if (!selection.all && !selection.build.includes(own)) missed.push(`${own}: ${target}`);
      }
    }
  }
  assert.deepEqual([...new Set(missed)], []);
});

void test('main compares with the base and also sees what is not committed', (t) => {
  const repository = mkdtempSync(join(tmpdir(), 'gate-select-'));
  t.after(() => rmSync(repository, { recursive: true, force: true }));
  const git = (...args) => execFileSync('git', args, { cwd: repository, stdio: 'pipe' });
  const write = (file, text) => {
    mkdirSync(join(repository, posix.dirname(file)), { recursive: true });
    writeFileSync(join(repository, file), text);
  };
  write('packages/a/package.json', '{ "name": "a", "scripts": { "test": "x" } }');
  write('apps/b/package.json', '{ "name": "b", "dependencies": { "a": "workspace:*" } }');
  write('rules.json', '{ "everything": [], "rules": [], "browser_tests": {} }');
  git('init', '-q');
  git('config', 'user.email', 'test@example.com');
  git('config', 'user.name', 'test');
  git('config', 'commit.gpgsign', 'false');
  git('add', '.');
  git('commit', '-qm', 'base');
  git('tag', 'base');
  const run = (base) =>
    execFileSync(
      process.execPath,
      [join(root, 'scripts/select/main.mjs'), '--rules', 'rules.json', '--base', base],
      { cwd: repository, encoding: 'utf8', stdio: 'pipe' },
    );
  assert.equal(run('base'), 'all=0\nrust=0\nend\n');
  write('packages/a/new.ts', '');
  assert.equal(run('base'), 'all=0\nbuild=a\nbuild=b\ntest=a\nrust=0\nend\n');
  git('add', '.');
  git('commit', '-qm', 'change');
  git('mv', 'packages/a/new.ts', 'moved.ts');
  // A rename counts with both names.
  assert.equal(run('base'), 'all=1\nend\n');
  for (const missing of ['', 'no-such-revision']) assert.equal(run(missing), 'all=1\nend\n');
});
