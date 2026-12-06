import { defineConfig, devices } from '@playwright/test';

// The checks of the built library (e2e/library/): the folder scripts/build-library.mjs made, served
// as plain files with no bundler in between, on a host page that imports `mount` from it.
//   LOCHVIEWER_LIBRARY_DIR   the built folder (default: dist-library)
//   LOCHVIEWER_E2E_PORT      the port of the file server (default: 5306)
const port = Number(process.env.LOCHVIEWER_E2E_PORT || 5306);
const baseURL = `http://127.0.0.1:${port}`;

export default defineConfig({
  testDir: './e2e/library',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: 0,
  reporter: 'html',
  timeout: 300000,
  use: { baseURL },
  projects: [
    { name: 'Desktop Chrome', use: { ...devices['Desktop Chrome'] } },
    { name: 'WebKit', use: { ...devices['Desktop Safari'] } },
  ],
  webServer: {
    command: `node e2e/library/serve.mjs --port ${port}`,
    url: `${baseURL}/lib/lochviewer.js`,
    reuseExistingServer: false,
  },
});
