import "server-only";
import { createCatalogueService } from "@/modules/catalogue/public";
import {
  catalogueRepository,
  configuredMarket,
} from "@/modules/catalogue/infrastructure/repository";
export const catalogue = createCatalogueService(
  catalogueRepository,
  configuredMarket,
);

export function marketCatalogue(req: Request) {
  const currency = new URL(req.url).searchParams.get("currency");
  if (!configuredMarket() || !currency) return catalogue;
  const selected =
    currency === "USD"
      ? { market: "US", currency }
      : currency === "NGN"
        ? { market: "NG", currency }
        : null;
  return createCatalogueService(catalogueRepository, () => selected);
}
