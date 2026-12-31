import { it, expect } from "vitest";
import { randomUUID } from "node:crypto";
import { createLocalDb, rpcLocal } from "@/shared/infrastructure/database";
it("restricts console records, supports audits, lockouts and atomic awards", async () => {
  const db = await createLocalDb();
  try {
    const admin = randomUUID(),
      user = randomUUID(),
      other = randomUUID();
    for (const id of [admin, user, other])
      await db.query(
        "insert into auth.users(id,email,email_confirmed_at) values($1,$2,now())",
        [id, id + "@example.test"],
      );
    await db.query(
      "insert into admin_roles(user_id,role) values($1,'super_admin')",
      [admin],
    );
    expect(await rpcLocal(db,"app_infrastructure_v39",{p_admin:user})).toEqual({error:"admin_required"});expect(await rpcLocal(db,"app_infrastructure_v39",{p_admin:admin})).toMatchObject({checks:[],jobs:[],devices:0,unprotected:0});
    const run = (
      section: string,
      payload: object = {},
      actor: string | null = admin,
    ) =>
      rpcLocal<Record<string, unknown>>(db, "app_console_v37", {
        p_admin: actor,
        p_payload: { section, ...payload },
      });
    expect(await run("members", {}, user)).toHaveProperty("error");
    expect(await run("authorize_access", { user: admin })).toHaveProperty(
      "error",
    );
    for (const key of [
      "catalogue",
      "members",
      "guests",
      "letters",
      "payments",
      "responses",
      "audit",
    ])
      expect(await run(key)).toHaveProperty("rows");
    expect(await run("alerts")).toHaveProperty("open", 0);
    await run("ip", { ip: "192.0.2.1", owner: "d".repeat(64) }, null);
    expect(JSON.stringify(await run("guests"))).toContain("192.0.2.1");
    await db.exec("update guest_networks set seen_at=now()-interval '31 days'");
    await run("cleanup", {}, null);
    expect((await db.query("select * from guest_networks")).rows).toHaveLength(
      0,
    );
    await db.exec(
      "insert into login_failures(bucket,locked_until) values('test',now()+interval '1 minute')",
    );
    expect(await run("locks", { keys: ["test"] })).toHaveProperty("test");
    const award = (user: string) => ({
      id: randomUUID(),
      user,
      points: 12,
      expiry: new Date(Date.now() + 86400000).toISOString(),
      reason: "Appreciation",
    });
    const first = award(user);
    expect(
      await run("batch", { awards: [first, award(randomUUID())] }),
    ).toHaveProperty("error");
    expect(
      await run("batch", { awards: [first, award(other)] }),
    ).toHaveProperty("ok", true);
    expect(await run("batch", { awards: [first] })).toHaveProperty("error");
    await db.query(
      "update auth.users set banned_until=now()+interval '1 year' where id=$1",
      [user],
    );
    await db.query(
      "insert into account_sessions(session_hash,user_id,expires_at) values(repeat('e',64),$1,now()+interval '1 day')",
      [user],
    );
    await run("access_done", { user, block: true, reason: "test" });
    expect(
      (
        await db.query("select * from account_sessions where user_id=$1", [
          user,
        ])
      ).rows,
    ).toHaveLength(0);
    expect(JSON.stringify(await run("members"))).toContain("Blocked");
    expect(
      (await db.query("select app_active_account_v4($1) as active", [user]))
        .rows[0],
    ).toEqual({ active: false });
    expect(JSON.stringify(await run("audit"))).toContain(
      user + "@example.test",
    );
  } finally {
    await db.close();
  }
}, 30000);
