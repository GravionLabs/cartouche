// The check of the start of the app: every way it can go wrong is a failure. A script stands for the
// app, and others for the display and the session bus, which only run what they are given.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(new URL('start-check.sh', import.meta.url));

/** Runs the check with an app whose body is `body`, and gives what it ended with and wrote. */
const check = (t, body, environment = {}) => {
  const folder = mkdtempSync(join(tmpdir(), 'start-check-'));
  t.after(() => rmSync(folder, { recursive: true, force: true }));
  const executable = (name, lines) => {
    writeFileSync(join(folder, name), `#!/usr/bin/env bash\n${lines}\n`);
    chmodSync(join(folder, name), 0o755);
    return join(folder, name);
  };
  executable('dbus-run-session', 'shift 2; exec "$@"');
  executable('xvfb-run', 'shift; exec "$@"');
  const app = executable('app', body);
  const diagram = join(folder, 'a diagram.uml.yaml');
  writeFileSync(diagram, '');
  const run = spawnSync(script, [app, diagram], {
    encoding: 'utf8',
    env: { ...process.env, PATH: `${folder}:${process.env.PATH}`, ...environment },
  });
  return { status: run.status, written: run.stdout + run.stderr, folder };
};

const linux = { skip: process.platform !== 'linux' };
const reports = 'echo "$1" > "$CARTOUCHE_START_CHECK"';

void test('passes for an app that shows the diagram and ends', linux, (t) => {
  const { status, written } = check(t, `echo started\n${reports}`);
  assert.equal(status, 0, written);
  assert.match(written, /^started$/m);
});

void test('the app has a home and settings of its own, which are removed', linux, (t) => {
  const { status, written, folder } = check(
    t,
    `echo "$HOME" > "$(dirname "$0")/home"
     [[ $XDG_CONFIG_HOME == "$HOME"/* && $XDG_DATA_HOME == "$HOME"/* ]] || exit 1
     ${reports}`,
  );
  assert.equal(status, 0, written);
  const home = spawnSync('cat', [join(folder, 'home')], { encoding: 'utf8' }).stdout.trim();
  assert.notEqual(home, process.env.HOME);
  assert.equal(existsSync(home), false);
});

const failures = [
  ['does not start', 'echo no window; exit 101', /ended with 101/],
  ['fails after it has reported', `${reports}; exit 1`, /ended with 1\./],
  ['ends without a report', 'exit 0', /without saying/],
  ['reports another diagram', 'echo /other > "$CARTOUCHE_START_CHECK"', /shown \/other, not/],
  ['does not end', 'echo waiting; sleep 30', /did not end within 1 s/],
  ['reports and does not end', `${reports}; sleep 30`, /did not end within 1 s/],
];
for (const [what, body, message] of failures) {
  void test(`fails for an app that ${what}`, linux, (t) => {
    const { status, written } = check(t, body, { CARTOUCHE_START_CHECK_LIMIT: '1' });
    assert.equal(status, 1, written);
    assert.match(written, message);
  });
}

void test('a folder that cannot be removed does not change the result', linux, (t) => {
  // Nothing can be removed from a folder without the right to write it, except by root.
  const stuck = 'mkdir -p "$HOME/a/b" && chmod 500 "$HOME/a"';
  const { status, written } = check(
    t,
    `${stuck}; echo "$HOME" > "$(dirname "$0")/home"; ${reports}`,
  );
  assert.equal(status, 0, written);
  const left = /^Not removed: (.+)$/m.exec(written)?.[1];
  if (left) {
    chmodSync(join(left, 'home', 'a'), 0o700);
    rmSync(left, { recursive: true, force: true });
  }
});

void test('prints what a failed app wrote', linux, (t) => {
  const { written } = check(t, 'echo to stdout; echo to stderr >&2; exit 1');
  assert.match(written, /^to stdout\nto stderr$/m);
});
