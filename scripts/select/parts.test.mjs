// The parts of `scripts/verify.sh --part`, which the jobs of .github/workflows/ci.yml run beside each other. The script
// runs here in a folder of its own, where every program it calls only writes down that it was called.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  chmodSync,
  cpSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../..', import.meta.url));
const script = readFileSync(join(root, 'scripts/verify.sh'), 'utf8');
const workflow = readFileSync(join(root, '.github/workflows/ci.yml'), 'utf8');
const parts = /^parts='([a-z ]+)'$/m.exec(script)[1].split(' ');

const vscodeTests = 'pnpm --filter cartouche-vscode run e2e';

const sandbox = mkdtempSync(join(tmpdir(), 'gate-parts-'));
after(() => rmSync(sandbox, { recursive: true, force: true }));
const program = (file, body = '') => {
  writeFileSync(
    join(sandbox, file),
    `#!/usr/bin/env bash
printf '%s %s\\n' "\${0##*/}" "\${*//$'\\n'/ }" >>"$LOG"
[ -z "\${CARTOUCHE_WHOLE_SET:-}" ] || printf '%s\\n' "\${0##*/} $*" >>"$LOG.whole"
# Something left in the temp directory of the tests.
if [ "\${LEAVE:-}" = "\${0##*/}" ] && [[ "\${TMPDIR:-}" == /tmp/cv.* ]]; then : >"$TMPDIR/left"; fi
${body}
`,
  );
  chmodSync(join(sandbox, file), 0o755);
};
mkdirSync(join(sandbox, 'bin'));
mkdirSync(join(sandbox, 'scripts'));
cpSync(join(root, 'scripts/step-times.sh'), join(sandbox, 'scripts/step-times.sh'));
program('scripts/test-gate.sh');
program('scripts/check-adr-numbers.sh');
for (const name of ['pnpm', 'cargo', 'python3']) program(`bin/${name}`);
program('bin/git', String.raw`printf 'a.svg\0'`);
program('bin/node', `case "$*" in *select/main.mjs*) printf '%s' "$PLAN" ;; esac`);

/** What one call of verify.sh did: its status, the calls of programs and the names of its steps. */
function verify(args, { plan = '', leave = '', source = script, env = {} } = {}) {
  writeFileSync(join(sandbox, 'scripts/verify.sh'), source);
  const log = join(sandbox, 'log');
  writeFileSync(log, '');
  writeFileSync(`${log}.whole`, '');
  const { status, stdout, stderr } = spawnSync('bash', ['scripts/verify.sh', ...args], {
    cwd: sandbox,
    encoding: 'utf8',
    env: {
      PATH: `${join(sandbox, 'bin')}:/usr/bin:/bin`,
      LOG: log,
      PLAN: plan,
      LEAVE: leave,
      CI: 'true',
      ...env,
    },
  });
  return {
    status,
    output: stdout + stderr,
    calls: readFileSync(log, 'utf8').split('\n').filter(Boolean),
    // The calls that were told to run the whole set.
    whole: readFileSync(`${log}.whole`, 'utf8').split('\n').filter(Boolean),
    steps: [...stdout.matchAll(/^== (.*)$/gm)]
      .map((match) => match[1])
      .filter((name) => name !== 'time of each step'),
  };
}

/** What a part does to be able to check, which more than one part may need. */
const preparation = {
  calls: /^(pnpm (install |.*run build$|.*exec playwright install )|node \S*select\/main\.mjs )/,
  steps: /^(selection|install|build)$/,
};

const order = (a, b) => a.localeCompare(b);

