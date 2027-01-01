import { DomainError } from "@/shared/domain/errors";
import "server-only";
import { randomBytes } from "node:crypto";
import {
  createCommerceService,
  paymentRouter,
} from "@/modules/commerce/public";
import { purchaseRepository } from "@/modules/commerce/infrastructure/repository";
import {
  paystackProvider,
  checkCancellation,
} from "@/modules/commerce/infrastructure/paystack";
import { catalogue } from "./catalogue";
import { flutterwaveProvider } from "@/modules/commerce/infrastructure/flutterwave";
export {
  flutterwaveWebhook,
  verifiedFlutterwaveRefund,
} from "@/modules/commerce/infrastructure/flutterwave";
const primary = process.env.PAYMENT_DEFAULT_PROVIDER || "paystack";
import { hostedProvider } from "@/modules/commerce/infrastructure/hosted";
export { hostedEvent } from "@/modules/commerce/infrastructure/hosted";
import { nowPayments } from "@/modules/commerce/infrastructure/nowpayments";
export {
  cryptoEvent,
  refreshCrypto,
} from "@/modules/commerce/infrastructure/nowpayments";
const providers = {
  nowpayments: nowPayments,
  stripe: hostedProvider("stripe"),
  bachs: hostedProvider("bachs"),
  paystack: paystackProvider,
  flutterwave: flutterwaveProvider,
};
function service(selected: string, source = catalogue) {
  return createCommerceService(
    purchaseRepository,
    paymentRouter(providers, selected, "paystack"),
    () => {
      const market = source.market();
      if (
        selected === "paystack" &&
        process.env.PAYSTACK_MODE === "live" &&
        market?.currency !== "NGN"
      )
        return null;
      if (selected === "nowpayments" && market?.currency !== "USD") return null;
      return selected === "flutterwave" && market?.currency !== "NGN"
        ? null
        : market;
    },
    () =>
      (selected === "paystack" ? "dearly-" : "dearly-" + selected + "-") +
      randomBytes(24).toString("hex"),
  );
}
const services = new Map(Object.keys(providers).map((id) => [id, service(id)]));
export const commerce = services.get(primary) ?? service(primary);
export function processors(source = catalogue) {
  return [...services]
    .filter(([id]) => service(id, source).checkoutEnabled())
    .map(([id]) => id)
    .sort((a, b) => Number(b === primary) - Number(a === primary));
}
export function checkoutService(id?: string, source = catalogue) {
  const key = id || (services.has(primary) ? primary : "paystack");
  return services.has(key) ? service(key, source) : undefined;
}
import { rpc } from "@/shared/infrastructure/database";
type EventArgs = {
  p_fingerprint: string;
  p_event: string;
  p_reference: string | null;
};
export const webhookEvents = {
  record: (args: EventArgs) =>
    rpc<boolean>("app_event", { p_action: "record", ...args }),
  processed: (args: EventArgs) =>
    rpc("app_event", { p_action: "processed", ...args }),
};
export { verifySignature } from "@/modules/commerce/infrastructure/signature";

export const walletFor = (owner: string) =>
  rpc("app_wallet_v10", { p_owner: owner });

import { requireResult } from "@/shared/domain/errors";
export const extendLetter = (p_owner: string, p_id: string, p_days: number) =>
  rpc("app_extend_v13", { p_owner, p_id, p_days }).then(requireResult);

export { memberOrders as ordersFor } from "@/shared/infrastructure/database";

export {
  memberOrderReference,
  usedExtensions,
} from "@/shared/infrastructure/database";

export async function unpaidInvoice(owner: string) {
  const w = (await walletFor(owner)) as { pending?: { reference: string } };
  const reference = w.pending?.reference;
  if (!reference?.startsWith("dearly-nowpayments-")) return;
  const invoice = await rpc<{ state: string; payment: string | null }>(
    "app_crypto_v49",
    { p_action: "read", p_payload: { reference } },
  );
  if (invoice.state !== "waiting" || invoice.payment) return;
  const p = await purchaseRepository.read(reference, owner);
  if (p.status !== "pending" || p.currency !== "USD" || !p.checkout_url) return;
  const url = new URL(p.checkout_url);
  if (
    !["https://nowpayments.io", "https://sandbox.nowpayments.io"].includes(
      url.origin,
    )
  )
    return;
  return { reference, amount: p.amount_minor, url: url.href };
}

type PendingCheckout = {
  gateway: string;
  safe: boolean;
  reference: string;
  url: string | null;
  status?: string;
};
async function pending<T>(
  owner: string,
  action: string,
  id: string | null = null,
  expected: string | null = null,
) {
  return requireResult(
    await rpc<T>("app_checkout_v52", {
      p_owner: owner,
      p_action: action,
      p_id: id,
      p_expected: expected,
    }),
  );
}
export const pendingOrders = (owner: string) =>
  pending<{ items: unknown[] }>(owner, "list");
export async function manageCheckout(
  owner: string,
  id: string,
  action: "resume" | "cancel",
) {
  const p = await pending<PendingCheckout>(owner, "inspect", id);
  if (p.status === "abandoned") return { status: p.status };
  if (!p.safe) throw new DomainError("payment_in_progress");
  if (action === "resume") {
    if (!p.url) throw new DomainError("invalid_state");
    const url = new URL(p.url);
    const allowed =
      p.gateway === "Paystack"
        ? ["https://checkout.paystack.com"]
        : ["https://nowpayments.io", "https://sandbox.nowpayments.io"];
    if (!allowed.includes(url.origin) || url.username || url.password)
      throw new DomainError("invalid_state");
    return { checkoutUrl: url.href };
  }
  if (p.gateway === "Paystack" && p.url) {
    const { verified: v, unattempted } = await checkCancellation(p.reference);
    const order = await purchaseRepository.read(p.reference, owner);
    if (
      order.amount_minor !== v.amount ||
      order.currency !== v.currency ||
      order.letter_id !== v.letterId
    )
      throw new DomainError("verification_mismatch");
    if (v.reference !== p.reference || v.orderId !== id)
      throw new DomainError("verification_mismatch");
    if (v.status === "success")
      return commerce.verifyPurchase(p.reference, owner);
    if (!unattempted && !["abandoned", "failed"].includes(v.status))
      throw new DomainError("payment_in_progress");
  }
  return pending<{ status: string }>(owner, "cancel", id, p.url ?? "");
}
