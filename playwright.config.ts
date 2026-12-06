import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: 'tests/web-smoke',
  timeout: 30_000,
  retries: 1,
  use: {
    baseURL: 'http://localhost:4173',
    trace: 'off',
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
  ],
});
