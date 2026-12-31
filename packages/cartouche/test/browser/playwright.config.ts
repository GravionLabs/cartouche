// The packed package in a browser: `pnpm --filter @gravionlabs/cartouche e2e`, after a build. The
// Chromium is that of the browser tests of the web app.

import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: '.',
  testMatch: '*.e2e.ts',
  outputDir: '../../test-results',
  forbidOnly: !!process.env['CI'],
  timeout: 30_000,
  reporter: 'list',
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
});
