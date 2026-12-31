import { z } from "zod";
import { api, reply } from "@/lib/http";
import { json, originGuard, rate } from "@/lib/security";
import { requireAdmin, adminOperations } from "@/composition/admin";
const base = {
  currency: z.string().regex(/^[A-Z]{3}$/),
  from: z.iso.date(),
  to: z.iso.date(),
};
const action = z.discriminatedUnion("op", [
  z.strictObject({
    ...base,
    op: z.literal("lockout"),
    attempts: z.number().int().min(3).max(20),
    window_minutes: z.number().int().min(1).max(1440),
    lock_minutes: z.number().int().min(1).max(1440),
  }),
  z.strictObject({
    ...base,
    op: z.literal("experience"),
    key: z.string().max(49),
    tier: z.enum(["classic", "signature", "prestige"]),
    cost: z.union([z.literal(10), z.literal(15), z.literal(20)]),
  }),
  z.strictObject({
    ...base,
    op: z.literal("addon"),
    code: z.string().max(41),
    cost: z.number().int().min(1).max(100),
  }),
  z.strictObject({ ...base, op: z.literal("report") }),
  z.strictObject({ ...base, op: z.literal("controls") }),
  z.strictObject({ ...base, op: z.literal("insights") }),
  z.strictObject({ ...base, op: z.literal("reconcile") }),
  z.strictObject({
    ...base,
    op: z.literal("budget"),
    amount: z.number().int().min(0).max(1e12),
  }),
  z.strictObject({
    ...base,
    op: z.literal("asset"),
    expense: z.uuid(),
    months: z.number().int().min(1).max(600),
  }),
  z.strictObject({
    ...base,
    op: z.literal("rule"),
    event: z.string().max(60),
    points: z.number().int().min(0).max(1000),
    limit: z.number().int().min(1).max(1000),
  }),
  z.strictObject({
    ...base,
    op: z.literal("commission"),
    bps: z.number().int().min(0).max(3000),
    hold: z.number().int().min(0).max(90),
    days: z.number().int().min(1).max(365),
  }),
  z.strictObject({
    ...base,
    op: z.literal("challenge"),
    code: z.string().max(80),
    points: z.number().int().min(0).max(1000),
    active: z.boolean(),
  }),
]);
export const POST = api(async (req) => {
  originGuard(req);
  await rate(req, "management", 60);
  const admin = await requireAdmin(req);
  return reply(
    await adminOperations.management(admin, action.parse(await json(req))),
  );
});
