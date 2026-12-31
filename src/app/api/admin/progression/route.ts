import { z } from "zod";
import { api, reply } from "@/lib/http";
import { json, originGuard, rate } from "@/lib/security";
import { requireAdmin } from "@/composition/admin";
import { gamification, gamificationEnabled } from "@/composition/gamification";
import { DomainError } from "@/shared/domain/errors";

const schema = z.strictObject({
  eventId: z.uuid(),
  reason: z.string().trim().min(3).max(120),
});

export const POST = api(async (req) => {
  originGuard(req);
  if (!gamificationEnabled()) throw new DomainError("not_found");
  await rate(req, "admin-progression", 30);
  const admin = await requireAdmin(req);
  const data = schema.parse(await json(req));
  return reply(await gamification.adminReverse(admin, data.eventId, data.reason));
});
