import { defineConfig } from 'vitest/config';

// The tests run the built package in processes of their own.
export default defineConfig({
  test: { globalSetup: 'test/build.ts', testTimeout: 60_000, hookTimeout: 120_000 },
});
