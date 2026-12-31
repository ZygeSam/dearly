import { isTrialUsage, type Letter } from "../domain/model";
import { DomainError } from "@/shared/domain/errors";
import type { LetterRepository, ShareTokens } from "./ports";
export function createLetterService(
  repo: LetterRepository,
  tokens: ShareTokens,
  freeLinkDuration: () => number,
  trialLimit: (owner: string | null) => number,
) {
  return {
    async policy() {
      const freeDurationSeconds = freeLinkDuration();
      const policy = await repo.policy();
      return {
        ...policy,
        freeDurationSeconds,
        freeDurationDays:
          freeDurationSeconds % 86400 === 0
            ? freeDurationSeconds / 86400
            : null,
      };
    },
    async trials(owner: string | null, trialOwner: string | null = null) {
      const limit = trialLimit(owner);
      const usage = await repo.trials(owner, limit, trialOwner);
      if (!isTrialUsage(usage) || usage.limit !== limit)
        throw new DomainError("service_unavailable");
      return usage;
    },
    create: (owner: string, letter: Letter) => repo.create(owner, letter),
    read: (owner: string, id: string) => repo.read(owner, id),
    update: (owner: string, id: string, letter: Letter) =>
      repo.update(owner, id, letter),
    list: (owner: string, cursor?: string, limit = 25) =>
      repo.list(owner, cursor, Math.min(50, Math.max(1, limit))),
    async publish(
      owner: string,
      id: string,
      rotate = false,
      trialOwner: string | null = null,
      paidOnly = false,
      allowDebit = false,
    ) {
      const token = tokens.generate();
      const receipt = await repo.publish(
        owner,
        id,
        tokens.hash(token),
        rotate,
        freeLinkDuration(),
        rotate ? 0 : trialLimit(owner),
        trialOwner,
        ...(allowDebit
          ? ([paidOnly, true] as const)
          : paidOnly
            ? ([true] as const)
            : ([] as const)),
      );
      return { token, expiresAt: receipt.expiresAt };
    },
    resolve: (token: string) => repo.resolve(tokens.hash(token)),
    revoke: (owner: string, id: string) => repo.revoke(owner, id),
    delete: (owner: string, id: string) => repo.delete(owner, id),
  };
}
