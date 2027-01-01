import { z } from "zod";
const templates = z.enum(["wax-seal", "frosted-window", "christmas-tree"]);
const occasions = z.enum([
  "christmas",
  "gratitude",
  "birthday",
  "friendship",
  "love",
  "other",
]);
export const analyticsSchema = z.discriminatedUnion("event", [
  z
    .object({
      event: z.enum([
        "write_click",
        "opening_chosen",
        "preview_started",
        "appreciated",
      ]),
      properties: z.object({}).strict(),
    })
    .strict(),
  z
    .object({
      event: z.literal("create_from_recipient"),
      properties: z.object({}).strict(),
    })
    .strict(),
  z
    .object({
      event: z.literal("landing_view"),
      properties: z.object({}).strict(),
    })
    .strict(),
  z
    .object({
      event: z.literal("create_started"),
      properties: z
        .object({
          occasion: occasions,
          source: z.enum(["landing", "recipient", "direct"]),
        })
        .strict(),
    })
    .strict(),
  z
    .object({
      event: z.literal("template_selected"),
      properties: z.object({ template: templates }).strict(),
    })
    .strict(),
  z
    .object({
      event: z.literal("letter_published"),
      properties: z
        .object({
          template: templates,
          occasion: occasions,
          plan: z.enum(["free", "premium", "credit"]),
        })
        .strict(),
    })
    .strict(),
  z
    .object({
      event: z.literal("share_action"),
      properties: z
        .object({
          method: z.enum(["copy", "native", "cover"]),
          source: z.enum(["creator", "recipient"]),
        })
        .strict(),
    })
    .strict(),
  z
    .object({
      event: z.literal("recipient_opened"),
      properties: z.object({ template: templates }).strict(),
    })
    .strict(),
  z
    .object({
      event: z.literal("reveal_completed"),
      properties: z.object({ template: templates }).strict(),
    })
    .strict(),
  z
    .object({
      event: z.literal("letter_reported"),
      properties: z
        .object({
          reason: z.enum([
            "harassment",
            "spam",
            "impersonation",
            "unsafe",
            "other",
          ]),
        })
        .strict(),
    })
    .strict(),
]);
