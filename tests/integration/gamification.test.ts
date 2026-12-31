import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { createLocalDb, rpcLocal } from "@/shared/infrastructure/database";
import {
  xpForLevel,
  type ProgressionSummary,
} from "@/modules/gamification/public";

let db: Awaited<ReturnType<typeof createLocalDb>>;
const adminId = randomUUID();
const userId = randomUUID();

const gamRpc = <T = Record<string, unknown>>(
  action: string,
  payload: Record<string, unknown> = {},
) =>
  rpcLocal<T>(db, "app_gamification_v21", {
    p_action: action,
    p_payload: payload,
  });

beforeAll(async () => {
  db = await createLocalDb();
  await db.query(
    "insert into auth.users(id,email,email_confirmed_at) values($1,'g-admin@example.invalid',now()),($2,'g-user@example.invalid',now())",
    [adminId, userId],
  );
  await db.query(
    "insert into public.admin_roles(user_id,role) values($1,'super_admin')",
    [adminId],
  );
});

afterAll(async () => {
  await db?.close();
});

describe("PRD §12 gamification engine (021)", () => {
  it("matches exact SQL and TS XP curve across levels 1..1000", async () => {
    for (const lvl of [1, 2, 25, 100, 451, 1000]) {
      const sqlXp = await db.query<{ xp: string }>(
        "select public.xp_for_level($1)::text as xp",
        [lvl],
      );
      expect(Number(sqlXp.rows[0].xp)).toBe(xpForLevel(lvl));
      const sqlLvl = await db.query<{ lvl: number }>(
        "select public.level_for_xp($1) as lvl",
        [xpForLevel(lvl)],
      );
      expect(sqlLvl.rows[0].lvl).toBe(lvl);
    }
  });

  it("keeps tracks independent so referrals never raise kindness or appreciation", async () => {
    const r = await gamRpc<{ awarded: boolean; track: string; xpDelta: number }>(
      "award_xp",
      {
        userId,
        eventCode: "refer_paying",
        idempotencyKey: "ref-pay-1",
      },
    );
    expect(r.awarded).toBe(true);
    expect(r.track).toBe("community");
    expect(r.xpDelta).toBe(50);

    // Duplicate key rejected cleanly.
    const dup = await gamRpc<{ awarded: boolean; reason: string }>("award_xp", {
      userId,
      eventCode: "refer_paying",
      idempotencyKey: "ref-pay-1",
    });
    expect(dup.awarded).toBe(false);
    expect(dup.reason).toBe("duplicate");

    const sum = await gamRpc<ProgressionSummary>("summary", { userId });
    expect(sum.tracks.find((t) => t.track === "community")?.totalXp).toBe(50);
    expect(sum.tracks.find((t) => t.track === "kindness")?.totalXp).toBe(0);
    expect(sum.tracks.find((t) => t.track === "appreciation")?.totalXp).toBe(0);
  });

  it("enforces once-per-account and daily caps and unlocks badges", async () => {
    const p1 = await gamRpc<{ awarded: boolean }>("award_xp", {
      userId,
      eventCode: "complete_profile",
      idempotencyKey: "prof-1",
    });
    expect(p1.awarded).toBe(true);
    const p2 = await gamRpc<{ awarded: boolean; reason: string }>("award_xp", {
      userId,
      eventCode: "complete_profile",
      idempotencyKey: "prof-2",
    });
    expect(p2.awarded).toBe(false);
    expect(p2.reason).toBe("once_per_account");

    // 5 publish_letter events allowed per day; 6th hits daily cap.
    for (let i = 1; i <= 5; i++) {
      const ok = await gamRpc<{ awarded: boolean }>("award_xp", {
        userId,
        eventCode: "publish_letter",
        idempotencyKey: `pub-cap-${i}`,
      });
      expect(ok.awarded).toBe(true);
    }
    const sixth = await gamRpc<{ awarded: boolean; reason: string }>(
      "award_xp",
      {
        userId,
        eventCode: "publish_letter",
        idempotencyKey: "pub-cap-6",
      },
    );
    expect(sixth.awarded).toBe(false);
    expect(sixth.reason).toBe("daily_cap");

    const sum = await gamRpc<ProgressionSummary>("summary", { userId });
    expect(sum.badges.find((b) => b.code === "first_words")?.unlockedAt).toBeTruthy();
  });

  it("applies timezone cooldown and streak grace protection", async () => {
    const tz1 = await gamRpc("set_timezone", {
      userId,
      timezone: "Africa/Lagos",
    });
    expect(tz1.ok).toBe(true);
    const tz2 = await gamRpc("set_timezone", {
      userId,
      timezone: "America/New_York",
    });
    expect(tz2.error).toBe("rate_limited");

    // Simulate last_active_date = 2 days ago (within grace window).
    await db.query(
      "update public.user_streaks set current_streak=4, longest_streak=4, last_active_date=(now() at time zone 'Africa/Lagos')::date - 2, grace_used_on=null where user_id=$1 and track='appreciation'",
      [userId],
    );
    // Reset today's publish cap only by awarding receive_verified_response.
    await gamRpc("award_xp", {
      userId,
      eventCode: "receive_verified_response",
      idempotencyKey: "grace-resp-1",
    });
    const streak = await db.query<{ current_streak: number; grace_used_on: string }>(
      "select current_streak, grace_used_on::text from public.user_streaks where user_id=$1 and track='appreciation'",
      [userId],
    );
    expect(streak.rows[0].current_streak).toBe(5);
    expect(streak.rows[0].grace_used_on).toBeTruthy();
  });

  it("supports admin XP reversal with audit log and blocks anon/authenticated", async () => {
    const ev = await db.query<{ id: string }>(
      "select id from public.xp_events where idempotency_key='ref-pay-1'",
    );
    const denied = await gamRpc("admin_reverse", {
      admin: userId,
      eventId: ev.rows[0].id,
      reason: "test",
    });
    expect(denied.error).toBe("admin_required");

    const rev = await gamRpc<{ ok: boolean; newTotalXp: number }>(
      "admin_reverse",
      {
        admin: adminId,
        eventId: ev.rows[0].id,
        reason: "Refunded referral",
      },
    );
    expect(rev.ok).toBe(true);
    expect(rev.newTotalXp).toBe(0);

    await expect(
      db.exec("set role anon; select public.app_gamification_v21('summary','{}')"),
    ).rejects.toThrow();
    await db.exec("reset role");
    await expect(
      db.exec("set role authenticated; select * from public.xp_events"),
    ).rejects.toThrow();
    await db.exec("reset role");
  });
});
