import "server-only";
import { rpc } from "@/shared/infrastructure/database";
import { requireResult } from "@/shared/domain/errors";
import type {
  RiskEvaluation,
  RiskSignal,
  RiskSummary,
} from "../domain/risk";

export const riskRepository = {
  evaluate: (signal: RiskSignal) =>
    rpc<RiskEvaluation>("app_risk_v18", {
      p_action: "evaluate",
      p_payload: signal,
    }).then(requireResult),
  cleanup: () =>
    rpc<{ signalsDeleted: number; eventsDeleted: number }>("app_risk_v18", {
      p_action: "cleanup",
      p_payload: {},
    }).then(requireResult),
  summary: (admin: string, days = 30) =>
    rpc<RiskSummary>("app_risk_v18", {
      p_action: "summary",
      p_payload: { admin, days },
    }).then(requireResult),
  review: (admin: string, id: string, status: "resolved" | "dismissed") =>
    rpc<{ ok: boolean; id: string }>("app_risk_v18", {
      p_action: "review",
      p_payload: { admin, id, status },
    }).then(requireResult),
};
