import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { randomUUID, randomBytes } from "node:crypto";
import { createLocalDb, rpcLocal } from "@/shared/infrastructure/database";
import { sampleLetter } from "@/lib/contracts";
let db: PGlite;
const rpc = <T = Record<string, unknown>>(
  name: string,
  args: Record<string, unknown> = {},
) => rpcLocal<T>(db, name, args);
const letter = (
  p_action: string,
  p_owner: string | null,
  p_id: string | null,
  p_payload: object = {},
) => rpc("app_letter_v2", { p_action, p_owner, p_id, p_payload });
const hash = () => randomBytes(32).toString("hex");
beforeAll(async () => {
  db = await createLocalDb();
});
afterAll(async () => {
  await db?.close();
});
describe("v2 production foundation", () => {
  it("archives expired letters without purge; enforces ownership, limit and instant access revocation", async () => {
    expect(await rpc("app_policy_v2")).toEqual({
      maxChars: 3000,
      freeDurationDays: 7,
    });
    expect(
      (
        await letter("create", "owner", null, {
          ...sampleLetter,
          message: "x".repeat(3001),
        })
      ).error,
    ).toBe("message_too_long");
    const created = await letter("create", "owner", null, sampleLetter),
      id = String(created.id),
      h = hash();
    expect((await letter("read", "foreign", id)).error).toBe("not_found");
    const concurrent = await Promise.all([
      letter("publish", "owner", id, { hash: h }),
      letter("publish", "owner", id, { hash: hash() }),
    ]);
    expect(
      concurrent.filter((x) => x.error === "already_published"),
    ).toHaveLength(1);
    expect(concurrent[0].expiresAt).toBeTruthy();
    const publicDto = await letter("public", null, null, { hash: h });
    expect(publicDto.message).toBe(sampleLetter.message);
    expect(publicDto.id).toBeUndefined();
    expect(
      (Date.parse(String(publicDto.expiresAt)) -
        Date.parse(String(publicDto.publishedAt))) /
        86400000,
    ).toBe(7);
    const replacement = hash();
    expect(
      (await letter("rotate", "foreign", id, { hash: replacement })).error,
    ).toBe("not_found");
    expect(
      (await letter("rotate", "owner", id, { hash: replacement })).expiresAt,
    ).toBe(publicDto.expiresAt);
    expect((await letter("public", null, null, { hash: h })).error).toBe(
      "not_found",
    );
    const actor = hash();
    for (const reaction of ["grateful", "made_my_day"]) {
      expect(
        (
          await rpc("app_reaction_v2", {
            p_hash: replacement,
            p_actor: actor,
            p_reaction: reaction,
          })
        ).ok,
      ).toBe(true);
    }
    expect(
      (
        await db.query("select reaction from reactions where letter_id=$1", [
          id,
        ])
      ).rows,
    ).toEqual([{ reaction: "made_my_day" }]);
    await db.query(
      "update letters set expires_at=now()-interval '1 second' where id=$1",
      [id],
    );
    expect(
      (await letter("public", null, null, { hash: replacement })).error,
    ).toBe("not_found");
    expect(
      (
        await rpc("app_reaction_v2", {
          p_hash: replacement,
          p_actor: actor,
          p_reaction: "grateful",
        })
      ).error,
    ).toBe("not_found");
    expect((await letter("read", "owner", id)).status).toBe("expired");
    expect((await rpc("app_run_jobs_v2", { p_limit: 100 })).expired).toBe(1);
    const metrics = (
      await db.query("select * from daily_metrics order by day,event_type")
    ).rows;
    expect((await rpc("app_run_jobs_v2", { p_limit: 100 })).expired).toBe(0);
    expect(
      (await db.query("select * from daily_metrics order by day,event_type"))
        .rows,
    ).toEqual(metrics);
    expect((await letter("read", "owner", id)).message_text).toBe(
      sampleLetter.message,
    );
    expect((await letter("delete", "owner", id)).ok).toBe(true);
    expect((await letter("read", "owner", id)).message_text).toBe("Deleted");
  });
  it("uses cursor pagination without duplicates and scopes lists to owners", async () => {
    const owner = "page-owner";
    for (let i = 0; i < 5; i++)
      await letter("create", owner, null, sampleLetter);
    await letter("create", "foreign", null, sampleLetter);
    const first = await letter("list", owner, null, { limit: 2 }),
      second = await letter("list", owner, null, {
        limit: 2,
        cursor: first.nextCursor,
      }),
      third = await letter("list", owner, null, {
        limit: 2,
        cursor: second.nextCursor,
      });
    const ids = [first, second, third].flatMap((p) =>
      (p.items as { id: string }[]).map((x) => x.id),
    );
    expect(new Set(ids).size).toBe(5);
    expect(ids).toHaveLength(5);
    expect(third.nextCursor).toBeNull();
    expect(
      (await letter("list", "foreign", null, { cursor: first.nextCursor }))
        .error,
    ).toBe("invalid_input");
  });
  it("requires explicitly activated market and snapshots effective pricing", async () => {
    expect(await rpc("app_catalogue_v2", { p_market: "XX" })).toEqual([]);
    const product = "synthetic-test-product",
      book = randomUUID(),
      price = randomUUID();
    await db.query(
      "insert into products(code,template_key,amount_minor,currency,active) values($1,'frosted-window',100,'USD',true)",
      [product],
    );
    await db.query(
      "insert into price_books(id,market,currency,active) values($1,'XX','USD',true)",
      [book],
    );
    await db.query(
      "insert into price_versions(id,price_book_id,product_code,amount_minor,duration_days,enabled,effective_from) values($1,$2,$3,100,30,true,now()-interval '1 day')",
      [price, book, product],
    );
    const owner = "price-owner",
      id = String(
        (
          await letter("create", owner, null, {
            ...sampleLetter,
            template: "frosted-window",
          })
        ).id,
      );
    const payload = {
      letterId: id,
      product,
      market: "XX",
      currency: "USD",
      priceVersionId: price,
      idempotencyKey: randomUUID(),
      reference: "dearly-" + randomBytes(24).toString("hex"),
    };
    const purchase = (p_payload: object) =>
      rpc("app_payment_v2", {
        p_action: "initialize",
        p_owner: owner,
        p_payload,
      });
    expect(
      (await purchase({ ...payload, priceVersionId: randomUUID() })).error,
    ).toBe("price_changed_conflict");
    const initialized = await purchase(payload);
    expect(initialized.amount_minor).toBe(100);
    await db.query(
      "insert into price_versions(price_book_id,product_code,amount_minor,duration_days,enabled,effective_from) values($1,$2,200,45,true,now())",
      [book, product],
    );
    expect((await purchase(payload)).amount_minor).toBe(100);
    expect(
      (await purchase({ ...payload, idempotencyKey: randomUUID() })).error,
    ).toBe("price_changed_conflict");
    expect((await letter("publish", owner, id, { hash: hash() })).error).toBe(
      "premium_required",
    );
    const verify = {
      reference: payload.reference,
      amount: 100,
      currency: "USD",
      orderId: initialized.id,
      letterId: id,
      transactionId: "synthetic-transaction",
      status: "success",
    };
    const payment = (p_action: string, p_payload: object) =>
      rpc("app_payment_v2", { p_action, p_owner: owner, p_payload });
    expect((await payment("fulfill", { ...verify, amount: 1 })).error).toBe(
      "verification_mismatch",
    );
    expect((await payment("fulfill", verify)).status).toBe("paid");
    expect((await payment("fulfill", verify)).status).toBe("paid");
    const paidHash = hash();
    await rpc("app_publish_letter_v3", {
      p_owner: owner,
      p_id: id,
      p_hash: paidHash,
      p_free_duration_seconds: 1,
    });
    const dto = await letter("public", null, null, { hash: paidHash });
    expect(
      (Date.parse(String(dto.expiresAt)) -
        Date.parse(String(dto.publishedAt))) /
        86400000,
    ).toBe(30);
    expect(
      (
        await payment("revoke", {
          reference: payload.reference,
          status: "refunded",
        })
      ).status,
    ).toBe("refunded");
    expect((await letter("public", null, null, { hash: paidHash })).error).toBe(
      "not_found",
    );
  });
  it("denies anonymous data/RPC access and scopes administrative roles", async () => {
    expect(
      (
        await db.query(
          "select has_table_privilege('anon','public.reactions','SELECT') as allowed",
        )
      ).rows,
    ).toEqual([{ allowed: false }]);
    expect(
      (
        await db.query(
          "select has_function_privilege('authenticated','public.app_run_jobs_v2(integer)','EXECUTE') as allowed",
        )
      ).rows,
    ).toEqual([{ allowed: false }]);
    const admin = randomUUID();
    await db.query("insert into auth.users(id) values($1)", [admin]);
    await db.query(
      "insert into admin_roles(user_id,role) values($1,'moderator')",
      [admin],
    );
    const call = (p_action: string) =>
      rpc("app_admin_v2", { p_action, p_admin: admin, p_payload: {} });
    expect((await call("list")).purchases).toEqual([]);
    expect((await call("reconcile")).error).toBe("admin_required");
  });
});
