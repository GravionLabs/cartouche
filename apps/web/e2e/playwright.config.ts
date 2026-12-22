// The browser tests of the built web app: `pnpm --filter @gravionlabs/cartouche-web e2e`, after a build.

import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: '.',
  outputDir: '../dist/e2e-results',
  // One after the other: a second browser at work would change what the budgets measure.
  workers: 1,
  retries: 0,
  forbidOnly: !!process.env['CI'],
  timeout: 30_000,
  reporter: 'list',
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  use: {
    viewport: { width: 1280, height: 800 },
    trace: 'retain-on-failure',
  },
});
