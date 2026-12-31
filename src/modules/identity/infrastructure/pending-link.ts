import "server-only";
import { hmac, equal } from "@/shared/infrastructure/crypto";

/** Browser-bound sign-in request. The cookie contains no email address, token,
 * user ID or provider credential. A shared key makes this work across replicas. */
export const LINK_REQUEST_SECONDS = 30 * 60;
const emailDigest = (secret: string, email: string) =>
  hmac(secret, "account-link-email:" + email.trim().toLowerCase());

export function issueLinkRequest(
  secret: string,
  email: string,
  now = Date.now(),
) {
  const expires = Math.floor(now / 1000) + LINK_REQUEST_SECONDS;
  const payload = expires + "." + emailDigest(secret, email);
  return payload + "." + hmac(secret, "account-link-request:" + payload);
}

export function readLinkRequest(
  secret: string,
  cookie?: string,
  now = Date.now(),
) {
  if (!cookie) return null;
  const pieces = cookie.split(".");
  if (pieces.length !== 3) return null;
  const [expires, digest, signature] = pieces;
  if (
    !/^\d{1,12}$/.test(expires) ||
    !/^[A-Za-z0-9_-]{43}$/.test(digest) ||
    !/^[A-Za-z0-9_-]{43}$/.test(signature)
  )
    return null;
  const current = Math.floor(now / 1000);
  if (
    Number(expires) <= current ||
    Number(expires) > current + LINK_REQUEST_SECONDS
  )
    return null;
  if (
    !equal(
      signature,
      hmac(secret, "account-link-request:" + expires + "." + digest),
    )
  )
    return null;
  return {
    emailKey: digest,
    matchesEmail: (email: string) => equal(digest, emailDigest(secret, email)),
  };
}
