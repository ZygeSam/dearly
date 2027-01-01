import { paidMember } from "./ambassador-fixture";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { randomBytes, randomUUID } from "node:crypto";
import { createLocalDb, rpcLocal } from "@/shared/infrastructure/database";
import type { ReferralSummary } from "@/modules/referrals/public";

let db: Awaited<ReturnType<typeof createLocalDb>>;
const adminId = randomUUID();
const recruiterId = randomUUID();
const ambId = randomUUID();
const buyerIds = Array.from({ length: 6 }, () => randomUUID());

const refRpc = <T = Record<string, unknown>>(
  action: string,
  payload: Record<string, unknown> = {},
) =>
  rpcLocal<T>(db, "app_referrals_v19", {
    p_action: action,
    p_payload: {
      accepted: true,
      registrationStart: Date.now() - 60000,
      ...payload,
    },
  });

async function seedPaidPurchase(
  userId: string,
  amountMinor: number,
  currency = "NGN",
  paidAtOffset = "0 days",
) {
  const id = randomUUID();
  const ref = "dearly-" + randomBytes(24).toString("hex");
  const idem = randomUUID();
  await db.query(
    `insert into public.purchases(
      id, owner_key, product_code, template_key, amount_minor, currency,
      paystack_reference, idempotency_key, credits, duration_days, status
    ) values ($1, $2, 'plan-basic-month', 'wax-seal', $3, $4, $5, $6, 1, 30, 'pending')`,
    [id, "user:" + userId, amountMinor, currency, ref, idem],
  );
  await db.query(
    `update public.purchases set status='paid', paid_at = now() - $2::interval, updated_at=now() where id=$1`,
    [id, paidAtOffset],
  );
  return id;
}

beforeAll(async () => {
  db = await createLocalDb();
  const allUsers = [adminId, recruiterId, ambId, ...buyerIds];
  for (const [i, id] of allUsers.entries()) {
    await db.query(
      "insert into auth.users(id,email,email_confirmed_at) values($1,$2,now())",
      [id, `ref-${i}@example.invalid`],
    );
  }
  await db.query(
    "insert into public.admin_roles(user_id,role) values($1,'super_admin')",
    [adminId],
  );
  await db.query(
    `insert into public.products(code, template_key, credits, amount_minor, currency, active)
     values('wax-seal-pack', 'wax-seal', 1, 75000, 'NGN', true)
     on conflict(code) do nothing`,
  );
});

afterAll(async () => {
  await db?.close();
});

