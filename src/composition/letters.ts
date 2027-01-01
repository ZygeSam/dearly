import { rpc } from "@/shared/infrastructure/database";
import type { TrialUsage } from "@/lib/contracts";
import "server-only";
import { createLetterService } from "@/modules/letters/public";
import { letterRepository } from "@/modules/letters/infrastructure/repository";
import { shareTokens } from "@/modules/letters/infrastructure/tokens";
import { requireLinkDuration } from "@/shared/infrastructure/link-expiry";
import { requireTrialLimit } from "@/shared/infrastructure/trial-limit";
export const letters = createLetterService(
  letterRepository,
  shareTokens,
  requireLinkDuration,
  requireTrialLimit,
);

export const accessFor = (p_owner: string) =>
  rpc<NonNullable<TrialUsage["access"]>>("app_access_v28", { p_owner });

import { requireResult } from "@/shared/domain/errors";
export async function resendLetter(
  owner: string,
  id: string,
  mode: "check" | "rotate" | "permanent",
) {
  const token = mode === "rotate" ? shareTokens.generate() : undefined;
  const result = requireResult(
    await rpc<{ eligible: boolean; expiresAt?: string | null }>(
      "app_resend_v48",
      {
        p_owner: owner,
        p_id: id,
        p_limit: requireTrialLimit(owner),
        p_mode: mode,
        p_hash: token ? shareTokens.hash(token) : null,
      },
    ),
  );
  return { ...result, token: result.eligible ? token : undefined };
}
