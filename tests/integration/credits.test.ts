import { vi, beforeAll, afterAll, it, expect } from "vitest";
import { randomUUID, randomBytes } from "node:crypto";
import { readFile } from "node:fs/promises";
import {
  memberOrderReference,
  usedExtensions,
  memberOrders,
  memberDisplayName,
  createLocalDb,
  rpcLocal,
} from "@/shared/infrastructure/database";
import { sampleLetter, type CatalogueItem } from "@/lib/contracts";
let db: Awaited<ReturnType<typeof createLocalDb>>;
const rpc = (name: string, args: Record<string, unknown>) =>
  rpcLocal<Record<string, unknown>>(db, name, args);
const hash = () => randomBytes(32).toString("hex");
const draft = async (owner: string) =>
  String(
    (
      await rpc("app_letter_v5", {
        p_action: "create",
        p_owner: owner,
        p_payload: { ...sampleLetter, template: "wax-seal" },
      })
    ).id,
  );
const usage = (owner: string) =>
  rpc("app_credit_usage_v9", { p_owner: owner, p_limit: 1 });
const publish = (owner: string, id: string, limit = 0) =>
  rpc("app_publish_letter_v9", {
    p_owner: owner,
    p_id: id,
    p_hash: hash(),
    p_free_duration_seconds: 90,
    p_trial_limit: limit,
  });
const payment = (owner: string, action: string, payload: object) =>
  rpc("app_payment_v10", {
    p_owner: owner,
    p_action: action,
    p_payload: payload,
  });
async function buy(owner: string, id: string, quantity: number) {
  const items = await rpcLocal<CatalogueItem[]>(db, "app_catalogue_v9", {
    p_market: "NG",
  });
  const item = items.find((i) => i.credits === quantity)!;
  const reference = "dearly-" + randomBytes(24).toString("hex");
  const order = await payment(owner, "initialize", {
    reference,
    letterId: id,
    market: "NG",
    currency: "NGN",
    product: item.code,
    priceVersionId: item.priceVersionId,
    idempotencyKey: randomUUID(),
  });
  if (order.error) return order;
  expect(order.credits).toBe(quantity);
  const verified = {
    reference,
    letterId: id,
    amount: item.amountMinor,
    orderId: order.id,
    currency: "NGN",
    status: "success",
    transactionId: randomUUID(),
  };
  for (let i = 0; i < 2; i++)
    expect((await payment(owner, "fulfill", verified)).status).toBe("paid");
  return order;
}
beforeAll(async () => {
  db = await createLocalDb();
  await db.exec(await readFile("scripts/sandbox-prices.sql", "utf8"));
});
afterAll(async () => {
  await db?.close();
});
it("restricts guest bundles and spends one credit exactly once without counting it as free", async () => {
  const owner = hash(),
    id = await draft(owner);
  expect((await buy(owner, id, 5)).error).toBe("sign_in_required");
  await buy(owner, id, 1);
  expect((await usage(owner)).credits).toBe(1);
  const other = await draft(owner);
  const results = await Promise.all([
    publish(owner, id),
    publish(owner, other),
  ]);
  expect(results.filter((x) => x.expiresAt)).toHaveLength(1);
  expect(results.filter((x) => x.error === "trial_limit_reached")).toHaveLength(
    1,
  );
  expect(await usage(owner)).toEqual({ remaining: 1, used: 0, limit: 1 });
});
it("keeps free sends separate and revokes only links funded by a refunded pack", async () => {
  const uid = randomUUID(),
    owner = "user:" + uid;
  await db.query(
    "insert into auth.users(id,email_confirmed_at) values($1,now())",
    [uid],
  );
  const first = await draft(owner),
    second = await draft(owner);
  const order = await buy(owner, first, 5);
  expect((await publish(owner, first, 1)).expiresAt).toBeTruthy();
  expect(await usage(owner)).toMatchObject({ credits: 5, remaining: 0 });
  expect((await publish(owner, second, 1)).expiresAt).toBeNull();
  expect(await usage(owner)).toMatchObject({ credits: 4, remaining: 0 });
  expect(
    await payment(owner, "revoke", {
      reference: order.paystack_reference,
      status: "refunded",
    }),
  ).toEqual({ status: "refunded" });
  expect((await usage(owner)).credits).toBeUndefined();
  for (const [id, status] of [
    [first, "published"],
    [second, "disabled"],
  ]) {
    expect(
      (await db.query("select status from letters where id=$1", [id])).rows[0],
    ).toEqual({ status });
  }
});

