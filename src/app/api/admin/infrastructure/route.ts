import { requireAdmin, infrastructureReport } from "@/composition/admin";
import { api, reply } from "@/lib/http";
import { rate } from "@/lib/security";
import { processors } from "@/composition/commerce";
import { router } from "@/composition/notifications";
export const GET = api(async (req) => {
  const actor = await requireAdmin(req);
  await rate(req, "admin-health", 60, "user:" + actor);
  return reply({
    ...(await infrastructureReport(actor)),
    email: router.enabled,
    payments: processors().length > 0,
    push: !!(
      process.env.VAPID_PUBLIC_KEY &&
      process.env.VAPID_PRIVATE_KEY &&
      process.env.VAPID_SUBJECT
    ),
  });
});
