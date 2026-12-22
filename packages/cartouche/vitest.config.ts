import { defineConfig } from 'vitest/config';

// The tests build the package and run it in processes of their own.
export default defineConfig({
  test: { testTimeout: 60_000, hookTimeout: 120_000 },
});
