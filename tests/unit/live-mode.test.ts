import { expect, it } from "vitest";
import { livePaymentsReady } from "@/shared/infrastructure/paystack-mode";
it("requires every live deployment guard", () => {
  const env: NodeJS.ProcessEnv = {
    NODE_ENV: "production",
    APP_ENV: "production",
    PRODUCTION_RELEASE_APPROVED: "true",
    COMMERCIAL_HOSTING_APPROVED: "true",
    LIVE_PAYMENTS_APPROVED: "true",
    PAYSTACK_MODE: "live",
    PAYSTACK_SECRET_KEY: "sk_live_fixture",
    PAYSTACK_WEBHOOK_MODE: "timestamped",
    PAYSTACK_WEBHOOK_SECRET: "fixture",
    APP_BASE_URL: "https://example.org",
  };
  expect(livePaymentsReady(env)).toBe(true);
  const legacy = {
    ...env,
    PAYSTACK_WEBHOOK_MODE: "legacy",
    PAYSTACK_WEBHOOK_SECRET: undefined,
  };
  expect(livePaymentsReady(legacy)).toBe(true);
  expect(livePaymentsReady({ ...env, PAYSTACK_WEBHOOK_MODE: "legacy" })).toBe(
    false,
  );
  expect(
    livePaymentsReady({ ...legacy, PAYSTACK_SECRET_KEY: "sk_test_fixture" }),
  ).toBe(false);
  for (const key of Object.keys(env))
    expect(livePaymentsReady({ ...env, [key]: undefined })).toBe(false);
});
