import "server-only";
import { createAuditService } from "@/modules/audit/public";
import { rpc } from "@/shared/infrastructure/database";
export const audit = createAuditService(
  {
    record: (p_event, p_properties) =>
      rpc("app_analytics", { p_event, p_properties }),
  },
  () => process.env.ANALYTICS_ENABLED === "true",
);
