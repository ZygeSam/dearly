import { catalogue } from "@/composition/catalogue";
import { walletEnabled } from "@/shared/infrastructure/letter-plans";
import { z } from "zod";
import { api, reply } from "@/lib/http";
import { json, originGuard, rate } from "@/lib/security";
import { requireAccount } from "@/composition/identity";
import { checkRisk, setDevice } from "@/composition/safety";
import {
  clearReferralCookie,
  generateReferralCode,
  readReferralCookie,
  referrals,
  referralsEnabled,
} from "@/composition/referrals";
import { DomainError } from "@/shared/domain/errors";
import { referralCodePattern } from "@/modules/referrals/public";

const codeSchema = z.string().trim().toLowerCase().regex(referralCodePattern);

const postSchema = z.discriminatedUnion("action", [
  z.strictObject({
    action: z.literal("exchange"),
    price: z.uuid(),
    currency: z.string().regex(/^[A-Z]{3}$/),
    key: z.uuid(),
  }),
  z.strictObject({
    action: z.literal("enroll"),
    accepted: z.literal(true),
    code: codeSchema.optional(),
    recruiterCode: codeSchema.optional(),
  }),
  z.strictObject({
    action: z.literal("attribute"),
    code: codeSchema.optional(),
  }),
  z.strictObject({
    action: z.literal("request_payout"),
    currency: z.string().regex(/^[A-Z]{3}$/),
    amountMinor: z.number().int().positive().max(10000000000),
  }),
]);

export const GET = api(async (req) => {
  if (!referralsEnabled()) throw new DomainError("not_found");
  const identity = await requireAccount(req);
  await rate(req, "referrals-read", 90, "user:" + identity.userId);
  const summary = await referrals.summary(identity.userId);
  const pendingCode = await readReferralCookie(req);
  return reply({
    ...summary,
    packs:
      summary.enrolled && walletEnabled()
        ? (await catalogue.list()).filter((i) => (i.credits ?? 0) > 0)
        : [],
    ...(pendingCode ? { pendingCode } : {}),
  });
});

export const POST = api(async (req) => {
  originGuard(req);
  if (!referralsEnabled()) throw new DomainError("not_found");
  const identity = await requireAccount(req);
  const owner = "user:" + identity.userId;
  await rate(req, "referrals-write", 25, owner);
  const data = postSchema.parse(await json(req));

  if (data.action === "enroll") {
    const code = data.code ?? generateReferralCode();
    const recruiterCode =
      data.recruiterCode ?? (await readReferralCookie(req)) ?? undefined;
    const result = await referrals.enroll(identity.userId, code, recruiterCode);
    return reply(result, result.existing ? 200 : 201);
  }

  if (data.action === "attribute") {
    const cookieCode = await readReferralCookie(req);
    const code = data.code ?? cookieCode;
    if (!code) throw new DomainError("invalid_input");
    const channel = data.code ? "code" : "link";
    const target = await referrals.lookupCode(code);
    const risk = await checkRisk(req, "referral_attribute", owner, {
      targetKey: "user:" + target.userId,
      failClosed: true,
    });
    const result = await referrals.attribute(identity.userId, code, channel);
    const res = reply(result);
    return setDevice(
      cookieCode === code ? clearReferralCookie(res) : res,
      risk.deviceCookie,
    );
  }

  const risk = await checkRisk(req, "reward_claim", owner);
  if (data.action === "exchange") {
    if (!walletEnabled() || catalogue.market()?.currency !== data.currency)
      throw new DomainError("not_found");
    return setDevice(
      reply(
        await referrals.exchange(identity.userId, {
          ...data,
          market: catalogue.market()?.market,
        }),
      ),
      risk.deviceCookie,
    );
  }
  const payout = await referrals.requestPayout(
    identity.userId,
    data.currency,
    data.amountMinor,
  );
  return setDevice(reply(payout, 201), risk.deviceCookie);
});
