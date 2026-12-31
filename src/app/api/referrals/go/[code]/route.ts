import { NextRequest, NextResponse } from "next/server";
import { appOrigin, rate } from "@/lib/security";
import {
  referrals,
  referralsEnabled,
  setReferralCookie,
} from "@/composition/referrals";
import { checkRisk, setDevice } from "@/composition/safety";
import { isValidReferralCode, normalizeReferralCode } from "@/modules/referrals/public";

export async function GET(
  req: NextRequest,
  ctx: { params: Promise<{ code: string }> },
) {
  const destination = new URL("/", appOrigin(req));
  if (!referralsEnabled()) {
    return NextResponse.redirect(destination, 302);
  }
  await rate(req, "referral-click", 120);
  const raw = (await ctx.params).code;
  const code = normalizeReferralCode(raw);
  if (!isValidReferralCode(code)) {
    return NextResponse.redirect(destination, 302);
  }
  try {
    const target = await referrals.lookupCode(code);
    const risk = await checkRisk(req, "referral_click", "ref:" + code, {
      targetKey: "user:" + target.userId,
    });
    const res = NextResponse.redirect(destination, 302);
    res.headers.set("Cache-Control", "private, no-store");
    res.headers.set("X-Robots-Tag", "noindex, nofollow");
    return setDevice(await setReferralCookie(res, target.code), risk.deviceCookie);
  } catch {
    return NextResponse.redirect(destination, 302);
  }
}
