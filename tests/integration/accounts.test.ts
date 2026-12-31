import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { readFile } from "node:fs/promises";
import { randomUUID, randomBytes } from "node:crypto";
import { createLocalDb, rpcLocal } from "@/shared/infrastructure/database";
import { sampleLetter } from "@/lib/contracts";

let db: PGlite;
const rpc = <T = Record<string, unknown>>(
  name: string,
  args: Record<string, unknown> = {},
) => rpcLocal<T>(db, name, args);
const hash = () => randomBytes(32).toString("hex");
const owner = (id: string) => "user:" + id;
const letter = (
  p_action: string,
  p_owner: string | null,
  p_id: string | null,
  p_payload: object = {},
) => rpc("app_letter_v2", { p_action, p_owner, p_id, p_payload });
const claim = (p_guest: string, p_user: string, p_action = "claim") =>
  rpc("app_claim_guest_v4", { p_guest, p_user, p_action });
const session = (
  p_action: string,
  p_hash: string,
  p_user?: string,
  p_previous_hash?: string,
) =>
  rpc("app_account_session_v6", { p_action, p_hash, p_user, p_previous_hash });
async function user(confirmed = true) {
  const id = randomUUID();
  await db.query(
    "insert into auth.users(id,email_confirmed_at) values($1,$2)",
    [id, confirmed ? new Date().toISOString() : null],
  );
  return id;
}
beforeAll(async () => {
  db = await createLocalDb();
});
afterAll(async () => {
  await db?.close();
});

describe("account ownership", () => {
  it("claims saved drafts and published letters without altering recipient access or expiry", async () => {
    const a = await user(),
      b = await user(),
      g = hash(),
      h = hash();
    const draft = String((await letter("create", g, null, sampleLetter)).id);
    const sent = String((await letter("create", g, null, sampleLetter)).id);
    const published = await rpc("app_publish_letter_v3", {
      p_owner: g,
      p_id: sent,
      p_hash: h,
      p_free_duration_seconds: 600,
    });
    expect(published.expiresAt).toBeTruthy();
    expect((await letter("read", owner(a), draft)).error).toBe("not_found");
    expect(await claim(g, a, "available")).toEqual({ available: true });
    expect(await claim(g, a)).toEqual({ claimed: 2, alreadyClaimed: false });
    expect(await claim(g, a)).toEqual({ claimed: 2, alreadyClaimed: true });
    expect((await claim(g, b)).error).toBe("claim_conflict");
    expect((await letter("read", g, draft)).error).toBe("ownership_required");
    expect((await letter("create", g, null, sampleLetter)).error).toBe(
      "ownership_required",
    );
    expect((await letter("update", g, draft, sampleLetter)).error).toBe(
      "ownership_required",
    );
    expect((await letter("read", owner(b), draft)).error).toBe("not_found");
    expect((await letter("list", owner(b), null)).items).toEqual([]);
    expect((await letter("list", owner(a), null)).items).toHaveLength(2);
    expect((await letter("read", owner(a), draft)).message_text).toBe(
      sampleLetter.message,
    );
    const publicLetter = await letter("public", null, null, { hash: h });
    expect(publicLetter.message).toBe(sampleLetter.message);
    expect(publicLetter.expiresAt).toBe(published.expiresAt);
    expect(publicLetter.creator_user_id).toBeUndefined();
    expect(
      (
        await letter("update", owner(a), draft, {
          ...sampleLetter,
          message: "Account edit",
        })
      ).message_text,
    ).toBe("Account edit");
    const newDraft = String(
      (await letter("create", owner(a), null, sampleLetter)).id,
    );
    expect((await letter("read", owner(a), newDraft)).id).toBe(newDraft);
    expect((await letter("read", owner(b), newDraft)).error).toBe("not_found");
    expect((await letter("revoke", owner(b), sent)).error).toBe("not_found");
    expect((await letter("revoke", owner(a), sent)).ok).toBe(true);
    expect((await letter("public", null, null, { hash: h })).error).toBe(
      "not_found",
    );
  });
  it("serializes competing claims and preserves exactly one owner", async () => {
    const a = await user(),
      b = await user(),
      g = hash();
    const id = String((await letter("create", g, null, sampleLetter)).id);
    const outcomes = await Promise.all([claim(g, a), claim(g, b)]);
    expect(outcomes.filter((x) => x.claimed === 1)).toHaveLength(1);
    expect(outcomes.filter((x) => x.error === "claim_conflict")).toHaveLength(
      1,
    );
    const winner = outcomes[0].claimed === 1 ? a : b;
    expect((await letter("read", owner(winner), id)).id).toBe(id);
    expect((await letter("read", owner(winner === a ? b : a), id)).error).toBe(
      "not_found",
    );
  });
  it("opens independent revocable sessions; rejects expired, banned and unconfirmed users", async () => {
    const a = await user(),
      unconfirmed = await user(false),
      h1 = hash(),
      h2 = hash(),
      h3 = hash();
    expect((await session("open", h1, unconfirmed)).error).toBe("invalid_code");
    expect(await session("read", h1)).toEqual({ userId: null });
    expect(await session("open", h1, a)).toEqual({ ok: true });
    expect(await session("open", h2, a)).toEqual({ ok: true });
    expect(await session("read", h1)).toEqual({ userId: a });
    expect(await session("read", h2)).toEqual({ userId: a });
    await session("open", h3, a, h1);
    expect(await session("read", h1)).toEqual({ userId: null });
    expect(await session("read", h3)).toEqual({ userId: a });
    await session("revoke", h2);
    expect(await session("read", h2)).toEqual({ userId: null });
    await db.query(
      "update auth.users set banned_until=now()+interval '1 day' where id=$1",
      [a],
    );
    expect(await session("read", h3)).toEqual({ userId: null });
    await db.query("update auth.users set banned_until=null where id=$1", [a]);
    await db.query(
      "update account_sessions set expires_at=now()-interval '1 second' where session_hash=$1",
      [h3],
    );
    expect(await session("read", h3)).toEqual({ userId: null });
    expect(
      (await rpc("app_run_jobs_v4", { p_limit: 100 })).accountSessionsRemoved,
    ).toBe(1);
  });
  it("blocks pending checkout and moves settled entitlement atomically", async () => {
    const a = await user(),
      g = hash(),
      product = "claim-test-premium",
      book = randomUUID(),
      price = randomUUID();
    await db.query(
      "insert into products(code,template_key,amount_minor,currency,active) values($1,'frosted-window',100,'USD',true)",
      [product],
    );
    await db.query(
      "insert into price_books(id,market,currency,active) values($1,'ZZ','USD',true)",
      [book],
    );
    await db.query(
      "insert into price_versions(id,price_book_id,product_code,amount_minor,duration_days,enabled,effective_from) values($1,$2,$3,100,30,true,now()-interval '1 day')",
      [price, book, product],
    );
    const id = String(
      (
        await letter("create", g, null, {
          ...sampleLetter,
          template: "frosted-window",
        })
      ).id,
    );
    const reference = "dearly-" + hash();
    const payment = (p_action: string, p_owner: string, p_payload: object) =>
      rpc("app_payment_v2", { p_action, p_owner, p_payload });
    const pending = await payment("initialize", g, {
      letterId: id,
      product,
      market: "ZZ",
      currency: "USD",
      priceVersionId: price,
      idempotencyKey: randomUUID(),
      reference,
    });
    expect(pending.status).toBe("pending");
    expect((await claim(g, a)).error).toBe("claim_pending_purchase");
    expect((await letter("read", g, id)).id).toBe(id);
    const paid = await payment("fulfill", g, {
      reference,
      amount: 100,
      currency: "USD",
      orderId: pending.id,
      letterId: id,
      transactionId: "claim-synthetic-transaction",
      status: "success",
    });
    expect(paid.status).toBe("paid");
    expect(await claim(g, a)).toEqual({ claimed: 1, alreadyClaimed: false });
    expect(
      (
        await db.query("select owner_key from purchases where letter_id=$1", [
          id,
        ])
      ).rows,
    ).toEqual([{ owner_key: owner(a) }]);
    expect(
      (
        await db.query(
          "select owner_key from entitlements where letter_id=$1",
          [id],
        )
      ).rows,
    ).toEqual([{ owner_key: owner(a) }]);
    expect(
      (
        await rpc("app_publish_letter_v3", {
          p_owner: owner(a),
          p_id: id,
          p_hash: hash(),
          p_free_duration_seconds: 10,
        })
      ).expiresAt,
    ).toBeTruthy();
  });
  it("keeps identity tables and RPCs inaccessible to public roles", async () => {
    const { rows } = await db.query<{ can_read: boolean; can_call: boolean }>(
      `select has_table_privilege('anon','public.account_sessions','SELECT') as can_read, has_function_privilege('authenticated','public.app_claim_guest_v4(text,uuid,text)','EXECUTE') as can_call`,
    );
    expect(rows).toEqual([{ can_read: false, can_call: false }]);
  });
});

