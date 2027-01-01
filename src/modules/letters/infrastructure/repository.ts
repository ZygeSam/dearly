import {
  letterPlansEnabled,
  internalCreditsEnabled,
} from "@/shared/infrastructure/letter-plans";
import "server-only";
import { rpc } from "@/shared/infrastructure/database";
import { requireResult } from "@/shared/domain/errors";
import type { LetterRepository } from "../application/ports";
function creditAccess(owner: string | null) {
  return (
    letterPlansEnabled() ||
    (internalCreditsEnabled() && !!owner?.startsWith("user:"))
  );
}
function action<T>(
  p_action: string,
  p_owner: string | null,
  p_id: string | null,
  p_payload: unknown = {},
): Promise<T> {
  return rpc<T>("app_letter_v5", { p_action, p_owner, p_id, p_payload }).then(
    requireResult,
  );
}
export const letterRepository: LetterRepository = {
  create: (owner, letter) => action("create", owner, null, letter),
  read: (owner, id) => action("read", owner, id),
  update: (owner, id, letter) => action("update", owner, id, letter),
  list: (owner, cursor, limit) =>
    action("list", owner, null, { cursor, limit }),
  publish: (
    owner,
    id,
    hash,
    rotate,
    freeDurationSeconds,
    trialLimit,
    trialOwner,
    paidOnly = false,
    allowDebit = false,
  ) =>
    rotate
      ? action("rotate", owner, id, { hash })
      : rpc<{ expiresAt: string | null }>(
          creditAccess(owner) ? "app_publish_v28" : "app_publish_letter_v7",
          {
            p_owner: owner,
            ...(creditAccess(owner)
              ? { p_paid_only: paidOnly, p_allow_debit: allowDebit }
              : {}),
            p_id: id,
            p_hash: hash,
            p_free_duration_seconds: freeDurationSeconds,
            p_trial_limit: trialLimit,
            p_trial_owner: trialOwner,
          },
        ).then(requireResult),
  revoke: (owner, id) => action("revoke", owner, id),
  delete: (owner, id) => action("delete", owner, id),
  resolve: (hash) => action("public", null, null, { hash }),
  trials: (owner, limit, trialOwner) =>
    rpc<import("../domain/model").TrialUsage>(
      creditAccess(owner) ? "app_credit_usage_v9" : "app_trial_usage_v7",
      {
        p_owner: owner,
        p_limit: limit,
        p_trial_owner: trialOwner,
      },
    ).then(requireResult),
  policy: () => rpc("app_policy_v5", {}),
};
