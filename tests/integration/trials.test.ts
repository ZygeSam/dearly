import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { readFile } from "node:fs/promises";
import { randomUUID, randomBytes } from "node:crypto";
import { createLocalDb, rpcLocal } from "@/shared/infrastructure/database";
import { sampleLetter } from "@/lib/contracts";
let db: PGlite;
const hash = () => randomBytes(32).toString("hex");
const rpc = (name: string, args: Record<string, unknown>) =>
  rpcLocal<Record<string, unknown>>(db, name, args);
const letter = (
  p_action: string,
  p_owner: string | null,
  p_id: string | null,
  p_payload: object = {},
) => rpc("app_letter_v5", { p_action, p_owner, p_id, p_payload });
const publish = (
  p_owner: string,
  p_id: string,
  p_trial_limit: number,
  p_hash = hash(),
  p_trial_owner: string | null = null,
) =>
  rpc("app_publish_letter_v7", {
    p_owner,
    p_id,
    p_hash,
    p_free_duration_seconds: 600,
    p_trial_limit,
    p_trial_owner,
  });
const usage = (
  p_owner: string | null,
  p_limit = 3,
  p_trial_owner: string | null = null,
) => rpc("app_trial_usage_v7", { p_owner, p_limit, p_trial_owner });
const claim = (p_guest: string, p_user: string) =>
  rpc("app_claim_guest_v5", { p_guest, p_user, p_action: "claim" });
