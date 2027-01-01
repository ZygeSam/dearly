import { creditPacks, quote } from "@/shared/domain/credit-quote";
import { accessFor } from "@/composition/letters";
import { marketCatalogue } from "@/composition/catalogue";
import {
  walletEnabled,
  letterPlansEnabled,
} from "@/shared/infrastructure/letter-plans";
import { creator } from "@/composition/identity";
import { checkRisk, setDevice } from "@/composition/safety";
import { api, reply } from "@/lib/http";
import { json, originGuard, rate } from "@/lib/security";
import { purchaseSchema } from "@/lib/contracts";
import { DomainError } from "@/shared/domain/errors";
import { checkoutService, unpaidInvoice } from "@/composition/commerce";
export const POST = api(async (req) => {
  const catalogue = marketCatalogue(req);
  originGuard(req);
  const g = await creator(req);
  await rate(req, "payment-init", 20, g.owner);
  const { processor, ...input } = purchaseSchema.parse(await json(req));
  const risk = await checkRisk(req, "payment_init", g.owner, {
    email: input.email,
  });
  const service = checkoutService(processor, catalogue);
  if (!service?.checkoutEnabled())
    throw new DomainError("payments_not_configured");
  const items = await catalogue.list();
  const item = items.find(
    (i) =>
      i.code === input.product && i.priceVersionId === input.priceVersionId,
  );
  if (
    !item ||
    (item.template === "wax-seal" && (!letterPlansEnabled() || !item.credits))
  )
    throw new DomainError("price_changed_conflict");
  if (
    input.letterId === "wallet" &&
    (!walletEnabled() || !item.credits || !g.owner.startsWith("user:"))
  )
    throw new DomainError("product_unavailable");
  if (
    item.code.startsWith("plan-") &&
    (input.letterId !== "wallet" || (await accessFor(g.owner)).plan)
  )
    throw new DomainError("product_unavailable");
  if (input.customCredits !== undefined || input.quotedMinor !== undefined) {
    const result = quote(
      creditPacks(items, item.currency),
      input.customCredits ?? 0,
    );
    if (
      input.letterId !== "wallet" ||
      !result ||
      result.priceVersionId !== item.priceVersionId ||
      result.amountMinor !== input.quotedMinor
    )
      throw new DomainError("price_changed_conflict");
  }
  if ((item.credits ?? 0) > 10 && !g.owner.startsWith("user:"))
    throw new DomainError("sign_in_required");
  try {
    return setDevice(
      reply(await service.initialize(g.owner, input)),
      risk.deviceCookie,
    );
  } catch (e) {
    if (
      e instanceof DomainError &&
      e.code === "pending_purchase_conflict" &&
      processor === "paystack" &&
      input.letterId === "wallet" &&
      !input.replaceCrypto &&
      g.owner.startsWith("user:") &&
      req.nextUrl.searchParams.get("switch") === "offer"
    ) {
      const invoice = await unpaidInvoice(g.owner);
      if (invoice) return setDevice(reply({ invoice }), risk.deviceCookie);
    }
    throw e;
  }
});
