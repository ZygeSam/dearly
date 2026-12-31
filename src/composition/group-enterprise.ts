import "server-only";
import { randomBytes } from "node:crypto";
import { hmac, sha } from "@/shared/infrastructure/crypto";
import { guestSecret } from "@/modules/identity/infrastructure/guest-session";
import { groupEnterpriseRepository } from "@/modules/group-enterprise/infrastructure/repository";

export function groupEnterpriseEnabled() {
  return process.env.GROUP_ENTERPRISE_ENABLED === "true";
}

export function generateOpaqueToken() {
  return randomBytes(24).toString("base64url");
}

export function hashOpaqueToken(token: string) {
  return sha(token);
}

export async function hashOrgRecipientEmail(orgId: string, email: string) {
  const key = await guestSecret();
  return hmac(key, `org-rcpt:${orgId}:${email.trim().toLowerCase()}`);
}

export const groupEnterprise = groupEnterpriseRepository;

export async function groupLinkToken(userId: string, nonce: string) {
  return hmac(await guestSecret(), "group-link:" + userId + ":" + nonce);
}

export function groupNoteKey(
  owner: string,
  displayName: string,
  message: string,
) {
  return hashOpaqueToken(
    JSON.stringify([owner, displayName.trim(), message.trim()]),
  );
}
