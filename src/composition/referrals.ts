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

export async function readReferralCookie(
  req: NextRequest,
): Promise<string | null> {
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

const signupCookie = "dearly_signup_ref";
export async function startReferral(req: NextRequest, manual?: string) {
  const started = Date.now();
  if (!referralsEnabled()) return (res: NextResponse) => res;
  const code =
    manual?.trim().toLowerCase() || (await readReferralCookie(req)) || "";
  if (code && manual) await referrals.lookupCode(code);
  const body = [started, code, manual ? "code" : "link"].join(".");
  const signed = body + "." + hmac(await guestSecret(), "signup:" + body);
  return (res: NextResponse) => {
    res.cookies.set(signupCookie, signed, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: 3600,
    });
    return res;
  };
}
export async function completeReferral(req: NextRequest, userId: string) {
  if (!referralsEnabled()) return false;
  const raw = req.cookies.get(signupCookie)?.value || "";
  const [time, code, channel, sig] = raw.split(".");
  if (
    !sig ||
    !equal(
      sig,
      hmac(await guestSecret(), "signup:" + [time, code, channel].join(".")),
    )
  )
    return false;
  const registrationStart = Number(time);
  if (!(await referrals.registered(userId, registrationStart)).fresh)
    return false;
  if (code && isValidReferralCode(code)) {
    const target = await referrals.lookupCode(code);
    const { checkRisk } = await import("@/composition/safety");
    await checkRisk(req, "referral_attribute", "user:" + userId, {
      targetKey: "user:" + target.userId,
      failClosed: true,
    });
    await referrals.attribute(
      registrationStart,
      userId,
      code,
      channel === "code" ? "code" : "link",
    );
  }
  return true;
}
export function finishReferral(res: NextResponse) {
  res.cookies.delete(signupCookie);
  return clearReferralCookie(res);
}
