import "server-only";
import { randomBytes } from "node:crypto";
import { samplePlans } from "@/modules/catalogue/public";
import { paystackProvider } from "@/modules/commerce/infrastructure/paystack";
import { DomainError } from "@/shared/domain/errors";
import { equal, hmac } from "@/shared/infrastructure/crypto";
import { guestSecret } from "./identity";

export function sampleCheckoutEnabled() {
  return (
    process.env.NODE_ENV === "development" &&
    !process.env.APP_ENV &&
    /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(
      process.env.APP_BASE_URL || "",
    ) &&
    process.env.LETTER_PLANS_ENABLED !== "true" &&
    paystackProvider.enabled()
  );
}
function planFor(id: string) {
  if (!sampleCheckoutEnabled())
    throw new DomainError("payments_not_configured");
  const plan = samplePlans.find((p) => p.id === id);
  if (!plan) throw new DomainError("product_unavailable");
  return plan;
}
async function binding(owner: string, ref: string) {
  return hmac(await guestSecret(), "sample-checkout:" + owner + ":" + ref);
}
export async function startSample(owner: string, id: string, email: string) {
  const plan = planFor(id);
  const reference = "dearly-demo-" + randomBytes(24).toString("hex");
  return paystackProvider.initialize({
    email,
    purchase: {
      id: await binding(owner, reference),
      letter_id: plan.id,
      product_code: plan.id,
      reference,
      currency: "NGN",
      amount_minor: plan.amountMinor,
      status: "pending",
      checkout_url: null,
    },
  });
}
export async function verifySample(owner: string, reference: string) {
  if (!sampleCheckoutEnabled())
    throw new DomainError("payments_not_configured");
  const result = await paystackProvider.verify(reference);
  const plan = planFor(result.letterId);
  if (
    !equal(result.orderId, await binding(owner, reference)) ||
    result.reference !== reference ||
    result.currency !== "NGN" ||
    result.amount !== plan.amountMinor
  )
    throw new DomainError("verification_mismatch");
  return {
    sample: true,
    letters: plan.letters,
    status:
      result.status === "success"
        ? "sample_verified"
        : ["failed", "abandoned"].includes(result.status)
          ? result.status
          : "pending",
  };
}
