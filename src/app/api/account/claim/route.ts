import { api, reply } from "@/lib/http";
import { originGuard, rate } from "@/lib/security";
import {
  accounts,
  requireAccount,
  optionalGuest,
  rotateClaimedGuest,
} from "@/composition/identity";
import { checkRisk, setDevice } from "@/composition/safety";
export const POST = api(async (req) => {
  originGuard(req);
  const identity = await requireAccount(req);
  await rate(req, "account-claim", 10, "user:" + identity.userId);
  const risk = await checkRisk(req, "account_claim", "user:" + identity.userId);
  const g = await optionalGuest(req);
  if (!g) return setDevice(reply({ claimed: 0, alreadyClaimed: false }), risk.deviceCookie);
  const result = await accounts.claim(g.owner, identity.userId);
  return setDevice(await rotateClaimedGuest(req, reply(result)), risk.deviceCookie);
});
