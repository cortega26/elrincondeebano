import { defineConfig, devices } from '@playwright/test';

const PORT = Number(process.env.PORT || 8081);
const baseURL = process.env.PLAYWRIGHT_BASE_URL || `http://127.0.0.1:${PORT}`;
const webServerCommand =
  process.env.PLAYWRIGHT_SKIP_BUILD === '1'
    ? 'node scripts/dev-server.mjs astro-poc/dist'
    : 'npm run build && node scripts/dev-server.mjs astro-poc/dist';

export default defineConfig({
  testDir: 'test/e2e-astro',
  fullyParallel: false,
  timeout: 60_000,
  retries: 1,
  // Plan 309: CI-only JSON report so a test that only passes on retry leaves
  // an inspectable trace; local runs keep the default reporter.
  reporter: process.env.CI
    ? [['list'], ['json', { outputFile: 'test-results/e2e-report.json' }]]
    : undefined,
  use: {
    baseURL,
  },
  projects: [
    {
      name: 'chromium-desktop',
      use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 800 } },
    },
  ],
  webServer: {
    command: webServerCommand,
    url: baseURL,
    timeout: 120_000,
    reuseExistingServer: !process.env.CI,
    env: {
      PORT: String(PORT),
    },
  },
});
