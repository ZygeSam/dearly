import { describe, expect, it, vi } from "vitest";
import {
  createLetterService,
  type LetterRepository,
} from "@/modules/letters/public";
import {
  createCommerceService,
  type PaymentProvider,
  type PurchaseRepository,
  type Purchase,
} from "@/modules/commerce/public";
import { createCatalogueService } from "@/modules/catalogue/public";
import { checkoutEnabled } from "@/modules/commerce/infrastructure/paystack";
import { configurationReady } from "@/shared/infrastructure/release";
const config = {
  NODE_ENV: "production",
  APP_ENV: "staging",
  LETTER_LINK_EXPIRY: "7d",
  FREE_TRIAL_LIMIT: "3",
  REGISTERED_FREE_TRIAL_LIMIT: "1",
  APP_BASE_URL: "https://dearly.example",
  GUEST_TOKEN_SECRET: "g".repeat(32),
  JOBS_SECRET: "j".repeat(32),
  TRUSTED_CLIENT_IP_HEADER: "x-trusted-ip",
  NEXT_PUBLIC_SUPABASE_URL: "https://supabase.example",
  SUPABASE_SERVICE_ROLE_KEY: "test-placeholder",
} as NodeJS.ProcessEnv;
describe("clean application boundaries", () => {
  it("generates a single raw token; only the hash crosses the repository boundary", async () => {
    const publish = vi.fn(async () => ({ expiresAt: "2026-12-29T00:00:00Z" }));
    const resolve = vi.fn(async () => ({ message: "synthetic" }));
    const repo = { publish, resolve } as unknown as LetterRepository;
    const token = {
      generate: vi.fn(() => "raw-test-token"),
      hash: vi.fn((s: string) => "hashed:" + s),
    };
    const service = createLetterService(
      repo,
      token,
      () => 60,
      () => 3,
    );
    expect(await service.publish("owner", "letter")).toEqual({
      token: "raw-test-token",
      expiresAt: "2026-12-29T00:00:00Z",
    });
    expect(token.generate).toHaveBeenCalledTimes(1);
    expect(publish).toHaveBeenCalledWith(
      "owner",
      "letter",
      "hashed:raw-test-token",
      false,
      60,
      3,
      null,
    );
    await service.resolve("raw-test-token");
    expect(resolve).toHaveBeenCalledWith("hashed:raw-test-token");
  });
  it("has no implicit market and does not query price rows when unconfigured", async () => {
    const list = vi.fn(async () => []);
    const service = createCatalogueService({ list }, () => null);
    expect(await service.list()).toEqual([]);
    expect(list).not.toHaveBeenCalled();
  });
  it("refuses checkout without market or enabled provider; refuses mismatched payment", async () => {
    const purchase: Purchase = {
      id: "order",
      letter_id: "letter",
      product_code: "product",
      amount_minor: 100,
      currency: "USD",
      status: "pending",
      reference: "reference",
      checkout_url: null,
    };
    const repo = {
      read: vi.fn(async () => purchase),
      fulfill: vi.fn(),
      initialize: vi.fn(),
    } as unknown as PurchaseRepository;
    const provider = {
      enabled: () => true,
      verify: vi.fn(async () => ({
        reference: "reference",
        amount: 1,
        currency: "USD",
        orderId: "order",
        letterId: "letter",
        transactionId: "txn",
        status: "success",
      })),
    } as unknown as PaymentProvider;
    const service = createCommerceService(
      repo,
      provider,
      () => null,
      () => "reference",
    );
    expect(service.checkoutEnabled()).toBe(false);
    await expect(
      service.initialize("owner", {
        letterId: "letter",
        product: "product",
        idempotencyKey: "key",
        email: "test@example.invalid",
      }),
    ).rejects.toMatchObject({ code: "payments_not_configured" });
    expect(repo.initialize).not.toHaveBeenCalled();
    await expect(
      service.verifyPurchase("reference", "owner"),
    ).rejects.toMatchObject({ code: "verification_mismatch" });
    expect(repo.fulfill).not.toHaveBeenCalled();
  });
  it("blocks production payments and live keys", () => {
    expect(
      checkoutEnabled({
        NODE_ENV: "test",
        PAYSTACK_MODE: "live",
        PAYSTACK_SECRET_KEY: "sk_live_mock",
        PAYSTACK_CALLBACK_URL: "https://test.example",
        APP_BASE_URL: "https://test.example",
      }),
    ).toBe(false);
    expect(
      checkoutEnabled({
        NODE_ENV: "production",
        APP_ENV: "production",
        PAYSTACK_MODE: "test",
        PAYSTACK_SECRET_KEY: "sk_test_mock",
        PAYSTACK_CALLBACK_URL: "https://test.example",
        APP_BASE_URL: "https://test.example",
      }),
    ).toBe(false);
  });
  it("requires production approval, secure origin, secrets and real database configuration", () => {
    expect(configurationReady(config)).toBe(true);
    expect(configurationReady({ ...config, APP_ENV: "production" })).toBe(
      false,
    );
    expect(
      configurationReady({
        ...config,
        APP_ENV: "production",
        PRODUCTION_RELEASE_APPROVED: "true",
      }),
    ).toBe(true);
    expect(
      configurationReady({ ...config, APP_BASE_URL: "http://dearly.example" }),
    ).toBe(false);
    expect(
      configurationReady({ ...config, SUPABASE_SERVICE_ROLE_KEY: "" }),
    ).toBe(false);
  });
});

it("derives a same-origin Paystack test callback and rejects ambiguous targets", () => {
  const env = {
    ...config,
    PAYSTACK_MODE: "test",
    PAYSTACK_SECRET_KEY: "sk_test_synthetic",
  };
  expect(checkoutEnabled(env)).toBe(true);
  for (const path of [
    "https://wrong.invalid/purchase/return",
    "https://dearly.example/dashboard",
    "https://dearly.example/purchase/return?reference=other",
  ]) {
    expect(checkoutEnabled({ ...env, PAYSTACK_CALLBACK_URL: path })).toBe(
      false,
    );
  }
});
