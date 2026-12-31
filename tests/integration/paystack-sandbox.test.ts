import { it, expect } from "vitest";
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { randomUUID, randomBytes } from "node:crypto";
import { readFile } from "node:fs/promises";
import { createLocalDb, rpcLocal } from "@/shared/infrastructure/database";
import { paystackProvider } from "@/modules/commerce/infrastructure/paystack";
import { verifyMapping } from "@/modules/commerce/domain/verification";
import type { Purchase } from "@/modules/commerce/domain/purchase";
import type { CatalogueItem } from "@/lib/contracts";
it.skipIf(process.env.DEARLY_PAYSTACK_SANDBOX !== "1")(
  "verifies a Paystack test checkout and credits a local member only once",
  async () => {
    if (
      !process.env.PAYSTACK_SECRET_KEY?.startsWith("sk_test_") ||
      process.env.PAYSTACK_MODE !== "test" ||
      process.env.APP_ENV
    )
      throw Error("Test settings required");
    Object.assign(process.env, { NODE_ENV: "development" });
    process.env.APP_BASE_URL = "http://localhost:3196";
    process.env.PAYSTACK_CALLBACK_URL = "";
    const db = await createLocalDb();
    let returned = false;
    const server = createServer((req, res) => {
      const url = new URL(req.url || "/", "http://localhost:3196");
      returned ||=
        url.pathname === "/purchase/return" &&
        url.searchParams.get("reference") === reference;
      res.writeHead(returned ? 200 : 400, {
        "Content-Type": "text/plain",
        "Cache-Control": "no-store",
      });
      res.end(
        returned
          ? "Dearly test checkout returned. You can close this tab. Server verification is separate."
          : "Unknown test reference.",
      );
    });
    const reference = "dearly-" + randomBytes(24).toString("hex");
    try {
      await db.exec(await readFile("scripts/sandbox-prices.sql", "utf8"));
      const uid = randomUUID(),
        owner = "user:" + uid;
      await db.query(
        "insert into auth.users(id,email_confirmed_at) values($1,now())",
        [uid],
      );
      const item = (
        await rpcLocal<CatalogueItem[]>(db, "app_catalogue_v9", {
          p_market: "NG",
        })
      ).find((i) => i.credits === 1)!;
      const pay = <T>(p_action: string, p_payload: object) =>
        rpcLocal<T>(db, "app_payment_v10", {
          p_owner: owner,
          p_action,
          p_payload,
        });
      const order = await pay<Purchase>("initialize", {
        reference,
        letterId: "wallet",
        market: "NG",
        currency: "NGN",
        product: item.code,
        priceVersionId: item.priceVersionId,
        idempotencyKey: randomUUID(),
      });
      const purchase = { ...order, reference };
      expect(order.letter_id).toBe("wallet");
      const { checkoutUrl } = await paystackProvider.initialize({
        email: "dearly-sandbox@example.com",
        purchase,
      });
      await pay("checkout", { reference, url: checkoutUrl });
      await new Promise<void>((ok, fail) =>
        server.once("error", fail).listen(3196, "127.0.0.1", ok),
      );
      spawn(
        "C:/Program Files/Google/Chrome/Application/chrome.exe",
        [checkoutUrl],
        { detached: true, stdio: "ignore" },
      ).unref();
      console.log("Test checkout opened");
      for (let i = 0; i < 300 && !returned; i++)
        await new Promise((r) => setTimeout(r, 2000));
      const result = verifyMapping(
        purchase,
        await paystackProvider.verify(reference),
      );
      expect(result.status).toBe("success");
      for (let i = 0; i < 2; i++)
        expect(await pay("fulfill", result)).toMatchObject({ status: "paid" });
      expect(
        await rpcLocal(db, "app_wallet_v10", { p_owner: owner }),
      ).toMatchObject({ points: 1 });
    } finally {
      server.close();
      await db.close();
    }
  },
  650000,
);