async function user() {
  const id = randomUUID();
  await db.query(
    "insert into auth.users(id,email_confirmed_at) values($1,now())",
    [id],
  );
  return id;
}
async function draft(owner: string) {
  return String((await letter("create", owner, null, sampleLetter)).id);
}
beforeAll(async () => {
  db = await createLocalDb();
});
afterAll(async () => {
  await db?.close();
});
describe("account-only archive and free publication allowance", () => {
  it("only permits guest draft operations and anonymous recipient access; rejects published management and listing", async () => {
    const g = hash(),
      token = hash(),
      id = await draft(g);
    expect((await letter("list", g, null)).error).toBe("sign_in_required");
    expect((await letter("read", g, id)).message_text).toBe(
      sampleLetter.message,
    );
    expect(await usage(g)).toEqual({ limit: 3, used: 0, remaining: 3 });
    expect((await publish(g, id, 3, token)).expiresAt).toBeTruthy();
    for (const action of ["read", "delete", "rotate", "revoke"])
      expect((await letter(action, g, id, { hash: hash() })).error).toBe(
        "sign_in_required",
      );
    expect((await letter("read", hash(), id)).error).toBe("not_found");
    expect((await letter("public", null, null, { hash: token })).message).toBe(
      sampleLetter.message,
    );
    expect(await usage(g)).toEqual({ limit: 3, used: 1, remaining: 2 });
    expect((await publish(g, id, 3)).error).toBe("already_published");
    expect(await usage(g)).toEqual({ limit: 3, used: 1, remaining: 2 });
  });
  it("counts successful publications only and serializes simultaneous final trials", async () => {
    const g = hash(),
      a = await draft(g),
      b = await draft(g);
    expect((await publish(g, a, 0)).error).toBe("trial_limit_reached");
    expect(await usage(g, 0)).toEqual({ limit: 0, used: 0, remaining: 0 });
    const results = await Promise.all([publish(g, a, 1), publish(g, b, 1)]);
    expect(results.filter((x) => !!x.expiresAt)).toHaveLength(1);
    expect(
      results.filter((x) => x.error === "trial_limit_reached"),
    ).toHaveLength(1);
    expect(await usage(g, 1)).toEqual({ limit: 1, used: 1, remaining: 0 });
    expect(await usage(g, 2)).toEqual({ limit: 2, used: 1, remaining: 1 });
  });
  it("keeps claimed guest usage separate from account usage and does not refund deleted or expired letters", async () => {
    const id = await user(),
      owner = "user:" + id,
      other = "user:" + (await user()),
      g = hash(),
      gId = await draft(g),
      aId = await draft(owner),
      token = hash();
    expect((await publish(g, gId, 3, token)).expiresAt).toBeTruthy();
    expect((await publish(owner, aId, 3)).expiresAt).toBeTruthy();
    expect((await letter("read", other, gId)).error).toBe("not_found");
    expect((await claim(g, id)).claimed).toBe(1);
    expect(await usage(owner)).toEqual({ limit: 3, used: 1, remaining: 2 });
    expect(await usage(g)).toEqual({ limit: 3, used: 1, remaining: 2 });
    expect((await letter("list", owner, null)).items).toHaveLength(2);
    expect((await letter("public", null, null, { hash: token })).message).toBe(
      sampleLetter.message,
    );
    expect((await letter("read", g, gId)).error).toBe("not_found");
    expect((await letter("delete", owner, gId)).ok).toBe(true);
    await db.query(
      "update letters set expires_at=now()-interval '1 second' where id=$1",
      [aId],
    );
    expect((await letter("read", owner, aId)).status).toBe("expired");
    expect(await usage(owner)).toEqual({ limit: 3, used: 1, remaining: 2 });
    expect(await usage(g)).toEqual({ limit: 3, used: 1, remaining: 2 });
    const final = await draft(owner);
    expect((await publish(owner, final, 2)).expiresAt).toBeTruthy();
    expect((await publish(owner, await draft(owner), 2)).error).toBe(
      "trial_limit_reached",
    );
    expect(await usage(other)).toEqual({ limit: 3, used: 0, remaining: 3 });
  });
  it("immediately restores remaining allowance when the configured limit rises from 3 to 10", async () => {
    const guest = hash();
    const id = await user();
    const account = "user:" + id;
    for (let i = 0; i < 3; i++)
      expect(
        (await publish(guest, await draft(guest), 3)).expiresAt,
      ).toBeTruthy();
    expect(await usage(guest, 3)).toEqual({ limit: 3, used: 3, remaining: 0 });
    const next = await draft(guest);
    expect((await publish(guest, next, 3)).error).toBe("trial_limit_reached");
    expect(await usage(guest, 10)).toEqual({
      limit: 10,
      used: 3,
      remaining: 7,
    });
    expect((await publish(guest, next, 10)).expiresAt).toBeTruthy();
    expect((await claim(guest, id)).claimed).toBe(4);
    expect(await usage(account, 10)).toEqual({
      limit: 10,
      used: 0,
      remaining: 10,
    });
    expect(
      (await publish(account, await draft(account), 10)).expiresAt,
    ).toBeTruthy();
    expect(await usage(account, 10)).toEqual({
      limit: 10,
      used: 1,
      remaining: 9,
    });
  });
  it("permits verified owner rotation and revocation without consuming additional trials", async () => {
    const owner = "user:" + (await user()),
      id = await draft(owner),
      token = hash(),
      replacement = hash();
    const sent = await publish(owner, id, 1, token);
    expect(sent.expiresAt).toBeTruthy();
    const rotated = await letter("rotate", owner, id, { hash: replacement });
    expect(rotated.expiresAt).toBe(sent.expiresAt);
    expect((await letter("public", null, null, { hash: token })).error).toBe(
      "not_found",
    );
    expect(
      (await letter("public", null, null, { hash: replacement })).message,
    ).toBe(sampleLetter.message);
    expect((await letter("revoke", owner, id)).ok).toBe(true);
    expect(
      (await letter("public", null, null, { hash: replacement })).error,
    ).toBe("not_found");
    expect(await usage(owner, 1)).toEqual({ limit: 1, used: 1, remaining: 0 });
  });
  it("shares one capped allowance across all templates", async () => {
    const g = hash();
    const id = String(
      (
        await letter("create", g, null, {
          ...sampleLetter,
          template: "frosted-window",
        })
      ).id,
    );
    expect((await publish(g, id, 0)).error).toBe("trial_limit_reached");
    expect((await publish(g, id, 2)).expiresAt).toBeTruthy();
    const tree = String(
      (
        await letter("create", g, null, {
          ...sampleLetter,
          template: "christmas-tree",
        })
      ).id,
    );
    expect((await publish(g, tree, 2)).expiresAt).toBeTruthy();
    const seal = String((await letter("create", g, null, sampleLetter)).id);
    expect((await publish(g, seal, 2)).error).toBe("trial_limit_reached");
    expect(await usage(g, 2)).toEqual({ limit: 2, used: 2, remaining: 0 });
  });
  it("preserves old user data and restricts RPC privileges", async () => {
    const g = hash(),
      id = String(
        (
          await rpc("app_letter_v2", {
            p_action: "create",
            p_owner: g,
            p_id: null,
            p_payload: sampleLetter,
          })
        ).id,
      );
    expect(
      (
        await rpc("app_publish_letter_v3", {
          p_owner: g,
          p_id: id,
          p_hash: hash(),
          p_free_duration_seconds: 600,
        })
      ).expiresAt,
    ).toBeTruthy();
    expect(await usage(g)).toEqual({ limit: 3, used: 1, remaining: 2 });
    const { rows } = await db.query(
      "select has_function_privilege('anon','public.app_trial_usage_v7(text,integer,text)','EXECUTE') as allowed",
    );
    expect(rows).toEqual([{ allowed: false }]);
  });
});

