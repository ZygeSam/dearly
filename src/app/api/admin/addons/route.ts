import { z } from "zod";
import { api, reply } from "@/lib/http";
import { json, originGuard, rate } from "@/lib/security";
import { requireAdmin } from "@/composition/admin";
import { addons, addonsEnabled } from "@/composition/addons";
import { addonCategories } from "@/modules/addons/public";
import { DomainError } from "@/shared/domain/errors";

const upsertSchema = z.strictObject({
  code: z.string().regex(/^[a-z0-9][a-z0-9-]{2,40}$/),
  name: z.string().trim().min(2).max(80).optional(),
  description: z.string().trim().max(240).optional(),
  category: z.enum(addonCategories).optional(),
  creditCost: z.number().int().min(1).max(100),
  illustrativeUsdCents: z.number().int().min(0).max(100000).optional(),
  maxPerLetter: z.number().int().min(1).max(100).optional(),
  requiresMediaStorage: z.boolean().optional(),
  active: z.boolean().optional(),
});

export const POST = api(async (req) => {
  originGuard(req);
  if (!addonsEnabled()) throw new DomainError("not_found");
  await rate(req, "admin-addons", 30);
  const admin = await requireAdmin(req);
  const data = upsertSchema.parse(await json(req));
  return reply(await addons.adminUpsert(admin, data));
});
