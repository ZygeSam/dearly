import "server-only";
import { isIP } from "node:net";
import { rpc } from "@/shared/infrastructure/database";
import { randomBytes } from "node:crypto";
import { sha, hmac, equal } from "@/shared/infrastructure/crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import type { NextRequest, NextResponse } from "next/server";
import { DomainError } from "@/shared/domain/errors";
const cookie = "dearly_guest";
const globalSecret = globalThis as typeof globalThis & {
  dearlySecret?: Promise<string>;
};
export async function guestSecret() {
  const v = process.env.GUEST_TOKEN_SECRET;
  if (v && v.length >= 32) return v;
  if (process.env.NODE_ENV === "production")
    throw new DomainError("not_configured");
  return (globalSecret.dearlySecret ??= (async () => {
    const dir = path.join(process.cwd(), ".dearly-data");
    const file = path.join(dir, "guest-secret");
    await mkdir(dir, { recursive: true, mode: 0o700 });
    try {
      return await readFile(file, "utf8");
    } catch {
      const key = randomBytes(48).toString("base64url");
      try {
        await writeFile(file, key, { mode: 0o600, flag: "wx" });
        return key;
      } catch {
        return await readFile(file, "utf8");
      }
    }
  })());
}
const idPattern = /^[A-Za-z0-9_-]{43}$/;
function decodeGuest(key: string, signed?: string) {
  if (!signed) return null;
  const fields = signed.split(".");
  // Old cookies remain valid and their capability ID is their quota identity.
  if (fields.length === 2) {
    const [id, sig] = fields;
    if (idPattern.test(id) && equal(sig, hmac(key, "guest:" + id)))
      return { id, trialId: id };
  }
  if (fields.length === 3) {
    const [id, trialId, sig] = fields;
    if (
      idPattern.test(id) &&
      idPattern.test(trialId) &&
      equal(sig, hmac(key, "guest-v2:" + id + ":" + trialId))
    )
      return { id, trialId };
  }
  return null;
}
function issueGuest(key: string, id: string, trialId: string) {
  return id + "." + trialId + "." + hmac(key, "guest-v2:" + id + ":" + trialId);
}
async function recordNetwork(req: NextRequest, owner: string) {
  const header = process.env.TRUSTED_CLIENT_IP_HEADER;
  const ip = header ? req.headers.get(header)?.trim() : undefined;
  if (!ip || !isIP(ip)) return;
  try {
    await rpc("app_console_v37", {
      p_admin: null,
      p_payload: { section: "ip", owner, ip },
    });
  } catch {
    console.warn("Guest network update unavailable");
  }
}
export async function guest(req: NextRequest, create = false) {
  const key = await guestSecret();
  const identity = decodeGuest(key, req.cookies.get(cookie)?.value);
  if (identity) await recordNetwork(req, sha(identity.id));
  if (identity)
    return {
      owner: sha(identity.id),
      trialOwner: sha(identity.trialId),
      cookie: null,
    };
  if (!create) throw new DomainError("ownership_required");
  const id = randomBytes(32).toString("base64url");
  await recordNetwork(req, sha(id));
  return {
    owner: sha(id),
    trialOwner: sha(id),
    cookie: issueGuest(key, id, id),
  };
}
// Retire the old draft capability only after a successful claim. The same
// signed browser allowance survives sign out and any later guest activity.
export async function rotatedGuest(req: NextRequest) {
  const key = await guestSecret();
  const identity = decodeGuest(key, req.cookies.get(cookie)?.value);
  if (!identity) throw new DomainError("ownership_required");
  return issueGuest(
    key,
    randomBytes(32).toString("base64url"),
    identity.trialId,
  );
}
export function setGuest(res: NextResponse, value: string | null) {
  if (value)
    res.cookies.set(cookie, value, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: 60 * 60 * 24 * 365,
    });
  return res;
}
