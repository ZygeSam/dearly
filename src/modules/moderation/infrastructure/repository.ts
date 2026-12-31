import "server-only";
import { rpc } from "@/shared/infrastructure/database";
import { requireResult } from "@/shared/domain/errors";
import type { ReportReason } from "../public";
export const moderationRepository = {
  report: (p_hash: string, p_reason: ReportReason, p_details: string) =>
    rpc("app_report_v2", { p_hash, p_reason, p_details }).then(requireResult),
};
