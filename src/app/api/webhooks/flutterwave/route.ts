import { api, reply } from "@/lib/http";
import { body, ApiError, sha } from "@/lib/security";
import {
  commerce,
  flutterwaveWebhook,
  verifiedFlutterwaveRefund,
  webhookEvents,
} from "@/composition/commerce";
import { DomainError } from "@/shared/domain/errors";
import { z } from "zod";

const envelope = z.object({
  event: z.string().max(120),
  data: z.record(z.string(), z.unknown()),
});
export const POST = api(async (req) => {
  if (!flutterwaveWebhook(req.headers))
    throw new ApiError(401, "invalid_signature");
  const raw = await body(req, 256000);
  let event;
  try {
    event = envelope.parse(JSON.parse(raw.toString("utf8")));
  } catch {
    throw new ApiError(400, "invalid_event");
  }
  const charge = event.event === "charge.completed";
  const refund = event.event === "refund.completed";
  if (!charge && !refund) return reply({ ok: true });
  const ref = event.data.tx_ref;
  if (
    charge &&
    (typeof ref !== "string" || !/^dearly-flutterwave-[a-f0-9]{48}$/.test(ref))
  )
    return reply({ ok: true });
  const args = {
    p_fingerprint: sha("flutterwave:" + sha(raw)),
    p_event: event.event,
    p_reference: charge ? String(ref) : null,
  };
  if (!(await webhookEvents.record(args))) return reply({ ok: true });
  try {
    if (charge) {
      const result = await commerce.verifyPurchase(String(ref), null);
      if (result.status === "pending")
        throw new DomainError("provider_unavailable");
    } else {
      const id = z.number().int().positive().parse(event.data.id);
      const payment = await verifiedFlutterwaveRefund(id);
      if (!payment) throw new DomainError("provider_unavailable");
      await commerce.applyVerifiedRefund(payment);
    }
  } catch (e) {
    if (!(e instanceof DomainError && e.code === "not_found")) throw e;
  }
  await webhookEvents.processed(args);
  return reply({ ok: true });
});
