import { it, expect, vi } from "vitest";
import { randomUUID } from "node:crypto";
import { createLocalDb, rpcLocal } from "@/shared/infrastructure/database";
import { createMailWorker } from "@/modules/notifications/worker";
import { mailOutbox } from "@/modules/notifications/infrastructure/outbox";
import {
  imageAction,
  imageForMail,
  clearExpiredImages,
} from "@/composition/mail-images";
import { GET, HEAD } from "@/app/api/mail/image/route";
it("measures one image load independently of delivery, respects revocation, and only reports aggregates to admins", async () => {
  const db = await createLocalDb();
  const member = randomUUID();
  try {
    vi.stubGlobal("dearlyDatabase", Promise.resolve(db));
    for (const [key, val] of Object.entries({
      DATABASE_PROVIDER: "pglite",
      NEXT_PUBLIC_SUPABASE_URL: "",
      SUPABASE_SERVICE_ROLE_KEY: "",
      APP_BASE_URL: "http://localhost:3100",
      APP_ENV: "",
      MAIL_IMAGE_LOADS_ENABLED: "true",
    }))
      vi.stubEnv(key, val);
    await db.query(
      "insert into auth.users(id,email,email_confirmed_at) values($1,'synthetic@example.test',now())",
      [member],
    );
    await db.exec(
      "update mail_settings set enabled_since=now()-interval '1 hour'",
    );
    const enqueue = async () =>
      db.query(
        "insert into mail_outbox(user_id,kind,event_key) values($1,'welcome',gen_random_uuid()::text)",
        [member],
      );
    const send = vi.fn<
      (mail: { html?: string }) => Promise<{ providerMessageId: string }>
    >(async () => ({
      providerMessageId: randomUUID(),
    }));
    const worker = createMailWorker(
      mailOutbox,
      "test",
      { send, status: async () => "pending" },
      imageForMail,
    );
    const consent = (enabled: boolean) =>
      imageAction("consent", { member, enabled });
    const status = () => imageAction("status", { member });
    const admin = () =>
      rpcLocal(db, "app_operations_v17", {
        p_admin: member,
        p_payload: { section: "overview", days: 30 },
      });
    const load = (url: string) => GET(new Request(url));
    expect(await status()).toEqual({ enabled: false, loads: 0 });
    await enqueue();
    await worker();
    expect(send.mock.calls[0][0].html).not.toContain("<img");
    await consent(true);
    await enqueue();
    await worker();
    const html = send.mock.calls[1][0].html!;
    const url = html.match(/<img.*?src="([^"]+)"/)![1];
    expect(url).not.toContain(member);
    expect(url).not.toContain("@");
    expect(HEAD().status).toBe(200);
    const blank = await load("http://localhost:3100/api/mail/image?t=invalid");
    expect(await status()).toMatchObject({ loads: 0 });
    const first = await load(url);
    expect(first.headers.get("cache-control")).toContain("no-store");
    expect(await first.arrayBuffer()).toEqual(await blank.arrayBuffer());
    await load(url);
    expect(await status()).toMatchObject({ loads: 1 });
    expect(
      (await db.query("select distinct state from mail_outbox")).rows,
    ).toEqual([{ state: "accepted" }]);
    expect(await admin()).toEqual({ error: "admin_required" });
    await db.query(
      "insert into admin_roles(user_id,role) values($1,'super_admin')",
      [member],
    );
    expect(await admin()).toMatchObject({
      mailImages: { loaded: 1, accepted: 1 },
    });
    expect(await consent(false)).toEqual({ enabled: false, loads: 0 });
    await consent(true);
    await load(url);
    expect(await status()).toMatchObject({ loads: 0 });
    await enqueue();
    await worker();
    const next = send.mock.calls[2][0].html!.match(/<img.*?src="([^"]+)"/)![1];
    await db.exec(
      "update mail_image_loads set expires_at=now()-interval '1 hour'",
    );
    await load(next);
    expect(await status()).toMatchObject({ loads: 0 });
    await clearExpiredImages();
    expect(
      (await db.query("select * from mail_image_loads")).rows,
    ).toHaveLength(0);
    vi.stubEnv("MAIL_IMAGE_LOADS_ENABLED", "false");
    await enqueue();
    await worker();
    expect(send.mock.calls[3][0].html).not.toContain("<img");
  } finally {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    await db.close();
  }
});
