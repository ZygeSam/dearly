import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { DomainError, requireResult } from "@/shared/domain/errors";
import { rpc } from "@/shared/infrastructure/database";
import { cryptoReady } from "@/shared/infrastructure/paystack-mode";
import type { PaymentProvider } from "../application/ports";
import { purchaseRepository } from "./repository";

type Invoice = {
  reference: string;
  invoice: string;
  payment: string | null;
  state: string;
};
const referencePattern = /^dearly-nowpayments-[a-f0-9]{48}$/;
function reject(code = "verification_mismatch"): never {
  throw new DomainError(code);
}
function id(x: unknown) {
  if (
    (typeof x !== "string" && !Number.isSafeInteger(x)) ||
    !/^\d{1,32}$/.test(String(x))
  )
    reject();
  return String(x);
}
async function store(p_action: string, p_payload: object) {
  return requireResult(
    await rpc<Invoice>("app_crypto_v49", { p_action, p_payload }),
  );
}
async function call(path: string, body?: object) {
  if (!cryptoReady()) reject("payments_not_configured");
  try {
    const root =
      process.env.NOWPAYMENTS_MODE === "sandbox"
        ? "https://api-sandbox.nowpayments.io/v1"
        : "https://api.nowpayments.io/v1";
    const response = await fetch(root + path, {
      method: body ? "POST" : "GET",
      redirect: "error",
      cache: "no-store",
      signal: AbortSignal.timeout(12000),
      headers: {
        "x-api-key": process.env.NOWPAYMENTS_API_KEY!,
        "Content-Type": "application/json",
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    if (!response.ok) reject("provider_unavailable");
    return await response.json();
  } catch {
    reject("provider_unavailable");
  }
}
function canonical(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(canonical);
  if (v && typeof v === "object")
    return Object.fromEntries(
      Object.entries(v)
        .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
        .map(([k, x]) => [k, canonical(x)]),
    );
  return v;
}
export function cryptoEvent(raw: Buffer, signature: string) {
  if (!cryptoReady() || !/^[a-f0-9]{128}$/i.test(signature))
    reject("invalid_signature");
  let event;
  try {
    event = JSON.parse(raw.toString("utf8"));
  } catch {
    reject("invalid_signature");
  }
  const digest = createHmac("sha512", process.env.NOWPAYMENTS_IPN_SECRET!)
    .update(JSON.stringify(canonical(event)))
    .digest();
  if (!timingSafeEqual(digest, Buffer.from(signature, "hex")))
    reject("invalid_signature");
  if (
    typeof event?.order_id !== "string" ||
    !referencePattern.test(event.order_id)
  )
    return;
  return { reference: event.order_id as string, payment: id(event.payment_id) };
}
function units(x: unknown, places: number) {
  const m = /^(\d{1,20})(?:\.(\d{1,32}))?(?:e-(\d{1,2}))?$/.exec(String(x));
  if (!m || !["string", "number"].includes(typeof x)) reject();
  const digits = m[1] + (m[2] || "");
  const scale = places - (m[2]?.length || 0) - Number(m[3] || 0);
  if (scale < 0 && /[1-9]/.test(digits.slice(scale))) reject();
  return BigInt(
    scale < 0 ? digits.slice(0, scale) || "0" : digits + "0".repeat(scale),
  );
}
export async function refreshCrypto(reference: string, payment: string) {
  if (!referencePattern.test(reference)) reject();
  const order = await purchaseRepository.read(reference, null);
  const data = await call("/payment/" + id(payment));
  if (
    id(data.payment_id) !== payment ||
    data.order_id !== reference ||
    String(data.price_currency).toUpperCase() !== order.currency ||
    units(data.price_amount, 2) !== BigInt(order.amount_minor)
  )
    reject();
  let state = data.payment_status;
  // Only the gateway's final settlement status may grant an order.
  if (
    ![
      "waiting",
      "confirming",
      "confirmed",
      "sending",
      "partially_paid",
      "failed",
      "expired",
      "finished",
      "refunded",
    ].includes(state)
  )
    reject();
  if (state === "finished") {
    const due = units(data.pay_amount, 32),
      paid = units(data.actually_paid, 32);
    if (due <= 0n) reject();
    if (paid < due) state = "underpaid";
    if (paid > due) state = "overpaid";
  }
  return store("update", {
    reference,
    invoice: id(data.invoice_id),
    payment,
    state,
  });
}
export const nowPayments: PaymentProvider = {
  enabled: () => cryptoReady(),
  async initialize({ purchase: p }) {
    if (
      !referencePattern.test(p.reference) ||
      p.currency !== "USD" ||
      !Number.isSafeInteger(p.amount_minor) ||
      p.amount_minor <= 0
    )
      reject();
    const origin = process.env.APP_BASE_URL;
    const data = await call("/invoice", {
      price_amount: p.amount_minor / 100,
      price_currency: "usd",
      order_id: p.reference,
      order_description: "Dearly " + p.product_code,
      ipn_callback_url: origin + "/api/webhooks/nowpayments",
      success_url: origin + "/purchase/return?reference=" + p.reference,
      cancel_url: origin + "/pricing",
    });
    const url = new URL(data.invoice_url);
    const host =
      process.env.NOWPAYMENTS_MODE === "sandbox"
        ? "sandbox.nowpayments.io"
        : "nowpayments.io";
    if (
      url.origin !== "https://" + host ||
      url.username ||
      url.password ||
      url.searchParams.get("iid") !== id(data.id)
    )
      reject();
    await store("bind", { reference: p.reference, invoice: id(data.id) });
    return { reference: p.reference, checkoutUrl: url.href };
  },
  async verify(reference) {
    let entry = await store("read", { reference });
    if (!entry.payment) reject("payment_pending");
    if (!["finished", "overpaid", "refunded"].includes(entry.state))
      entry = await refreshCrypto(reference, entry.payment);
    if (!["finished", "overpaid", "refunded"].includes(entry.state))
      reject("payment_pending");
    const p = await purchaseRepository.read(reference, null);
    const transactionId = "nowpayments-" + entry.payment;
    if (entry.state === "refunded" && p.transaction_id !== transactionId)
      reject("payment_pending");
    return {
      reference,
      transactionId,
      letterId: p.letter_id,
      orderId: p.id,
      currency: p.currency,
      amount: p.amount_minor,
      status: entry.state === "refunded" ? "refunded" : "success",
    };
  },
};
