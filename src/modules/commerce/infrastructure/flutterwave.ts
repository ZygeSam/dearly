import "server-only";
import { z } from "zod";
import type { PaymentProvider } from "../application/ports";
import { DomainError } from "@/shared/domain/errors";
import { equal } from "@/shared/infrastructure/crypto";

const reference = /^dearly-flutterwave-[a-f0-9]{48}$/;
const money = z
  .union([z.string(), z.number()])
  .transform(String)
  .pipe(z.string().regex(/^\d+(?:\.\d{1,2})?$/))
  .transform((value) => {
    const [major, minor = ""] = value.split(".");
    return Number(major + minor.padEnd(2, "0"));
  })
  .pipe(z.number().int().positive());
const transaction = z.object({
  id: z.number().int().positive(),
  tx_ref: z.string().regex(reference),
  amount: money,
  currency: z.literal("NGN"),
  status: z.string(),
  meta: z.object({ orderId: z.string().min(1), letterId: z.string().min(1) }),
});
const refund = z.object({
  id: z.number().int().positive(),
  transaction_id: z.number().int().positive(),
  amount_refunded: money,
  status: z.string(),
});
const finalRefund = new Set([
  "completed-bank-transfer",
  "completed-momo",
  "completed-mpgs",
  "completedmpgs",
  "completed-preauth",
]);
export function flutterwaveEnabled(env = process.env) {
  return (
    env.APP_ENV !== "production" &&
    env.FLUTTERWAVE_MODE === "test" &&
    /^FLWSECK_TEST-[A-Za-z0-9_-]+-X$/.test(env.FLUTTERWAVE_SECRET_KEY || "") &&
    !!env.APP_BASE_URL &&
    /^https:\/\/[^/?#@]+$/.test(env.APP_BASE_URL) &&
    (env.FLUTTERWAVE_WEBHOOK_SECRET?.length ?? 0) >= 32
  );
}
export function flutterwaveWebhook(headers: Headers) {
  return (
    flutterwaveEnabled() &&
    equal(
      headers.get("verif-hash") || "",
      process.env.FLUTTERWAVE_WEBHOOK_SECRET!,
    )
  );
}
async function call(path: string, payload?: unknown) {
  if (!flutterwaveEnabled()) throw new DomainError("payments_not_configured");
  const response = await fetch("https://api.flutterwave.com/v3/" + path, {
    method: payload ? "POST" : "GET",
    headers: {
      Authorization: "Bearer " + process.env.FLUTTERWAVE_SECRET_KEY,
      "Content-Type": "application/json",
    },
    body: payload ? JSON.stringify(payload) : undefined,
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(12000),
  });
  const result = await response.json().catch(() => null);
  if (!response.ok || result?.status !== "success" || !result.data)
    throw new DomainError("provider_unavailable");
  return result.data as unknown;
}
function checked<T>(schema: z.ZodType<T>, value: unknown) {
  const result = schema.safeParse(value);
  if (!result.success) throw new DomainError("verification_mismatch");
  return result.data;
}
export const flutterwaveProvider: PaymentProvider = {
  enabled: () => flutterwaveEnabled(),
  async initialize({ email, purchase: p }) {
    if (
      !reference.test(p.reference) ||
      p.currency !== "NGN" ||
      !Number.isSafeInteger(p.amount_minor) ||
      p.amount_minor <= 0
    )
      throw new DomainError("verification_mismatch");
    const { link } = checked(
      z.object({ link: z.url() }),
      await call("payments", {
        tx_ref: p.reference,
        amount: (p.amount_minor / 100).toFixed(2),
        currency: p.currency,
        redirect_url: process.env.APP_BASE_URL + "/purchase/return",
        customer: { email },
        meta: { orderId: p.id, letterId: p.letter_id },
      }),
    );
    const url = new URL(link);
    if (
      url.origin !== "https://checkout.flutterwave.com" ||
      url.username ||
      url.password ||
      !url.pathname.startsWith("/v3/hosted/pay/")
    )
      throw new DomainError("verification_mismatch");
    return { checkoutUrl: link, reference: p.reference };
  },
  async verify(ref) {
    if (!reference.test(ref)) throw new DomainError("verification_mismatch");
    const v = checked(
      transaction,
      await call(
        "transactions/verify_by_reference?tx_ref=" + encodeURIComponent(ref),
      ),
    );
    if (v.tx_ref !== ref) throw new DomainError("verification_mismatch");
    return {
      reference: ref,
      amount: v.amount,
      currency: v.currency,
      orderId: v.meta.orderId,
      letterId: v.meta.letterId,
      transactionId: "flutterwave:" + v.id,
      status:
        v.status === "successful"
          ? "success"
          : v.status === "failed"
            ? "failed"
            : "pending",
    };
  },
};
export async function verifiedFlutterwaveRefund(id: number) {
  const result = checked(refund, await call("refunds/" + id));
  if (result.id !== id) throw new DomainError("verification_mismatch");
  if (!finalRefund.has(result.status)) return null;
  const tx = checked(
    transaction,
    await call("transactions/" + result.transaction_id + "/verify"),
  );
  if (
    tx.id !== result.transaction_id ||
    tx.amount !== result.amount_refunded ||
    tx.status !== "successful"
  )
    throw new DomainError("verification_mismatch");
  return {
    reference: tx.tx_ref,
    transactionId: "flutterwave:" + tx.id,
    amount: tx.amount,
    currency: tx.currency,
    orderId: tx.meta.orderId,
    letterId: tx.meta.letterId,
    status: "refunded",
  };
}
