import { it, expect, vi, afterEach } from "vitest";
import { randomUUID, createHmac } from "node:crypto";
import { readFile } from "node:fs/promises";
import * as database from "@/shared/infrastructure/database";
import {
  nowPayments,
  cryptoEvent,
  refreshCrypto,
} from "@/modules/commerce/infrastructure/nowpayments";
import { purchaseRepository } from "@/modules/commerce/infrastructure/repository";
import { createCommerceService } from "@/modules/commerce/public";
import type { CatalogueItem } from "@/lib/contracts";
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});
it("binds crypto invoices, verifies IPNs independently and grants a wallet purchase once", async () => {
  const db = await database.createLocalDb();
  try {
    const reference = "dearly-nowpayments-" + "a".repeat(48);
    const user = randomUUID(),
      owner = "user:" + user;
    for (const [k, v] of Object.entries({
      APP_ENV: "staging",
      APP_BASE_URL: "https://example.org",
      NOWPAYMENTS_MODE: "sandbox",
      NOWPAYMENTS_API_KEY: "example",
      NOWPAYMENTS_IPN_SECRET: "demo-secret",
      NOWPAYMENTS_ENABLED: "false",
      WALLET_ENABLED: "true",
      LETTER_PLANS_ENABLED: "true",
    }))
      vi.stubEnv(k, v);
    expect(nowPayments.enabled()).toBe(false);
    vi.stubEnv("NOWPAYMENTS_ENABLED", "true");
    vi.stubEnv("NOWPAYMENTS_MODE", "live");
    expect(nowPayments.enabled()).toBe(false);
    vi.stubEnv("NOWPAYMENTS_MODE", "sandbox");
    await db.exec(
      (await readFile("scripts/sandbox-prices.sql", "utf8"))
        .replace(
          /insert into public.price_books.*;/,
          "update price_books set active=true where market='US';",
        )
        .replaceAll("'NGN'", "'USD'")
        .replaceAll("'NG'", "'US'"),
    );
    await db.exec("update products set credits=10 where code='wax-single'");
    await db.query(
      "insert into auth.users(id,email_confirmed_at) values($1,now())",
      [user],
    );
    vi.spyOn(database, "rpc").mockImplementation((name, args) =>
      database.rpcLocal(db, name, args),
    );
    const items = await database.rpc<CatalogueItem[]>("app_catalogue_v9", {
      p_market: "US",
    });
    const pack = items.find((i) => i.code === "wax-single")!;
    const service = createCommerceService(
      purchaseRepository,
      nowPayments,
      () => ({ market: "US", currency: "USD" }),
      () => reference,
    );
    const status = {
      payment_id: 456,
      invoice_id: 123,
      order_id: reference,
      price_currency: "usd",
      price_amount: 750,
      payment_status: "finished",
      pay_amount: "0.01",
      actually_paid: "0.009",
    };
    const mock = vi.fn(async (url: string, options: RequestInit) => {
      if (url.endsWith("/invoice")) {
        expect(JSON.parse(String(options.body))).toMatchObject({
          price_amount: 750,
          order_id: reference,
          ipn_callback_url: "https://example.org/api/webhooks/nowpayments",
        });
        return Response.json({
          id: 123,
          invoice_url: "https://sandbox.nowpayments.io/payment/?iid=123",
        });
      }
      expect(url.endsWith("/payment/456")).toBe(true);
      return Response.json(status);
    });
    vi.stubGlobal("fetch", mock);
    await service.initialize(owner, {
      email: "test@example.org",
      letterId: "wallet",
      product: pack.code,
      priceVersionId: pack.priceVersionId,
      idempotencyKey: randomUUID(),
    });
    const raw = Buffer.from(
      JSON.stringify({ payment_id: 456, order_id: reference }),
    );
    const sig = createHmac("sha512", "demo-secret")
      .update(JSON.stringify({ order_id: reference, payment_id: 456 }))
      .digest("hex");
    expect(() => cryptoEvent(raw, "0".repeat(128))).toThrow(
      "invalid_signature",
    );
    expect(cryptoEvent(raw, sig)).toEqual({ reference, payment: "456" });
    expect(await service.verifyPurchase(reference, owner)).toMatchObject({
      status: "pending",
    });
    status.payment_status = "overpaid";
    await expect(refreshCrypto(reference, "456")).rejects.toThrow(
      "verification_mismatch",
    );
    status.payment_status = "partially_paid";
    expect((await refreshCrypto(reference, "456")).state).toBe(
      "partially_paid",
    );
    status.payment_status = "finished";
    status.invoice_id = 789;
    await expect(refreshCrypto(reference, "456")).rejects.toThrow(
      "verification_mismatch",
    );
    status.invoice_id = 123;
    status.price_amount = 1;
    await expect(refreshCrypto(reference, "456")).rejects.toThrow(
      "verification_mismatch",
    );
    status.price_amount = 750;
    expect((await refreshCrypto(reference, "456")).state).toBe("underpaid");
    expect(await service.verifyPurchase(reference, null)).toMatchObject({
      status: "pending",
    });
    status.actually_paid = "0.011";
    expect((await refreshCrypto(reference, "456")).state).toBe("overpaid");
    for (let i = 0; i < 2; i++)
      expect(await service.verifyPurchase(reference, null)).toMatchObject({
        status: "paid",
      });
    expect(
      await database.rpc("app_wallet_v10", { p_owner: owner }),
    ).toMatchObject({ points: 10 });
  } finally {
    await db.close();
  }
}, 30000);
