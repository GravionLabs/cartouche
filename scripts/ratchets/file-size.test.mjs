import assert from 'node:assert/strict';
import { test } from 'node:test';
import { LIMIT, isCounted, lineCount, pruned, sizeProblems } from './file-size.mjs';

void test('a file of exactly the limit is no problem, one line more is', () => {
  assert.deepEqual(sizeProblems([{ path: 'packages/a/src/a.ts', lines: LIMIT }], {}), []);
  const problems = sizeProblems([{ path: 'packages/a/src/a.ts', lines: LIMIT + 1 }], {});
  assert.equal(problems.length, 1);
  assert.match(problems[0], /above 800; split the file/);
});

void test('a file above the limit with an entry of its length is accepted', () => {
  const files = [{ path: 'apps/web/src/big.ts', lines: 900 }];
  assert.deepEqual(sizeProblems(files, { 'apps/web/src/big.ts': 900 }), []);
});

void test('a file longer than its entry fails, the baseline does not grow', () => {
  const problems = sizeProblems([{ path: 'apps/web/src/big.ts', lines: 901 }], {
    'apps/web/src/big.ts': 900,
  });
  assert.equal(problems.length, 1);
  assert.match(problems[0], /grew from 900 to 901/);
});

void test('a file that became shorter than its entry is stale until the entry is lowered', () => {
  const files = [{ path: 'apps/web/src/big.ts', lines: 850 }];
  const problems = sizeProblems(files, { 'apps/web/src/big.ts': 900 });
  assert.match(problems[0], /shrank from 900 to 850/);
  assert.deepEqual(pruned(files, { 'apps/web/src/big.ts': 900 }), { 'apps/web/src/big.ts': 850 });
});

void test('the update keeps the entry of a file that grew, so the check still fails after it', () => {
  const files = [{ path: 'packages/editor/src/canvas/canvas.ts', lines: 1368 }];
  const baseline = { 'packages/editor/src/canvas/canvas.ts': 1366 };
  assert.deepEqual(pruned(files, baseline), { 'packages/editor/src/canvas/canvas.ts': 1366 });
  const after = pruned(files, baseline);
  assert.match(sizeProblems(files, after)[0], /grew from 1366 to 1368/);
});

void test('a file at or below the limit with an entry is stale, and it is removed by the update', () => {
  const files = [{ path: 'apps/web/src/small.ts', lines: 800 }];
  const problems = sizeProblems(files, { 'apps/web/src/small.ts': 900 });
  assert.match(problems[0], /no longer above 800 lines/);
  assert.deepEqual(pruned(files, { 'apps/web/src/small.ts': 900 }), {});
});

void test('an entry of a file that is no longer counted is stale', () => {
  assert.match(sizeProblems([], { 'apps/web/src/gone.ts': 900 })[0], /no longer above 800 lines/);
});

void test('the update never adds a file that has no entry', () => {
  assert.deepEqual(pruned([{ path: 'apps/web/src/new.ts', lines: 2000 }], {}), {});
});

void test('the counted lines do not include a line that the final line break ends', () => {
  assert.equal(lineCount(''), 0);
  assert.equal(lineCount('a\nb\n'), 2);
  assert.equal(lineCount('a\nb'), 2);
  assert.equal(lineCount('a\n\n'), 2);
});

void test('the files counted are the source files of packages and apps, without copies, probes or generated files', () => {
  assert.equal(isCounted('packages/editor/src/canvas/canvas.ts'), true);
  assert.equal(isCounted('apps/web/src/app/app.spec.tsx'), true);
  assert.equal(isCounted('packages/c4/src/a.mts'), true);
  assert.equal(isCounted('scripts/ratchets/file-size.mjs'), false);
  assert.equal(isCounted('docs/examples/testdata/big.ts'), false);
  assert.equal(isCounted('packages/x/testdata/big.ts'), false);
  assert.equal(isCounted('lint-probe/packages/c4/src/kind.ts'), false);
  assert.equal(isCounted('packages/editor/src/probe.ts'), false);
  assert.equal(isCounted('packages/editor/src/types.d.ts'), false);
  assert.equal(isCounted('packages/editor/src/schema.generated.ts'), false);
  assert.equal(isCounted('packages/editor/src/style.css'), false);
});
