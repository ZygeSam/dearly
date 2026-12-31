import base from "./playwright.config";
import { defineConfig, devices } from "@playwright/test";
export default defineConfig({
  testDir: "tests/pwa",
  workers: 1,
  timeout: 60000,
  use: {
    baseURL: "http://127.0.0.1:3101",
    ...devices["Desktop Chrome"],
    launchOptions: base.use?.launchOptions,
  },
  webServer: {
    command: "node scripts/test-server.mjs start 3101 7d",
    url: "http://127.0.0.1:3101/api/health",
    timeout: 90000,
    reuseExistingServer: false,
  },
});
