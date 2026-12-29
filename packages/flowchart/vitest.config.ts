import { configDefaults, defineConfig } from 'vitest/config';

const PROPERTY = 'src/**/*property.spec.ts';

export default defineConfig({
  test: {
    projects: [
      {
        test: {
          name: 'unit',
          include: ['src/**/*.spec.ts'],
          exclude: [...configDefaults.exclude, PROPERTY],
        },
      },
      {
        test: {
          name: 'property',
          include: [PROPERTY],
          // Hundreds of random examples per test: room for a runner several times slower.
          testTimeout: 30_000,
        },
      },
    ],
  },
});
