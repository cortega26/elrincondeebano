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
        // Ratcheted (achieved − 5 on 2026-12-05 wave 2: 75.69% stmts / 69.90% br / 80.84% fn / 76.27% lines).
        statements: 70,
        branches: 64,
        functions: 75,
        lines: 71,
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
