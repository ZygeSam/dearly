import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { DomainError } from "@/shared/domain/errors";
import { rpc } from "@/shared/infrastructure/database";
import { requireResult } from "@/shared/domain/errors";
import type { PaymentProvider } from "../application/ports";
import type { VerifiedPayment } from "../domain/purchase";
type Gateway = "stripe" | "bachs";
type Bound = VerifiedPayment & { session: string };
export function configured(g: Gateway) {
  const key = process.env[g.toUpperCase() + "_SECRET_KEY"] || "",
    mode = process.env[g.toUpperCase() + "_MODE"],
    secret = process.env[g.toUpperCase() + "_WEBHOOK_SECRET"] || "";
  const live = mode === "live";
  if (
    !/^https:\/\/[^/?#@]+$/.test(process.env.APP_BASE_URL || "") ||
    secret.length < 16
  )
    return;
  if (live) {
    if (
      process.env.APP_ENV !== "production" ||
      process.env.NODE_ENV !== "production" ||
      process.env.PRODUCTION_RELEASE_APPROVED !== "true" ||
      process.env.COMMERCIAL_HOSTING_APPROVED !== "true" ||
      process.env.LIVE_PAYMENTS_APPROVED !== "true" ||
      !key.startsWith("sk_live_")
    )
      return;
  } else if (
    mode !== "test" ||
    process.env.APP_ENV === "production" ||
    !key.startsWith(g === "stripe" ? "sk_test_" : "sk_sandbox_")
  )
    return;
  return { key, secret, live };
}
export function signed(
  raw: Buffer,
  header: string,
  secret: string,
  now = Date.now() / 1000,
) {
  const parts = header.split(",").map((x) => x.trim()),
    ts = parts.filter((x) => x.startsWith("t="));
  if (
    ts.length !== 1 ||
    !/^t=\d+$/.test(ts[0]) ||
    Math.abs(now - Number(ts[0].slice(2))) > 300
  )
    return false;
  const digest = createHmac("sha256", secret)
    .update(ts[0].slice(2) + ".")
    .update(raw)
    .digest();
  return parts.some(
    (x) =>
      /^v1=[a-f0-9]{64}$/.test(x) &&
      timingSafeEqual(digest, Buffer.from(x.slice(3), "hex")),
  );
}
async function stored(action: string, payload: object) {
  return requireResult(
    await rpc<Bound>("app_money_v43", { p_action: action, p_payload: payload }),
  );
}
async function call(
  url: string,
  key: string,
  body?: string,
  reference?: string,
) {
  const r = await fetch(url, {
    method: body ? "POST" : "GET",
    body,
    redirect: "error",
    cache: "no-store",
    signal: AbortSignal.timeout(12000),
    headers: {
      Authorization: "Bearer " + key,
      "Content-Type": url.startsWith("https://api.stripe.com/")
        ? "application/x-www-form-urlencoded"
        : "application/json",
      ...(reference ? { "Idempotency-Key": reference } : {}),
    },
  });
  if (!r.ok) throw new DomainError("provider_unavailable");
  return r.json();
}
export function hostedProvider(provider: Gateway): PaymentProvider {
  const stripe = provider === "stripe";
  return {
    enabled: () => !!configured(provider),
    async initialize({ email, purchase: p }) {
      const cfg = configured(provider);
      if (
        !cfg ||
        !p.reference.startsWith("dearly-" + provider + "-") ||
        !["USD", "NGN"].includes(p.currency) ||
        !Number.isSafeInteger(p.amount_minor) ||
        p.amount_minor <= 0
      )
        throw new DomainError("payments_not_configured");
      const origin = process.env.APP_BASE_URL,
        success_url = origin + "/purchase/return?reference=" + p.reference,
        cancel_url = origin + "/pricing";
      const response = stripe
        ? await call(
            "https://api.stripe.com/v1/checkout/sessions",
            cfg.key,
            new URLSearchParams({
              mode: "payment",
              customer_email: email,
              client_reference_id: p.reference,
              success_url,
              cancel_url,
              "line_items[0][price_data][currency]": p.currency.toLowerCase(),
              "line_items[0][price_data][unit_amount]": String(p.amount_minor),
              "line_items[0][price_data][product_data][name]":
                "Dearly " + p.product_code,
              "line_items[0][quantity]": "1",
            }).toString(),
            p.reference,
          )
        : await call(
            "https://" +
              (cfg.live ? "api" : "sandbox-api") +
              ".bachs.io/v1/checkout-sessions",
            cfg.key,
            JSON.stringify({
              pricing: {
                currency: p.currency,
                amount: (p.amount_minor / 100).toFixed(2),
              },
              customer: { email },
              success_url,
              cancel_url,
            }),
            p.reference,
          );
      const session = z
        .string()
        .regex(stripe ? /^cs_[a-zA-Z0-9_]+$/ : /^chk_[a-zA-Z0-9_-]+$/)
        .parse(stripe ? response.id : response.checkout_id);
      const url = new URL(stripe ? response.url : response.checkout_url);
      if (
        url.username ||
        url.password ||
        !(
          stripe
            ? ["https://checkout.stripe.com"]
            : ["https://checkout.bachs.io", "https://sandbox-checkout.bachs.io"]
        ).includes(url.origin)
      )
        throw new DomainError("verification_mismatch");
      await stored("bind", { reference: p.reference, provider, session });
      return { reference: p.reference, checkoutUrl: url.href };
    },
    async verify(reference) {
      const cfg = configured(provider);
      if (!cfg) throw new DomainError("payments_not_configured");
      const p = await stored("session", { reference, provider });
      if (p.status === "success") return p;
      if (stripe) {
        const data = await call(
          "https://api.stripe.com/v1/checkout/sessions/" +
            encodeURIComponent(p.session),
          cfg.key,
        );
        if (
          data.id !== p.session ||
          data.client_reference_id !== reference ||
          data.livemode !== cfg.live ||
          data.mode !== "payment"
        )
          throw new DomainError("verification_mismatch");
        if (data.payment_status === "paid" && data.status === "complete")
          return stored("proof", {
            provider,
            session: p.session,
            amount: data.amount_total,
            currency: String(data.currency).toUpperCase(),
            transactionId: z
              .string()
              .regex(/^pi_[a-zA-Z0-9]+$/)
              .parse(data.payment_intent),
          });
      }
      throw new DomainError("payment_pending");
    },
  };
}
export async function hostedEvent(
  provider: Gateway,
  raw: Buffer,
  headers: Headers,
) {
  const cfg = configured(provider);
  if (
    !cfg ||
    !signed(
      raw,
      headers.get(
        provider === "stripe" ? "stripe-signature" : "x-bachs-signature-v2",
      ) || "",
      cfg.secret,
    )
  )
    throw new DomainError("invalid_signature");
  const event = JSON.parse(raw.toString("utf8"));
  if (provider === "stripe") {
    if (
      ![
        "checkout.session.completed",
        "checkout.session.async_payment_succeeded",
      ].includes(event.type) ||
      event.data?.object?.payment_status !== "paid"
    )
      return;
    if (event.livemode !== cfg.live)
      throw new DomainError("verification_mismatch");
    return (
      await stored("session", {
        provider,
        session: z.string().min(1).parse(event.data.object.id),
      })
    ).reference;
  }
  if (
    event.type !== "collection.succeeded" ||
    event.data?.status !== "SUCCEEDED" ||
    !event.data?.checkout_id
  )
    return;
  const data = event.data;
  const [major, fraction = ""] = z
    .string()
    .regex(/^\d{1,12}(\.\d{1,2})?$/)
    .parse(String(data.amount))
    .split(".");
  const proof = await stored("proof", {
    provider,
    session: z.string().min(1).parse(data.checkout_id),
    amount: Number(major + fraction.padEnd(2, "0")),
    currency: data.currency,
    transactionId: z
      .string()
      .regex(/^ch_[a-zA-Z0-9_-]+$/)
      .parse(data.charge_id),
  });
  return proof.reference;
}
