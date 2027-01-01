import { it, expect } from "vitest";
import { randomUUID } from "node:crypto";
import { createLocalDb, rpcLocal } from "@/shared/infrastructure/database";
import { paidMember } from "./ambassador-fixture";
it("enforces enrolment, new buyers, plan rates, expiry, renewal, reservations and the 90-day sweep", async () => {
  const db = await createLocalDb();
  try {
    const u = randomUUID(),
      owner = "user:" + u;
    const call = (p_action: string, p_payload: object = {}) =>
      rpcLocal<Record<string, unknown>>(db, "app_referrals_v19", {
        p_action,
        p_payload,
      });
    const user = async (id: string) =>
      db.query(
        "insert into auth.users(id,email_confirmed_at) values($1,now())",
        [id],
      );
    await user(u);
    const summary = () => call("summary", { userId: u });
    const enroll = { userId: u, code: "new-member", accepted: true };
    expect(await call("enroll", enroll)).toMatchObject({ error: "forbidden" });
    await paidMember(db, u);
    expect(await call("enroll", { ...enroll, accepted: false })).toMatchObject({
      error: "forbidden",
    });
    expect(await call("enroll", enroll)).toMatchObject({ code: "new-member" });
    const age = async (days: number) =>
      db.query(
        "update purchases set paid_at=now()-make_interval(days=>$2)-interval '1 month' where owner_key=$1 and product_code='plan-basic-month'",
        [owner, days],
      );
    const invite = async () => {
      const id = randomUUID();
      await user(id);
      const a = { referredUserId: id, code: enroll.code };
      expect(
        await call("attribute", {
          ...a,
          registrationStart: Date.now() + 10000,
        }),
      ).toMatchObject({ error: "forbidden" });
      expect(
        await call("attribute", {
          ...a,
          registrationStart: Date.now() - 30000,
        }),
      ).toMatchObject({ attributed: true });
      return id;
    };
    const sale = async (id: string, code: string) => {
      const ref = randomUUID();
      await db.query(
        "insert into purchases(owner_key,product_code,template_key,amount_minor,currency,paystack_reference,idempotency_key,credits,duration_days,status) select $1,code,'wax-seal',ngn,'NGN',$2,gen_random_uuid(),1,30,'pending' from membership_offers where code=$3",
        ["user:" + id, ref, "plan-" + code],
      );
      await db.query(
        "update purchases set status='paid',paid_at=now() where paystack_reference=$1",
        [ref],
      );
      return (
        await db.query(
          "select rate_bps,commission_minor::int amount from commission_ledger c join purchases p on p.id=c.purchase_id where p.paystack_reference=$1 and c.level=1",
          [ref],
        )
      ).rows;
    };
    const a = await invite();
    expect(await sale(a, "standard-year")).toEqual([
      { rate_bps: 1000, amount: 168000 },
    ]);
    expect(await sale(a, "standard-month")).toEqual([]);
    expect(await sale(await invite(), "standard-quarter")).toEqual([
      { rate_bps: 1000, amount: 189000 },
    ]);
    const b = await invite();
    for (let i = 0; i < 3; i++)
      expect(await sale(b, "basic-month")).toHaveLength(1);
    expect(await sale(b, "basic-month")).toEqual([]);
    await sale(await invite(), "standard-month");
    expect(await sale(await invite(), "premium-quarter")).toEqual([
      { rate_bps: 1100, amount: 386100 },
    ]);
    expect(await sale(await invite(), "basic-year")).toEqual([
      { rate_bps: 1000, amount: 36000 },
    ]);
    expect(
      (
        await db.query(
          "select ambassador_rate_v42(n) rate from unnest(array[0,4,5,14,15,29,30,59,60,99,100,249,250]) n",
        )
      ).rows.map((v) => (v as { rate: number }).rate),
    ).toEqual([
      1000, 1000, 1100, 1100, 1200, 1200, 1300, 1300, 1500, 1500, 1700, 1700,
      2000,
    ]);
    await db.exec(
      "insert into products(code,template_key,credits,amount_minor,currency,active) values('bonus-50','wax-seal',50,300000,'NGN',true);insert into price_books(market,currency,active) values('NG','NGN',true);insert into price_versions(price_book_id,product_code,amount_minor,duration_days,enabled,effective_from) select b.id,p.code,p.amount_minor,30,true,now() from products p cross join price_books b where b.market='NG' and p.code in ('bonus-50','plan-standard-month');update commission_ledger set eligible_at=now()-interval '1 day';",
    );
    await call("mature");
    const pay = { userId: u, currency: "NGN", amountMinor: 500000 };
    expect(
      await call("request_payout", { ...pay, amountMinor: 499999 }),
    ).toMatchObject({ error: "invalid_input" });
    expect(await call("request_payout", pay)).toMatchObject({
      status: "requested",
    });
    await age(13);
    expect(await summary()).toMatchObject({ subscriptionState: "grace" });
    expect(await call("request_payout", pay)).toMatchObject({
      error: "forbidden",
    });
    const c = await invite();
    expect(await sale(c, "standard-month")).toHaveLength(1);
    await age(15);
    expect(await summary()).toMatchObject({ subscriptionState: "paused" });
    expect(await sale(c, "standard-month")).toEqual([]);
    const spend = async (code: string, key = randomUUID()) =>
      rpcLocal(db, "app_exchange_v23", {
        p_user: u,
        p_payload: {
          currency: "NGN",
          key,
          market: "NG",
          price: (
            await db.query<{ id: string }>(
              "select v.id from price_versions v join price_books b on b.id=v.price_book_id where v.product_code=$1 and b.market='NG' and b.currency='NGN' and v.enabled",
              [code],
            )
          ).rows[0].id,
        },
      });
    const key = randomUUID();
    const bonus = await spend("bonus-50", key);
    expect(bonus).toMatchObject({ credits: 60 });
    expect(await spend("bonus-50", key)).toEqual(bonus);
    expect(await spend("bonus-50")).toMatchObject({
      error: "insufficient_commission_balance",
    });
    await db.query(
      "insert into commission_ledger(event_key,ambassador_user_id,commission_minor,currency,entry_type,status) values('extra',$1,1000000,'NGN','adjustment','available')",
      [u],
    );
    expect(await spend("plan-standard-month")).toMatchObject({ credits: 1 });
    expect(await summary()).toMatchObject({ subscriptionState: "active" });
    expect(
      await rpcLocal(db, "app_access_v28", { p_owner: owner }),
    ).toMatchObject({ plan: "Standard", letters: 15 });
    await db.query(
      "update purchases set paid_at=now()-interval '1 month 91 days' where owner_key=$1 and product_code like 'plan-%'",
      [owner],
    );
    await call("mature");
    await call("mature");
    expect(await summary()).toMatchObject({
      subscriptionState: "inactive",
      balances: [{ available_minor: 0 }],
    });
    expect(
      (
        await db.query(
          "select count(*)::int n from commission_ledger where event_key like 'expiry:%'",
        )
      ).rows,
    ).toEqual([{ n: 1 }]);
  } finally {
    await db.close();
  }
}, 60000);
