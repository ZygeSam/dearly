import { z } from "zod";
import {
  occasions,
  templates,
  type Letter,
} from "@/modules/letters/domain/model";
export { occasions, templates };
export { isTrialUsage } from "@/modules/letters/public";
export { formatLinkDuration } from "@/shared/domain/duration";
export type {
  Letter,
  Template,
  PublicLetter,
  LetterSummary,
  LetterPage,
  LetterPolicy,
  TrialUsage,
  CreatorLetter,
} from "@/modules/letters/domain/model";
export const letterSchema = z
  .object({
    occasion: z.enum(occasions),
    template: z.enum(templates),
    senderDisplayName: z.string().trim().min(1).max(60),
    recipientDisplayName: z.string().trim().min(1).max(60),
    message: z.string().trim().min(1).max(20000),
    signoff: z.string().trim().max(120),
  })
  .strict();
export const templateInfo = {
  "wax-seal": {
    name: "The sealed letter",
    official: "Wax-Sealed Letter",
    description: "A timeless envelope, sealed with a little love.",
    premium: false,
  },
  "frosted-window": {
    name: "Frosted wishes",
    official: "Frosted Window",
    description: "Wipe away the winter frost to find a message.",
    premium: false,
  },
  "christmas-tree": {
    name: "A tree of thanks",
    official: "Christmas Tree of Appreciation",
    description: "Light up a festive tree, one glow at a time.",
    premium: false,
  },
} as const;
export const occasionNames: Record<Letter["occasion"], string> = {
  christmas: "Christmas",
  gratitude: "Gratitude",
  birthday: "Birthday",
  friendship: "Friendship",
  love: "Love",
  other: "Just because",
};
export const emptyLetter: Letter = {
  occasion: "christmas",
  template: "wax-seal",
  senderDisplayName: "",
  recipientDisplayName: "",
  message: "",
  signoff: "",
};
export const sampleLetter: Letter = {
  occasion: "christmas",
  template: "wax-seal",
  senderDisplayName: "Alex",
  recipientDisplayName: "Jordan",
  message:
    "This Christmas, I wanted to pause and say thank you. For showing up, for making ordinary days feel special, and for being exactly who you are. I hope the coming year brings you all the warmth and joy you've given to others.",
  signoff: "With love",
};
export const uuidSchema = z.uuid();
export const tokenSchema = z.string().regex(/^[A-Za-z0-9_-]{43}$/);
export const reportSchema = z
  .object({
    token: tokenSchema,
    reason: z.enum(["harassment", "spam", "impersonation", "unsafe", "other"]),
    details: z.string().trim().max(500).default(""),
  })
  .strict();
export const purchaseSchema = z
  .object({
    letterId: z.union([uuidSchema, z.literal("wallet")]),
    product: z.string().regex(/^[a-z0-9-]{1,60}$/),
    idempotencyKey: uuidSchema,
    email: z.string().trim().pipe(z.email().max(254)),
    priceVersionId: z.uuid().optional(),
    replaceCrypto: z.string().regex(/^dearly-nowpayments-[a-f0-9]{48}$/).optional(),
    processor: z.string().max(20).optional(),
    customCredits: z.number().int().min(10).max(1000).optional(),
    quotedMinor: z.number().int().positive().max(1e9).optional(),
  })
  .strict();
export type { CatalogueItem } from "@/modules/catalogue/public";
