import "server-only";
import { gamificationRepository } from "@/modules/gamification/infrastructure/repository";
import type { XpEventCode } from "@/modules/gamification/public";

export function gamificationEnabled() {
  return process.env.GAMIFICATION_ENABLED === "true";
}

export const gamification = gamificationRepository;

/** Non-blocking XP hook for verified member actions (never breaks primary flows). */
export async function recordMemberXp(
  owner: string,
  eventCode: XpEventCode,
  idempotencyKey: string,
) {
  if (!gamificationEnabled() || !owner.startsWith("user:")) return;
  const userId = owner.slice(5);
  await gamificationRepository
    .awardXp(userId, eventCode, idempotencyKey)
    .catch(() => undefined);
}
