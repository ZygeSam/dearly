import "server-only";
import type { EmailProvider, DeliveryTracker } from "../public";
export function resendEmail(
  apiKey: string,
  from: string,
  send: typeof fetch = fetch,
  statusKey: string = apiKey,
): EmailProvider & DeliveryTracker {
  return {
    async status(id) {
      if (!statusKey || !id) throw Error("Email provider unavailable");
      const response = await send(
        "https://api.resend.com/emails/" + encodeURIComponent(id),
        {
          headers: { Authorization: "Bearer " + statusKey },
          redirect: "error",
          cache: "no-store",
          signal: AbortSignal.timeout(12000),
        },
      );
      if (response.status === 401 || response.status === 403)
        throw Error(
          "Resend status access denied. Check RESEND_STATUS_API_KEY.",
        );
      if (!response.ok) throw Error("Email status unavailable");
      const result = await response.json();
      if (result.id !== id) throw Error("Email status mismatch");
      switch (result.last_event) {
        case "delivered":
        case "opened":
        case "clicked":
          return "delivered";
        case "bounced":
          return "bounced";
        case "failed":
        case "suppressed":
        case "complained":
          return "failed";
        default:
          return "pending";
      }
    },
    async send({ id, ...message }) {
      if (!apiKey || !from) throw Error("Email provider unavailable");
      const response = await send("https://api.resend.com/emails", {
        method: "POST",
        redirect: "error",
        cache: "no-store",
        signal: AbortSignal.timeout(12000),
        headers: {
          "Content-Type": "application/json",
          Authorization: "Bearer " + apiKey,
          "Idempotency-Key": id,
        },
        body: JSON.stringify({ ...message, from }),
      });
      if (!response.ok) throw Error("Email request failed");
      const result = await response.json();
      if (typeof result?.id !== "string" || !result.id)
        throw Error("Email acknowledgement unavailable");
      return { providerMessageId: result.id };
    },
  };
}
