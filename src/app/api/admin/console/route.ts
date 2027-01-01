import { z } from "zod";
import {
  requireAdmin,
  consoleRows,
  consoleCall,
  memberAccess,
} from "@/composition/admin";
import { api, reply } from "@/lib/http";
import { originGuard, json, rate } from "@/lib/security";
import { internalCreditsEnabled } from "@/shared/infrastructure/letter-plans";
const reason = z.string().trim().min(3).max(120);
const schema = z.discriminatedUnion("action", [
  z.strictObject({
    action: z.literal("rows"),
    section: z.enum([
      "members",
      "guests",
      "audit",
      "payments",
      "letters",
      "responses",
      "catalogue",
    ]),
    days: z.union([z.literal(0), z.literal(7), z.literal(30), z.literal(90)]),
    page: z.number().int().min(0).max(100000),
  }),
  z.strictObject({ action: z.literal("alerts") }),
  z.strictObject({
    action: z.literal("access"),
    user: z.uuid(),
    block: z.boolean(),
    reason,
  }),
  z.strictObject({
    action: z.literal("batch"),
    awards: z
      .array(
        z.strictObject({
          id: z.uuid(),
          user: z.uuid(),
          points: z.number().int().min(1).max(1000),
          expiry: z.union([
            z.literal("infinity"),
            z.iso.datetime().refine((d) => Date.parse(d) > Date.now()),
          ]),
          reason,
        }),
      )
      .min(1)
      .max(100),
  }),
]);
export const POST = api(async (req) => {
  originGuard(req);
  const actor = await requireAdmin(req);
  const data = schema.parse(await json(req));
  await rate(
    req,
    "admin-console-" + data.action,
    data.action === "rows" ? 240 : 30,
    "user:" + actor,
  );
  if (data.action === "rows")
    return reply(await consoleRows(actor, data.section, data.days, data.page));
  if (data.action === "alerts")
    return reply(await consoleCall(actor, { section: "alerts" }));
  if (data.action === "access") return reply(await memberAccess(actor, data));
  if (!internalCreditsEnabled() || process.env.PRICING_ADMIN_ENABLED !== "true")
    return reply({ error: "not_found" }, 404);
  if (new Set(data.awards.map((a) => a.user)).size !== data.awards.length)
    return reply({ error: "invalid_input" }, 400);
  return reply(
    await consoleCall(actor, { section: "batch", awards: data.awards }),
  );
});
