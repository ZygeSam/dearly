import { z } from "zod";
import { api, reply } from "@/lib/http";
import { json, originGuard, rate } from "@/lib/security";
import { requireAdmin, adminOperations } from "@/composition/admin";
const currency = z.string().regex(/^[A-Z]{3}$/);
const expense = z.strictObject({
  currency,
  id: z.uuid(),
  date: z.iso.date(),
  kind: z.enum(["cost", "opex", "capex"]),
  amount: z.number().int().positive().max(1e12),
  description: z.string().trim().min(1).max(160),
});
export const GET = api(async (req) => {
  await rate(req, "finance-read", 60);
  const admin = await requireAdmin(req);
  const q = req.nextUrl.searchParams;
  if (q.has("system"))
    return reply(
      await adminOperations.systems(admin, {
        system: z
          .enum(["gamification", "referrals", "commerce", "addons"])
          .parse(q.get("system")),
        days: 0,
      }),
    );
  return reply(
    await adminOperations.finance(admin, {
      currency: currency.parse(q.get("currency")),
    }),
  );
});
export const POST = api(async (req) => {
  originGuard(req);
  await rate(req, "finance-write", 30);
  const admin = await requireAdmin(req);
  return reply(
    await adminOperations.finance(admin, expense.parse(await json(req))),
  );
});
