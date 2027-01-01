import { paidMember } from "./ambassador-fixture";
import { expect, it } from "vitest";
import { createLocalDb, rpcLocal } from "@/shared/infrastructure/database";
import { PGlite } from "@electric-sql/pglite";
import { randomUUID, randomBytes } from "node:crypto";
import { readFile } from "node:fs/promises";
import { parseVerification } from "@/modules/commerce/infrastructure/paystack";
import { verifyMapping } from "@/modules/commerce/domain/verification";
import type { Purchase } from "@/modules/commerce/public";
import type { CatalogueItem } from "@/lib/contracts";
it("reconciles Paystack duplicates, referral maturity, concurrent redemption and a backup restore", async () => {
  const db = await createLocalDb();
  try {
    await db.exec(await readFile("scripts/sandbox-prices.sql", "utf8"));
    const buyer = randomUUID(),
      amb = randomUUID(),
      owner = "user:" + buyer;
    await db.query(
      "insert into auth.users(id,email_confirmed_at) values($1,now()),($2,now())",
      [buyer, amb],
    );
    const ref = (p_action: string, p_payload = {}) =>
      rpcLocal(db, "app_referrals_v19", { p_action, p_payload });
    await paidMember(db, amb);
    await ref("enroll", { accepted: true, userId: amb, code: "recovery" });
    expect(
      await ref("attribute", {
        registrationStart: Date.now() - 50000,
        code: "recovery",
        referredUserId: buyer,
      }),
    ).toMatchObject({ attributed: true });
    const packs = await rpcLocal<CatalogueItem[]>(db, "app_catalogue_v9", {
      p_market: "NG",
    });
    const pack = packs.find((p) => p.credits === 15)!,
      single = packs.find((p) => p.credits === 1)!;
    const reference = "dearly-" + randomBytes(24).toString("hex");
    const pay = (p_action: string, p_payload: object) =>
      rpcLocal<Purchase>(db, "app_payment_v10", {
        p_owner: owner,
        p_action,
        p_payload,
      });
    const init = {
      reference,
      letterId: "wallet",
      market: "NG",
      currency: "NGN",
      product: pack.code,
      priceVersionId: pack.priceVersionId,
      idempotencyKey: randomUUID(),
    };
    const orders = await Promise.all(
      Array.from({ length: 12 }, () => pay("initialize", init)),
    );
    expect(new Set(orders.map((o) => o.id)).size).toBe(1);
    const order = { ...orders[0], reference };
    const reviewer = randomUUID();
    await db.query(
      "insert into auth.users(id,email,email_confirmed_at) values($1,'finance@example.test',now())",
      [reviewer],
    );
    await db.query(
      "insert into admin_roles(user_id,role) values($1,'finance')",
      [reviewer],
    );
    await db.query(
      "update auth.users set email='buyer@example.test' where id=$1",
      [buyer],
    );
    const reconcile = (ref: string) =>
      rpcLocal(db, "app_admin_v12", {
        p_action: "reconcile",
        p_admin: reviewer,
        p_payload: { id: order.id, reference: ref },
      });
    expect(await reconcile(reference + "0")).toMatchObject({
      error: "not_found",
    });
    expect(await reconcile(reference)).toMatchObject({ ok: true });
    const lookup = (p_admin: string) =>
      rpcLocal(db, "app_contact_labels_v38", {
        p_admin,
        p_payload: { purchases: [order.id] },
      });
    expect(await lookup(reviewer)).toEqual({
      [order.id]: "buyer@example.test",
    });
    expect(await lookup(buyer)).toEqual({});
    const proof = verifyMapping(
      order,
      parseVerification({
        domain: "test",
        status: "success",
        id: 12345,
        amount: pack.amountMinor,
        currency: "NGN",
        reference,
        metadata: { orderId: order.id, letterId: "wallet" },
      }),
    );
    expect(await pay("fulfill", { ...proof, amount: 1 })).toMatchObject({
      error: "verification_mismatch",
    });
    const results = await Promise.all(
      Array.from({ length: 24 }, () => pay("fulfill", proof)),
    );
    expect(results.every((r) => r.status === "paid")).toBe(true);
    expect(
      await pay("fulfill", { ...proof, transactionId: "9999" }),
    ).toMatchObject({ error: "verification_mismatch" });
    // A credit pack is not a subscription. Only the verified plan contributes commission.
    expect(
      (await db.query("select count(*)::int n from commission_ledger")).rows,
    ).toEqual([{ n: 0 }]);
    await db.query(
      "insert into purchases(owner_key,product_code,template_key,amount_minor,currency,paystack_reference,idempotency_key,credits,duration_days,status) values($1,'plan-basic-month','wax-seal',750000,'NGN','plan-recovery',gen_random_uuid(),1,30,'pending')",
      [owner],
    );
    await db.exec(
      "update purchases set status='paid',paid_at=now() where paystack_reference='plan-recovery'",
    );
    expect(
      (
        await db.query(
          "select count(*)::int n from commission_ledger where entry_type='accrual'",
        )
      ).rows,
    ).toEqual([{ n: 1 }]);
    await db.exec(
      "update commission_ledger set eligible_at=now()-interval '1 day'",
    );
    await ref("mature");
    const exchange = () =>
      rpcLocal<{ credits?: number }>(db, "app_exchange_v23", {
        p_user: amb,
        p_payload: {
          key: randomUUID(),
          market: "NG",
          price: single.priceVersionId,
          currency: "NGN",
        },
      });
    const spends = await Promise.all(Array.from({ length: 10 }, exchange));
    expect(spends.filter((x) => x.credits === 1)).toHaveLength(1);
    const balances =
      "select owner_key,sum(credits)::int credits from purchases where status='paid' and product_code not like 'plan-%' group by owner_key order by owner_key";
    const before = (await db.query(balances)).rows;
    expect(before).toContainEqual({ owner_key: owner, credits: 15 });
    expect(before).toContainEqual({ owner_key: "user:" + amb, credits: 1 });
    const backup = await db.dumpDataDir();
    const restored = new PGlite({ loadDataDir: backup });
    try {
      expect((await restored.query(balances)).rows).toEqual(before);
      expect(
        (await restored.query("select count(*)::int n from dearly_migrations"))
          .rows,
      ).toEqual(
        (await db.query("select count(*)::int n from dearly_migrations")).rows,
      );
      expect(
        (
          await restored.query(
            "select sum(commission_minor)::int amount from commission_ledger",
          )
        ).rows,
      ).toEqual([{ amount: 0 }]);
    } finally {
      await restored.close();
    }
  } finally {
    await db.close();
  }
}, 90000);
