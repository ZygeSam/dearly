import "server-only";
import { rpc } from "@/shared/infrastructure/database";
import { requireResult } from "@/shared/domain/errors";
import type { AddonCatalogueItem, LetterAddon } from "../domain/model";

export const addonsRepository = {
  catalogue: () =>
    rpc<{ items: AddonCatalogueItem[] }>("app_addons_v20", {
      p_action: "catalogue",
      p_payload: {},
    }).then(requireResult),
  listForLetter: (owner: string, letterId: string) =>
    rpc<{ items: LetterAddon[] }>("app_addons_v20", {
      p_action: "list_for_letter",
      p_payload: { owner, letterId },
    }).then(requireResult),
  attachWithPoints: (
    owner: string,
    letterId: string,
    code: string,
    metadata: Record<string, unknown>,
  ) =>
    rpc<{ id: string; code: string; creditsSpent: number; status: string }>(
      "app_addons_v20",
      {
        p_action: "attach_with_points",
        p_payload: { owner, letterId, code, metadata },
      },
    ).then(requireResult),
  updatePayload: (
    owner: string,
    id: string,
    metadata: Record<string, unknown>,
  ) =>
    rpc<{ ok: boolean; id: string }>("app_addons_v20", {
      p_action: "update_payload",
      p_payload: { owner, id, metadata },
    }).then(requireResult),
  revoke: (owner: string, id: string) =>
    rpc<{ ok: boolean; id: string }>("app_addons_v20", {
      p_action: "revoke",
      p_payload: { owner, id },
    }).then(requireResult),
  adminUpsert: (admin: string, payload: Record<string, unknown>) =>
    rpc<{ ok: boolean; code: string }>("app_addons_v20", {
      p_action: "admin_upsert",
      p_payload: { admin, ...payload },
    }).then(requireResult),
};