const wallet = (owner: string) => rpc("app_wallet_v10", { p_owner: owner });
it("tops up without a draft and records spending and refund once", async () => {
  const uid = randomUUID(),
    owner = "user:" + uid;
  await db.query(
    "insert into auth.users(id,email_confirmed_at) values($1,now())",
    [uid],
  );
  expect((await buy(hash(), "wallet", 1)).error).toBe("sign_in_required");
  const order = await buy(owner, "wallet", 5);
  expect(
    (await payment(owner, "read", { reference: order.paystack_reference }))
      .letter_id,
  ).toBe("wallet");
  expect(await wallet(owner)).toMatchObject({
    points: 5,
    history: [{ delta: 5 }],
    pending: null,
  });
  expect(await wallet("user:" + randomUUID())).toMatchObject({
    points: 0,
    history: [],
  });
  expect((await publish(owner, await draft(owner))).expiresAt).toBeNull();
  expect(await wallet(owner)).toMatchObject({
    points: 4,
    history: [{ delta: -1 }, { delta: 5 }],
  });
  await payment(owner, "revoke", {
    reference: order.paystack_reference,
    status: "refunded",
  });
  expect(await wallet(owner)).toMatchObject({
    points: 0,
    history: [{ delta: -4 }, { delta: -1 }, { delta: 5 }],
  });
});

it("restricts private responses to active links, sends once and supports blocking", async () => {
  const members = [randomUUID(), randomUUID(), randomUUID()];
  for (const id of members)
    await db.query(
      "insert into auth.users(id,email_confirmed_at,email) values($1,now(),'test@example.org')",
      [id],
    );
  const [creator, author, other] = members.map((id) => "user:" + id);
  const send = (p_owner: string, p_action: string, p_payload: object = {}) =>
    rpc("app_response_v11", { p_owner, p_action, p_payload });
  const id = await draft(creator),
    token = hash();
  await rpc("app_publish_letter_v9", {
    p_owner: creator,
    p_id: id,
    p_hash: token,
    p_free_duration_seconds: 300,
    p_trial_limit: 1,
  });
  const payload = { hash: token, body: "Thank you!" };
  await db.exec("update mail_settings set enabled_since=now()");
  await send(creator, "settings", { enabled: true, email: true });
  expect((await send(author, "send", { ...payload, hash: hash() })).error).toBe(
    "not_found",
  );
  expect((await send(hash(), "send", payload)).error).toBe("sign_in_required");
  expect((await send(creator, "send", payload)).error).toBe("not_found");
  expect(await send(author, "send", payload)).toEqual({ ok: true });
  expect(await send(author, "send", payload)).toEqual({ alreadySent: true });
  expect(
    (await db.query("select id from mail_outbox where kind='response'")).rows,
  ).toHaveLength(1);
  expect((await send(other, "list")).items).toEqual([]);
  const items = (await send(creator, "list")).items as {
    id: string;
    body: string;
  }[];
  expect(items[0].body).toBe(payload.body);
  expect((await send(other, "hide", { id: items[0].id })).error).toBe(
    "not_found",
  );
  await send(creator, "block", { id: items[0].id });
  expect((await send(author, "send", payload)).error).toBe("not_found");
  expect((await send(creator, "list")).items).toEqual([]);
  await send(creator, "settings", { enabled: false, email: false });
  expect((await send(other, "send", payload)).error).toBe("not_found");
  await db.query("update letters set status='deleted' where id=$1", [id]);
  expect(
    (await db.query("select id from letter_responses where letter_id=$1", [id]))
      .rows,
  ).toEqual([]);
});

