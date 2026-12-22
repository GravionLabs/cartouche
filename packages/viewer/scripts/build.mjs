// Builds the one file a plain page loads, which registers <cartouche-diagram>, and fails when it is over its size budget
// (size-budget.mjs).
import { readFile, rm } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { build } from 'esbuild';
import { BUDGETS, overBudget } from './size-budget.mjs';

process.chdir(fileURLToPath(new URL('..', import.meta.url)));
await rm('dist', { recursive: true, force: true });
await build({
  entryPoints: ['src/define.ts'],
  outfile: 'dist/cartouche-viewer.js',
  bundle: true,
  format: 'esm',
  platform: 'browser',
  target: 'es2022',
  minify: true,
  legalComments: 'none',
});

const sizes = await Promise.all(
  Object.keys(BUDGETS).map(async (file) => ({
    file,
    gzip: gzipSync(await readFile(file)).length,
  })),
);
for (const { file, gzip } of sizes) console.log(`${file}: ${gzip} of ${BUDGETS[file]} B gzip`);
const problems = overBudget(sizes);
if (problems.length > 0) {
  console.error(problems.join('\n'));
  process.exit(1);
}