describe("migration 007 compatibility", () => {
  it("backfills historical publications and does not reattribute new claimed guest publications on rerun", async () => {
    const owner = hash(),
      uid = await user(),
      account = "user:" + uid;
    const old = await draft(owner),
      historicToken = hash();
    expect(
      (await publish(owner, old, 2, historicToken)).expiresAt,
    ).toBeTruthy();
    // Simulate a pre-007 historical row with no recorded ledger.
    await db.query(
      "delete from public.free_trial_publications where letter_id=$1",
      [old],
    );
    const sql = await readFile(
      "supabase/migrations/202612230007_separate_allowances.sql",
      "utf8",
    );
    await db.exec("begin");
    try {
      await db.exec(sql);
      expect(await usage(owner, 2)).toEqual({
        limit: 2,
        used: 1,
        remaining: 1,
      });
      await claim(owner, uid);
      await db.exec(sql);
      expect(await usage(owner, 2)).toEqual({
        limit: 2,
        used: 1,
        remaining: 1,
      });
      expect(await usage(account, 1)).toEqual({
        limit: 1,
        used: 0,
        remaining: 1,
      });
      expect(
        (await letter("public", null, null, { hash: historicToken })).message,
      ).toBe(sampleLetter.message);
    } finally {
      await db.exec("rollback");
    }
  });
});

describe("independent member allowance", () => {
  it("unlocks one extra registered letter after an exhausted guest claim and retains the browser allowance across guest capability rotation", async () => {
    const g = hash(),
      g2 = hash(),
      u = await user(),
      account = "user:" + u;
    const guestLetter = await draft(g),
      originalToken = hash();
    expect(
      (await publish(g, guestLetter, 1, originalToken, g)).expiresAt,
    ).toBeTruthy();
    expect(await usage(g, 1, g)).toEqual({ limit: 1, used: 1, remaining: 0 });
    expect((await claim(g, u)).claimed).toBe(1);
    expect(await usage(account, 1)).toEqual({
      limit: 1,
      used: 0,
      remaining: 1,
    });
    const memberDraft = await draft(account);
    expect((await publish(account, memberDraft, 1)).expiresAt).toBeTruthy();
    expect(await usage(account, 1)).toEqual({
      limit: 1,
      used: 1,
      remaining: 0,
    });
    expect((await publish(account, await draft(account), 1)).error).toBe(
      "trial_limit_reached",
    );
    expect(await usage(g2, 1, g)).toEqual({ limit: 1, used: 1, remaining: 0 });
    expect((await publish(g2, await draft(g2), 1, hash(), g)).error).toBe(
      "trial_limit_reached",
    );
    expect(await usage(g2, 2, g)).toEqual({ limit: 2, used: 1, remaining: 1 });
    expect(
      (await publish(g2, await draft(g2), 2, hash(), g)).expiresAt,
    ).toBeTruthy();
    expect(await usage(g2, 2, g)).toEqual({ limit: 2, used: 2, remaining: 0 });
    expect(
      (await letter("public", null, null, { hash: originalToken })).message,
    ).toBe(sampleLetter.message);
    expect(await usage(account, 1)).toEqual({
      limit: 1,
      used: 1,
      remaining: 0,
    });
  });
  it("serializes competing capabilities sharing one browser allowance and refuses a guest allowance override for accounts", async () => {
    const a = hash(),
      b = hash(),
      quota = hash();
    const id1 = await draft(a),
      id2 = await draft(b);
    const results = await Promise.all([
      publish(a, id1, 1, hash(), quota),
      publish(b, id2, 1, hash(), quota),
    ]);
    expect(results.filter((r) => r.expiresAt)).toHaveLength(1);
    expect(
      results.filter((r) => r.error === "trial_limit_reached"),
    ).toHaveLength(1);
    const account = "user:" + (await user());
    expect(
      (await publish(account, await draft(account), 1, hash(), quota)).error,
    ).toBe("ownership_required");
  });
});

it.each([0, 1, 2])(
  "carries forward unused trials after %i guest sends",
  async (spent) => {
    const g = hash();
    for (let i = 0; i < spent; i++)
      expect(await publish(g, await draft(g), 2)).toHaveProperty("expiresAt");
    expect(await usage(g, 2)).toHaveProperty("used", spent);
    const uid = await user(),
      owner = "user:" + uid;
    await rpc("app_signup_trials_v51", {
      p_user: uid,
      p_guest: spent ? g : null,
    });
    await rpc("app_signup_trials_v51", { p_user: uid, p_guest: null });
    expect(await usage(owner)).toEqual({
      limit: 3,
      used: spent,
      remaining: 3 - spent,
    });
    if (spent) await claim(g, uid);
    for (let i = spent; i < 3; i++)
      expect(
        (await publish(owner, await draft(owner), 3)).expiresAt,
      ).toBeTruthy();
    expect(await usage(owner)).toEqual({ limit: 3, used: 3, remaining: 0 });
    expect(await publish(owner, await draft(owner), 3)).toMatchObject({
      error: "trial_limit_reached",
    });
    expect(
      await rpc("app_referral_summary_v51", { p_user: uid }),
    ).toMatchObject({
      referredUsers: 0,
      lastReferralAt: null,
      enrolled: false,
    });
  },
);
