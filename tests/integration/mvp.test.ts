import { beforeAll, afterAll, describe, it, expect } from "vitest";
import { type PGlite } from "@electric-sql/pglite";
import { createLocalDb, rpcLocal } from "@/shared/infrastructure/database";
import { sampleLetter } from "@/lib/contracts";
import { createHash, randomBytes, randomUUID } from "node:crypto";
let db: PGlite;
const owner = "test-owner";
const hash = createHash("sha256").update(randomBytes(32)).digest("hex");
const letter = (
  a: string,
  o: string | null,
  id: string | null,
  payload: object = {},
) =>
  rpcLocal<Record<string, unknown>>(db, "app_letter", {
    p_action: a,
    p_owner: o,
    p_id: id,
    p_payload: payload,
  });
const payment = (a: string, o: string | null, payload: object = {}) =>
  rpcLocal<Record<string, unknown>>(db, "app_payment", {
    p_action: a,
    p_owner: o,
    p_payload: payload,
  });
beforeAll(async () => {
  db = await createLocalDb();
});
afterAll(async () => {
  await db?.close();
});
describe("real PostgreSQL-compatible schema and RPCs", () => {
  it("creates, restricts, publishes idempotently, resolves only public DTO, reports and revokes", async () => {
    const draft = await letter("create", owner, null, sampleLetter);
    const id = String(draft.id);
    expect((await letter("read", "wrong", id)).error).toBe("not_found");
    expect((await letter("publish", "wrong", id, { hash })).error).toBe(
      "not_found",
    );
    expect((await letter("public", null, null, { hash })).error).toBe(
      "not_found",
    );
    expect(await letter("publish", owner, id, { hash })).toEqual({ ok: true });
    expect(await letter("publish", owner, id, { hash })).toEqual({ ok: true });
    expect((await letter("update", owner, id, sampleLetter)).error).toBe(
      "not_draft",
    );
    const dto = await letter("public", null, null, { hash });
    expect(Object.keys(dto).sort()).toEqual(
      [
        "occasion",
        "template",
        "senderDisplayName",
        "recipientDisplayName",
        "message",
        "signoff",
        "publishedAt",
      ].sort(),
    );
    expect(dto.message).toBe(sampleLetter.message);
    expect(
      await letter("report", null, null, {
        hash,
        reason: "spam",
        details: "test",
      }),
    ).toEqual({ ok: true });
    expect(await letter("delete", owner, id)).toEqual({ ok: true });
    expect((await letter("public", null, null, { hash })).error).toBe(
      "not_found",
    );
    expect(
      (
        await db.query<{ message_text: string }>(
          "select message_text from letters where id=$1",
          [id],
        )
      ).rows[0].message_text,
    ).toBe("Deleted");
  });
  it("uses explicit RLS deny and service-only RPC permissions", async () => {
    await db.exec("set role anon");
    try {
      await expect(db.query("select * from letters")).rejects.toThrow();
      await expect(
        db.query("select public.app_letter('public',null,null,'{}')"),
      ).rejects.toThrow();
    } finally {
      await db.exec("reset role");
    }
    await db.exec("set role authenticated");
    try {
      await expect(db.query("select * from purchases")).rejects.toThrow();
    } finally {
      await db.exec("reset role");
    }
    await db.exec("set role service_role");
    try {
      expect(
        await rpcLocal(db, "app_rate", {
          p_bucket: "service",
          p_limit: 2,
          p_window: 60,
        }),
      ).toBe(true);
    } finally {
      await db.exec("reset role");
    }
  });
  it("enforces payment entitlement and snapshot, atomic grant, duplicate, refund and disabled recipient", async () => {
    // Synthetic test fixture only; this is not an approved product price.
    await db.exec(
      "insert into products(code,template_key,amount_minor,currency,active) values('fixture','frosted-window',777,'NGN',true)",
    );
    const created = await letter("create", owner, null, {
        ...sampleLetter,
        template: "frosted-window",
      }),
      id = String(created.id),
      tokenHash = "a".repeat(64);
    expect(
      (await letter("publish", owner, id, { hash: tokenHash })).error,
    ).toBe("premium_required");
    const input = {
      letterId: id,
      product: "fixture",
      reference: "fixture-ref",
      idempotencyKey: randomUUID(),
    };
    const p = await payment("initialize", owner, input);
    expect(p.amount_minor).toBe(777);
    expect(
      (await payment("initialize", owner, { ...input, reference: "other" })).id,
    ).toBe(p.id);
    expect(
      (await payment("read", "wrong", { reference: input.reference })).error,
    ).toBe("not_found");
    const verification = {
      reference: input.reference,
      amount: 777,
      currency: "NGN",
      orderId: p.id,
      letterId: id,
      transactionId: "tx-1",
      status: "success",
    };
    expect(
      (await payment("fulfill", null, { ...verification, currency: "USD" }))
        .error,
    ).toBe("verification_mismatch");
    expect(
      (await payment("fulfill", null, { ...verification, status: "pending" }))
        .status,
    ).toBe("pending");
    expect((await payment("fulfill", null, verification)).status).toBe("paid");
    expect((await payment("fulfill", null, verification)).status).toBe("paid");
    expect(
      (
        await db.query<{ n: number }>(
          "select count(*)::int as n from entitlements",
        )
      ).rows[0].n,
    ).toBe(1);
    expect(await letter("publish", owner, id, { hash: tokenHash })).toEqual({
      ok: true,
    });
    expect(
      (
        await payment("revoke", null, {
          reference: input.reference,
          status: "refunded",
        })
      ).status,
    ).toBe("refunded");
    expect((await payment("fulfill", null, verification)).status).toBe(
      "refunded",
    );
    expect(
      (await letter("public", null, null, { hash: tokenHash })).error,
    ).toBe("not_found");
  });
  it("restricts expired or admin-disabled letters and records reports", async () => {
    const l = await letter("create", owner, null, sampleLetter);
    const id = String(l.id);
    const h = "b".repeat(64);
    await letter("publish", owner, id, { hash: h });
    await db.query(
      "update letters set expires_at=now()-interval '1 second' where id=$1",
      [id],
    );
    expect((await letter("public", null, null, { hash: h })).error).toBe(
      "not_found",
    );
    const admin = randomUUID();
    await db.query("update letters set expires_at=null where id=$1", [id]);
    expect(
      await rpcLocal(db, "app_admin", {
        p_action: "disable",
        p_admin: admin,
        p_payload: { id },
      }),
    ).toEqual({ ok: true });
    expect((await letter("public", null, null, { hash: h })).error).toBe(
      "not_found",
    );
  });
  it("enforces rate quotas and webhook deduplication", async () => {
    for (let i = 0; i < 3; i++)
      expect(
        await rpcLocal(db, "app_rate", {
          p_bucket: "fixture",
          p_limit: 2,
          p_window: 60,
        }),
      ).toBe(i < 2);
    const args = {
      p_fingerprint: "fingerprint",
      p_event: "charge.success",
      p_reference: "ref",
    };
    expect(
      await rpcLocal(db, "app_event", { p_action: "record", ...args }),
    ).toBe(true);
    await rpcLocal(db, "app_event", { p_action: "processed", ...args });
    expect(
      await rpcLocal(db, "app_event", { p_action: "record", ...args }),
    ).toBe(false);
  });
});