/** Throws unless every check of a run in one piece is in exactly one part, and nothing else is in any. */
function assertDivided(args, options) {
  const run = (given) => {
    const result = verify(given, options);
    assert.equal(result.status, 0, result.output);
    return result;
  };
  const whole = run(args);
  const divided = parts.map((part) => run(['--part', part, ...args]));
  for (const kind of ['calls', 'steps']) {
    const isCheck = (line) => !preparation[kind].test(line);
    assert.deepEqual(
      divided.flatMap((result) => result[kind].filter(isCheck)).toSorted(order),
      whole[kind].filter(isCheck).toSorted(order),
      `every check of the gate is in exactly one part (${kind})`,
    );
    // The browser is only installed for browser tests that run; the tests below say where.
    const done = new Set(divided.flatMap((result) => result[kind]));
    assert.deepEqual(
      whole[kind].filter((line) => !done.has(line) && !/ playwright install /.test(line)),
      [],
      `the parts leave out ${kind} of the gate`,
    );
  }
  return Object.fromEntries(parts.map((part, index) => [part, divided[index]]));
}

const names = (step) => [`${step}=a`, `${step}=b`];
const selection = [
  'all=0',
  ...['typecheck', 'build', 'test', 'perf', 'e2e'].flatMap(names),
  'rust=1',
  'end',
  '',
].join('\n');
const built = (result) => result.steps.includes('build');
const installsBrowser = (result) => result.calls.some((call) => /playwright install/.test(call));

void test('every check of the whole gate is in exactly one part', () => {
  const divided = assertDivided([]);
  assert.ok(divided.unit.calls.includes('pnpm run test'));
  assert.ok(divided.budgets.calls.includes('pnpm run perf'));
  assert.ok(divided.browser.calls.some((call) => call.endsWith('run e2e')));
  // The tests in VS Code are a part of their own, and browser does not run them.
  assert.deepEqual(
    parts.filter((part) => divided[part].calls.some((call) => call.includes(vscodeTests))),
    ['vscode'],
  );
  assert.match(
    divided.browser.calls.find((call) => call.endsWith('run e2e')),
    /--filter !cartouche-vscode /,
  );
  assert.ok(divided.static.calls.some((call) => call.startsWith('cargo test ')));
  assert.deepEqual(
    parts.filter((part) => built(divided[part])),
    ['unit', 'browser', 'vscode', 'budgets'],
  );
  assert.deepEqual(
    parts.filter((part) => installsBrowser(divided[part])),
    ['browser', 'vscode'],
  );
  // VS Code for the Web runs in Chromium.
  assert.ok(
    divided.vscode.calls.some((call) => call.endsWith(' playwright install --only-shell chromium')),
  );
  // The key of the cache names the browsers that are installed.
  const installed = divided.browser.calls
    .flatMap((call) => / playwright install (.*)$/.exec(call)?.[1].split(' ') ?? [])
    .filter((word) => !word.startsWith('--'));
  assert.deepEqual(installed, ['chromium', 'firefox', 'webkit']);
  assert.match(
    readFileSync(join(root, 'scripts/cache-keys.sh'), 'utf8'),
    new RegExp(`^browsers=${installed.join('-')}$`, 'm'),
  );
});

void test('every check of a selection is in exactly one part', () => {
  assertDivided(['--changed', 'base'], { plan: selection });
});

void test('a selected extension has its tests in VS Code in the part vscode, not in browser', () => {
  const only = 'all=0\ne2e=cartouche-vscode\nrust=0\nend\n';
  const divided = assertDivided(['--changed', 'base'], { plan: only });
  assert.ok(divided.vscode.calls.includes(vscodeTests));
  assert.ok(built(divided.vscode));
  assert.equal(built(divided.browser), false);
  assert.match(divided.browser.output, /left out/);

  const both = assertDivided(['--changed', 'base'], {
    plan: 'all=0\ne2e=a\ne2e=cartouche-vscode\nrust=0\nend\n',
  });
  assert.ok(
    both.browser.calls.includes(
      'pnpm -r --filter a --workspace-concurrency=1 --if-present run e2e',
    ),
  );
  assert.ok(both.browser.calls.every((call) => !call.includes('cartouche-vscode')));
});