describe("credential revision sessions", () => {
  it("backfills an existing session and can reapply the migration without changing it", async () => {
    const id = await user(),
      token = hash();
    expect(await session("open", token, id)).toEqual({ ok: true });
    await db.query(
      "update public.account_sessions set credential_revision=null where session_hash=$1",
      [token],
    );
    const sql = await readFile(
      "supabase/migrations/202612230006_password_sessions.sql",
      "utf8",
    );
    await db.exec(sql);
    expect(await session("read", token)).toEqual({ userId: id });
    await db.exec(sql);
    expect(await session("read", token)).toEqual({ userId: id });
  });

  it("keeps existing identities, invalidates all old sessions after password change, and leaves others untouched", async () => {
    const a = await user(),
      b = await user();
    const one = hash(),
      two = hash(),
      other = hash(),
      fresh = hash();
    await db.query("update auth.users set encrypted_password=$1 where id=$2", [
      "synthetic-hash-1",
      a,
    ]);
    expect(await session("open", one, a)).toEqual({ ok: true });
    expect(await session("open", two, a)).toEqual({ ok: true });
    expect(await session("open", other, b)).toEqual({ ok: true });
    expect(await session("read", one)).toEqual({ userId: a });
    await db.query("update auth.users set encrypted_password=$1 where id=$2", [
      "synthetic-hash-2",
      a,
    ]);
    expect(await session("read", one)).toEqual({ userId: null });
    expect(await session("read", two)).toEqual({ userId: null });
    expect(await session("read", other)).toEqual({ userId: b });
    expect(await session("open", fresh, a)).toEqual({ ok: true });
    expect(await session("read", fresh)).toEqual({ userId: a });
    // Older app versions are protected by the upgraded v4 wrapper too.
    expect(
      await rpc("app_account_session_v4", {
        p_action: "read",
        p_hash: one,
        p_user: null,
        p_previous_hash: null,
      }),
    ).toEqual({ userId: null });
  });
});
