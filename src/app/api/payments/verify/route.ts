import { verifySample } from "@/composition/sample-checkout";
import { paymentReference } from "@/modules/commerce/public";
import { creator, requireAccount } from "@/composition/identity";
import { api, reply } from "@/lib/http";
import { rate } from "@/lib/security";
import { commerce, memberOrderReference } from "@/composition/commerce";
import { z } from "zod";
export const GET = api(async (req) => {
  const order = req.nextUrl.searchParams.get("order");
  if (order !== null) {
    const { userId } = await requireAccount(req);
    const owner = "user:" + userId;
    await rate(req, "payment-verify", 80, owner);
    const reference = await memberOrderReference(userId, z.uuid().parse(order));
    return reply(await commerce.verifyPurchase(reference, owner));
  }
  const g = await creator(req);
  await rate(req, "payment-verify", 80, g.owner);
  const ref = z
    .string()
    .regex(paymentReference)
    .parse(req.nextUrl.searchParams.get("reference"));
  if (ref.startsWith("dearly-demo-"))
    return reply(await verifySample(g.owner, ref));
  return reply(await commerce.verifyPurchase(ref, g.owner));
});
