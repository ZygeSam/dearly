import type { Template } from "@/modules/letters/public";
export type CatalogueItem = {
  memberPaidNoExpiry?: boolean;
  credits?: number;
  code: string;
  template: Template;
  amountMinor: number;
  currency: string;
  priceVersionId: string;
  market: string;
  durationDays: number | null;
};
export type Market = { market: string; currency: string };
