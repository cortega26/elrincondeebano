import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'jsdom',
    environmentOptions: {
      jsdom: {
        url: 'https://localhost/',
      },
    },
    include: ['test/**/*.{spec,test}.{js,mjs,ts}'],
    exclude: ['test/e2e-astro/**', 'node_modules'],
    globalSetup: ['./test/setup/catalog-sync.global.mjs'],
    globals: true,
    coverage: {
      provider: 'v8',
      reporter: ['text', 'json', 'html'],
      thresholds: {
        // Ratcheted (achieved − 5 on 2026-12-05: 72.75% stmts / 65.62% br / 77.84% fn / 73.46% lines).
        statements: 67,
        branches: 60,
        functions: 72,
        lines: 68,
        // Plan 231 ratchet: module-level floors (achieved − 5; measured
        // 100/100 on 2026-10-18). Raise with the PR that keeps it green.
        'astro-poc/src/scripts/storefront/sw-registration.js': {
          lines: 95,
          functions: 95,
        },
      },
    },
  },
});
