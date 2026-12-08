import { defineConfig, devices } from '@playwright/test';

/**
 * Post-deploy smoke test against a running stack (no local servers):
 *   DEPLOYED_URL=https://seep.example.com ADMIN_EMAIL=… ADMIN_PASSWORD=… pnpm --filter @seep/frontend test:e2e:deployed
 * Local self-signed HTTPS (Caddy on localhost) is accepted.
 */
export default defineConfig({
  testDir: './e2e-deployed',
  workers: 1,
  reporter: 'list',
  timeout: 240_000,
  expect: { timeout: 20_000 },
  use: {
    baseURL: process.env.DEPLOYED_URL ?? 'https://localhost',
    ignoreHTTPSErrors: true,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    reducedMotion: 'reduce',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
});
