import "server-only";
import { randomBytes } from "node:crypto";
import type { NextRequest, NextResponse } from "next/server";
import { equal, hmac } from "@/shared/infrastructure/crypto";
import { guestSecret } from "@/modules/identity/infrastructure/guest-session";
import {
  isValidReferralCode,
  normalizeReferralCode,
} from "@/modules/referrals/public";
import { referralRepository } from "@/modules/referrals/infrastructure/repository";

const refCookie = "dearly_ref";

export function referralsEnabled() {
  return process.env.REFERRALS_ENABLED === "true";
}

export function generateReferralCode(): string {
  return "drl-" + randomBytes(4).toString("hex");
}

export async function setReferralCookie(res: NextResponse, code: string) {
  const normalized = normalizeReferralCode(code);
  if (!isValidReferralCode(normalized)) return res;
  const key = await guestSecret();
  const signed = normalized + "." + hmac(key, "ref:" + normalized);
  res.cookies.set(refCookie, signed, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 30,
  });
  return res;
}

export async function readReferralCookie(req: NextRequest): Promise<string | null> {
  const raw = req.cookies.get(refCookie)?.value;
  if (!raw) return null;
  const dot = raw.lastIndexOf(".");
  if (dot <= 0) return null;
  const code = raw.slice(0, dot);
  const sig = raw.slice(dot + 1);
  if (!isValidReferralCode(code)) return null;
  const key = await guestSecret();
  return equal(sig, hmac(key, "ref:" + code)) ? code : null;
}

export function clearReferralCookie(res: NextResponse) {
  res.cookies.set(refCookie, "", {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
  return res;
}

export const referrals = referralRepository;
