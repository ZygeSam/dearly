import { api, reply } from "@/lib/http";
import { rate } from "@/lib/security";
import { requireAdmin } from "@/composition/admin";
import { reveals } from "@/composition/reveals";

export const GET = api(async (req) => {
  await rate(req, "admin-reveals", 60);
  const admin = await requireAdmin(req);
  return reply(await reveals.adminSummary(admin));
});
