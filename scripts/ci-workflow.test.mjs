// Which runs of .github/workflows/ci.yml cancel which.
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
