// Which runs of .github/workflows/ci.yml and pr-checks.yml cancel which, and the Renovate version of the config check.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const workflow = readFileSync(new URL('../.github/workflows/ci.yml', import.meta.url), 'utf8');
/** The value of the only line `<key>: <value>` of the workflow with this indent. */
const value = (indent, key) => {
  const found = [...workflow.matchAll(new RegExp(`^${' '.repeat(indent)}${key}: (.*)$`, 'gm'))];
  assert.equal(found.length, 1, key);
  return found[0][1];
};

void test('only a push to release/next lets the running run end', () => {
  assert.equal(value(2, 'cancel-in-progress'), "${{ github.ref != 'refs/heads/release/next' }}");
});

void test('each ref has a group of its own, and so has a caller of the workflow', () => {
  // A pull request has the ref refs/pull/<nr>/merge; in a called run `github.workflow` names the caller.
  assert.equal(value(2, 'group'), 'ci-${{ github.workflow }}-${{ github.ref }}');
});

// A waiting run of release/next is dropped for a newer one, which has to check its commits too.
void test('only a pull request selects what the gate runs', () => {
  assert.equal(
    value(10, 'SELECT'),
    "${{ github.event_name == 'pull_request' && github.base_ref == 'release/next' }}",
  );
});

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

void test('a pull request has one run of its checks: a newer one cancels the older', () => {
  assert.match(
    read('.github/workflows/pr-checks.yml'),
    /^concurrency:\n {2}group: pr-checks-\$\{\{ github\.event\.pull_request\.number \}\}\n {2}cancel-in-progress: true$/m,
  );
});

// Without a version `npx` takes the current one, and without a match Renovate never raises the pinned one.
void test('Renovate finds the pinned version the config check runs', () => {
  const found = /matchStrings: \['(renovate@[^']*)'\]/.exec(read('.github/renovate.json5'));
  assert.ok(found, 'custom manager for renovate');
  // As in JSON5, a doubled backslash of the string is one of the pattern.
  const pattern = new RegExp(found[1].replaceAll('\\\\', '\\'), 'g');
  const versions = [...read('.github/workflows/renovate-config.yml').matchAll(pattern)];
  assert.equal(versions.length, 1);
  assert.match(versions[0].groups.currentValue, /^\d+\.\d+\.\d+$/);
});
