import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['test/**/*.test.ts'],
    // Every test file starts its own server on its own database, so files can run side by side.
    pool: 'forks',
    maxWorkers: 3,
    reporters: ['verbose'],
    testTimeout: 20_000,
    hookTimeout: 20_000,
  },
});
