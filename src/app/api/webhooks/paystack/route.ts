import { reconcile, bankMode } from "@/composition/banking";
import { livePaymentsReady } from "@/shared/infrastructure/paystack-mode";
import { api, reply } from "@/lib/http";
import { body, ApiError, sha } from "@/lib/security";
import { verifySignature } from "@/composition/commerce";
import { commerce } from "@/composition/commerce";
import { webhookEvents } from "@/composition/commerce";
import { z } from "zod";
import { DomainError } from "@/shared/domain/errors";
const eventSchema = z.object({
  event: z.string().max(120),
  data: z.record(z.string(), z.unknown()),
});
export const POST = api(async (req) => {
  if (
    !livePaymentsReady() &&
    (process.env.PAYSTACK_MODE !== "test" ||
      process.env.APP_ENV === "production")
  )
    throw new ApiError(401, "invalid_signature");
  const raw = await body(req, 256000);
  if (
    !verifySignature(raw, req.headers, {
      mode: process.env.PAYSTACK_WEBHOOK_MODE || "timestamped",
      secret: process.env.PAYSTACK_WEBHOOK_SECRET,
      legacySecret: process.env.PAYSTACK_SECRET_KEY,
    })
  )
    throw new ApiError(401, "invalid_signature");
  let event;
  try {
    event = eventSchema.parse(JSON.parse(raw.toString("utf8")));
  } catch {
    throw new ApiError(400, "invalid_event");
  }
  if (
    ["transfer.success", "transfer.failed", "transfer.reversed"].includes(
      event.event,
    )
  ) {
    const reference = event.data.reference;
    if (
      bankMode() &&
      typeof reference === "string" &&
      /^dearly-[a-f0-9-]{36}$/.test(reference)
    )
      await reconcile(reference);
    return reply({ ok: true });
  }
  const nested = event.data.transaction;
  const candidate =
    typeof nested === "object" && nested !== null && "reference" in nested
      ? nested.reference
      : (event.data.transaction_reference ?? event.data.reference);
  const ref =
    typeof candidate === "string" && /^dearly-[a-f0-9]{48}$/.test(candidate)
      ? candidate
      : null;
  const fingerprint = sha(raw);
  const args = {
    p_fingerprint: fingerprint,
    p_event: event.event,
    p_reference: ref,
  };
  if (!(await webhookEvents.record(args))) return reply({ ok: true });
  if (ref) {
    try {
      if (event.event === "charge.success")
        await commerce.verifyPurchase(ref, null);
      else if (event.event === "refund.processed")
        await commerce.verifyAndRevoke(ref, "refunded", {
          amount: event.data.amount,
          currency: event.data.currency,
        });
      else if (event.event === "charge.dispute.create")
        await commerce.verifyAndRevoke(ref, "disputed");
      else if (event.event === "charge.reversed")
        await commerce.verifyAndRevoke(ref, "reversed");
    } catch (e) {
      if (!(
        (e instanceof ApiError || e instanceof DomainError) &&
        e.code === "not_found"
      ))
        throw e;
    }
  }
  await webhookEvents.processed(args);
  return reply({ ok: true });
});