it("limits pricing to authorized roles, audits changes and isolates markets", async () => {
  const uid = randomUUID();
  await db.query(
    "insert into auth.users(id,email_confirmed_at) values($1,now())",
    [uid],
  );
  const price = {
    product: "wax-five",
    amount: 15000,
    days: 14,
    market: "GH",
    currency: "GHS",
    enabled: true,
  };
  const act = (p_action: string, p_payload: object) =>
    rpc("app_admin_v12", { p_admin: uid, p_action, p_payload });
  expect((await act("price", price)).error).toBe("admin_required");
  await db.query(
    "insert into admin_roles(user_id,role) values($1,'pricing_admin')",
    [uid],
  );
  expect((await act("price", price)).id).toBeTruthy();
  expect(await act("list", {})).toMatchObject({
    purchases: [],
    letters: [],
    reports: [],
  });
  const catalogue = (market: string) =>
    rpcLocal<CatalogueItem[]>(db, "app_catalogue_v9", { p_market: market });
  expect(await catalogue("GH")).toMatchObject([
    { amountMinor: 15000, durationDays: 14 },
  ]);
  await act("price", {
    ...price,
    enabled: false,
    effective: "2099-01-01T00:00:00Z",
  });
  expect(await catalogue("GH")).toHaveLength(1);
  await act("price", { ...price, enabled: false });
  expect(await catalogue("GH")).toEqual([]);
  const nigeria = await catalogue("NG");
  expect(nigeria).toHaveLength(5);
  expect(nigeria).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        template: "frosted-window",
        amountMinor: 100000,
        credits: 0,
      }),
      expect.objectContaining({
        template: "christmas-tree",
        amountMinor: 150000,
        credits: 0,
      }),
    ]),
  );
  expect(
    (
      await db.query("select id from admin_audit_logs where admin_user_id=$1", [
        uid,
      ])
    ).rows,
  ).toHaveLength(3);
});

it("spends expiring awards before purchases and reverses only a refunded extension", async () => {
  const uid = randomUUID(),
    owner = "user:" + uid;
  await db.query(
    "insert into auth.users(id,email_confirmed_at) values($1,now())",
    [uid],
  );
  const order = await buy(owner, "wallet", 1);
  const award = {
    id: randomUUID(),
    user: uid,
    points: 1,
    expiry: "2099-12-31T00:00:00Z",
  };
  const grant = () => rpc("app_award_v13", { p_admin: uid, p_payload: award });
  expect((await grant()).error).toBe("admin_required");
  await db.query(
    "insert into admin_roles(user_id,role) values($1,'super_admin')",
    [uid],
  );
  expect(await grant()).toEqual({ ok: true });
  expect((await grant()).error).toBe("idempotency_conflict");
  expect(await wallet(owner)).toMatchObject({ points: 2, bonus: 1 });
  const id = await draft(owner);
  expect((await publish(owner, id)).expiresAt).toBeTruthy();
  expect(await wallet(owner)).toMatchObject({ points: 1, bonus: 0 });
  const expiry = async () =>
    (await db.query("select expires_at,status from letters where id=$1", [id]))
      .rows[0];
  const original = await expiry();
  const extend = (user: string) =>
    rpc("app_extend_v13", { p_owner: user, p_id: id, p_days: 7 });
  expect((await extend("user:" + randomUUID())).error).toBeTruthy();
  expect(await extend(owner)).toEqual({ ok: true });
  expect((await extend(owner)).error).toBe("already_entitled");
  expect(await expiry()).not.toEqual(original);
  expect(await wallet(owner)).toMatchObject({ points: 0 });
  expect((await usage(owner)).credits).toBeUndefined();
  await payment(owner, "revoke", {
    reference: order.paystack_reference,
    status: "refunded",
  });
  expect(await expiry()).toEqual(original);
});

it("creates a new regional pack and rejects duplicate product codes", async () => {
  const uid = randomUUID();
  await db.query(
    "insert into auth.users(id,email_confirmed_at) values($1,now())",
    [uid],
  );
  await db.query(
    "insert into admin_roles(user_id,role) values($1,'pricing_admin')",
    [uid],
  );
  const create = () =>
    rpc("app_admin_v12", {
      p_admin: uid,
      p_action: "price",
      p_payload: {
        market: "KE",
        currency: "KES",
        product: "wax-ten",
        days: 14,
        enabled: true,
        newPoints: 10,
        amount: 50000,
      },
    });
  expect((await create()).id).toBeTruthy();
  expect((await create()).error).toBe("idempotency_conflict");
  expect(
    await rpcLocal(db, "app_catalogue_v9", { p_market: "KE" }),
  ).toMatchObject([{ credits: 10, durationDays: 14 }]);
});

