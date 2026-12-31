import "server-only";
import { rpc } from "@/shared/infrastructure/database";
import { requireResult } from "@/shared/domain/errors";
import type { ProgressionSummary, XpEventCode } from "../domain/model";

export const gamificationRepository = {
  setTimezone: (userId: string, timezone: string) =>
    rpc<{ ok: boolean; timezone: string }>("app_gamification_v21", {
      p_action: "set_timezone",
      p_payload: { userId, timezone },
    }).then(requireResult),
  awardXp: (
    userId: string,
    eventCode: XpEventCode,
    idempotencyKey: string,
    metadata?: Record<string, unknown>,
  ) =>
    rpc<{
      awarded: boolean;
      reason?: string;
      track?: string;
      xpDelta?: number;
      totalXp?: number;
      level?: number;
    }>("app_gamification_v21", {
      p_action: "award_xp",
      p_payload: { userId, eventCode, idempotencyKey, ...(metadata ? { metadata } : {}) },
    }).then(requireResult),
  claimChallenge: (userId: string, code: string) =>
    rpc<{ claimed: boolean; xpReward: number; promoPoints: number }>(
      "app_gamification_v21",
      {
        p_action: "claim_challenge",
        p_payload: { userId, code },
      },
    ).then(requireResult),
  summary: (userId: string) =>
    rpc<ProgressionSummary>("app_gamification_v21", {
      p_action: "summary",
      p_payload: { userId },
    }).then(requireResult),
  adminReverse: (admin: string, eventId: string, reason: string) =>
    rpc<{ ok: boolean; reversalId: string; newTotalXp: number }>(
      "app_gamification_v21",
      {
        p_action: "admin_reverse",
        p_payload: { admin, eventId, reason },
      },
    ).then(requireResult),
};
