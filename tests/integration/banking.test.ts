import { it, expect } from "vitest";
import { randomUUID } from "node:crypto";
import { createLocalDb, rpcLocal } from "@/shared/infrastructure/database";
import { paidMember } from "./ambassador-fixture";
it("pins the bank at reservation, permits one dispatch and handles duplicate, failed and reversed settlements", async () => {
  const db = await createLocalDb();
  try {
    const userId = randomUUID(),
      admin = randomUUID();
    const money = (p_action: string, p_payload: object = {}) =>
      rpcLocal<Record<string, unknown>>(db, "app_money_v43", {
        p_action,
        p_payload,
      });
    await db.query(
      "insert into auth.users(id,email_confirmed_at) values ($1,now()),($2,now())",
      [userId, admin],
    );
    await db.query(
      "insert into admin_roles(user_id,role) values ($1,'super_admin')",
      [admin],
    );
    await paidMember(db, userId);
    await db.query(
      "insert into ambassadors(user_id,code,accepted_terms_at) values($1,'demo-42',now())",
      [userId],
    );
    await db.query(
      "insert into commission_ledger(event_key,ambassador_user_id,commission_minor,currency,entry_type,status) values('deposit',$1,500000,'NGN','adjustment','available')",
      [userId],
    );
    const bank = {
      userId,
      recipient: "RCP_example",
      bank: "Sample bank",
      last4: "0001",
      holder: "Sandbox User",
      mode: "test",
    };
    const reserve = {
      userId,
      mode: "test",
      amountMinor: 500000,
      currency: "NGN",
    };
    expect(await money("reserve", reserve)).toHaveProperty("error");
    await money("save", bank);
    const account = await money("account", { userId });
    expect(account).not.toHaveProperty("recipient");
    const req = { ...reserve, changedAt: account.changedAt };
    const { id } = await money("reserve", req);
    expect(id).toBeTruthy();
    expect(await money("remove", { userId })).toHaveProperty("error");
    expect(
      await money("send", { admin: userId, id, mode: "test" }),
    ).toHaveProperty("error");
    const t = await money("send", { admin, id, mode: "test" });
    expect(t).toMatchObject({ amount: 500000, recipient: bank.recipient });
    expect(await money("send", { admin, id, mode: "test" })).toHaveProperty(
      "error",
    );
    expect(await money("reject", { admin, id })).toHaveProperty("error");
    const event = {
      mode: "test",
      reference: t.reference,
      state: "success",
      recipient: t.recipient,
      amount: t.amount,
      currency: "NGN",
    };
    expect(await money("settle", { ...event, amount: 5 })).toHaveProperty(
      "error",
    );
    expect(
      await money("settle", { ...event, recipient: "RCP_other" }),
    ).toHaveProperty("error");
    expect(await money("settle", event)).toEqual({ state: "success" });
    expect(await money("settle", event)).toEqual({ state: "success" });
    expect(await money("reserve", req)).toHaveProperty("error");
    expect(await money("settle", { ...event, state: "reversed" })).toEqual({
      state: "reversed",
    });
    expect(await money("settle", event)).toEqual({ state: "reversed" });
    const again = await money("reserve", req);
    const second = await money("send", { admin, id: again.id, mode: "test" });
    expect(
      await money("settle", {
        ...event,
        reference: second.reference,
        state: "failed",
      }),
    ).toEqual({ state: "failed" });
    expect(await money("remove", { userId })).toEqual({ ok: true });
    const detail = await money("admin", { admin });
    expect(detail.payouts).toHaveLength(2);
    expect(JSON.stringify(detail)).not.toContain(bank.recipient);
    const reference = "dearly-bachs-" + "a".repeat(48);
    await db.query(
      "insert into purchases(owner_key,product_code,template_key,amount_minor,currency,paystack_reference,idempotency_key,credits,duration_days,status) values($1,'plan-basic-month','wax-seal',150000,'NGN',$2,gen_random_uuid(),1,30,'pending')",
      ["user:" + userId, reference],
    );
    const session = { provider: "bachs", session: "chk_one" };
    expect(await money("bind", { ...session, reference })).toEqual({
      ok: true,
    });
    const proof = {
      ...session,
      amount: 150000,
      currency: "NGN",
      transactionId: "ch_1",
    };
    expect(await money("proof", { ...proof, currency: "USD" })).toHaveProperty(
      "error",
    );
    expect(await money("proof", proof)).toMatchObject({
      reference,
      letterId: "wallet",
      status: "success",
    });
    expect(
      await money("proof", { ...proof, transactionId: "ch_2" }),
    ).toHaveProperty("error");
    expect(
      await money("session", { provider: "stripe", reference }),
    ).toHaveProperty("error");
    await expect(
      db.exec("set role authenticated;select * from payout_accounts"),
    ).rejects.toThrow();
  } finally {
    await db.close();
  }
}, 60000);
