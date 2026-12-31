import type { CatalogueItem, Market } from "./domain/model";
export type { CatalogueItem, Market };
export function createCatalogueService(
  repo: { list(market: string): Promise<CatalogueItem[]> },
  getMarket: () => Market | null,
) {
  return {
    async list() {
      const market = getMarket();
      return market
        ? (await repo.list(market.market)).filter(
            (item) => item.currency === market.currency,
          )
        : [];
    },
    market: getMarket,
  };
}

// Preview only. Never accepted as paid products.
export const samplePlans = [
  { id: "single", letters: 1, amountMinor: 75000 },
  { id: "bundle", letters: 5, amountMinor: 300000 },
  { id: "collection", letters: 15, amountMinor: 750000 },
] as const;
