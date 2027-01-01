import { liveCheckoutReady } from "@/shared/infrastructure/paystack-mode";
import { sampleCheckoutEnabled } from "@/composition/sample-checkout";
import {
  extensionDays,
  internalCreditsEnabled,
  letterPlansEnabled,
} from "@/shared/infrastructure/letter-plans";
import { api, reply } from "@/lib/http";
import { marketCatalogue } from "@/composition/catalogue";
import { processors } from "@/composition/commerce";
export const GET = api(async (req) => {
  const catalogue = marketCatalogue(req);
  const list = await catalogue.list();
  return reply({
    ...(liveCheckoutReady() ? { live: true } : {}),
    offers: list.filter((i) => i.code.startsWith("plan-")),
    walletEnabled: internalCreditsEnabled(),
    extensionDays: extensionDays(),
    sampleCheckout: sampleCheckoutEnabled(),
    items: list
      .filter((i) => !i.code.startsWith("plan-"))
      .filter((item) => letterPlansEnabled() || item.template !== "wax-seal"),
    checkoutEnabled: processors(catalogue).length > 0,
    processors: processors(catalogue),
    market: catalogue.market(),
  });
});
