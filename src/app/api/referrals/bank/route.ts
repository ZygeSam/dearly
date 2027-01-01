import { api, reply } from "@/lib/http";
import { originGuard, json, rate } from "@/lib/security";
import { requireAccount } from "@/composition/identity";
import {
  accountMode,
  bankMode,
  banks,
  resolveBank,
} from "@/composition/banking";
import { money } from "@/composition/money";
import { referralsEnabled } from "@/composition/referrals";
import { checkRisk, setDevice } from "@/composition/safety";
import { DomainError } from "@/shared/domain/errors";
import { z } from "zod";
export const GET = api(async (req) => {
  if (!referralsEnabled()) throw new DomainError("not_found");
  const { userId } = await requireAccount(req);
  await rate(req, "bank-read", 30, "user:" + userId);
  const account = await money("account", { userId });
  return reply({
    account,
    mode: accountMode(),
    payouts: !!bankMode(),
    banks:
      req.nextUrl.searchParams.get("list") === "1" && accountMode()
        ? await banks()
        : [],
  });
});
export const POST = api(async (req) => {
  originGuard(req);
  if (!referralsEnabled()) throw new DomainError("not_found");
  const { userId } = await requireAccount(req);
  const owner = "user:" + userId;
  await rate(req, "bank-edit", 10, owner);
  const data = z
    .union([
      z.strictObject({ remove: z.literal(true) }),
      z.strictObject({
        bank: z.string().regex(/^\d{2,10}$/),
        account: z.string().regex(/^\d{10}$/),
        holder: z.string().min(1).max(180).optional(),
      }),
    ])
    .parse(await json(req));
  const risk = await checkRisk(req, "reward_claim", owner, {
    failClosed: true,
  });
  await money("account", { userId });
  const result =
    "remove" in data
      ? await money("remove", { userId })
      : await resolveBank(userId, data.bank, data.account, data.holder);
  return setDevice(reply(result), risk.deviceCookie);
});
