// The browser tests of the built web app: `pnpm --filter @gravionlabs/cartouche-web e2e`, after a build.

import { defineConfig, devices } from '@playwright/test';
import { LEFT_OUT } from './browsers.mjs';

// run.mjs names the browsers that cannot be started on this machine; in CI it fails instead.
const leftOut = (process.env[LEFT_OUT] ?? '').split(',');
// Only the main path runs in the other engines.
const mainPath = 'main-path.spec.ts';

export default defineConfig({
  testDir: '.',
  outputDir: '../dist/e2e-results',
  // One after the other: a second browser at work would change what the budgets measure.
  workers: 1,
  retries: 0,
  forbidOnly: !!process.env['CI'],
  timeout: 30_000,
  reporter: 'list',
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
    { name: 'firefox', testMatch: mainPath, use: { ...devices['Desktop Firefox'] } },
    { name: 'webkit', testMatch: mainPath, use: { ...devices['Desktop Safari'] } },
  ].filter(({ name }) => !leftOut.includes(name)),
  use: {
    viewport: { width: 1280, height: 800 },
    trace: 'retain-on-failure',
  },
});
