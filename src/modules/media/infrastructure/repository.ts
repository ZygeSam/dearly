import "server-only";
import { rpc } from "@/shared/infrastructure/database";
import { requireResult } from "@/shared/domain/errors";
import type { MediaAsset, MediaKind } from "../domain/model";

const call = <T>(p_action: string, p_payload: object) =>
  rpc<T>("app_media_v26", { p_action, p_payload }).then(requireResult);

export const mediaRepository = {
  reserveUpload: (payload: {
    owner: string;
    letterId: string;
    kind: MediaKind;
    mimeType: string;
    byteSize: number;
    objectKey: string;
  }) =>
    call<{
      id: string;
      objectKey: string;
      maxBytes: number;
      accountUsedBytes: number;
      accountCapBytes: number;
    }>("reserve_upload", payload),
  confirmUpload: (owner: string, assetId: string, sha256Hex?: string) =>
    call<{ ok: boolean; id: string; objectKey: string; status: string }>(
      "confirm_upload",
      { owner, assetId, ...(sha256Hex ? { sha256Hex } : {}) },
    ),
  listForLetter: (owner: string, letterId: string) =>
    call<{ items: MediaAsset[] }>("list_for_letter", { owner, letterId }),
  deleteAsset: (owner: string, assetId: string) =>
    call<{ ok: boolean; objectKey: string }>("delete_asset", {
      owner,
      assetId,
    }),
  adminSummary: (admin: string) =>
    call<{
      totalAssets: number;
      readyAssets: number;
      pendingAssets: number;
      totalBytes: number;
      keepsakeLetters: number;
      byKind: Array<{ kind: string; assets: number; bytes: number }>;
    }>("admin_summary", { admin }),
};
