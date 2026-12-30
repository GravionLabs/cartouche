// scripts/check-release.sh with stand-ins for docker, npm, curl, gh and sleep, so that it needs no release and no network.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(new URL('check-release.sh', import.meta.url));
const work = mkdtempSync(join(tmpdir(), 'check-release-test-'));
after(() => rmSync(work, { recursive: true, force: true }));

// Each stand-in records its call in $STUB/calls and fails when $FAIL names it.
const stubs = {
  docker: `case $1 in
  context) echo unix:///stub.sock ;;
  pull) echo "config=$(ls -A "$DOCKER_CONFIG" | wc -l) host=$DOCKER_HOST" >>"$STUB/calls"; [ "$FAIL" != pull ] ;;
  run) [ "$FAIL" != run ] ;;
  port) echo 127.0.0.1:49999 ;;
esac`,
  npm: `while [ $# -gt 0 ]; do [ "$1" != --prefix ] || prefix=$2; shift; done
# The address leads to the release before for the first $LATE tries.
echo . >>"$STUB/tries"
[ "$(wc -l <"$STUB/tries")" -gt "\${LATE:-0}" ] && got=1.2.3 || got=1.2.2
mkdir -p "$prefix/bin"
printf '#!/bin/sh\\necho %s\\n' "$got" >"$prefix/bin/cartouche"
chmod +x "$prefix/bin/cartouche"`,
  curl: `while [ $# -gt 1 ]; do [ "$1" != --output ] || out=$2; shift; done
case $1 in
  */health) [ "$FAIL" != health ] ;;
  *) cp "$STUB/release/\${1##*/}" "$out" ;;
esac`,
  gh: `[ "$FAIL" != attestation ]`,
  sleep: ':',
};

let runs = 0;
function check({
  args = ['v1.2.3'],
  fail = '',
  late = 0,
  files = { 'cartouche.tgz': 'x' },
  sums,
} = {}) {
  const dir = join(work, String(runs++));
  for (const sub of ['bin', 'release', 'tmp']) mkdirSync(join(dir, sub), { recursive: true });
  for (const [name, body] of Object.entries(stubs)) {
    const path = join(dir, 'bin', name);
    writeFileSync(path, `#!/usr/bin/env bash\necho "${name} $*" >>"$STUB/calls"\n${body}\n`);
    chmodSync(path, 0o755);
  }
  const lines = Object.entries(files).map(
    ([name, body]) => `${createHash('sha256').update(body).digest('hex')}  ${name}\n`,
  );
  for (const [name, body] of Object.entries(files)) writeFileSync(join(dir, 'release', name), body);
  writeFileSync(join(dir, 'release', 'SHA256SUMS'), sums ?? lines.join(''));
  const env = {
    PATH: `${join(dir, 'bin')}${delimiter}${process.env.PATH}`,
    TMPDIR: join(dir, 'tmp'),
    STUB: dir,
    FAIL: fail,
    LATE: String(late),
  };
  const { status, stdout, stderr } = spawnSync('bash', [script, ...args], {
    encoding: 'utf8',
    env,
  });
  const log = join(dir, 'calls');
  return { status, out: stdout + stderr, calls: existsSync(log) ? readFileSync(log, 'utf8') : '' };
}

void test('a release that users get passes, pulled with an empty configuration', () => {
  const { status, out, calls } = check();
  assert.equal(status, 0, out);
  assert.match(out, /v1\.2\.3: all checks passed/);
  assert.match(calls, /^docker pull ghcr\.io\/gravionlabs\/cartouche:1\.2\.3$/m);
  assert.match(calls, /^config=0 host=unix:\/\/\/stub\.sock$/m);
  assert.match(calls, /^gh attestation verify \S+\/cartouche\.tgz --repo GravionLabs\/cartouche$/m);
  assert.match(calls, /^docker rm --force cartouche-check-release-\d+$/m);
});

void test('it installs from the address the guide names', () => {
  const guide = readFileSync(new URL('../docs/guide/command-line.md', import.meta.url), 'utf8');
  const address = /^npm install -g (https:\S+)$/m.exec(guide)[1];
  assert.ok(check().calls.includes(` ${address}\n`), address);
});

void test('a wrong use runs nothing', () => {
  for (const args of [[], [''], ['latest'], ['1.2'], ['1.2.3', '1.2.4']]) {
    const { status, calls } = check({ args });
    assert.equal(status, 2, args.join(' '));
    assert.equal(calls, '');
  }
});

void test('an address that still leads to the release before is asked again', () => {
  assert.equal(check({ late: 5 }).status, 0);
  const { status, out } = check({ late: 6 });
  assert.equal(status, 1);
  assert.match(out, /does not install version 1\.2\.3 \(cartouche --version: '1\.2\.2'\)/);
});

void test('each failing check turns it red, and the others still run', () => {
  for (const [fail, failed] of [
    ['pull', 'image'],
    ['run', 'image'],
    ['health', 'image'],
    ['attestation', 'files'],
  ]) {
    const { status, out, calls } = check({ fail });
    assert.equal(status, 1, fail);
    assert.ok(out.includes(`v1.2.3: failed: ${failed}\n`), out);
    assert.match(calls, /^npm install/m);
    assert.match(calls, /^gh attestation/m);
  }
});

void test('a file that is missing or differs, and a list without files, fail', () => {
  const hash = '0'.repeat(64);
  for (const [sums, message] of [
    [`${hash}  cartouche.tgz\n`, /cartouche\.tgz differs/],
    [`${hash}  gone.deb\n`, /gone\.deb cannot be downloaded/],
    [`${hash}  ../outside\n`, /unexpected line/],
    ['', /lists no file/],
  ]) {
    const { status, out } = check({ sums });
    assert.equal(status, 1, sums);
    assert.match(out, message);
  }
});
