import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { randomUUID } from "node:crypto";
import { createLocalDb, rpcLocal } from "@/shared/infrastructure/database";
import { mailRouter } from "@/modules/notifications/infrastructure/mail-router";
const smtp = vi.hoisted(() => vi.fn());
vi.mock("nodemailer", () => ({
  createTransport: () => ({ sendMail: smtp, close: vi.fn() }),
}));
let db: Awaited<ReturnType<typeof createLocalDb>>;
const actor = randomUUID();
const run = <T = Record<string, unknown>>(
  p_action: string,
  p_payload: object = {},
) => rpcLocal<T>(db, "app_mail_routing_v36", { p_action, p_payload });
const env = {
  EMAIL_FROM: "Dearly <mail@example.test>",
  EMAIL_PROVIDER: "auto",
  RESEND_API_KEY: "test",
  BREVO_API_KEY: "test",
  POSTMARK_SERVER_TOKEN: "test",
  MAILGUN_API_KEY: "test",
  MAILGUN_DOMAIN: "example.test",
  SMTP_HOST: "smtp.example.test",
  SMTP_USER: "user",
  SMTP_PASS: "pass",
};
const message = () => ({
  id: randomUUID(),
  subject: "Hello",
  text: "Test",
  to: "test@example.test",
  html: "<p>Test</p>",
});
beforeAll(async () => {
  db = await createLocalDb();
  await db.query(
    "insert into auth.users(id,email,email_confirmed_at) values($1,'admin@example.test',now())",
    [actor],
  );
  await db.query(
    "insert into public.admin_roles(user_id,role) values($1,'super_admin')",
    [actor],
  );
});
afterAll(async () => db?.close());
it("denies unauthorised changes and records a manual route", async () => {
  expect(
    await run("configure", { actor: randomUUID(), service: "brevo" }),
  ).toHaveProperty("error", "admin_required");
  await run("configure", { actor, service: "brevo" });
  const send = vi.fn(async () => Response.json({ messageId: "receipt" }));
  const router = mailRouter(env, run, send);
  const m = message();
  await router.send(m);
  await router.send(m);
  expect(send).toHaveBeenCalledTimes(1);
  expect(send).toHaveBeenCalledWith(
    "https://api.brevo.com/v3/smtp/email",
    expect.anything(),
  );
  await run("configure", { actor, service: "auto" });
});
it("tries configured APIs then SMTP and stores only operational signals", async () => {
  const send = vi.fn(async () => new Response(null, { status: 429 }));
  smtp.mockResolvedValue({
    messageId: "smtp-id",
    accepted: ["test@example.test"],
  });
  const result = await mailRouter(env, run, send).send(message());
  expect(result.service).toBe("nodemailer");
  expect(
    send.mock.calls.map((c) => String((c as unknown[])[0]).split("/")[2]),
  ).toEqual([
    "api.resend.com",
    "api.brevo.com",
    "api.postmarkapp.com",
    "api.mailgun.net",
  ]);
  const report = await run("report", { actor });
  expect(report.signals).toHaveLength(5);
  expect(JSON.stringify(report)).not.toContain("@example.test");
});
it("holds ambiguous jobs across retries and concurrent sends", async () => {
  const send = vi.fn(async () => {
    throw Error("timeout");
  });
  const m = message(),
    router = mailRouter(env, run, send);
  await Promise.allSettled([router.send(m), router.send(m)]);
  await expect(router.send(m)).rejects.toThrow("confirmation");
  expect(send).toHaveBeenCalledTimes(1);
});
it("does not route suppression errors to another provider", async () => {
  const send = vi.fn(async () =>
    Response.json({ message: "Recipient suppressed" }, { status: 422 }),
  );
  await expect(mailRouter(env, run, send).send(message())).rejects.toThrow();
  expect(send).toHaveBeenCalledTimes(1);
});
it("records non-Resend acceptance without polling or resending it", async () => {
  const job = randomUUID(),
    lease = randomUUID();
  await db.query(
    "insert into public.mail_outbox(id,user_id,kind,event_key,lease,provider) values($1,$2,'welcome','routing',$3,'resend')",
    [job, actor, lease],
  );
  await run("finish", {
    id: job,
    lease,
    service: "postmark",
    outcome: "accepted",
    messageId: "ack",
  });
  const result = await db.query(
    "select provider,state,due_at>now() as saved from public.mail_outbox where id=$1",
    [job],
  );
  expect(result.rows[0]).toEqual({
    provider: "postmark",
    state: "accepted",
    saved: true,
  });
});

it("uses separate read keys for non-sending checks and throttles scheduled checks", async () => {
  const send = vi.fn<typeof fetch>(
    async () => new Response(null, { status: 401 }),
  );
  await mailRouter(
    { ...env, RESEND_STATUS_API_KEY: "status", SMTP_HOST: "" },
    run,
    send,
  ).check();
  expect(send).toHaveBeenCalledTimes(4);
  expect(
    send.mock.calls.every(([, opts]) => opts?.method === "GET" && !opts.body),
  ).toBe(true);
  expect(send.mock.calls[0][1]?.headers).toMatchObject({
    Authorization: "Bearer status",
  });
  expect(await run("check_due")).toBe(true);
  expect(await run("check_due")).toBe(false);
});
it.each([
  ["postmark", { MessageID: "pm" }],
  ["mailgun", { id: "mg" }],
] as const)(
  "accepts %s after quota failure and stops routing",
  async (service, receipt) => {
    const send = vi
      .fn()
      .mockResolvedValueOnce(
        Response.json({ message: "Daily limit" }, { status: 400 }),
      )
      .mockResolvedValueOnce(Response.json(receipt));
    const result = await mailRouter(
      {
        ...env,
        BREVO_API_KEY: "",
        POSTMARK_SERVER_TOKEN: service === "postmark" ? "test" : "",
      },
      run,
      send,
    ).send(message());
    expect(result.service).toBe(service);
    expect(send).toHaveBeenCalledTimes(2);
  },
);

it("falls back for a test sender restriction but never for suppressed recipients", async () => {
  const send = vi
    .fn(async () => Response.json({ messageId: "brevo-receipt" }))
    .mockResolvedValueOnce(
      Response.json(
        {
          message:
            "You can only send testing emails to your own email address. To send emails to other recipients verify a domain.",
        },
        { status: 403 },
      ),
    );
  expect((await mailRouter(env, run, send).send(message())).service).toBe(
    "brevo",
  );
  expect(send).toHaveBeenCalledTimes(2);
});
