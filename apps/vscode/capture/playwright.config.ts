// Takes the pictures of the guide page about VS Code anew: `pnpm --filter cartouche-vscode capture`.
// Not part of `pnpm test`.

import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: '.',
  testMatch: '*.capture.ts',
  outputDir: '../test-results/capture',
  // One VS Code at a time, as in the tests.
  workers: 1,
  timeout: 120_000,
  expect: { timeout: 30_000 },
  reporter: 'list',
});
