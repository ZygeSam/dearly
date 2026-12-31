export const referralCodePattern = /^[a-z0-9][a-z0-9-]{4,23}$/;

export const referralMilestones = [
  { threshold: 1, key: "first_sale", label: "First Sale badge", promoPoints: 0 },
  {
    threshold: 5,
    key: "promo_5",
    label: "Promotional credit (2 pts)",
    promoPoints: 2,
  },
  {
    threshold: 10,
    key: "ambassador_10",
    label: "Appreciation Ambassador badge",
    promoPoints: 0,
  },
  {
    threshold: 25,
    key: "promo_25",
    label: "Larger promotional credit (10 pts)",
    promoPoints: 10,
  },
  {
    threshold: 50,
    key: "growth_partner_50",
    label: "Growth Partner recognition",
    promoPoints: 0,
  },
  {
    threshold: 100,
    key: "strategic_review_100",
    label: "Strategic partnership review",
    promoPoints: 0,
  },
  {
    threshold: 250,
    key: "partnership_review_250",
    label: "Partnership review",
    promoPoints: 0,
  },
  {
    threshold: 500,
    key: "partnership_review_500",
    label: "Senior partnership review",
    promoPoints: 0,
  },
] as const;

export type ReferralSettings = {
  directBps: number;
  overrideBps: number;
  maxRecruited?: number;
  attributionDays: number;
  holdDays: number;
  minPayoutMinor: number;
};

export type CurrencyBalance = {
  currency: string;
  eligible_sales_minor: number;
  pending_minor: number;
  available_minor: number;
  paid_minor: number;
  reversed_minor: number;
};

export type ReferralSummary =
  | {
      enrolled: false;
      settings: ReferralSettings;
    }
  | {
      enrolled: true;
      code: string;
      status: "active" | "paused" | "suspended";
      recruited: number;
      maxRecruited: number;
      referredUsers: number;
      eligibleBuyers: number;
      settings: ReferralSettings;
      balances: CurrencyBalance[];
      history: Array<{
        id: string;
        order_ref: string | null;
        level: 1 | 2;
        type: "accrual" | "reversal" | "payout" | "adjustment";
        status: string;
        rate_bps: number;
        amount_minor: number;
        currency: string;
        eligible_at: string | null;
        created_at: string;
      }>;
      milestones: Array<{
        threshold: number;
        key: string;
        promo_points: number;
        unlocked_at: string;
      }>;
      payouts: Array<{
        id: string;
        amount_minor: number;
        currency: string;
        status: "requested" | "approved" | "paid" | "rejected";
        requested_at: string;
        processed_at: string | null;
      }>;
    };

export function normalizeReferralCode(raw: string): string {
  return raw.trim().toLowerCase();
}

export function isValidReferralCode(raw: string): boolean {
  return referralCodePattern.test(normalizeReferralCode(raw));
}

/** Integer minor-unit floor commission calculation. Never uses floats. */
export function computeCommissionMinor(
  amountMinor: number,
  rateBps: number,
): number {
  if (
    !Number.isSafeInteger(amountMinor) ||
    amountMinor <= 0 ||
    !Number.isSafeInteger(rateBps) ||
    rateBps <= 0
  )
    return 0;
  return Math.floor((amountMinor * rateBps) / 10000);
}
