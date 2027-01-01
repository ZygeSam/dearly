import { it, expect } from "vitest";
import { randomUUID } from "node:crypto";
import { createLocalDb, rpcLocal } from "@/shared/infrastructure/database";
it("protects private tickets, checks revisions, audits replies and counts ordered journeys", async () => {
  const db = await createLocalDb();
  try {
    const admin = randomUUID(),
      hash = "a".repeat(64);
    await db.query("insert into auth.users(id) values($1)", [admin]);
    await db.query(
      "insert into admin_roles(user_id,role) values($1,'super_admin')",
      [admin],
    );
    const run = (
      p_action: string,
      p_data: object = {},
      p_admin: string | null = null,
    ) =>
      rpcLocal<{ rows: { id: string }[]; creator: number[]; fresh: number }>(
        db,
        "app_support_v41",
        { p_admin, p_action, p_data },
      );
    expect(
      await run("submit", {
        category: "suggestion",
        message: "Please add new themes",
        hash,
        email: "reader@example.org",
      }),
    ).toEqual({ ok: true });
    expect(await run("lookup", { hash: "b".repeat(64) })).toHaveProperty(
      "error",
    );
    expect(await run("list")).toHaveProperty("error");
    const list = await run("list", { query: "themes", offset: 0 }, admin);
    expect(list.fresh).toBe(1);
    expect(list.rows[0]).not.toHaveProperty("receipt_hash");
    const change = {
      id: list.rows[0].id,
      revision: 0,
      status: "answered",
      reply: "Thank you!",
    };
    expect(await run("save", change, randomUUID())).toHaveProperty("error");
    expect(await run("save", change, admin)).toEqual({ ok: true });
    expect(await run("save", change, admin)).toEqual({ conflict: true });
    const reply = await run("lookup", { hash });
    expect(reply).toMatchObject({ status: "answered", reply: "Thank you!" });
    expect(reply).not.toHaveProperty("email");
    expect(
      (
        await db.query(
          "select id from admin_audit_logs where action='support_update'",
        )
      ).rows.length,
    ).toBe(1);
    await db.exec(
      `insert into analytics_events(event_name,properties) values ('landing_view','{\"journey\":\"a\"}'),('write_click','{\"journey\":\"a\"}'),('preview_started','{\"journey\":\"a\"}')`,
    );
    expect((await run("funnel", { days: 30 }, admin)).creator).toEqual([
      1, 1, 0, 0, 0, 0,
    ]);
    expect(await run("funnel", { days: 30 })).toHaveProperty("error");
  } finally {
    await db.close();
  }
});
