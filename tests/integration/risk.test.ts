import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { createLocalDb, rpcLocal } from "@/shared/infrastructure/database";
import type { RiskEvaluation, RiskSummary } from "@/modules/safety/public";

let db: Awaited<ReturnType<typeof createLocalDb>>;
const adminId = randomUUID();
const ordinaryUserId = randomUUID();

const evalRisk = (payload: Record<string, unknown>) =>
  rpcLocal<RiskEvaluation>(db, "app_risk_v18", {
    p_action: "evaluate",
    p_payload: payload,
  });

beforeAll(async () => {
  db = await createLocalDb();
  await db.query(
    "insert into auth.users(id,email,email_confirmed_at) values($1,'admin@example.invalid',now()),($2,'user@example.invalid',now())",
    [adminId, ordinaryUserId],
  );
  await db.query(
    "insert into public.admin_roles(user_id,role) values($1,'super_admin')",
    [adminId],
  );
});

afterAll(async () => {
  await db?.close();
});

describe("fraud, anomaly detection and device-farming engine (018)", () => {
  it("escalates device farming from allow -> challenge -> block", async () => {
    const deviceHash = "dev-" + randomUUID().replaceAll("-", "");
    const results: RiskEvaluation[] = [];
    for (let i = 1; i <= 6; i++) {
      results.push(
        await evalRisk({
          eventType: "guest_create",
          actorKey: `guest-df-${i}`,
          deviceHash,
        }),
      );
    }
    expect(results[0].decision).toBe("allow");
    expect(results[2].decision).toBe("allow");
    expect(results[3].decision).toBe("challenge");
    expect(results[3].rules).toContain("device_multi_account");
    expect(results[5].decision).toBe("block");
    expect(results[5].rules).toContain("device_farm_block");
  });

  it("supports monitor-only mode when enforce=false", async () => {
    const deviceHash = "dev-mon-" + randomUUID().replaceAll("-", "");
    let last: RiskEvaluation | null = null;
    for (let i = 1; i <= 6; i++) {
      last = await evalRisk({
        eventType: "guest_create",
        actorKey: `guest-mon-${i}`,
        deviceHash,
        enforce: false,
      });
    }
    expect(last?.decision).toBe("allow");
    expect(last?.rawDecision).toBe("block");
    expect(last?.rules).toContain("device_farm_block");
  });

  it("detects cookie-wipe / incognito bursts using subnet+UA hashes", async () => {
    const subnetHash = "sub-" + randomUUID().replaceAll("-", "");
    const uaHash = "ua-" + randomUUID().replaceAll("-", "");
    let fifth: RiskEvaluation | null = null;
    let tenth: RiskEvaluation | null = null;
    for (let i = 1; i <= 10; i++) {
      const res = await evalRisk({
        eventType: "guest_create",
        actorKey: `guest-cw-${i}`,
        subnetHash,
        uaHash,
      });
      if (i === 5) fifth = res;
      if (i === 10) tenth = res;
    }
    expect(fifth?.decision).toBe("flag");
    expect(fifth?.rules).toContain("subnet_ua_burst");
    expect(tenth?.decision).toBe("block");
    expect(tenth?.rules).toContain("cookie_wipe_farm");
  });

  it("detects guest identity churn within 10 minutes on one IP", async () => {
    const ipHash = "ip-churn-" + randomUUID().replaceAll("-", "");
    let fourth: RiskEvaluation | null = null;
    let eighth: RiskEvaluation | null = null;
    for (let i = 1; i <= 8; i++) {
      const res = await evalRisk({
        eventType: "guest_create",
        actorKey: `guest-ch-${i}`,
        ipHash,
      });
      if (i === 4) fourth = res;
      if (i === 8) eighth = res;
    }
    expect(fourth?.decision).toBe("challenge");
    expect(eighth?.decision).toBe("block");
    expect(eighth?.rules).toContain("guest_churn_block");
  });

  it("blocks repeated free-trial exhaustions from the same device", async () => {
    const deviceHash = "dev-tr-" + randomUUID().replaceAll("-", "");
    for (let i = 1; i <= 2; i++) {
      const r = await evalRisk({
        eventType: "trial_exhausted",
        actorKey: `guest-tr-${i}`,
        deviceHash,
      });
      expect(r.decision).toBe("allow");
    }
    const third = await evalRisk({
      eventType: "trial_exhausted",
      actorKey: "guest-tr-3",
      deviceHash,
    });
    expect(third.decision).toBe("block");
    expect(third.rules).toContain("trial_farm_device");
  });

  it("flags duplicate email aliases on signup and blocks them on referral attribution", async () => {
    const emailHash = "em-" + randomUUID().replaceAll("-", "");
    const first = await evalRisk({
      eventType: "account_register",
      actorKey: "user:alias-1",
      emailHash,
    });
    expect(first.decision).toBe("allow");
    const second = await evalRisk({
      eventType: "account_register",
      actorKey: "user:alias-2",
      emailHash,
    });
    expect(second.decision).toBe("flag");
    expect(second.rules).toContain("email_alias_duplicate");
    const ref = await evalRisk({
      eventType: "referral_attribute",
      actorKey: "user:alias-2",
      targetKey: "user:alias-1",
      emailHash,
    });
    expect(ref.decision).toBe("block");
    expect(ref.rules).toContain("self_referral_email_alias");
  });

  it("blocks self-referral, shared device referrals, and reciprocal rings", async () => {
    const sharedDevice = "dev-ref-" + randomUUID().replaceAll("-", "");
    const selfRes = await evalRisk({
      eventType: "referral_attribute",
      actorKey: "user:self-a",
      targetKey: "user:self-a",
    });
    expect(selfRes.decision).toBe("block");
    expect(selfRes.rules).toContain("self_referral_actor");

    await evalRisk({
      eventType: "account_register",
      actorKey: "user:ref-owner",
      deviceHash: sharedDevice,
    });
    const sharedDevRes = await evalRisk({
      eventType: "referral_attribute",
      actorKey: "user:ref-clone",
      targetKey: "user:ref-owner",
      deviceHash: sharedDevice,
    });
    expect(sharedDevRes.decision).toBe("block");
    expect(sharedDevRes.rules).toContain("self_referral_shared_device");

    // Clean A -> B referral allowed; reverse B -> A blocked as reciprocal ring.
    const clean = await evalRisk({
      eventType: "referral_attribute",
      actorKey: "user:ring-b",
      targetKey: "user:ring-a",
      deviceHash: "dev-ring-b",
    });
    expect(clean.decision).toBe("allow");
    const reverse = await evalRisk({
      eventType: "referral_attribute",
      actorKey: "user:ring-a",
      targetKey: "user:ring-b",
      deviceHash: "dev-ring-a",
    });
    expect(reverse.decision).toBe("block");
    expect(reverse.rules).toContain("referral_reciprocal_ring");
  });

  it("challenges payment init fan-out across 5 accounts on one device", async () => {
    const deviceHash = "dev-pay-" + randomUUID().replaceAll("-", "");
    let third: RiskEvaluation | null = null;
    let fifth: RiskEvaluation | null = null;
    for (let i = 1; i <= 5; i++) {
      const res = await evalRisk({
        eventType: "payment_init",
        actorKey: `user:pay-${i}`,
        deviceHash,
      });
      if (i === 3) third = res;
      if (i === 5) fifth = res;
    }
    expect(third?.decision).toBe("flag");
    expect(fifth?.decision).toBe("challenge");
    expect(fifth?.rules).toContain("payment_velocity_accounts");
  });

  it("enforces admin role checks, review audit logging, cleanup, and RLS grants", async () => {
    const denied = await rpcLocal<Record<string, unknown>>(db, "app_risk_v18", {
      p_action: "summary",
      p_payload: { admin: ordinaryUserId, days: 30 },
    });
    expect(denied.error).toBe("admin_required");

    const summary = await rpcLocal<RiskSummary>(db, "app_risk_v18", {
      p_action: "summary",
      p_payload: { admin: adminId, days: 30 },
    });
    expect(summary.open).toBeGreaterThan(0);
    const eventId = summary.events[0].id;

    const reviewed = await rpcLocal<{ ok: boolean }>(db, "app_risk_v18", {
      p_action: "review",
      p_payload: { admin: adminId, id: eventId, status: "resolved" },
    });
    expect(reviewed.ok).toBe(true);

    const audit = await db.query(
      "select action from public.admin_audit_logs where target_type='risk_event' and target_id=$1",
      [eventId],
    );
    expect(audit.rows).toEqual([{ action: "risk_resolved" }]);

    // Backdate an old signal and resolved event to test cleanup.
    await db.query(
      "insert into public.risk_signals(event_type,actor_key,created_at) values('guest_create','old-guest',now()-interval '45 days')",
    );
    await db.query(
      "update public.risk_events set created_at=now()-interval '200 days' where id=$1",
      [eventId],
    );
    const cleaned = await rpcLocal<{
      signalsDeleted: number;
      eventsDeleted: number;
    }>(db, "app_risk_v18", { p_action: "cleanup", p_payload: {} });
    expect(cleaned.signalsDeleted).toBe(1);
    expect(cleaned.eventsDeleted).toBe(1);

    // Ensure anon/authenticated cannot invoke app_risk_v18 or read risk tables.
    await expect(
      db.exec("set role anon; select public.app_risk_v18('cleanup','{}')"),
    ).rejects.toThrow();
    await db.exec("reset role");
    await expect(
      db.exec("set role authenticated; select * from public.risk_signals"),
    ).rejects.toThrow();
    await db.exec("reset role");
  });
});
