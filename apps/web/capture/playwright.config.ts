// Takes the pictures of the guide anew: `pnpm --filter @gravionlabs/cartouche-web capture`.
// One browser, window size, font, locale and time zone, so that a changed picture is a changed app.
// Not part of `pnpm test`. Adapted from apps/web/capture of GravionLabs/ariadne at 58d8016.

import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: '.',
  // Not `.spec.ts`: `ng test` runs every spec of the project.
  testMatch: '*.capture.ts',
  outputDir: '../dist/capture-results',
  // One after the other: the pictures share the folder they are written to.
  workers: 1,
  retries: 0,
  timeout: 120_000,
  reporter: 'list',
  projects: [
    {
      name: 'chromium',
      // After the device: its own viewport and pixel ratio would win over these.
      use: {
        ...devices['Desktop Chrome'],
        viewport: { width: 1600, height: 900 },
        deviceScaleFactor: 2,
        locale: 'en-US',
        timezoneId: 'UTC',
        colorScheme: 'light',
        contextOptions: { reducedMotion: 'reduce' },
      },
    },
  ],
});
