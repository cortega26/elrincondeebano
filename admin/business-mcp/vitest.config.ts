import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['test/**/*.test.ts'],
    restoreMocks: true,
    coverage: {
      include: ['src/**/*.ts'],
      reporter: ['text', 'text-summary'],
      thresholds: {
        // Ratcheted (achieved − 5, measured 2026-12-26: 82.80% stmts /
        // 71.96% branches / 75.80% functions / 85.30% lines).
        statements: 77,
        branches: 66,
        functions: 70,
        lines: 80,
      },
    },
  },
});
