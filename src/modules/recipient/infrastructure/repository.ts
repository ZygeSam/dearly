import "server-only";
import { rpc } from "@/shared/infrastructure/database";
import { requireResult } from "@/shared/domain/errors";
import type { Reaction } from "../public";
export const reactionRepository = {
  save: (p_hash: string, p_actor: string, p_reaction: Reaction) =>
    rpc<{ ok: boolean; reaction: string }>("app_reaction_v2", {
      p_hash,
      p_actor,
      p_reaction,
    }).then(requireResult),
};

export const responseAction = (
  p_action: string,
  p_owner: string | null,
  p_payload: object,
) =>
  rpc("app_response_v11", { p_action, p_owner, p_payload }).then(requireResult);
