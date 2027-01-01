import "server-only";
import { rpc } from "@/shared/infrastructure/database";
import { requireResult } from "@/shared/domain/errors";
import type { ReferralSummary } from "../domain/model";

export const referralRepository = {
  exchange: (p_user: string, p_payload: object) =>
    rpc<{ credits: number; id: string }>("app_exchange_v23", {
      p_user,
      p_payload,
    }).then(requireResult),
  lookupCode: (code: string) =>
    rpc<{ userId: string; code: string }>("app_referrals_v19", {
      p_action: "lookup_code",
      p_payload: { code },
    }).then(requireResult),
  enroll: (userId: string, code: string, recruiterCode?: string) =>
    rpc<{ code: string; status: string; existing: boolean }>(
      "app_referrals_v19",
      {
        p_action: "enroll",
        p_payload: {
          userId,
          accepted: true,
          code,
          ...(recruiterCode ? { recruiterCode } : {}),
        },
      },
    ).then(requireResult),
  registered: (userId: string, registrationStart: number) =>
    rpc<{ fresh: boolean }>("app_referrals_v19", {
      p_action: "registered",
      p_payload: { userId, registrationStart },
    }).then(requireResult),
  attribute: (
    registrationStart: number,
    referredUserId: string,
    code: string,
    channel: "link" | "code",
  ) =>
    rpc<{ attributed: boolean; code: string }>("app_referrals_v19", {
      p_action: "attribute",
      p_payload: { registrationStart, referredUserId, code, channel },
    }).then(requireResult),
  summary: (userId: string) =>
    rpc<ReferralSummary>("app_referrals_v19", {
      p_action: "summary",
      p_payload: { userId },
    }).then(requireResult),
  mature: () =>
    rpc<{ matured: number; milestonesUnlocked: number }>("app_referrals_v19", {
      p_action: "mature",
      p_payload: {},
    }).then(requireResult),
  requestPayout: (userId: string, currency: string, amountMinor: number) =>
    rpc<{
      id: string;
      status: string;
      amountMinor: number;
      currency: string;
    }>("app_referrals_v19", {
      p_action: "request_payout",
      p_payload: { userId, currency, amountMinor },
    }).then(requireResult),
  adminList: (admin: string) =>
    rpc("app_referrals_v19", {
      p_action: "admin_list",
      p_payload: { admin },
    }).then(requireResult),
  processPayout: (
    admin: string,
    id: string,
    status: "approved" | "paid" | "rejected",
    reference?: string,
  ) =>
    rpc("app_referrals_v19", {
      p_action: "process_payout",
      p_payload: { admin, id, status, ...(reference ? { reference } : {}) },
    }).then(requireResult),
  adminStatus: (
    admin: string,
    userId: string,
    status: "active" | "paused" | "suspended",
  ) =>
    rpc("app_referrals_v19", {
      p_action: "admin_status",
      p_payload: { admin, userId, status },
    }).then(requireResult),
  adminSetOverride: (admin: string, overrideBps: 0 | 20 | 50) =>
    rpc("app_referrals_v19", {
      p_action: "admin_set_override",
      p_payload: { admin, overrideBps },
    }).then(requireResult),
};
