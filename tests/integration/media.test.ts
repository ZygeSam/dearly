import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { createLocalDb, rpcLocal } from "@/shared/infrastructure/database";
import { sampleLetter } from "@/lib/contracts";

let db: Awaited<ReturnType<typeof createLocalDb>>;
const adminId = randomUUID();
const userId = randomUUID();
const owner = "user:" + userId;
let letterId = "";

const mediaRpc = <T = Record<string, unknown>>(
  action: string,
  payload: Record<string, unknown> = {},
) =>
  rpcLocal<T>(db, "app_media_v26", {
    p_action: action,
    p_payload: payload,
  });

beforeAll(async () => {
  db = await createLocalDb();
  await db.query(
    "insert into auth.users(id,email,email_confirmed_at) values($1,'m-admin@example.invalid',now()),($2,'m-user@example.invalid',now())",
    [adminId, userId],
  );
  await db.query(
    "insert into public.admin_roles(user_id,role) values($1,'super_admin')",
    [adminId],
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

describe("PRD §14 Media Storage & Keepsakes (026)", () => {
  it("enforces image size limit, reserves & confirms uploads, and enforces per-letter cap", async () => {
    const tooBig = await mediaRpc("reserve_upload", {
      owner,
      letterId,
      kind: "image",
      mimeType: "image/jpeg",
      byteSize: 2 * 1024 * 1024 + 100,
      objectKey: "media/test/big.jpg",
    });
    expect(tooBig.error).toBe("payload_too_large");

    const assetIds: string[] = [];
    for (let i = 1; i <= 5; i++) {
      const res = await mediaRpc<{ id: string }>("reserve_upload", {
        owner,
        letterId,
        kind: "image",
        mimeType: "image/webp",
        byteSize: 500000,
        objectKey: `media/test/img-${i}.webp`,
      });
      expect(res.id).toBeTruthy();
      assetIds.push(res.id);
      const conf = await mediaRpc<{ ok: boolean }>("confirm_upload", {
        owner,
        assetId: res.id,
      });
      expect(conf.ok).toBe(true);
    }

    // 6th asset blocked by default 5-item cap.
    const sixth = await mediaRpc("reserve_upload", {
      owner,
      letterId,
      kind: "image",
      mimeType: "image/png",
      byteSize: 100000,
      objectKey: "media/test/img-6.png",
    });
    expect(sixth.error).toBe("media_quota_exceeded");

    // Delete 1 asset frees a slot.
    await mediaRpc("delete_asset", { owner, assetId: assetIds[0] });
    const list = await mediaRpc<{ items: unknown[] }>("list_for_letter", {
      owner,
      letterId,
    });
    expect(list.items.length).toBe(4);
  });

  it("exposes admin summary and blocks anon/authenticated access", async () => {
    const denied = await mediaRpc("admin_summary", { admin: userId });
    expect(denied.error).toBe("admin_required");

    const sum = await mediaRpc<{ readyAssets: number; totalBytes: number }>(
      "admin_summary",
      { admin: adminId },
    );
    expect(sum.readyAssets).toBe(4);
    expect(Number(sum.totalBytes)).toBe(2000000);

    await expect(
      db.exec("set role anon; select public.app_media_v26('admin_summary','{}')"),
    ).rejects.toThrow();
    await db.exec("reset role");
    await expect(
      db.exec("set role authenticated; select * from public.media_assets"),
    ).rejects.toThrow();
    await db.exec("reset role");
  });
});