it("keeps a member's paid link and archive after spending the last point, without using their free send", async () => {
  const uid = randomUUID(),
    owner = "user:" + uid;
  await db.query(
    "insert into auth.users(id,email_confirmed_at) values($1,now())",
    [uid],
  );
  await buy(owner, "wallet", 1);
  const id = await draft(owner),
    token = hash();
  expect(await usage(owner)).toMatchObject({
    purchasedPoints: 1,
    remaining: 1,
  });
  const paid = (letter: string) =>
    rpc("app_publish_letter_v14", {
      p_owner: owner,
      p_id: letter,
      p_hash: token,
      p_free_duration_seconds: 604800,
      p_trial_limit: 1,
      p_paid_only: true,
    });
  expect(await paid(id)).toEqual({ expiresAt: null });
  expect(await usage(owner)).toEqual({ remaining: 1, limit: 1, used: 0 });
  expect(await wallet(owner)).toMatchObject({ points: 0 });
  const other = await draft(owner);
  expect((await paid(other)).error).toBe("trial_limit_reached");
  expect((await publish(owner, other, 1)).expiresAt).toBeTruthy();
  await db.query(
    "update letters set published_at=now()-interval '2 years' where id=$1",
    [id],
  );
  expect(
    (await db.query("select app_valid_letter_v2($1) id", [token])).rows[0],
  ).toEqual({ id });
  const archive = await rpc("app_letter_v5", {
    p_owner: owner,
    p_action: "list",
    p_payload: { limit: 25 },
  });
  expect(archive.items).toEqual(
    expect.arrayContaining([expect.objectContaining({ id, expires_at: null })]),
  );
});

it("protects operations and traces points without exposing guest keys or response text", async () => {
  const uid = randomUUID(),
    owner = "user:" + uid,
    guest = hash();
  await db.query(
    "insert into auth.users(id,email,email_confirmed_at) values($1,'ops@example.org',now())",
    [uid],
  );
  const read = (section: string) =>
    rpc("app_operations_v15", {
      p_admin: uid,
      p_payload: { section, days: 0 },
    });
  expect((await read("overview")).error).toBe("admin_required");
  await db.query(
    "insert into admin_roles(user_id,role) values($1,'super_admin')",
    [uid],
  );
  await draft(guest);
  await buy(owner, "wallet", 5);
  await publish(owner, await draft(owner));
  const overview = await read("overview");
  expect(overview.packs).toBeGreaterThan(0);
  expect(overview.paidLetters).toBeGreaterThan(0);
  expect(overview.daily).toHaveLength(14);
  for (const view of [
    "members",
    "guests",
    "letters",
    "payments",
    "audit",
    "responses",
  ]) {
    const data = await read(view);
    expect(Array.isArray(data.rows)).toBe(true);
    expect(JSON.stringify(data)).not.toContain(guest);
    expect(JSON.stringify(data)).not.toContain("Thank you!");
  }
});
it("queues only opted-in response alerts, scopes subscriptions and consumes a lease once", async () => {
  const uid = randomUUID(),
    other = randomUUID(),
    owner = "user:" + uid;
  for (const id of [uid, other])
    await db.query(
      "insert into auth.users(id,email,email_confirmed_at) values($1,'inbox@example.org',now())",
      [id],
    );
  await db.exec("update mail_settings set enabled_since=null");
  const notify = (
    p_action: string,
    p_payload: object = {},
    p_owner: string | null = owner,
  ) => rpc("app_notifications_v15", { p_action, p_owner, p_payload });
  const sub = {
    endpoint: "https://fcm.googleapis.com/test",
    keys: { auth: "test", p256dh: "test" },
  };
  expect((await notify("subscribe", sub)).subscribed).toBe(true);
  expect((await notify("subscribe", sub, "user:" + other)).error).toBe(
    "identity_changed",
  );
  const id = await draft(owner),
    token = hash();
  await rpc("app_publish_letter_v9", {
    p_owner: owner,
    p_id: id,
    p_hash: token,
    p_free_duration_seconds: 300,
    p_trial_limit: 1,
  });
  await rpc("app_response_v11", {
    p_action: "settings",
    p_owner: owner,
    p_payload: { enabled: true, email: true },
  });
  await rpc("app_response_v11", {
    p_action: "send",
    p_owner: "user:" + other,
    p_payload: { hash: token, body: "Test private text" },
  });
  let seen = 0;
  for (let i = 0; i < 2; i++) {
    const job = await notify("claim", { testInbox: "inbox@example.org" }, null);
    expect(JSON.stringify(job)).not.toContain("Test private text");
    if (job.email) seen++;
    const result = { id: job.id, lease: job.lease, state: "accepted" };
    expect((await notify("finish", result, null)).saved).toBe(true);
    expect((await notify("finish", result, null)).saved).toBe(false);
  }
  expect(seen).toBe(1);
  expect((await notify("unsubscribe", sub)).subscribed).toBe(false);
});

