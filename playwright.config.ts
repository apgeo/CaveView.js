import { defineConfig, devices } from '@playwright/test';

// The dev server's port comes from the environment, so a run can stay off a port that another
// application's dev server already holds. An already-running server is reused only when that is asked
// for explicitly: a reused server passes the readiness check whatever application it serves.
const port = Number(process.env.LOCHVIEWER_E2E_PORT || 5173);
const baseURL = `http://localhost:${port}`;

export default defineConfig({
  testDir: './e2e',
  // The checks of the built library run against a server of their own: playwright.library.config.ts.
  testIgnore: '**/library/**',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: process.env.CI ? 1 : undefined,
  reporter: 'html',
  timeout: 300000,
  use: {
    baseURL,
    trace: 'on-first-retry',
  },
  projects: [
    {
      name: 'Desktop Chrome',
      use: { ...devices['Desktop Chrome'] },
    },
    {
      name: 'Mobile Chrome',
      use: { ...devices['Pixel 5'] },
    },
    {
      name: 'WebKit',
      use: { ...devices['Desktop Safari'] },
    },
  ],
  webServer: {
    command: `npm run dev -- --port ${port} --strictPort`,
    url: baseURL,
    reuseExistingServer: process.env.LOCHVIEWER_E2E_REUSE_SERVER === '1',
  },
});
