import { it, expect } from "vitest";
import { randomUUID } from "node:crypto";
import { createLocalDb, rpcLocal } from "@/shared/infrastructure/database";
import { mailbox, taggedGmail, safeForm } from "@/lib/form-input";
it("scopes aliases to consumer Gmail and rejects unsafe input", () => {
  expect(mailbox("A.b+tag@googlemail.com")).toBe("ab@gmail.com");
  expect(taggedGmail("a+tag@GMAIL.COM")).toBe(true);
  expect(mailbox("a.b+work@company.test")).toBe("a.b+work@company.test");
  expect(safeForm({ nested: ["Hello\nworld \u2764"] })).toBe(true);
  expect(safeForm(JSON.parse('{"__proto__":1}'))).toBe(false);
  expect(safeForm({ a: ["\u0000"] })).toBe(false);
  expect(safeForm({ a: "\ud800" })).toBe(false);
});
it("enforces mailbox uniqueness, serializes attempts, audits policy and unlocks on expiry and recovery", async () => {
  const db = await createLocalDb();
  try {
    const admin = randomUUID(),
      bucket = "a".repeat(43),
      ticket = randomUUID();
    const run = (p_action: string, extra = {}) =>
      rpcLocal(db, "app_login_guard_v33", {
        p_action,
        p_payload: { bucket, ticket, ...extra },
      });
    await db.query(
      "insert into auth.users(id,email) values($1,'amy.smith@gmail.com')",
      [admin],
    );
    for (const email of [
      "amysmith@googlemail.com",
      "amy.smith+spam@gmail.com",
      "bob+tag@gmail.com",
    ])
      await expect(
        db.query("insert into auth.users(id,email) values($1,$2)", [
          randomUUID(),
          email,
        ]),
      ).rejects.toThrow();
    await db.query(
      "insert into auth.users(id,email) values($1,'bob+tag@example.org')",
      [randomUUID()],
    );
    expect(await run("policy", { admin })).toEqual({ error: "admin_required" });
    await db.query(
      "insert into public.admin_roles(user_id,role) values($1,'super_admin')",
      [admin],
    );
    expect(
      await run("configure", {
        admin,
        attempts: 3,
        window_minutes: 8,
        lock_minutes: 4,
      }),
    ).toMatchObject({ attempts: 3, lock_minutes: 4 });
    expect(await run("begin")).toEqual({});
    expect(await run("begin", { ticket: randomUUID() })).toEqual({
      error: "rate_limited",
    });
    await run("cancel");
    for (let i = 0; i < 3; i++) {
      expect(await run("begin")).toEqual({});
      expect(await run("fail")).toEqual(
        i === 2 ? { error: "account_locked" } : {},
      );
    }
    expect(await run("begin")).toEqual({ error: "account_locked" });
    await db.exec(
      "update login_failures set locked_until=now()-interval '1 minute'",
    );
    expect(await run("begin")).toEqual({});
    await run("success");
    expect(await run("begin")).toEqual({});
    await run("reset");
    expect((await db.query("select * from login_failures")).rows).toHaveLength(
      0,
    );
    expect(
      (
        await db.query(
          "select * from admin_audit_logs where action='change_login_policy'",
        )
      ).rows,
    ).toHaveLength(1);
  } finally {
    await db.close();
  }
}, 60000);
