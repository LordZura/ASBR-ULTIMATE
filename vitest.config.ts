import { defineConfig } from 'vitest/config';
import { fileURLToPath } from 'node:url';

export default defineConfig({
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./', import.meta.url)),
    },
  },
  test: {
    globals: true,
    environment: 'node',
    include: ['tests/**/*.test.ts'],
    // The domain is pure, so these should never be slow or flaky. If one is,
    // that's a bug in the domain, not in the test.
    testTimeout: 10_000,
  },
});
