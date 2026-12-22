import { defineConfig } from 'vitest/config';

// The benchmarks, apart from the tests: one file after the other, so that they do not slow each other.
export default defineConfig({
  test: {
    include: ['src/**/*.perf.ts'],
    fileParallelism: false,
    testTimeout: 60_000,
    // Every measurement prints its line, also when it passes.
    reporters: ['default'],
    silent: false,
  },
});
