import { existsSync } from "node:fs";
import { defineConfig, devices } from "@playwright/test";
const installedChrome =
  process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE ||
  [
    "C:/Program Files/Google/Chrome/Application/chrome.exe",
    "C:/Program Files (x86)/Google/Chrome/Application/chrome.exe",
    (process.env.LOCALAPPDATA ?? "") + "/Google/Chrome/Application/chrome.exe",
  ].find((path) => process.platform === "win32" && existsSync(path));
export default defineConfig({
  testDir: "tests/e2e",
  fullyParallel: false,
  workers: 1,
  timeout: 90000,
  expect: { timeout: 20000 },
  use: {
    baseURL: "http://127.0.0.1:3100",
    ...devices["Desktop Chrome"],
    serviceWorkers: "block",
    launchOptions: installedChrome ? { executablePath: installedChrome } : {},
  },
  webServer: {
    command: "node scripts/test-server.mjs dev 3100 7d",
    url: "http://127.0.0.1:3100/api/health",
    timeout: 180000,
    reuseExistingServer: false,
  },
});
