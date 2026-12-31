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
