import type { Market } from "@/modules/catalogue/public";
import { DomainError } from "@/shared/domain/errors";
import type { PurchaseInput, VerifiedPayment } from "../domain/purchase";
import { verifyMapping } from "../domain/verification";
import type { PaymentProvider, PurchaseRepository } from "./ports";
export function createCommerceService(
  repo: PurchaseRepository,
  provider: PaymentProvider,
  getMarket: () => Market | null,
  generateReference: () => string,
) {
  // Coalesce concurrent retries for one persisted order within this instance.
  const starting = new Map<
    string,
    Promise<{ checkoutUrl: string; reference: string }>
  >();
  return {
    checkoutEnabled: () => provider.enabled() && getMarket() !== null,
    async initialize(owner: string, input: PurchaseInput) {
      const market = getMarket();
      if (!provider.enabled() || !market)
        throw new DomainError("payments_not_configured");
      const { email, ...data } = input;
      const purchase = await repo.initialize(owner, {
        ...data,
        ...market,
        reference: generateReference(),
      });
      if (purchase.status !== "pending")
        throw new DomainError("purchase_already_processed");
      if (
        purchase.price_version_id &&
        input.priceVersionId !== purchase.price_version_id
      )
        throw new DomainError("price_changed_conflict");
      if (
        input.customCredits !== undefined &&
        (input.customCredits !== purchase.credits ||
          input.quotedMinor !== purchase.amount_minor)
      )
        throw new DomainError("price_changed_conflict");
      if (purchase.checkout_url)
        return {
          checkoutUrl: purchase.checkout_url,
          reference: purchase.reference,
        };
      const active = starting.get(purchase.reference);
      if (active) return active;
      const checkout = (async () => {
        const value = await provider.initialize({ email, purchase });
        if (value.reference !== purchase.reference)
          throw new DomainError("provider_unavailable");
        await repo.saveCheckout(owner, value.reference, value.checkoutUrl);
        return value;
      })();
      starting.set(purchase.reference, checkout);
      try {
        return await checkout;
      } finally {
        starting.delete(purchase.reference);
      }
    },
    async verifyPurchase(reference: string, owner: string | null) {
      const p = await repo.read(reference, owner);
      if (
        ["paid", "refunded", "reversed", "disputed"].includes(p.status) &&
        owner !== null
      )
        return {
          status: p.status,
          letterId: p.letter_id,
          ...(p.product_code?.startsWith("plan-")
            ? { membership: true, planCode: p.product_code }
            : p.credits
              ? { credits: p.credits }
              : {}),
        };
      let verified: VerifiedPayment;
      try {
        verified = verifyMapping(p, await provider.verify(reference));
      } catch (e) {
        if (e instanceof DomainError && e.code === "payment_pending")
          return { status: "pending", letterId: p.letter_id };
        throw e;
      }
      const result =
        verified.status === "refunded" || verified.status === "reversed"
          ? await repo.revoke(owner, reference, verified.status)
          : await repo.fulfill(owner, verified);
      return {
        status: result.status,
        letterId: p.letter_id,
        ...(p.product_code?.startsWith("plan-")
          ? { membership: true, planCode: p.product_code }
          : p.credits
            ? { credits: p.credits }
            : {}),
      };
    },
    async applyVerifiedRefund(payment: VerifiedPayment) {
      if (payment.status !== "refunded")
        throw new DomainError("verification_mismatch");
      const purchase = await repo.read(payment.reference, null);
      verifyMapping(purchase, payment);
      return repo.revoke(null, payment.reference, "refunded");
    },
    // Signed refund/dispute notifications still require independent transaction verification.
    async verifyAndRevoke(
      reference: string,
      status: "refunded" | "reversed" | "disputed",
      refund?: { amount: unknown; currency: unknown },
    ) {
      const p = await repo.read(reference, null);
      if (
        status === "refunded" &&
        (refund?.amount !== p.amount_minor || refund?.currency !== p.currency)
      )
        throw new DomainError("verification_mismatch");
      verifyMapping(p, await provider.verify(reference));
      return repo.revoke(null, reference, status);
    },
  };
}
