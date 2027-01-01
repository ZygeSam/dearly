export const occasions = [
  "christmas",
  "gratitude",
  "birthday",
  "friendship",
  "love",
  "other",
] as const;
export const templates = [
  "wax-seal",
  "frosted-window",
  "christmas-tree",
] as const;
export type Occasion = (typeof occasions)[number];
export type Template = (typeof templates)[number];
export type Letter = {
  occasion: Occasion;
  template: Template;
  senderDisplayName: string;
  recipientDisplayName: string;
  message: string;
  signoff: string;
};
export type PublicLetter = Letter & {
  publishedAt?: string;
  expiresAt?: string | null;
  revealKey?: string;
  revealConfig?: {
    greeting?: string;
    recipientTitle?: string;
    accentColor?: string;
    paperStyle?: string;
  };
};
export type LetterStatus =
  "draft" | "published" | "expired" | "revoked" | "disabled" | "deleted";
export type CreatorLetter = {
  reveal_key?: string|null;
  id: string;
  status: LetterStatus;
  occasion: Occasion;
  template_key: Template;
  sender_name: string;
  recipient_name: string;
  message_text: string;
  signoff: string;
  created_at: string;
  updated_at: string;
  published_at: string | null;
  expires_at: string | null;
};
export type LetterSummary = Pick<
  CreatorLetter,
  | "id"
  | "status"
  | "occasion"
  | "template_key"
  | "recipient_name"
  | "created_at"
  | "updated_at"
  | "expires_at"
> & { extension?: "used" | "available" | "unknown" };
export type LetterPage = { items: LetterSummary[]; nextCursor: string | null };
export type LetterPolicy = {
  maxChars: number;
  freeDurationSeconds: number;
  /** Legacy clients: whole days only, null for sub-day policies. */
  freeDurationDays: number | null;
};

export type TrialUsage = {
  access?: {
    purchased: boolean;
    plan: string;
    letters: number;
    extras: number;
    refresh: string | null;
    ends: string | null;
  };
  letterCost?: number;
  purchasedPoints?: number;
  credits?: number;
  limit: number;
  used: number;
  remaining: number;
};

/** The capped usage returned by the publication policy. Do not confuse
 * an invalid/missing response with an exhausted allowance. */
export function isTrialUsage(value: unknown): value is TrialUsage {
  if (!value || typeof value !== "object") return false;
  const { limit, used, remaining, credits, purchasedPoints } =
    value as Partial<TrialUsage>;
  return (
    (purchasedPoints === undefined ||
      (Number.isSafeInteger(purchasedPoints) &&
        purchasedPoints > 0 &&
        purchasedPoints <= (credits ?? 0))) &&
    (credits === undefined ||
      (Number.isSafeInteger(credits) && credits >= 0)) &&
    typeof limit === "number" &&
    typeof used === "number" &&
    typeof remaining === "number" &&
    Number.isInteger(limit) &&
    Number.isInteger(used) &&
    Number.isInteger(remaining) &&
    limit >= 0 &&
    limit <= 10000 &&
    used >= 0 &&
    used <= limit &&
    remaining === limit - used
  );
}
