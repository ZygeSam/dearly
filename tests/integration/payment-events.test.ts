import { expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { randomUUID, randomBytes, createHmac } from "node:crypto";
import { readFile } from "node:fs/promises";
import { createLocalDb, rpcLocal } from "@/shared/infrastructure/database";
import type { CatalogueItem } from "@/lib/contracts";

it("credits a member only after verified Paystack events and reconciles a full refund once", async () => {
  const db = await createLocalDb();
  const secret = "sk_test_" + randomBytes(24).toString("hex");
  try {
    vi.stubGlobal("dearlyDatabase", Promise.resolve(db));
    for (const [k, v] of Object.entries({
      APP_ENV: "",
      APP_BASE_URL: "https://sandbox.example.org",
      DATABASE_PROVIDER: "pglite",
      NEXT_PUBLIC_SUPABASE_URL: "",
      SUPABASE_SERVICE_ROLE_KEY: "",
      ACCOUNT_AUTH_ENABLED: "false",
      PAYSTACK_SECRET_KEY: secret,
      PAYSTACK_MODE: "test",
      PAYSTACK_WEBHOOK_MODE: "legacy",
      PAYSTACK_CALLBACK_URL: "",
      PAYMENT_DEFAULT_PROVIDER: "paystack",
      DEFAULT_MARKET: "NG",
      DEFAULT_CURRENCY: "NGN",
      LETTER_LINK_EXPIRY: "7d",
      LETTER_PLANS_ENABLED: "true",
      WALLET_ENABLED: "true",
    }))
      vi.stubEnv(k, v);
    const { POST } = await import("@/app/api/webhooks/paystack/route");
    await db.exec(await readFile("scripts/sandbox-prices.sql", "utf8"));
    const uid = randomUUID(),
      owner = "user:" + uid,
      reference = "dearly-" + randomBytes(24).toString("hex");
    await db.query(
      "insert into auth.users(id,email_confirmed_at) values($1,now())",
      [uid],
    );
    const product = (
      await rpcLocal<CatalogueItem[]>(db, "app_catalogue_v9", {
        p_market: "NG",
      })
    ).find((i) => i.credits === 5)!;
    const order = await rpcLocal<{ id: string }>(db, "app_payment_v10", {
      p_owner: owner,
      p_action: "initialize",
      p_payload: {
        letterId: "wallet",
        product: product.code,
        priceVersionId: product.priceVersionId,
        market: "NG",
        currency: "NGN",
        reference,
        idempotencyKey: randomUUID(),
      },
    });
    const balance = async () =>
      (
        await rpcLocal<{ points: number }>(db, "app_wallet_v10", {
          p_owner: owner,
        })
      ).points;
    let amount = product.amountMinor - 1;
    const provider = vi.fn(async (url: string) => {
      expect(url).toBe(
        "https://api.paystack.co/transaction/verify/" + reference,
      );
      return Response.json({
        status: true,
        data: {
          id: 112233,
          status: "success",
          reference,
          amount,
          currency: "NGN",
          domain: "test",
          metadata: { orderId: order.id, letterId: "wallet" },
        },
      });
    });
    vi.stubGlobal("fetch", provider);
    const event = (name: string, valid = true) => {
      const body = JSON.stringify({
        event: name,
        data: { reference, amount: product.amountMinor, currency: "NGN" },
      });
      const signature = createHmac("sha512", secret).update(body).digest("hex");
      return POST(
        new NextRequest("https://sandbox.example.org/api/webhooks/paystack", {
          method: "POST",
          headers: { "x-paystack-signature": valid ? signature : "invalid" },
          body,
        }),
      );
    };
    expect((await event("charge.success", false)).status).toBe(401);
    expect(provider).not.toHaveBeenCalled();
    expect((await event("charge.success")).ok).toBe(false);
    expect(await balance()).toBe(0);
    amount = product.amountMinor;
    for (let i = 0; i < 2; i++)
      expect((await event("charge.success")).status).toBe(200);
    expect(await balance()).toBe(5);
    expect(provider).toHaveBeenCalledTimes(2);
    for (let i = 0; i < 2; i++)
      expect((await event("refund.processed")).status).toBe(200);
    expect(await balance()).toBe(0);
    expect(provider).toHaveBeenCalledTimes(3);
  } finally {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    await db.close();
  }
});
