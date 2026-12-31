import "server-only";
import { createReactionService } from "@/modules/recipient/public";
import { createModerationService } from "@/modules/moderation/public";
import { reactionRepository } from "@/modules/recipient/infrastructure/repository";
import { moderationRepository } from "@/modules/moderation/infrastructure/repository";
import { sha as hash } from "@/shared/infrastructure/crypto";
export const reactions = createReactionService(reactionRepository, hash);
export const moderation = createModerationService(moderationRepository, hash);

export { responseAction } from "@/modules/recipient/infrastructure/repository";
export const responseHash = hash;
