import "server-only";
import { rpc } from "@/shared/infrastructure/database";
import { requireResult } from "@/shared/domain/errors";
import type { RevealCatalogueItem, RevealConfig } from "../domain/catalogue";

const call = <T>(p_action: string, p_payload: object) =>
  rpc<T>("app_reveals_v25", { p_action, p_payload }).then(requireResult);

export const revealsRepository = {
  catalogue: () =>
    call<{ items: RevealCatalogueItem[] }>("catalogue", {}),
  setLetterReveal: (
    owner: string,
    letterId: string,
    revealKey: string,
    revealConfig: RevealConfig,
  ) =>
    call<{ ok: boolean; revealKey: string; creditCost: number }>(
      "set_letter_reveal",
      { owner, letterId, revealKey, revealConfig },
    ),
  getByTokenHash: (hash: string) =>
    call<{ revealKey?: string | null; revealConfig?: RevealConfig }>(
      "get_by_token_hash",
      { hash },
    ),
  adminSummary: (admin: string) =>
    call<{
      totalReveals: number;
      flagshipCount: number;
      unlockedLetters: number;
      pointsSpent: number;
      byDirection: Array<{
        direction: string;
        catalogue_count: number;
        letter_uses: number;
      }>;
      topReveals: Array<{
        key: string;
        name: string;
        direction: string;
        tier: string;
        credit_cost: number;
        uses: number;
      }>;
    }>("admin_summary", { admin }),
};
