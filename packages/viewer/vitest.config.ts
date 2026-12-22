import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'jsdom',
    include: ['src/**/*.spec.ts'],
    // The Angular wrapper needs Angular's compiler: `ng test` runs it (angular.json).
    exclude: ['src/angular/**'],
  },
});
