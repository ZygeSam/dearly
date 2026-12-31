import { afterEach, it, expect, vi } from "vitest";
const { rpc, send, push } = vi.hoisted(() => ({
  rpc: vi.fn(),
  send: vi.fn(),
  push: vi.fn(),
}));
vi.mock("web-push", () => ({ sendNotification: push, WebPushError: Error }));
vi.mock("@/shared/infrastructure/database", () => ({ rpc }));
vi.mock("@/modules/notifications/infrastructure/resend", () => ({
  resendEmail: () => ({ send }),
}));
afterEach(() => {
  vi.unstubAllEnvs();
  vi.clearAllMocks();
  vi.resetModules();
});
it("counts only persisted delivery outcomes and retries with a stable provider key", async () => {
  for (const [key, value] of Object.entries({
    APP_ENV: "test",
    EMAIL_PROVIDER: "resend",
    RESEND_API_KEY: "placeholder",
    EMAIL_FROM: "noreply@example.org",
    RESEND_TEST_INBOX: "member@example.org",
    PRIVATE_RESPONSES_ENABLED: "true",
    ACCOUNT_AUTH_ENABLED: "true",
  }))
    vi.stubEnv(key, value);
  const { deliverResponses } = await import("@/composition/response-alerts");
  const job = {
    id: "notification-id",
    lease: "lease-one",
    email: "member@example.org",
    subscription: null,
  };
  const jobs = [
    { skip: true },
    job,
    { ...job, lease: "lease-two" },
    { ...job, id: "id-other", email: "other@example.org" },
    { ...job, id: "stale" },
    null,
  ];
  rpc.mockImplementation(async (_, args) =>
    args.p_action === "claim"
      ? jobs.shift()
      : { saved: args.p_payload.id !== "stale" },
  );
  send
    .mockRejectedValueOnce(Error("timeout"))
    .mockResolvedValue({ providerMessageId: "provider-id" });
  const result = await deliverResponses();
  expect(result).toEqual({
    skipped: 1,
    accepted: 1,
    retry: 2,
    stale: 1,
    gone: 0,
  });
  expect(send).toHaveBeenCalledTimes(3);
  expect(send.mock.calls[0][0].id).toBe(send.mock.calls[1][0].id);
  expect(send.mock.calls.every(([msg]) => msg.to === job.email)).toBe(true);
  expect(JSON.stringify(result)).not.toContain(job.email);
  expect(JSON.stringify(send.mock.calls)).not.toContain("lease-one");
});
it("leaves queued responses alone when the feature is disabled", async () => {
  vi.stubEnv("PRIVATE_RESPONSES_ENABLED", "false");
  const { deliverResponses } = await import("@/composition/response-alerts");
  expect((await deliverResponses()).accepted).toBe(0);
  expect(rpc).not.toHaveBeenCalled();
});

it("restricts a test push to the current member's subscription", async () => {
  for (const [key, value] of Object.entries({
    VAPID_PUBLIC_KEY: "test",
    VAPID_PRIVATE_KEY: "test",
    VAPID_SUBJECT: "mailto:test@example.test",
    PRIVATE_RESPONSES_ENABLED: "true",
    ACCOUNT_AUTH_ENABLED: "true",
  }))
    vi.stubEnv(key, value);
  const { testDevice } = await import("@/composition/response-alerts");
  const sub = {
    endpoint: "https://fcm.googleapis.com/fcm/send/fixture",
    keys: { auth: "fixture", p256dh: "fixture" },
  };
  rpc
    .mockResolvedValueOnce({ subscribed: false })
    .mockResolvedValueOnce({ subscribed: true });
  await expect(testDevice("user:other", sub)).rejects.toMatchObject({
    code: "not_found",
  });
  expect(push).not.toHaveBeenCalled();
  const { id } = await testDevice("user:owner", sub);
  expect(push).toHaveBeenCalledTimes(1);
  expect(JSON.parse(push.mock.calls[0][1])).toEqual({ id, kind: "test" });
});
