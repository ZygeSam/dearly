import "server-only";
import { hmac, equal } from "@/shared/infrastructure/crypto";

export const GOOGLE_REQUEST_SECONDS = 10 * 60;

export function issueGoogleRequest(
  secret: string,
  state: string,
  now = Date.now(),
) {
  const payload =
    Math.floor(now / 1000) +
    GOOGLE_REQUEST_SECONDS +
    "." +
    Buffer.from(state).toString("base64url");
  return payload + "." + hmac(secret, "account-google:" + payload);
}

export function readGoogleRequest(
  secret: string,
  request?: string,
  now = Date.now(),
) {
  if (!request || request.length > 3500) return null;
  const parts = request.split(".");
  if (parts.length !== 3) return null;
  const [expires, payload, signature] = parts;
  if (
    !/^\d{1,12}$/.test(expires) ||
    !/^[A-Za-z0-9_-]+$/.test(payload) ||
    !/^[A-Za-z0-9_-]{43}$/.test(signature)
  )
    return null;
  const current = Math.floor(now / 1000);
  if (
    Number(expires) <= current ||
    Number(expires) > current + GOOGLE_REQUEST_SECONDS
  )
    return null;
  if (
    !equal(signature, hmac(secret, "account-google:" + expires + "." + payload))
  )
    return null;
  return Buffer.from(payload, "base64url").toString("utf8");
}
