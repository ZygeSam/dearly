import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { randomBytes, randomUUID } from "node:crypto";
import { createLocalDb, rpcLocal } from "@/shared/infrastructure/database";
import { sampleLetter } from "@/lib/contracts";

let db: Awaited<ReturnType<typeof createLocalDb>>;
const adminId = randomUUID();
const userId = randomUUID();
const owner = "user:" + userId;
let letterId = "";
let packId = "";

const addonsRpc = <T = Record<string, unknown>>(
  action: string,
  payload: Record<string, unknown> = {},
) =>
  rpcLocal<T>(db, "app_addons_v20", {
    p_action: action,
    p_payload: payload,
  });

beforeAll(async () => {
  db = await createLocalDb();
  await db.query(
    "insert into auth.users(id,email,email_confirmed_at) values($1,'a@example.invalid',now()),($2,'u@example.invalid',now())",
    [adminId, userId],
  );
  await db.query(
    "insert into public.admin_roles(user_id,role) values($1,'super_admin')",
    [adminId],
  );
  await db.query(
    `insert into public.products(code, template_key, credits, amount_minor, currency, active)
     values('addon-test-pack', 'wax-seal', 10, 500000, 'NGN', true)
     on conflict(code) do nothing`,
  );
  packId = randomUUID();
  await db.query(
    `insert into public.purchases(
      id, owner_key, product_code, template_key, amount_minor, currency,
      paystack_reference, idempotency_key, credits, duration_days, status, paid_at
    ) values ($1, $2, 'addon-test-pack', 'wax-seal', 500000, 'NGN', $3, $4, 10, 30, 'paid', now())`,
    [packId, owner, "dearly-" + randomBytes(24).toString("hex"), randomUUID()],
  );
  const created = await rpcLocal<{ id: string }>(db, "app_letter_v5", {
    p_action: "create",
    p_owner: owner,
    p_id: null,
    p_payload: { ...sampleLetter, template: "wax-seal" },
  });
  letterId = created.id;
});

afterAll(async () => {
  await db?.close();
});

describe("PRD §9.4 add-on catalogue & point redemption (020)", () => {
  it("exposes all 11 active add-ons in the catalogue", async () => {
    const cat = await addonsRpc<{ items: Array<{ code: string }> }>("catalogue");
    expect(cat.items.length).toBe(11);
    const codes = cat.items.map((i) => i.code);
    expect(codes).toContain("custom-hook");
    expect(codes).toContain("memory-timeline");
    expect(codes).toContain("keepsake-export");
    expect(codes).toContain("extra-recipient");
    expect(codes).toContain("ad-free");
  });

  it("spends promo points first, deducts from point_sources, and prevents duplicate stacking", async () => {
    // Give 1 expiring promo point.
    await db.query(
      "insert into public.point_awards(id, owner_key, points, expires_at) values($1,$2,1,now()+interval '3 days')",
      [randomUUID(), owner],
    );

    // Attach memory-timeline (costs 3 pts -> 1 promo + 2 purchased).
    const res = await addonsRpc<{ id: string; creditsSpent: number }>(
      "attach_with_points",
      {
        owner,
        letterId,
        code: "memory-timeline",
        metadata: {
          entries: [{ date: "2026-12-24", title: "Christmas Eve", note: "First note" }],
        },
      },
    );
    expect(res.creditsSpent).toBe(3);

    // Wallet balance should now be (1 promo + 10 pack) - 3 = 8 remaining (0 bonus, 8 purchased)!
    const wallet = await rpcLocal<{ points: number; bonus: number }>(
      db,
      "app_wallet_v10",
      { p_owner: owner },
    );
    expect(Number(wallet.points)).toBe(8);
    expect(Number(wallet.bonus)).toBe(0);

    // Duplicate single-use add-on rejected.
    const dup = await addonsRpc("attach_with_points", {
      owner,
      letterId,
      code: "memory-timeline",
    });
    expect(dup.error).toBe("already_entitled");

    // Multi-seat extra-recipient (2 pts) can be added more than once.
    const r1 = await addonsRpc<{ id: string }>("attach_with_points", {
      owner,
      letterId,
      code: "extra-recipient",
      metadata: { label: "Sibling 1" },
    });
    const r2 = await addonsRpc<{ id: string }>("attach_with_points", {
      owner,
      letterId,
      code: "extra-recipient",
      metadata: { label: "Sibling 2" },
    });
    expect(r1.id).not.toBe(r2.id);

    // Update payload metadata cleanly.
    const upd = await addonsRpc("update_payload", {
      owner,
      id: res.id,
      metadata: { entries: [{ date: "2026-12-25", title: "Christmas Day" }] },
    });
    expect(upd.ok).toBe(true);
  });

  it("revokes add-ons funded by a refunded purchase pack", async () => {
    await db.query(
      "update public.purchases set status='refunded', updated_at=now() where id=$1",
      [packId],
    );
    const list = await addonsRpc<{ items: unknown[] }>("list_for_letter", {
      owner,
      letterId,
    });
    expect(list.items.length).toBe(0);
  });

  it("allows pricing/super admins to configure add-ons and blocks anon/authenticated", async () => {
    const denied = await addonsRpc("admin_upsert", {
      admin: userId,
      code: "custom-hook",
      creditCost: 2,
    });
    expect(denied.error).toBe("admin_required");

    const ok = await addonsRpc("admin_upsert", {
      admin: adminId,
      code: "custom-hook",
      creditCost: 2,
      active: true,
    });
    expect(ok.ok).toBe(true);

    await expect(
      db.exec("set role anon; select public.app_addons_v20('catalogue','{}')"),
    ).rejects.toThrow();
    await db.exec("reset role");
    await expect(
      db.exec("set role authenticated; select * from public.letter_addons"),
    ).rejects.toThrow();
    await db.exec("reset role");
  });
});
