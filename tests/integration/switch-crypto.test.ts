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
    const manage = (
      p_action: string,
      p_id: string | null = null,
      p_owner = owner,
      p_expected = "",
    ) =>
      rpcLocal<{ items: { id: string }[]; status: string }>(
        db,
        "app_checkout_v52",
        { p_action, p_id, p_owner, p_expected },
      );
    const crypto = (await manage("list")).items[0].id;
    expect(
      await manage("cancel", crypto, "user:" + randomUUID()),
    ).toHaveProperty("error");
    await db.query(
      "update crypto_invoices set payment='991',state='confirming'",
    );
    expect(await manage("cancel", crypto)).toMatchObject({
      error: "payment_in_progress",
    });
    await db.query("update crypto_invoices set payment=null,state='waiting'");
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
    const current = (await manage("list")).items[0].id;
    expect(await manage("cancel", current, owner, "wrong")).toHaveProperty(
      "error",
    );
    for (let i = 0; i < 2; i++)
      expect(await manage("cancel", current)).toMatchObject({
        status: "abandoned",
      });
    expect((await manage("list")).items).toHaveLength(0);
    expect(
      await start({
        ...next,
        idempotencyKey: randomUUID(),
        reference: "dearly-" + "f".repeat(48),
      }),
    ).toMatchObject({ status: "pending" });
    const payment = {
      reference: next.reference,
      transactionId: "late-payment",
      status: "success",
      letterId: "wallet",
      orderId: current,
      amount: 1890000,
      currency: "NGN",
    };
    for (let i = 0; i < 2; i++)
      expect(
        await rpcLocal(db, "app_payment_v10", {
          p_owner: null,
          p_action: "fulfill",
          p_payload: payment,
        }),
      ).toMatchObject({ status: "paid" });
    expect(await manage("cancel", current)).toHaveProperty("error");
  } finally {
    await db.close();
  }
}, 30000);
