import { it, expect } from "vitest";
import { randomUUID, randomBytes } from "node:crypto";
import { readFile } from "node:fs/promises";
import {
  creditPacks,
  quote,
  affordable,
  budgetMinor,
} from "@/shared/domain/credit-quote";
import { createLocalDb, rpcLocal } from "@/shared/infrastructure/database";
import type { CatalogueItem } from "@/lib/contracts";
it("quotes between live pack prices, enforces the cap and credits the exact verified amount once", async () => {
  const db = await createLocalDb();
  try {
    await db.exec(await readFile("scripts/sandbox-prices.sql", "utf8"));
    await db.exec(
      "update products set credits=credits*10 where code like 'wax-%'",
    );
    const id = randomUUID(),
      owner = "user:" + id;
    await db.query(
      "insert into auth.users(id,email_confirmed_at) values($1,now())",
      [id],
    );
    const packs = creditPacks(
      await rpcLocal<CatalogueItem[]>(db, "app_catalogue_v9", {
        p_market: "NG",
      }),
      "NGN",
    );
    expect(
      [10, 30, 50, 100, 150, 200, 1000].map(
        (n) => quote(packs, n)?.amountMinor,
      ),
    ).toEqual([75000, 187500, 300000, 525000, 750000, 1000000, 5000000]);
    expect(affordable(packs, budgetMinor("1874.99"))?.credits).toBe(29);
    expect(affordable(packs, 74999)).toBeUndefined();
    expect(quote(packs, 1001)).toBeUndefined();
    const reference = "dearly-" + randomBytes(24).toString("hex");
    const base = {
      reference,
      letterId: "wallet",
      market: "NG",
      currency: "NGN",
      product: packs[0].code,
      priceVersionId: packs[0].priceVersionId,
      idempotencyKey: randomUUID(),
      customCredits: 30,
      quotedMinor: 187500,
    };
    const payment = (p_action: string, p_payload: object) =>
      rpcLocal<Record<string, unknown>>(db, "app_payment_v10", {
        p_action,
        p_owner: owner,
        p_payload,
      });
    expect(
      await payment("initialize", { ...base, quotedMinor: 1 }),
    ).toMatchObject({ error: "price_changed_conflict" });
    const order = await payment("initialize", base);
    expect(order).toMatchObject({ credits: 30, amount_minor: 187500 });
    expect((await payment("initialize", base)).id).toBe(order.id);
    expect(
      await payment("initialize", { ...base, customCredits: 31 }),
    ).toMatchObject({ error: "idempotency_conflict" });
    expect(
      await payment("initialize", {
        ...base,
        idempotencyKey: randomUUID(),
        customCredits: 31,
        quotedMinor: 193125,
      }),
    ).toMatchObject({ error: "pending_purchase_conflict" });
    const verified = {
      reference,
      letterId: "wallet",
      amount: 187500,
      orderId: order.id,
      currency: "NGN",
      status: "success",
      transactionId: randomUUID(),
    };
    expect(
      await payment("fulfill", { ...verified, amount: 75000 }),
    ).toMatchObject({ error: "verification_mismatch" });
    for (let i = 0; i < 2; i++)
      expect(await payment("fulfill", verified)).toMatchObject({
        status: "paid",
      });
    expect(
      await rpcLocal(db, "app_wallet_v10", { p_owner: owner }),
    ).toMatchObject({ points: 30 });
  } finally {
    await db.close();
  }
}, 60000);
