import { describe, expect, it } from "vitest";
import {
  formatLinkDuration,
  parseLinkDuration,
} from "@/shared/domain/duration";
import { configuredLinkDuration } from "@/shared/infrastructure/link-expiry";
import { configuredTrialLimit } from "@/shared/infrastructure/trial-limit";
import { configurationReady } from "@/shared/infrastructure/release";
import { contentSecurityPolicy } from "@/shared/infrastructure/security-headers";
import { isolatedTestEnv } from "../../scripts/test-env.mjs";

describe("link duration configuration", () => {
  it.each([
    ["1s", 1],
    ["30s", 30],
    ["15m", 900],
    ["2h", 7200],
    ["7d", 604800],
    ["3650d", 315360000],
  ] as const)("normalizes %s to %i seconds", (input, seconds) =>
    expect(parseLinkDuration(input)).toBe(seconds),
  );
  it.each([
    "0s",
    "-10m",
    "1.5d",
    "10",
    "10S",
    "1d ",
    " 1d",
    "3651d",
    "999999999999s",
    "1w",
    "1m30s",
    "Infinity",
    "1e3s",
  ])("rejects invalid %s", (input) =>
    expect(parseLinkDuration(input)).toBeNull(),
  );
  it("formats sub-day policies accurately", () => {
    expect(formatLinkDuration(1)).toBe("1 second");
    expect(formatLinkDuration(30)).toBe("30 seconds");
    expect(formatLinkDuration(120)).toBe("2 minutes");
    expect(formatLinkDuration(7200)).toBe("2 hours");
    expect(formatLinkDuration(604800)).toBe("7 days");
  });
  it("defaults only in local development and fails closed on malformed config", () => {
    expect(configuredLinkDuration({ NODE_ENV: "development" })).toBe(259200);
    expect(configuredLinkDuration({ NODE_ENV: "production" })).toBeNull();
    expect(
      configuredLinkDuration({ NODE_ENV: "development", APP_ENV: "staging" }),
    ).toBeNull();
    expect(
      configuredLinkDuration({
        NODE_ENV: "development",
        LETTER_LINK_EXPIRY: "bad",
      }),
    ).toBeNull();
    expect(
      configurationReady({
        NODE_ENV: "development",
        LETTER_LINK_EXPIRY: "bad",
      }),
    ).toBe(false);
    expect(
      configurationReady({
        NODE_ENV: "development",
        NEXT_PUBLIC_SUPABASE_URL: "https://test.invalid",
      }),
    ).toBe(false);
  });
});
describe("release and browser security", () => {
  const env = {
    NODE_ENV: "production",
    APP_ENV: "staging",
    APP_BASE_URL: "https://dearly.example",
    NEXT_PUBLIC_SUPABASE_URL: "https://db.example",
    SUPABASE_SERVICE_ROLE_KEY: "synthetic",
    GUEST_TOKEN_SECRET: "a".repeat(48),
    JOBS_SECRET: "b".repeat(48),
    TRUSTED_CLIENT_IP_HEADER: "x-trusted-ip",
    LETTER_LINK_EXPIRY: "5m",
    FREE_TRIAL_LIMIT: "3",
    REGISTERED_FREE_TRIAL_LIMIT: "1",
    PAYSTACK_MODE: "disabled",
  } as NodeJS.ProcessEnv;
  it("requires distinct secrets, canonical TLS URLs, a nonreserved ingress header and explicit expiry", () => {
    expect(configurationReady(env)).toBe(true);
    expect(
      configurationReady({ ...env, FREE_TRIAL_LIMIT: "invalid" }, false),
    ).toBe(true);
    expect(configurationReady({ ...env, ACCOUNT_AUTH_ENABLED: "true" })).toBe(
      false,
    );
    expect(
      configurationReady({
        ...env,
        ACCOUNT_AUTH_ENABLED: "true",
        NEXT_PUBLIC_SUPABASE_ANON_KEY: "synthetic-anon",
      }),
    ).toBe(true);
    for (const bad of [
      { JOBS_SECRET: env.GUEST_TOKEN_SECRET },
      { APP_BASE_URL: "https://dearly.example/path" },
      { NEXT_PUBLIC_SUPABASE_URL: "http://db.example" },
      { TRUSTED_CLIENT_IP_HEADER: "cookie" },
      { LETTER_LINK_EXPIRY: "" },
      { LETTER_LINK_EXPIRY: "invalid" },
      { FREE_TRIAL_LIMIT: "" },
      { FREE_TRIAL_LIMIT: "1.5" },
      { PAYSTACK_MODE: "live" },
      {
        APP_ENV: "production",
        PRODUCTION_RELEASE_APPROVED: "true",
        PAYSTACK_MODE: "test",
      },
    ])
      expect(configurationReady({ ...env, ...bad })).toBe(false);
  });
  it("restricts production resources without breaking permitted framework hydration", () => {
    const csp = contentSecurityPolicy(false, "https://db.example/path?private");
    expect(csp).toContain("default-src 'self'");
    expect(csp).toContain("connect-src 'self' https://db.example");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).not.toContain("unsafe-eval");
    expect(csp).not.toContain("private");
    expect(contentSecurityPolicy(true)).toContain("unsafe-eval");
  });
  it("always isolates automated credentials from the developer environment", () => {
    const safe = isolatedTestEnv(
      "http://127.0.0.1:3100",
      "/tmp/synthetic",
      "5s",
    );
    expect(safe.NEXT_PUBLIC_SUPABASE_URL).toBe("");
    expect(safe.SUPABASE_SERVICE_ROLE_KEY).toBe("");
    expect(safe.PAYSTACK_SECRET_KEY).toBe("");
    expect(safe.APP_ENV).toBe("");
    expect(safe.PAYSTACK_MODE).toBe("disabled");
    expect(safe.ACCOUNT_AUTH_ENABLED).toBe("false");
    expect(safe.PRODUCTION_RELEASE_APPROVED).toBe("false");
    expect(safe.LETTER_LINK_EXPIRY).toBe("5s");
    expect(safe.DEARLY_DEV_DB).toBe("/tmp/synthetic");
    expect(safe.GUEST_TOKEN_SECRET).not.toBe(safe.JOBS_SECRET);
  });
});

describe("free trial limit configuration", () => {
  it("accepts zero and whole limits, defaults only for local development", () => {
    expect(configuredTrialLimit({ NODE_ENV: "development" })).toBe(2);
    expect(configuredTrialLimit({ NODE_ENV: "production" })).toBeNull();
    expect(
      configuredTrialLimit({ NODE_ENV: "development", APP_ENV: "staging" }),
    ).toBeNull();
    for (const value of ["0", "1", "3", "10", "10000"])
      expect(
        configuredTrialLimit({
          NODE_ENV: "development",
          FREE_TRIAL_LIMIT: value,
        }),
      ).toBe(Number(value));
    for (const value of ["-1", "1.5", "1e2", "10001", "Infinity", " 3", "03"])
      expect(
        configuredTrialLimit({
          NODE_ENV: "development",
          FREE_TRIAL_LIMIT: value,
        }),
      ).toBeNull();
  });
});
