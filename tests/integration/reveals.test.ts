import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { randomBytes, randomUUID } from "node:crypto";
import { createLocalDb, rpcLocal } from "@/shared/infrastructure/database";
import { sampleLetter } from "@/lib/contracts";

let db: Awaited<ReturnType<typeof createLocalDb>>;
const adminId = randomUUID();
const userId = randomUUID();
const owner = "user:" + userId;
let letterId = "";

const revRpc = <T = Record<string, unknown>>(
  action: string,
  payload: Record<string, unknown> = {},
) =>
  rpcLocal<T>(db, "app_reveals_v25", {
    p_action: action,
    p_payload: payload,
  });

beforeAll(async () => {
  db = await createLocalDb();
  await db.query(
    "insert into auth.users(id,email,email_confirmed_at) values($1,'r-admin@example.invalid',now()),($2,'r-user@example.invalid',now())",
    [adminId, userId],
  );
  await db.query(
    "insert into public.admin_roles(user_id,role) values($1,'super_admin')",
    [adminId],
  );
  await db.query(
    `insert into public.products(code, template_key, credits, amount_minor, currency, active)
     values('rev-pack', 'wax-seal', 50, 250000, 'NGN', true)
     on conflict(code) do nothing`,
  );
  await db.query(
    `insert into public.purchases(
      id, owner_key, product_code, template_key, amount_minor, currency,
      paystack_reference, idempotency_key, credits, duration_days, status, paid_at
    ) values ($1, $2, 'rev-pack', 'wax-seal', 250000, 'NGN', $3, $4, 50, 30, 'paid', now())`,
    [
      randomUUID(),
      owner,
      "dearly-" + randomBytes(24).toString("hex"),
      randomUUID(),
    ],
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

describe("63-Reveal Marketplace & Personalization (025)", () => {
  it("lists all 63 reveals across 5 directions and 5 flagship experiences", async () => {
    const cat = await revRpc<{
      items: Array<{
        key: string;
        direction: string;
        creditCost: number;
        isFlagship: boolean;
      }>;
    }>("catalogue");
    for (const [cost, count] of [
      [10, 45],
      [15, 15],
      [20, 3],
    ])
      expect(cat.items.filter((i) => i.creditCost === cost)).toHaveLength(
        count,
      );
    expect(cat.items.length).toBe(63);
    expect(cat.items.filter((i) => i.isFlagship).length).toBe(5);
    expect(new Set(cat.items.map((i) => i.direction)).size).toBe(5);
  });

  it("charges the listed price once per letter and experience", async () => {
    const seal = await revRpc<{ ok: boolean; creditCost: number }>(
      "set_letter_reveal",
      {
        owner,
        letterId,
        revealKey: "break-the-seal",
        revealConfig: { greeting: "Just for you" },
      },
    );
    expect(seal.ok).toBe(true);
    expect(seal.creditCost).toBe(15);

    // Unlock Royal Dispatch (10 credits).
    const sigRes = await revRpc<{ ok: boolean; creditCost: number }>(
      "set_letter_reveal",
      {
        owner,
        letterId,
        revealKey: "royal-dispatch",
        revealConfig: { recipientTitle: "Her Majesty", accentColor: "#b8860b" },
      },
    );
    expect(sigRes.ok).toBe(true);
    expect(sigRes.creditCost).toBe(10);

    // Wallet should now have 50 - 15 - 10 = 25 credits.
    const wallet1 = await rpcLocal<{ points: number }>(db, "app_wallet_v10", {
      p_owner: owner,
    });
    expect(Number(wallet1.points)).toBe(25);

    // Re-applying Royal Dispatch on the same letter does NOT charge again.
    await revRpc("set_letter_reveal", {
      owner,
      letterId,
      revealKey: "royal-dispatch",
      revealConfig: { recipientTitle: "Your Highness" },
    });
    const wallet2 = await rpcLocal<{ points: number }>(db, "app_wallet_v10", {
      p_owner: owner,
    });
    expect(Number(wallet2.points)).toBe(25);
  });

  it("exposes admin reveal summary and blocks anon/authenticated access", async () => {
    const denied = await revRpc("admin_summary", { admin: userId });
    expect(denied.error).toBe("admin_required");

    const sum = await revRpc<{ totalReveals: number; unlockedLetters: number }>(
      "admin_summary",
      { admin: adminId },
    );
    expect(sum.totalReveals).toBe(63);
    expect(sum.unlockedLetters).toBe(2);

    await expect(
      db.exec("set role anon; select public.app_reveals_v25('catalogue','{}')"),
    ).rejects.toThrow();
    await db.exec("reset role");
    await expect(
      db.exec("set role authenticated; select * from public.reveal_unlocks"),
    ).rejects.toThrow();
    await db.exec("reset role");
  });
});
