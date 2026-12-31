import { api, reply } from "@/lib/http";
import { json, originGuard, rate } from "@/lib/security";
import { reportSchema } from "@/lib/contracts";
import { moderation } from "@/composition/recipient";
export const POST = api(async (req) => {
  originGuard(req);
  await rate(req, "reports", 30);
  const { token, reason, details } = reportSchema.parse(await json(req));
  await moderation.report(token, reason, details);
  return reply({ ok: true }, 201);
});
