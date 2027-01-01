import { paidMember } from "./ambassador-fixture";
import { it, expect } from "vitest";
import { randomUUID } from "node:crypto";
import { createLocalDb, rpcLocal } from "@/shared/infrastructure/database";
it("exchanges cleared earnings once, respects payouts and separates revenue", async () => {
  const db = await createLocalDb();
  try {
    const uid = randomUUID(),
      admin = randomUUID(),
      price = randomUUID(),
      key = randomUUID();
    await db.query(
      "insert into auth.users(id,email,email_confirmed_at) values($1,'a@example.invalid',now()),($2,'b@example.invalid',now())",
      [uid, admin],
    );
    await db.query(
      "insert into admin_roles(user_id,role) values($1,'super_admin')",
      [admin],
    );
    await db.exec(
      "insert into products(code,template_key,credits,amount_minor,currency,active) values('amb-pack','wax-seal',2,75000,'NGN',true);insert into price_books(market,currency,active) values('NG','NGN',true)",
    );
    await db.query(
      "insert into price_versions(id,price_book_id,product_code,amount_minor,duration_days,enabled,effective_from) select $1,id,'amb-pack',75000,30,true,now() from price_books where market='NG'",
      [price],
    );
    const buy = (k = key) =>
      rpcLocal(db, "app_exchange_v23", {
        p_user: uid,
        p_payload: { currency: "NGN", market: "NG", price, key: k },
      });
    const report = (payload = {}, p_admin = admin) =>
      rpcLocal(db, "app_finance_v23", {
        p_admin,
        p_payload: { currency: "NGN", ...payload },
      });
    expect(await report({}, uid)).toMatchObject({ error: "admin_required" });
    expect(await buy()).toMatchObject({ error: "forbidden" });
    await db.query(
      "insert into ambassadors(user_id,code) values($1,'amb-test')",
      [uid],
    );
    await db.query(
      "insert into commission_ledger(event_key,ambassador_user_id,commission_minor,currency,entry_type,status) values('test',$1,600000,'NGN','accrual','pending')",
      [uid],
    );
    expect(await buy()).toMatchObject({
      error: "insufficient_commission_balance",
    });
    await paidMember(db, uid);
    await db.exec("update commission_ledger set status='available'");
    expect(
      await rpcLocal(db, "app_referrals_v19", {
        p_action: "request_payout",
        p_payload: { userId: uid, amountMinor: 500000, currency: "NGN" },
      }),
    ).toMatchObject({ status: "requested" });
    const first = await buy();
    expect(first).toMatchObject({ credits: 2 });
    expect(await buy()).toEqual(first);
    expect(await buy(randomUUID())).toMatchObject({
      error: "insufficient_commission_balance",
    });
    expect(
      await rpcLocal(db, "app_referrals_v19", {
        p_action: "summary",
        p_payload: { userId: uid },
      }),
    ).toMatchObject({ balances: [{ available_minor: 25000 }] });
    await db.query(
      "insert into purchases(owner_key,product_code,template_key,amount_minor,currency,paystack_reference,idempotency_key,credits,duration_days,status,paid_at) values($1,'amb-pack','wax-seal',75000,'NGN','dearly-test',gen_random_uuid(),2,30,'paid',now())",
      ["user:" + uid],
    );
    await db.exec(
      "delete from purchases where product_code='plan-basic-month'",
    );
    const expense = {
      id: randomUUID(),
      date: "2026-01-01",
      kind: "opex",
      description: "Hosting",
      amount: 2000,
    };
    await report(expense);
    await report(expense);
    expect(
      await report({ ...expense, id: randomUUID(), kind: "capex" }),
    ).toMatchObject({
      orders: 1,
      sales: 75000,
      exchanges: 75000,
      unused: 150000,
      revenue: 0,
      opex: 2000,
      capex: 2000,
      profit: -602000,
    });
    await db.query(
      "with draft as (insert into letters(creator_user_id,occasion,template_key,sender_name,recipient_name,message_text) values($1,'gratitude','wax-seal','A','B','Thanks') returning id) insert into credit_spend(letter_id,purchase_id) select draft.id,p.id from draft,purchases p where p.funding_source='earnings'",
      [uid],
    );
    expect(await report()).toMatchObject({
      revenue: 37500,
      unused: 112500,
      sales: 75000,
      gross: 37500,
      profit: -564500,
    });
    expect(await report({ currency: "USD" })).toMatchObject({
      sales: 0,
      opex: 0,
      revenue: 0,
    });
    for (const system of ["commerce", "referrals", "gamification", "addons"]) {
      const view = await rpcLocal(db, "app_admin_systems_v22", {
        p_admin: admin,
        p_payload: { system },
      });
      expect(view).toMatchObject({ system });
      if (system === "commerce")
        expect(view).toMatchObject({ metrics: { paidOrders: 1 } });
    }
  } finally {
    await db.close();
  }
}, 30000);
