import { safeForm } from "./form-input";
import "server-only";
import { hmac } from "@/shared/infrastructure/crypto";
export { sha, hmac, equal } from "@/shared/infrastructure/crypto";
import { NextRequest } from "next/server";
import { isIP } from "node:net";
import { guestSecret } from "@/modules/identity/infrastructure/guest-session";
export {
  guest,
  setGuest,
} from "@/modules/identity/infrastructure/guest-session";
import { rpc } from "@/shared/infrastructure/database";
export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
  ) {
    super(code);
  }
}
export function appOrigin(req: NextRequest) {
  const configured = process.env.APP_BASE_URL;
  if (
    process.env.NODE_ENV === "production" &&
    (!configured || !configured.startsWith("https://"))
  )
    throw new ApiError(503, "not_configured");
  const host = req.headers.get("host");
  return new URL(
    configured ||
      (host ? req.nextUrl.protocol + "//" + host : req.nextUrl.origin),
  ).origin;
}
export function originGuard(req: NextRequest) {
  const origin = req.headers.get("origin");
  if (origin !== appOrigin(req)) throw new ApiError(403, "origin_rejected");
}
export async function rate(
  req: NextRequest,
  scope: string,
  limit: number,
  owner?: string,
  seconds = 600,
) {
  const header = process.env.TRUSTED_CLIENT_IP_HEADER;
  const ip = header ? req.headers.get(header)?.trim() : "local-untrusted";
  // Ingress must overwrite this header with one authenticated client address.
  // Reject chains rather than trusting the first, potentially spoofed address.
  if (process.env.NODE_ENV === "production" && (!header || !ip || !isIP(ip)))
    throw new ApiError(503, "not_configured");
  const bucket =
    scope + ":" + hmac(await guestSecret(), "rate:" + (ip || "unknown"));
  if (
    !(await rpc<boolean>("app_rate", {
      p_bucket: bucket,
      p_limit: limit,
      p_window: seconds,
    }))
  )
    throw new ApiError(429, "rate_limited");
  if (
    owner &&
    !(await rpc<boolean>("app_rate", {
      p_bucket: scope + ":owner:" + owner,
      p_limit: Math.max(3, Math.floor(limit / 2)),
      p_window: seconds,
    }))
  )
    throw new ApiError(429, "rate_limited");
}
export async function body(req: NextRequest, max = 260000) {
  const declared = Number(req.headers.get("content-length") || 0);
  if (declared > max) throw new ApiError(413, "payload_too_large");
  const reader = req.body?.getReader();
  if (!reader) throw new ApiError(400, "invalid_input");
  const chunks: Uint8Array[] = [];
  let length = 0;
  while (true) {
    const v = await reader.read();
    if (v.done) break;
    length += v.value.length;
    if (length > max) {
      await reader.cancel();
      throw new ApiError(413, "payload_too_large");
    }
    chunks.push(v.value);
  }
  return Buffer.concat(chunks);
}
export async function json(req: NextRequest) {
  if (
    req.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !==
    "application/json"
  )
    throw new ApiError(415, "unsupported_media_type");
  try {
    const input: unknown = JSON.parse(
      new TextDecoder("utf-8", { fatal: true }).decode(await body(req)),
    );
    if (!safeForm(input)) throw new ApiError(400, "invalid_input");
    return input;
  } catch (e) {
    if (e instanceof ApiError) throw e;
    throw new ApiError(400, "invalid_input");
  }
}
