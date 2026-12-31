import { letterPlansEnabled } from "@/shared/infrastructure/letter-plans";
import "server-only";
import { rpc } from "@/shared/infrastructure/database";
import type { CatalogueItem } from "../public";
export const catalogueRepository = {
  list: (p_market: string) =>
    rpc<CatalogueItem[]>(
      letterPlansEnabled() ? "app_catalogue_v9" : "app_catalogue_v2",
      { p_market },
    ).then((items) =>
      items.filter((item) => !item.credits || item.memberPaidNoExpiry === true),
    ),
};
export function configuredMarket() {
  const market = process.env.DEFAULT_MARKET;
  const currency = process.env.DEFAULT_CURRENCY;
  return market &&
    currency &&
    /^[A-Z]{2}$/.test(market) &&
    /^[A-Z]{3}$/.test(currency)
    ? { market, currency }
    : null;
}
