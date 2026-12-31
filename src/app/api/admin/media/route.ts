import { api, reply } from "@/lib/http";
import { rate } from "@/lib/security";
import { requireAdmin } from "@/composition/admin";
import { media, objectStorage } from "@/composition/media";

export const GET = api(async (req) => {
  await rate(req, "admin-media", 60);
  const admin = await requireAdmin(req);
  const summary = await media.adminSummary(admin);
  return reply({
    ...summary,
    r2Configured: objectStorage.enabled,
    cdnConfigured: objectStorage.cdnConfigured,
  });
});