it.each(["frosted-window", "christmas-tree"])(
  "keeps %s purchases separate from wallet points and other drafts",
  async (template) => {
    const uid = randomUUID(),
      owner = "user:" + uid;
    await db.query(
      "insert into auth.users(id,email_confirmed_at) values($1,now())",
      [uid],
    );
    const create = async () =>
      String(
        (
          await rpc("app_letter_v5", {
            p_action: "create",
            p_owner: owner,
            p_payload: { ...sampleLetter, template },
          })
        ).id,
      );
    const id = await create(),
      other = await create();
    const item = (
      await rpcLocal<CatalogueItem[]>(db, "app_catalogue_v9", {
        p_market: "NG",
      })
    ).find((x) => x.template === template)!;
    await buy(owner, "wallet", 1);
    expect((await publish(owner, id)).error).toBe("premium_required");
    const reference = "dearly-" + randomBytes(24).toString("hex");
    const order = await payment(owner, "initialize", {
      reference,
      letterId: id,
      market: "NG",
      currency: "NGN",
      product: item.code,
      priceVersionId: item.priceVersionId,
      idempotencyKey: randomUUID(),
    });
    expect(order.amount_minor).toBe(item.amountMinor);
    const proof = {
      reference,
      letterId: id,
      amount: item.amountMinor,
      orderId: order.id,
      currency: "NGN",
      status: "success",
      transactionId: randomUUID(),
    };
    expect(
      (await payment(owner, "fulfill", { ...proof, letterId: other })).error,
    ).toBe("verification_mismatch");
    for (let i = 0; i < 2; i++)
      expect((await payment(owner, "fulfill", proof)).status).toBe("paid");
    expect((await publish(owner, id)).expiresAt).toBeNull();
    expect((await publish(owner, other)).error).toBe("premium_required");
    expect((await wallet(owner)).points).toBe(1);
  },
);

it("limits order recovery to the buyer and reads the one-time extension ledger", async () => {
  vi.stubGlobal("dearlyDatabase", Promise.resolve(db));
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "");
  vi.stubEnv("DATABASE_PROVIDER", "pglite");
  try {
    const uid = randomUUID(),
      owner = "user:" + uid,
      other = randomUUID();
    await db.query(
      "insert into auth.users(id,email_confirmed_at) values($1,now()),($2,now())",
      [uid, other],
    );
    const order = await buy(owner, "wallet", 5);
    expect(await memberOrderReference(uid, String(order.id))).toBe(
      order.paystack_reference,
    );
    await expect(
      memberOrderReference(other, String(order.id)),
    ).rejects.toMatchObject({ code: "not_found" });
    expect(await memberOrders("user:" + other, 0)).toEqual([]);
    const [receipt] = await memberOrders(owner, 0);
    expect(receipt.id).toBe(order.id);
    expect(receipt).not.toHaveProperty("paystack_reference");
    expect(await memberDisplayName(uid, "Ada")).toBe("Ada");
    expect(await memberDisplayName(other)).toBe("");
    const id = await draft(owner);
    await publish(owner, id, 1);
    expect(await usedExtensions([id])).toEqual(new Set());
    expect(
      await rpc("app_extend_v13", { p_owner: owner, p_id: id, p_days: 7 }),
    ).toEqual({ ok: true });
    expect(await usedExtensions([id, randomUUID()])).toEqual(new Set([id]));
  } finally {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  }
});
