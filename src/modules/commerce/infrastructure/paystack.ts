import { livePaymentsReady } from "@/shared/infrastructure/paystack-mode";
import "server-only";
import { z } from "zod";
import { DomainError } from "@/shared/domain/errors";
import type { PaymentProvider } from "../application/ports";
function callbackUrl(env: NodeJS.ProcessEnv) {
  try {
    const base = new URL(env.APP_BASE_URL || "");
    const local =
      env.NODE_ENV === "development" &&
      !env.APP_ENV &&
      base.protocol === "http:" &&
      ["localhost", "127.0.0.1"].includes(base.hostname);
    if (!local && base.protocol !== "https:") return null;
    const callback = new URL(
      env.PAYSTACK_CALLBACK_URL || base.origin + "/purchase/return",
    );
    if (
      callback.origin !== base.origin ||
      callback.pathname !== "/purchase/return" ||
      callback.search ||
      callback.hash ||
      callback.username ||
      callback.password
    )
      return null;
    return callback.href;
  } catch {
    return null;
  }
}
export function checkoutEnabled(env: NodeJS.ProcessEnv = process.env) {
  return (
    (livePaymentsReady(env) ||
      (env.APP_ENV !== "production" &&
        env.PAYSTACK_MODE === "test" &&
        /^sk_test_/.test(env.PAYSTACK_SECRET_KEY || ""))) &&
    !!callbackUrl(env)
  );
}
async function paystack(path: string, input?: object) {
  if (!checkoutEnabled()) throw new DomainError("payments_not_configured");
  const response = await fetch("https://api.paystack.co" + path, {
    method: input ? "POST" : "GET",
    headers: {
      Authorization: "Bearer " + process.env.PAYSTACK_SECRET_KEY,
      "Content-Type": "application/json",
    },
    body: input ? JSON.stringify(input) : undefined,
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(12000),
  });
  const result = (await response.json().catch(() => null)) as {
    status?: boolean;
    data?: unknown;
  } | null;
  if (!response.ok || result?.status !== true || !result.data)
    throw new DomainError("provider_unavailable");
  return result.data as unknown;
}
const checkout = z.object({
  authorization_url: z
    .url()
    .refine(
      (s) =>
        new URL(s).origin === "https://checkout.paystack.com" &&
        s.startsWith("https://"),
    ),
  reference: z.string(),
});
const verification = z.object({
  id: z.union([z.string(), z.number()]),
  reference: z.string(),
  status: z.string(),
  amount: z.number().int().nonnegative(),
  requested_amount: z.number().int().nonnegative().nullish(),
  currency: z.string(),
  metadata: z.object({ orderId: z.string(), letterId: z.string() }),
  domain: z.string().optional(),
});
export function parseVerification(data: unknown, mode = "test") {
  const v = verification.parse(data);
  if ((mode === "live" || v.domain !== undefined) && v.domain !== mode)
    throw new DomainError("verification_mismatch");
  if (v.requested_amount && v.requested_amount > v.amount)
    throw new DomainError("verification_mismatch");
  return {
    reference: v.reference,
    amount:
      v.requested_amount && v.requested_amount <= v.amount
        ? v.requested_amount
        : v.amount,
    currency: v.currency,
    orderId: v.metadata.orderId,
    letterId: v.metadata.letterId,
    transactionId: String(v.id),
    status: v.status,
  };
}
// A hosted bank checkout can remain ongoing even before the first attempt.
// Only release the local reservation, never invalidate a subsequent settlement.
export function unattemptedCheckout(data: unknown) {
  return z
    .object({
      status: z.literal("ongoing"),
      channel: z.literal("bank"),
      paid_at: z.null(),
      paidAt: z.null().optional(),
      settled_at: z.null().optional(),
      gateway_response: z.literal("The transaction was not completed"),
      log: z.object({
        attempts: z.literal(0),
        success: z.literal(false),
        history: z
          .array(
            z.object({
              type: z.literal("pending"),
              message: z
                .string()
                .regex(
                  /^(?!.*(?:transfer|debit|otp|processing|authoriz|confirm)).*$/i,
                ),
            }),
          )
          .length(1),
      }),
    })
    .safeParse(data).success;
}
export async function checkCancellation(reference: string) {
  const raw = await paystack(
    "/transaction/verify/" + encodeURIComponent(reference),
  );
  const verified = parseVerification(raw, process.env.PAYSTACK_MODE);
  return { verified, unattempted: unattemptedCheckout(raw) };
}
export const paystackProvider: PaymentProvider = {
  enabled: checkoutEnabled,
  async initialize({ email, purchase: p }) {
    const callback = callbackUrl(process.env);
    if (!callback) throw new DomainError("payments_not_configured");
    const value = checkout.parse(
      await paystack("/transaction/initialize", {
        email,
        amount: String(p.amount_minor),
        currency: p.currency,
        reference: p.reference,
        callback_url: callback,
        metadata: { orderId: p.id, letterId: p.letter_id },
      }),
    );
    if (value.reference !== p.reference)
      throw new DomainError("verification_mismatch");
    return { checkoutUrl: value.authorization_url, reference: value.reference };
  },
  async verify(reference) {
    return parseVerification(
      await paystack("/transaction/verify/" + encodeURIComponent(reference)),
      process.env.PAYSTACK_MODE,
    );
  },
};
