import { defineConfig } from 'vitest/config';

// `unit` runs the command from the source (test/command-*.spec.ts) and needs no build. `package` runs the
// built package in processes of their own.
const unit = 'test/command-*.spec.ts';

export default defineConfig({
  test: {
    testTimeout: 60_000,
    hookTimeout: 120_000,
    projects: [
      { extends: true, test: { name: 'unit', include: [unit] } },
      {
        extends: true,
        test: {
          name: 'package',
          include: ['test/**/*.spec.ts'],
          exclude: [unit],
          globalSetup: 'test/build.ts',
        },
      },
    ],
  },
});
