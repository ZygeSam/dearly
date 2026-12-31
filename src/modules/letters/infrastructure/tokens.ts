import "server-only";
import { randomBytes } from "node:crypto";
import { sha } from "@/shared/infrastructure/crypto";
import type { ShareTokens } from "../application/ports";
export const shareTokens: ShareTokens = {
  generate: () => randomBytes(32).toString("base64url"),
  hash: sha,
};
