import { z } from "zod";
import { supportCall, requireAdmin } from "@/composition/admin";
import { api, reply } from "@/lib/http";
import { json, originGuard, rate } from "@/lib/security";
const status = z.enum(["new", "reviewing", "answered", "resolved"]);
const input = z.discriminatedUnion("action", [
  z
    .object({
      action: z.literal("list"),
      query: z.string().trim().max(120),
      offset: z.number().int().min(0).max(1000000),
      status: z.union([status, z.literal("")]),
    })
    .strict(),
  z
    .object({
      action: z.literal("save"),
      id: z.string().uuid(),
      status,
      reply: z.string().trim().max(3000),
      revision: z.number().int().nonnegative(),
    })
    .strict(),
  z
    .object({
      action: z.literal("funnel"),
      days: z.number().int().min(1).max(90),
    })
    .strict(),
]);
export const POST = api(async (req) => {
  originGuard(req);
  const actor = await requireAdmin(req);
  await rate(req, "support-admin", 240, "user:" + actor);
  const data = input.parse(await json(req));
  return reply({
    ...(await supportCall(actor, data.action, data)),
    analytics: process.env.ANALYTICS_ENABLED === "true",
  });
});
