import { it, expect } from "vitest";
import { randomUUID } from "node:crypto";
import { createLocalDb, rpcLocal } from "@/shared/infrastructure/database";
it("checks role limits, configured rewards, finance ranges, assets, budgets and audit", async () => {
  const db = await createLocalDb();
  try {
    const admin = randomUUID(),
      member = randomUUID(),
      asset = randomUUID();
    await db.query(
      "insert into auth.users(id,email_confirmed_at) values($1,now()),($2,now())",
      [admin, member],
    );
    await db.query(
      "insert into admin_roles values($1,'super_admin'),($2,'analyst')",
      [admin, member],
    );
    const op = (op: string, extras = {}, p_admin = admin) =>
      rpcLocal(db, "app_management_v27", {
        p_admin,
        p_payload: {
          op,
          currency: "NGN",
          from: "2026-01-01",
          to: "2026-01-31",
          ...extras,
        },
      });
    const edit = { key: "break-the-seal", tier: "classic", cost: 15 };
    expect(await op("experience", { ...edit, cost: 1 })).toEqual({
      error: "invalid_input",
    });
    await op("experience", edit);
    expect(
      (
        await db.query(
          "select credit_cost from reveal_catalogue where key='break-the-seal'",
        )
      ).rows[0],
    ).toMatchObject({ credit_cost: 15 });
    expect(await op("controls", {}, member)).toEqual({
      error: "admin_required",
    });
    expect(await op("insights", {}, member)).toMatchObject({ events: [] });
    await rpcLocal(db, "app_analytics", {
      p_event: "landing_view",
      p_properties: {},
    });
    await db.exec(
      "update analytics_events set created_at='2026-01-31 23:59:59+00'",
    );
    expect(await op("insights", {}, member)).toMatchObject({
      events: [{ event_name: "landing_view", events: 1 }],
    });
    expect(await op("insights", { to: "2026-01-30" }, member)).toMatchObject({
      events: [],
    });
    expect(await op("reconcile")).toMatchObject({ orders: [] });
    await op("rule", { event: "publish_letter", points: 33, limit: 1 });
    const award = () =>
      rpcLocal(db, "app_gamification_v21", {
        p_action: "award_xp",
        p_payload: {
          userId: member,
          eventCode: "publish_letter",
          idempotencyKey: randomUUID(),
        },
      });
    expect(await award()).toMatchObject({ awarded: true });
    expect(await award()).toMatchObject({ reason: "daily_cap" });
    expect((await db.query("select xp_delta from xp_events")).rows).toEqual([
      { xp_delta: 33 },
    ]);
    await db.query(
      "insert into finance_expenses values($1,$2,'2026-01-01','capex','NGN',12000,'Camera',now()),(gen_random_uuid(),$2,'2026-01-01','opex','NGN',500,'Hosting',now())",
      [asset, admin],
    );
    await op("budget", { amount: 3000 });
    const r = await op("asset", { expense: asset, months: 12 });
    expect(r).toMatchObject({
      metrics: {
        opex_minor: 500,
        capex_minor: 12000,
        budgetRemaining_minor: 2500,
        depreciation_minor: 1000,
        operatingProfit_minor: -1500,
        cashMovementEstimate_minor: -12500,
      },
      assets: [{ book_minor: 11000 }],
    });
    expect(
      await op("report", { from: "2026-02-01", to: "2026-02-28" }),
    ).toMatchObject({ metrics: { opex_minor: 0, depreciation_minor: 1000 } });
    expect(
      (
        await db.query(
          "select count(*)::int n from admin_audit_logs where action like 'change_%'",
        )
      ).rows,
    ).toEqual([{ n: 4 }]);
  } finally {
    await db.close();
  }
});
