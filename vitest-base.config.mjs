import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // With coverage, Angular runs src/testing/setup.ts once per worker and not once per file. A worker
    // of its own for every file keeps the clean-up between tests.
    isolate: true,
    // The first test of a file also loads the pages it opens, which takes seconds on a busy machine.
    testTimeout: 30_000,
  },
});
