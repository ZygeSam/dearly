import { expect, it } from "vitest";
import { randomBytes, randomUUID } from "node:crypto";
import { createLocalDb, rpcLocal } from "@/shared/infrastructure/database";
import { sampleLetter } from "@/lib/contracts";
it("preserves legacy credits, spends exactly ten across packs, enforces consent and renews yearly quotas monthly", async () => {
  const db = await createLocalDb();
  try {
    const uid = randomUUID(),
      owner = "user:" + uid;
    await db.query(
      "insert into auth.users(id,email_confirmed_at) values($1,now())",
      [uid],
    );
    const rpc = (
      name: string,
      args: Record<string, string | number | boolean | object | null>,
    ) => rpcLocal(db, name, args);
    const draft = async (template = "wax-seal") =>
      (
        (await rpc("app_letter_v5", {
          p_action: "create",
          p_owner: owner,
          p_id: null,
          p_payload: { ...sampleLetter, template },
        })) as { id: string }
      ).id;
    const publish = (id: string, consent = true) =>
      rpc("app_publish_v28", {
        p_owner: owner,
        p_id: id,
        p_hash: randomBytes(32).toString("hex"),
        p_free_duration_seconds: 259200,
        p_trial_limit: 0,
        p_trial_owner: null,
        p_paid_only: false,
        p_allow_debit: consent,
      });
    const guest = randomBytes(32).toString("hex");
    for (let i = 0; i < 3; i++) {
      const { id } = (await rpc("app_letter_v5", {
        p_owner: guest,
        p_action: "create",
        p_id: null,
        p_payload: { ...sampleLetter, template: "wax-seal" },
      })) as { id: string };
      expect(
        await rpc("app_reveals_v25", {
          p_action: "set_letter_reveal",
          p_payload: {
            owner: guest,
            letterId: id,
            revealKey: "cover-only",
            revealConfig: { greeting: "A surprise" },
          },
        }),
      ).toMatchObject({ ok: true });
      const result = (await rpc("app_publish_v28", {
        p_owner: guest,
        p_id: id,
        p_hash: randomBytes(32).toString("hex"),
        p_free_duration_seconds: 604800,
        p_trial_limit: 3,
        p_trial_owner: null,
        p_paid_only: false,
        p_allow_debit: false,
      })) as { expiresAt: string };
      if (i === 2)
        expect(result).toMatchObject({ error: "trial_limit_reached" });
      else
        expect(
          Math.abs(Date.parse(result.expiresAt) - Date.now() - 259200000),
        ).toBeLessThan(30000);
    }
    await db.query("insert into admin_roles values($1,'super_admin')", [uid]);
    const admin = (op: string, data = {}) =>
      rpc("app_management_v27", {
        p_admin: uid,
        p_payload: {
          op,
          currency: "NGN",
          from: "2026-12-01",
          to: "2026-12-31",
          ...data,
        },
      });
    const controls = (await admin("experience", {
      key: "palace-gates",
      tier: "classic",
      cost: 10,
    })) as { experiences: object[] };
    expect(controls.experiences).toContainEqual(
      expect.objectContaining({
        key: "palace-gates",
        tier: "classic",
        credit_cost: 10,
      }),
    );
    const addonResult = (await admin("addon", {
      code: "custom-cover",
      cost: 4,
    })) as { addons: object[] };
    expect(addonResult.addons).toContainEqual(
      expect.objectContaining({ code: "custom-cover", credit_cost: 4 }),
    );
    const balance = () => rpc("app_wallet_v10", { p_owner: owner });
    const access = () => rpc("app_access_v28", { p_owner: owner });
    await db.exec(
      "insert into products(code,template_key,credits,amount_minor,currency,active)values('legacy','wax-seal',6,75000,'NGN',true)",
    );
    const buy = (code: string, units: number) =>
      db.query(
        "insert into purchases(owner_key,product_code,template_key,credits,duration_days,amount_minor,currency,status,paid_at,paystack_reference,idempotency_key)values($1,$2,'wax-seal',$3,30,75000,'NGN','paid',now(),gen_random_uuid()::text,gen_random_uuid())",
        [owner, code, units],
      );
    expect(await access()).toMatchObject({ purchased: false });
    await buy("legacy", 6);
    const id = await draft();
    expect(await publish(id)).toMatchObject({ error: "trial_limit_reached" });
    await buy("legacy", 6);
    expect(await publish(id, false)).toMatchObject({
      error: "trial_limit_reached",
    });
    expect(await balance()).toMatchObject({ points: 12 });
    expect(await publish(id)).toMatchObject({ expiresAt: null });
    expect(await publish(id)).toMatchObject({ error: "already_published" });
    expect(await balance()).toMatchObject({ points: 2 });
    const price = randomUUID(),
      reference = "dearly-" + randomBytes(24).toString("hex");
    await db.exec(
      "insert into price_books(market,currency,active) values('NG','NGN',true)",
    );
    await db.query(
      "insert into price_versions(id,price_book_id,product_code,amount_minor,duration_days,enabled,effective_from) select $1,b.id,o.code,o.ngn,365,true,now() from price_books b cross join membership_offers o where b.market='NG' and o.code='plan-standard-year'",
      [price],
    );
    const pay = (p_action: string, p_payload: object) =>
      rpc("app_payment_v10", { p_owner: owner, p_action, p_payload });
    const order = (await pay("initialize", {
      reference,
      letterId: "wallet",
      market: "NG",
      currency: "NGN",
      product: "plan-standard-year",
      priceVersionId: price,
      idempotencyKey: randomUUID(),
    })) as { id: string };
    expect(order).toMatchObject({ amount_minor: 6000000 });
    expect(await access()).toMatchObject({ plan: "" });
    const proof = {
      reference,
      orderId: order.id,
      letterId: "wallet",
      amount: 6000000,
      currency: "NGN",
      transactionId: "12345678",
      status: "success",
    };
    expect(await pay("fulfill", { ...proof, amount: 1 })).toMatchObject({
      error: "verification_mismatch",
    });
    expect(await pay("fulfill", proof)).toMatchObject({ status: "paid" });
    expect(await pay("fulfill", proof)).toMatchObject({ status: "paid" });
    expect(await access()).toMatchObject({
      letters: 15,
      extras: 3,
      plan: "Standard",
    });
    expect(await balance()).toMatchObject({ points: 2 });
    const premium = await draft("frosted-window");
    expect(await publish(premium, false)).toMatchObject({ expiresAt: null });
    const attach = (code: string) =>
      rpc("app_addons_v20", {
        p_action: "attach_with_points",
        p_payload: { owner, code, letterId: premium },
      });
    expect(await attach("voice-note")).toMatchObject({
      error: "product_unavailable",
    });
    expect(await attach("custom-cover")).toMatchObject({ creditsSpent: 0 });
    expect(await access()).toMatchObject({ letters: 14, extras: 2 });
    await db.exec(
      "update purchases set paid_at=now()-interval '40 days' where product_code='plan-standard-year'",
    );
    expect(await access()).toMatchObject({ letters: 15, extras: 3 });
    await db.exec(
      "update purchases set status='refunded' where product_code='plan-standard-year'",
    );
    expect(await access()).toMatchObject({ letters: 0, extras: 0 });
  } finally {
    await db.close();
  }
});
