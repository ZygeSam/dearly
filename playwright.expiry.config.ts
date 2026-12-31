import { defineConfig, devices } from "@playwright/test";
export default defineConfig({
  testDir: "tests/expiry",
  workers: 1,
  timeout: 180000,
  expect: { timeout: 20000 },
  use: {
    baseURL: "http://127.0.0.1:3103",
    ...devices["Desktop Chrome"],
    serviceWorkers: "block",
    launchOptions: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE
      ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE }
      : {},
  },
  webServer: {
    command: "node scripts/test-server.mjs dev 3103 15s",
    url: "http://127.0.0.1:3103/api/health",
    timeout: 180000,
    reuseExistingServer: false,
  },
});
