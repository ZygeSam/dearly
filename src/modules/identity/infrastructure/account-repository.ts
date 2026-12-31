import "server-only";
import { rpc } from "@/shared/infrastructure/database";
import { requireResult } from "@/shared/domain/errors";
import type { AccountRepository } from "../application/ports";
import type { AccountIdentity, ClaimResult } from "../domain/model";

function session<T>(
  p_action: string,
  p_hash: string,
  p_user?: string,
  p_previous_hash?: string,
) {
  return rpc<T>("app_account_session_v6", {
    p_action,
    p_hash,
    p_user: p_user ?? null,
    p_previous_hash: p_previous_hash ?? null,
  }).then(requireResult);
}
function claim<T>(p_guest: string, p_user: string, p_action: string) {
  return rpc<T>("app_claim_guest_v5", { p_guest, p_user, p_action }).then(
    requireResult,
  );
}
export const accountRepository: AccountRepository = {
  async openSession(hash, user, previous) {
    await session("open", hash, user, previous);
  },
  async readSession(hash) {
    const result = await session<{ userId: string | null }>("read", hash);
    return result.userId
      ? ({ userId: result.userId } as AccountIdentity)
      : null;
  },
  async revokeSession(hash) {
    await session("revoke", hash);
  },
  async claimAvailable(guest, user) {
    return (await claim<{ available: boolean }>(guest, user, "available"))
      .available;
  },
  claim: (guest, user) => claim<ClaimResult>(guest, user, "claim"),
};