void test('only --whole asks the tests for the whole set', () => {
  for (const args of [[], ['--part', 'unit'], ['--changed', 'base']]) {
    // Also not when the environment of the caller has it already.
    const result = verify(args, { plan: selection, env: { CARTOUCHE_WHOLE_SET: '1' } });
    assert.equal(result.status, 0, result.output);
    assert.deepEqual(result.whole, []);
  }
  for (const [args, run] of [
    [['--whole'], 'pnpm run test'],
    [['--whole', '--part', 'unit'], 'pnpm run test'],
    [['--whole', '--part', 'vscode'], vscodeTests],
  ]) {
    const result = verify(args);
    assert.equal(result.status, 0, result.output);
    assert.ok(result.whole.includes(run), result.whole.join('\n'));
  }
});

void test('the release asks the gate for the whole set, and no other run does', () => {
  const release = readFileSync(join(root, '.github/workflows/release.yml'), 'utf8');
  const checks = release.slice(release.indexOf('\n  checks:\n'), release.indexOf('\n  vsix:\n'));
  assert.match(checks, /\n {4}if: github\.ref == 'refs\/heads\/main'\n/);
  assert.match(checks, /\n {4}with:\n {6}whole: true\n/);
  // What publishes waits for it.
  assert.match(release, /\n {2}image:\n[^\n]*\n {4}needs: \[[^\]]*\bchecks\b/);
  assert.match(workflow, /\n {6}whole:\n[^\n]*\n {8}type: boolean\n {8}default: false\n/);
  assert.match(workflow, /\n {10}WHOLE: \$\{\{ inputs\.whole \}\}\n/);
  assert.match(workflow, /\[ "\$WHOLE" != true \] \|\| whole=\(--whole\)\n/);
});

void test('a part with nothing to run for a change passes and does not build for it', () => {
  const divided = assertDivided(['--changed', 'base'], { plan: 'all=0\nrust=0\nend\n' });
  for (const part of ['browser', 'vscode', 'budgets']) {
    assert.equal(built(divided[part]), false);
    assert.equal(installsBrowser(divided[part]), false);
    assert.match(divided[part].output, /left out/);
    assert.match(divided[part].output, new RegExp(`selected checks of the part ${part} passed`));
  }
});

void test('a step that is in no part or in two is found', () => {
  const step = (guard) =>
    script.replace(/^passed=1$/m, `${guard}step "new"; pnpm run new; fi\npassed=1`);
  for (const source of [step('if true; then '), step('if [ -z "$part" ]; then ')]) {
    assert.throws(() => assertDivided([], { source }), /exactly one part/);
  }
});

void test('each part fails when its tests leave something in their temp directory', () => {
  for (const [part, leave] of [
    ['static', 'cargo'],
    ['unit', 'pnpm'],
    ['browser', 'pnpm'],
    ['vscode', 'pnpm'],
    ['budgets', 'pnpm'],
  ]) {
    const result = verify(['--part', part], { leave });
    assert.equal(result.status, 1, result.output);
    assert.match(result.output, /left this in their temp directory/);
  }
});

void test('a part that does not exist is an error', () => {
  for (const args of [['--part'], ['--part', 'none'], ['--part', 'unit static']]) {
    const result = verify(args);
    assert.equal(result.status, 2);
    assert.deepEqual(result.calls, []);
  }
});

void test('the workflow runs every part and sums them up in the required check', () => {
  assert.deepEqual(/^ {8}part: \[(.*)\]$/m.exec(workflow)[1].split(', '), parts);
  const sum = workflow.slice(workflow.indexOf('\n  ci:\n'));
  assert.match(sum, /\n {4}name: ci\n {4}needs: \[gate\]\n {4}if: always\(\)\n/);
  assert.match(sum, /RESULT: \$\{\{ needs\.gate\.result \}\}/);
  assert.match(sum, /\n {10}\[ "\$RESULT" = success \]\n/);
});
