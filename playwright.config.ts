import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 45000,
  use: {
    baseURL: process.env.E2E_BASE_URL || 'http://127.0.0.1:3005',
    trace: 'on-first-retry',
  },
  webServer: {
    command: 'npx next start --hostname 127.0.0.1 --port 3005',
    url: 'http://127.0.0.1:3005/login',
    reuseExistingServer: !process.env.CI,
    timeout: 60000,
    env: {
      DATABASE_URL: 'pglite://./data/e2e-pgdata',
      ENABLE_DEMO_ACCOUNTS: 'true',
      ALLOW_FISCAL_PRODUCTION: 'false',
      ALLOW_CLINICAL_PRODUCTION: 'false',
    },
  },
  projects: [
    {
      name: 'desktop-chromium',
      use: { ...devices['Desktop Chrome'] },
    },
    {
      name: 'mobile-chromium',
      use: { ...devices['Pixel 7'] },
    },
  ],
});
