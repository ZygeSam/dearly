import { api, reply } from "@/lib/http";
import { json, originGuard, rate } from "@/lib/security";
import { analyticsSchema } from "@/modules/audit/presentation/analytics-schema";
import { audit } from "@/composition/audit";
export const POST = api(async (req) => {
  originGuard(req);
  const payload = analyticsSchema.parse(await json(req));
  if (process.env.ANALYTICS_ENABLED === "true") {
    await rate(req, "analytics", 200);
    const key = req.headers.get("X-Dearly-Journey");
    const journey = key && /^[0-9a-f-]{36}$/.test(key) ? key : undefined;
    await audit.record(
      payload.event,
      journey ? { ...payload.properties, journey } : payload.properties,
    );
  }
  return reply({ ok: true });
});
