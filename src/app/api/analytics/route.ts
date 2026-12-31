import { api, reply } from "@/lib/http";
import { json, originGuard, rate } from "@/lib/security";
import { analyticsSchema } from "@/modules/audit/presentation/analytics-schema";
import { audit } from "@/composition/audit";
export const POST = api(async (req) => {
  originGuard(req);
  const payload = analyticsSchema.parse(await json(req));
  if (process.env.ANALYTICS_ENABLED === "true") {
    await rate(req, "analytics", 200);
    await audit.record(payload.event, payload.properties);
  }
  return reply({ ok: true });
});
