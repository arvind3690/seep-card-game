import { defineConfig, devices } from '@playwright/test';

/**
 * E2E runs its own backend (:4100) and frontend (:3100) so it never disturbs `pnpm dev`. Postgres and Redis must be
 * running (`docker compose up -d`). Bots and deal pauses are fast so a full deal finishes quickly.
 */
const API = 'http://localhost:4100';
const WEB = 'http://localhost:3100';

export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  workers: 1,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: 'list',
  timeout: 240_000,
  expect: { timeout: 15_000 },
  use: {
    baseURL: WEB,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    reducedMotion: 'reduce',
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'], viewport: { width: 1366, height: 860 } },
    },
  ],
  webServer: [
    {
      // Seed first: creates the E2E admin account (idempotent).
      command:
        'pnpm --filter @seep/backend db:seed && pnpm --filter @seep/backend exec tsx src/server.ts',
      url: `${API}/health`,
      reuseExistingServer: !process.env.CI,
      timeout: 120_000,
      env: {
        PORT: '4100',
        NODE_ENV: 'test',
        LOG_LEVEL: 'warn',
        CORS_ORIGIN: WEB,
        PUBLIC_WEB_URL: WEB,
        REDIS_PREFIX: 'seep-e2e:',
        ADMIN_EMAIL: 'e2e-admin@seep.test',
        ADMIN_PASSWORD: 'e2e-admin-password',
        BOT_DELAY_MIN_MS: '100',
        BOT_DELAY_MAX_MS: '200',
        DEAL_PAUSE_MS: '1500',
        RATE_LIMIT_REST_PER_MIN: '100000',
        RATE_LIMIT_AUTH_PER_MIN: '100000',
        RATE_LIMIT_SOCKET_PER_10S: '100000',
      },
    },
    {
      command: 'pnpm exec next dev --port 3100',
      url: WEB,
      reuseExistingServer: !process.env.CI,
      timeout: 180_000,
      env: {
        NEXT_DIST_DIR: '.next-e2e',
        NEXT_PUBLIC_API_URL: API,
        NEXT_PUBLIC_SOCKET_URL: API,
      },
    },
  ],
});
