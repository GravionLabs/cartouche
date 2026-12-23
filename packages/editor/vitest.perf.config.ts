import { defineConfig } from 'vitest/config';

// What `ng run editor:perf` adds to the builder's configuration: one file after the other, so that the
// benchmarks do not slow each other, and every measurement prints its line, also when it passes.
export default defineConfig({
  test: {
    fileParallelism: false,
    testTimeout: 120_000,
    silent: false,
  },
});
