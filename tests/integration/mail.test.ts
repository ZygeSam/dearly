import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { randomUUID, randomBytes } from "node:crypto";
import { createLocalDb, rpcLocal } from "@/shared/infrastructure/database";
import { createMailWorker, type Outbox } from "@/modules/notifications/public";
import { sampleLetter } from "@/lib/contracts";
let db: Awaited<ReturnType<typeof createLocalDb>>;
beforeAll(async () => {
  db = await createLocalDb();
});
afterAll(async () => {
  await db?.close();
});
const user = randomUUID();
const queue: Outbox = {
  claim: (provider) =>
    rpcLocal(db, "app_mail_v8", { p_action: "claim", p_payload: { provider } }),
  finish: (result) =>
    rpcLocal(db, "app_mail_v8", { p_action: "finish", p_payload: result }),
};
const open = () =>
  rpcLocal(db, "app_account_session_v6", {
    p_action: "open",
    p_hash: randomBytes(32).toString("hex"),
    p_user: user,
  });
const due = () => db.exec("update mail_outbox set due_at=now()");
it("requires opt-in, deduplicates welcome, retries with one key and polls instead of resending", async () => {
  await db.query(
    "insert into auth.users(id,email,email_confirmed_at) values($1,'test@example.test',now())",
    [user],
  );
  await open();
  expect((await db.query("select * from mail_outbox")).rows).toHaveLength(0);
  await db.exec(
    "update mail_settings set enabled_since=now()-interval '1 minute'",
  );
  await open();
  await open();
  expect((await db.query("select * from mail_outbox")).rows).toHaveLength(1);
  const send = vi
    .fn()
    .mockRejectedValueOnce(Error("network"))
    .mockResolvedValue({ providerMessageId: "accepted" });
  const status = vi
    .fn()
    .mockRejectedValueOnce(Error("unavailable"))
    .mockResolvedValueOnce("pending")
    .mockResolvedValueOnce("delivered");
  const run = createMailWorker(queue, "test", { send, status });
  expect((await run()).retry).toBe(1);
  expect(await queue.claim("test")).toBeNull();
  await due();
  expect((await run()).accepted).toBe(1);
  await due();
  expect((await run()).statusUnavailable).toBe(1);
  expect(send.mock.calls[0][0]).toEqual(send.mock.calls[1][0]);
  await due();
  expect((await run()).retry).toBe(1);
  await due();
  expect((await run()).delivered).toBe(1);
  expect(send).toHaveBeenCalledTimes(2);
  expect(status).toHaveBeenCalledWith("accepted");
});
it("queues one receipt and refund and rejects stale leases", async () => {
  const buyer = randomUUID();
  await db.exec(
    "update mail_settings set enabled_since=now()-interval '1 minute'",
  );
  await db.query(
    "insert into auth.users(id,email,email_confirmed_at) values($1,'buyer@example.test',now())",
    [buyer],
  );
  const owner = "user:" + buyer;
  const letter = await rpcLocal<{ id: string }>(db, "app_letter_v2", {
    p_action: "create",
    p_owner: owner,
    p_payload: sampleLetter,
  });
  await db.exec(
    "insert into products(code,template_key,amount_minor,currency,active) values('mail-test','frosted-window',100,'USD',true)",
  );
  await db.query(
    "insert into purchases(owner_key,letter_id,product_code,template_key,amount_minor,currency,paystack_reference,idempotency_key) values($1,$2,'mail-test','frosted-window',100,'USD','test',gen_random_uuid())",
    [owner, letter.id],
  );
  await db.exec(
    "update purchases set status='paid';update purchases set status='paid';update purchases set status='refunded'",
  );
  expect(
    (
      await db.query(
        "select kind from mail_outbox where state='queued' order by kind",
      )
    ).rows,
  ).toEqual([{ kind: "paid" }, { kind: "refunded" }]);
  const job = await queue.claim("test");
  if (!job || "skipped" in job) throw Error("expected receipt");
  await db.query(
    "update mail_outbox set due_at=now()-interval '1 hour' where id=$1",
    [job.id],
  );
  const next = await queue.claim("test");
  expect(next).toMatchObject({
    id: job.id,
    lease: expect.not.stringMatching(job.lease),
  });
  expect(
    await queue.finish({ id: job.id, lease: job.lease, outcome: "retry" }),
  ).toEqual({ saved: false });
});

it("restricts the worker RPC and queue to privileged processes", async () => {
  const result = await db.query(
    "select has_table_privilege('anon','public.mail_outbox','SELECT') as readable,has_function_privilege('authenticated','public.app_mail_v8(text,jsonb)','EXECUTE') as callable",
  );
  expect(result.rows).toEqual([{ readable: false, callable: false }]);
});
