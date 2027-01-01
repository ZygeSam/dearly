import { it, expect } from "vitest";
import { randomUUID } from "node:crypto";
import { createLocalDb, rpcLocal } from "@/shared/infrastructure/database";
import type { CatalogueItem } from "@/lib/contracts";
it("switches an untouched Standard quarterly invoice to NGN only after confirmation", async () => {
  const db = await createLocalDb();
  try {
    const user = randomUUID(),
      owner = "user:" + user;
    await db.query(
      "insert into auth.users(id,email_confirmed_at) values($1,now())",
      [user],
    );
    const product = "plan-standard-quarter";
    await db.exec(
      "insert into price_books(market,currency,active) values('NG','NGN',true);insert into price_versions(price_book_id,product_code,amount_minor,duration_days,enabled,effective_from) select b.id,o.code,o.ngn,90,true,now() from price_books b cross join membership_offers o where b.market='NG' and o.code='plan-standard-quarter'",
    );
    const price = async (market: string) =>
      (
        await rpcLocal<CatalogueItem[]>(db, "app_catalogue_v9", {
          p_market: market,
        })
      ).find((x) => x.code === product)!.priceVersionId;
    const reference = "dearly-nowpayments-" + "c".repeat(48);
    const start = (p_payload: object) =>
      rpcLocal(db, "app_payment_v10", {
        p_action: "initialize",
        p_owner: owner,
        p_payload,
      });
    expect(
      await start({
        letterId: "wallet",
        market: "US",
        currency: "USD",
        product,
        reference,
        priceVersionId: await price("US"),
        idempotencyKey: randomUUID(),
      }),
    ).toMatchObject({ amount_minor: 1350 });
    await rpcLocal(db, "app_crypto_v49", {
      p_action: "bind",
      p_payload: { reference, invoice: "567" },
    });
    const next = {
      letterId: "wallet",
      market: "NG",
      currency: "NGN",
      product,
      reference: "dearly-" + "e".repeat(48),
      priceVersionId: await price("NG"),
      idempotencyKey: randomUUID(),
    };
    expect(await start(next)).toMatchObject({
      error: "pending_purchase_conflict",
    });
    const replace = (changes = {}) =>
      rpcLocal(db, "app_switch_v50", {
        p_owner: owner,
        p_payload: { ...next, replaceCrypto: reference, ...changes },
      });
    expect(await replace({ priceVersionId: randomUUID() })).toHaveProperty(
      "error",
    );
    expect(await start(next)).toHaveProperty("error");
    await db.query(
      "update crypto_invoices set payment='222',state='confirming'",
    );
    expect(await replace()).toHaveProperty("error");
    await db.query("update crypto_invoices set payment=null,state='waiting'");
    for (let i = 0; i < 2; i++)
      expect(await replace()).toMatchObject({
        amount_minor: 1890000,
        status: "pending",
      });
    expect(
      (await db.query("select status from purchases order by currency")).rows,
    ).toEqual([{ status: "pending" }, { status: "abandoned" }]);
  } finally {
    await db.close();
  }
}, 30000);
