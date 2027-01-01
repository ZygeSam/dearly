import { api, reply } from "@/lib/http";
import { json, originGuard, rate } from "@/lib/security";
import { checkRisk, setDevice } from "@/composition/safety";
import {
  referrals,
  referralsEnabled,
  setReferralCookie,
} from "@/composition/referrals";
import { referralCodePattern } from "@/modules/referrals/public";
import { z } from "zod";
export const POST = api(async (req) => {
  originGuard(req);
  if (!referralsEnabled()) return reply({ ok: false });
  await rate(req, "referral-click", 120);
  const { code } = z
    .strictObject({ code: z.string().regex(referralCodePattern) })
    .parse(await json(req));
  const target = await referrals.lookupCode(code);
  const risk = await checkRisk(req, "referral_click", "ref:" + code, {
    targetKey: "user:" + target.userId,
  });
  return setDevice(
    await setReferralCookie(reply({ ok: true }), code),
    risk.deviceCookie,
  );
});
