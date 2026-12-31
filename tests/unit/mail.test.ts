import { it, expect, vi } from "vitest";
import { renderMail } from "@/modules/notifications/worker";
import { resendEmail } from "@/modules/notifications/infrastructure/resend";
it("renders safe text and HTML without exposing recipient or lease", () => {
  const mail = renderMail({
    id: "id",
    lease: "secret",
    to: "test@example.test",
    kind: "paid",
    messageId: null,
    purchaseId: "<order>",
    amount: 75000,
    currency: "NGN",
  });
  expect(mail.text).toContain("750.00");
  expect(mail.html).toContain("&lt;order&gt;");
  expect(mail.html).not.toContain("secret");
  expect(mail.text).not.toContain(mail.to);
});
it.each([
  ["sent", "pending"],
  ["delivered", "delivered"],
  ["bounced", "bounced"],
  ["failed", "failed"],
])("maps %s without sending mail", async (last_event, expected) => {
  const fetcher = vi.fn(async () => Response.json({ last_event, id: "msg" }));
  expect(await resendEmail("test", "test", fetcher).status("msg")).toBe(
    expected,
  );
});

it("keeps sending and status lookups on separate credentials", async () => {
  const fetcher = vi.fn(async (_url: RequestInfo | URL, init?: RequestInit) =>
    Response.json(
      init?.method === "POST"
        ? { id: "msg" }
        : { id: "msg", last_event: "delivered" },
    ),
  );
  const mail = resendEmail(
    "send-only",
    "test@example.org",
    fetcher,
    "status-only",
  );
  await mail.send({
    id: "test-order",
    to: "owner@example.org",
    subject: "test",
    text: "test",
  });
  expect(await mail.status("msg")).toBe("delivered");
  expect(
    fetcher.mock.calls.map(([, options]) =>
      new Headers(options?.headers).get("Authorization"),
    ),
  ).toEqual(["Bearer send-only", "Bearer status-only"]);
});
it("reports denied status access without sending a second message", async () => {
  const fetcher = vi.fn(async () => new Response(null, { status: 401 }));
  await expect(
    resendEmail("test", "test", fetcher).status("msg"),
  ).rejects.toThrow("RESEND_STATUS_API_KEY");
  expect(fetcher).toHaveBeenCalledTimes(1);
});
