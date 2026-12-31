import { defineConfig } from "@playwright/test";
import defaults from "./playwright.config";

// Run mocked checkout journeys against a completed build alongside next dev.
export default defineConfig({
  ...defaults,
  testMatch: ["**/checkout.spec.ts", "**/plans.spec.ts", "**/wallet.spec.ts"],
  webServer: {
    command: "node scripts/test-server.mjs start 3100 7d",
    url: "http://127.0.0.1:3100/api/health",
    timeout: 90000,
    reuseExistingServer: false,
  },
});
