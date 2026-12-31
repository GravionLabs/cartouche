// scripts/publish-npm.sh with a stand-in for npm, so that it needs no release and no network.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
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

const script = fileURLToPath(new URL('publish-npm.sh', import.meta.url));
const work = mkdtempSync(join(tmpdir(), 'publish-npm-test-'));
after(() => rmSync(work, { recursive: true, force: true }));

// Records each call; `view` answers with $VIEW and ends with $VIEW_STATUS, `publish` ends with $PUBLISH_STATUS.
const npm = `#!/usr/bin/env bash
echo "$*" >>"$STUB/calls"
case $1 in
  view) printf '%s' "$VIEW"; exit "$VIEW_STATUS" ;;
  publish) [ -f "$2" ] || exit 9; exit "$PUBLISH_STATUS" ;;
esac
`;

const missing = '{\n  "error": {\n    "code": "E404",\n    "summary": "No match found"\n  }\n}';

let runs = 0;
function publish({ view = missing, viewStatus = 1, publishStatus = 0, packed = true } = {}) {
  const dir = join(work, String(runs++));
  for (const sub of ['bin', 'files']) mkdirSync(join(dir, sub), { recursive: true });
  writeFileSync(join(dir, 'bin', 'npm'), npm);
  chmodSync(join(dir, 'bin', 'npm'), 0o755);
  if (packed) writeFileSync(join(dir, 'files', 'gravionlabs-cartouche-1.2.3.tgz'), 'x');
  const { status, stdout, stderr } = spawnSync('bash', [script, '1.2.3', join(dir, 'files')], {
    encoding: 'utf8',
    env: {
      PATH: `${join(dir, 'bin')}${delimiter}${process.env.PATH}`,
      STUB: dir,
      VIEW: view,
      VIEW_STATUS: String(viewStatus),
      PUBLISH_STATUS: String(publishStatus),
    },
  });
  const log = join(dir, 'calls');
  const calls = existsSync(log) ? readFileSync(log, 'utf8').trim().split('\n') : [];
  return { status, out: stdout + stderr, published: calls.filter((c) => c.startsWith('publish')) };
}

const publication = 'publish ./gravionlabs-cartouche-1.2.3.tgz --access public --provenance';

void test('a version that npm does not have is published from the file of the release', () => {
  const run = publish();
  assert.equal(run.status, 0, run.out);
  assert.deepEqual(run.published, [publication]);
});

void test('an empty answer also says that npm does not have the version', () => {
  const run = publish({ view: '', viewStatus: 0 });
  assert.equal(run.status, 0, run.out);
  assert.deepEqual(run.published, [publication]);
});

void test('a version that npm has is skipped', () => {
  const run = publish({ view: '"1.2.3"', viewStatus: 0 });
  assert.equal(run.status, 0, run.out);
  assert.match(run.out, /::notice::npm has 1\.2\.3 already/);
  assert.deepEqual(run.published, []);
});

void test('a question that fails for another reason fails and publishes nothing', () => {
  for (const view of ['{\n  "error": {\n    "code": "E500"\n  }\n}', '']) {
    const run = publish({ view });
    assert.equal(run.status, 1, run.out);
    assert.match(run.out, /::error::Could not ask npm/);
    assert.deepEqual(run.published, []);
  }
});

void test('a failed publication fails', () => {
  const run = publish({ publishStatus: 1 });
  assert.notEqual(run.status, 0, run.out);
});

void test('a missing file fails before npm is asked', () => {
  const run = publish({ packed: false });
  assert.equal(run.status, 1, run.out);
  assert.match(run.out, /::error::gravionlabs-cartouche-1\.2\.3\.tgz is not in/);
  assert.deepEqual(run.published, []);
});
