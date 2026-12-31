import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { randomBytes } from "node:crypto";
import { createLocalDb, rpcLocal } from "@/shared/infrastructure/database";
import { sampleLetter } from "@/lib/contracts";

let db: PGlite;
const owner = "synthetic-expiry-owner";
const hash = () => randomBytes(32).toString("hex");
const rpc = (name: string, args: Record<string, unknown> = {}) =>
  rpcLocal<Record<string, unknown>>(db, name, args);
const letter = (
  action: string,
  id: string | null,
  payload: object = {},
  creator: string | null = owner,
) =>
  rpc("app_letter_v2", {
    p_action: action,
    p_owner: creator,
    p_id: id,
    p_payload: payload,
  });
const publish = (
  id: string,
  tokenHash: string,
  seconds: number,
  creator = owner,
) =>
  rpc("app_publish_letter_v3", {
    p_owner: creator,
    p_id: id,
    p_hash: tokenHash,
    p_free_duration_seconds: seconds,
  });
beforeAll(async () => {
  db = await createLocalDb();
});
afterAll(async () => {
  await db?.close();
});
describe("seconds-based transactional publication", () => {
  it.each([1, 60, 900, 86400, 604800, 315360000])(
    "snapshots exactly %i seconds",
    async (seconds) => {
      const id = String((await letter("create", null, sampleLetter)).id);
      const h = hash();
      const result = await publish(id, h, seconds);
      expect(result.expiresAt).toBeTruthy();
      const owned = await letter("read", id);
      expect(
        Date.parse(String(owned.expires_at)) -
          Date.parse(String(owned.published_at)),
      ).toBe(seconds * 1000);
      expect(owned.free_link_duration_seconds).toBe(seconds);
    },
  );
  it("rejects invalid duration, malformed hash and foreign owner; one concurrent publish wins", async () => {
    const id = String((await letter("create", null, sampleLetter)).id);
    expect((await publish(id, hash(), 0)).error).toBe("not_configured");
    expect((await publish(id, hash(), 315360001)).error).toBe("not_configured");
    expect((await publish(id, "bad", 60)).error).toBe("invalid_input");
    expect((await publish(id, hash(), 60, "foreign")).error).toBe("not_found");
    const results = await Promise.all([
      publish(id, hash(), 60),
      publish(id, hash(), 120),
    ]);
    expect(results.filter((x) => x.error === "already_published")).toHaveLength(
      1,
    );
    expect(results.filter((x) => x.expiresAt)).toHaveLength(1);
  });
  it("does not retroactively change or renew TTL when settings or tokens change", async () => {
    const firstId = String((await letter("create", null, sampleLetter)).id);
    const first = await publish(firstId, hash(), 120);
    const secondId = String((await letter("create", null, sampleLetter)).id);
    await publish(secondId, hash(), 604800);
    const replacement = hash();
    expect(
      (await letter("rotate", firstId, { hash: replacement })).expiresAt,
    ).toBe(first.expiresAt);
    expect((await letter("read", firstId)).expires_at).toBe(first.expiresAt);
    await db.query("update letters set expires_at=now() where id=$1", [
      firstId,
    ]);
    expect(
      (await letter("public", null, { hash: replacement }, null)).error,
    ).toBe("not_found");
    expect((await letter("rotate", firstId, { hash: hash() })).error).toBe(
      "invalid_state",
    );
    expect((await letter("read", firstId)).status).toBe("expired");
    expect((await letter("read", firstId)).message_text).toBe(
      sampleLetter.message,
    );
  });
  it("denies publication to non-service roles and atomically limits concurrent requests", async () => {
    for (const role of ["anon", "authenticated"]) {
      const result = await db.query(
        "select has_function_privilege($1,'public.app_publish_letter_v3(text,uuid,text,integer)','EXECUTE') as allowed",
        [role],
      );
      expect(result.rows).toEqual([{ allowed: false }]);
    }
    const r = await Promise.all(
      Array.from({ length: 10 }, () =>
        rpcLocal<boolean>(db, "app_rate", {
          p_bucket: "synthetic-hardening",
          p_limit: 3,
          p_window: 60,
        }),
      ),
    );
    expect(r.filter(Boolean)).toHaveLength(3);
  });
});