describe("referrals & ambassador lifecycle (019)", () => {
  it("enrolls ambassadors, respects recruiter code, and blocks self/reciprocal attribution", async () => {
    for (const id of [recruiterId, ambId, buyerIds[0]])
      await paidMember(db, id);
    const rec = await refRpc<{ code: string; existing: boolean }>("enroll", {
      userId: recruiterId,
      code: "recruiter-one",
    });
    expect(rec.code).toBe("recruiter-one");
    expect(rec.existing).toBe(false);

    const amb = await refRpc<{ code: string }>("enroll", {
      userId: ambId,
      code: "amb-alpha",
      recruiterCode: "recruiter-one",
    });
    expect(amb.code).toBe("amb-alpha");

    // Duplicate code rejected.
    const dup = await refRpc("enroll", {
      userId: buyerIds[0],
      code: "amb-alpha",
    });
    expect(dup.error).toBe("referral_code_taken");

    // Self-referral blocked.
    const self = await refRpc("attribute", {
      referredUserId: ambId,
      code: "amb-alpha",
      channel: "link",
    });
    expect(self.error).toBe("fraud_blocked");

    // Clean attribution succeeds for buyerIds[0..4].
    for (let i = 0; i < 5; i++) {
      const res = await refRpc("attribute", {
        referredUserId: buyerIds[i],
        code: "amb-alpha",
        channel: i === 0 ? "link" : "code",
      });
      expect(res.attributed).toBe(true);
    }

    // Re-attribution blocked.
    const again = await refRpc("attribute", {
      referredUserId: buyerIds[0],
      code: "recruiter-one",
      channel: "code",
    });
    expect(again.error).toBe("already_attributed");

    // Reciprocal ring (buyerIds[0] enrolls then tries to refer ambId) blocked.
    await refRpc("enroll", { userId: buyerIds[0], code: "buyer-zero" });
    const ring = await refRpc("attribute", {
      referredUserId: ambId,
      code: "buyer-zero",
      channel: "code",
    });
    expect(ring.error).toBe("fraud_blocked");
  });

  it("caps recruited ambassadors at 10 per recruiter", async () => {
    const ids: string[] = [];
    for (let i = 0; i < 11; i++) {
      const id = randomUUID();
      ids.push(id);
      await db.query(
        "insert into auth.users(id,email,email_confirmed_at) values($1,$2,now())",
        [id, `cap-${i}@example.invalid`],
      );
      await paidMember(db, id);
      await refRpc("enroll", {
        userId: id,
        code: `cap-amb-${i.toString().padStart(2, "0")}`,
        recruiterCode: "recruiter-one",
      });
    }
    const count = await db.query<{ n: string }>(
      "select count(*)::text as n from public.ambassadors where recruited_by=$1",
      [recruiterId],
    );
    // ambId + 9 more = 10 max!
    expect(Number(count.rows[0].n)).toBe(10);
  });

  it("accrues 10% direct commission on paid purchase, ignores override when 0, and reverses on refund", async () => {
    const p1 = await seedPaidPurchase(buyerIds[0], 1000000, "NGN"); // ₦10,000 -> ₦1,000
    const s1 = await refRpc<Extract<ReferralSummary, { enrolled: true }>>(
      "summary",
      { userId: ambId },
    );
    expect(s1.balances[0].pending_minor).toBe(100000);
    expect(s1.balances[0].available_minor).toBe(0);
    // Zero PII leaked in summary DTO.
    expect(JSON.stringify(s1)).not.toContain("ref-");

    // Override is 0 bps by default -> recruiter has no commissions.
    const r1 = await refRpc<Extract<ReferralSummary, { enrolled: true }>>(
      "summary",
      { userId: recruiterId },
    );
    expect(r1.balances).toEqual([]);

    // Refund reverses commission cleanly.
    await db.query(
      "update public.purchases set status='refunded', updated_at=now() where id=$1",
      [p1],
    );
    const s2 = await refRpc<Extract<ReferralSummary, { enrolled: true }>>(
      "summary",
      { userId: ambId },
    );
    expect(s2.balances[0].pending_minor).toBe(0);
    expect(s2.balances[0].reversed_minor).toBe(100000);
  });

  it("supports optional 50 bps override, 14-day maturity hold, milestones (promo points) and payouts", async () => {
    // Super admin enables 0.5% (50 bps) override.
    const ov = await refRpc("admin_set_override", {
      admin: adminId,
      overrideBps: 50,
    });
    expect(ov.overrideBps).toBe(50);

    // 5 buyers pay ₦12,000 each -> direct ₦1,200 each (₦6,000 total), override ₦60 each (₦300 total).
    // Backdate paid_at/eligible_at past 14-day hold.
    for (let i = 0; i < 5; i++) {
      await seedPaidPurchase(buyerIds[i], 1200000, "NGN");
    }
    await db.query(
      "update public.commission_ledger set eligible_at = now() - interval '1 minute' where entry_type='accrual' and status='pending'",
    );

    const matured = await refRpc<{
      matured: number;
      milestonesUnlocked: number;
    }>("mature");
    expect(matured.matured).toBe(10); // 5 direct + 5 override
    expect(matured.milestonesUnlocked).toBe(2); // threshold 1 & threshold 5

    // Verify 2 promotional points were awarded into point_awards for reaching 5 buyers!
    const award = await db.query<{ points: number }>(
      "select points from public.point_awards where owner_key=$1",
      ["user:" + ambId],
    );
    expect(award.rows).toEqual([{ points: 2 }]);

    // Verify recruiter received 5 x ₦60 = ₦300 available override!
    const recSummary = await refRpc<
      Extract<ReferralSummary, { enrolled: true }>
    >("summary", { userId: recruiterId });
    expect(recSummary.balances[0].available_minor).toBe(30000);

    // Ambassador requests payout of ₦5,000 (min threshold).
    const payout = await refRpc<{ id: string }>("request_payout", {
      userId: ambId,
      currency: "NGN",
      amountMinor: 500000,
    });
    expect(payout.id).toBeTruthy();

    // Concurrent over-request fails (only ₦1,000 left).
    const over = await refRpc("request_payout", {
      userId: ambId,
      currency: "NGN",
      amountMinor: 500000,
    });
    expect(over.error).toBe("insufficient_commission_balance");

    // Admin marks payout paid -> balance drops accurately to ₦1,000 available, ₦5,000 paid!
    expect(
      await refRpc("process_payout", {
        admin: adminId,
        id: payout.id,
        status: "paid",
        reference: "bank-ref-001",
      }),
    ).toMatchObject({ error: "invalid_state" });
    expect(
      await refRpc("process_payout", {
        admin: adminId,
        id: payout.id,
        status: "approved",
      }),
    ).toMatchObject({ status: "approved" });
    const paid = await refRpc("process_payout", {
      admin: adminId,
      id: payout.id,
      status: "paid",
      reference: "bank-ref-001",
    });
    expect(paid.status).toBe("paid");

    const finalSum = await refRpc<Extract<ReferralSummary, { enrolled: true }>>(
      "summary",
      { userId: ambId },
    );
    expect(finalSum.balances[0].available_minor).toBe(100000);
    expect(finalSum.balances[0].paid_minor).toBe(500000);
  });

  it("ignores purchases made after the 90-day attribution window", async () => {
    await refRpc("attribute", {
      referredUserId: buyerIds[5],
      code: "amb-alpha",
      channel: "link",
    });
    await db.query(
      "update public.referral_attributions set expires_at = now() - interval '1 day' where referred_user_id=$1",
      [buyerIds[5]],
    );
    const p = await seedPaidPurchase(buyerIds[5], 500000, "NGN");
    const rows = await db.query(
      "select * from public.commission_ledger where purchase_id=$1",
      [p],
    );
    expect(rows.rows.length).toBe(0);
  });

  it("enforces admin RBAC and denies anon/authenticated access", async () => {
    const denied = await refRpc("admin_list", { admin: buyerIds[0] });
    expect(denied.error).toBe("admin_required");

    await expect(
      db.exec(
        "set role anon; select public.app_referrals_v19('lookup_code','{}')",
      ),
    ).rejects.toThrow();
    await db.exec("reset role");
    await expect(
      db.exec("set role authenticated; select * from public.commission_ledger"),
    ).rejects.toThrow();
    await db.exec("reset role");
  });
});
