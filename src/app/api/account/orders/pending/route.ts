import { api, reply } from "@/lib/http";
import { requireAccount } from "@/composition/identity";
import { rate, json, originGuard } from "@/lib/security";
import { manageCheckout, pendingOrders } from "@/composition/commerce";
import { z } from "zod";
export const GET = api(async (req) => {
  const owner = "user:" + (await requireAccount(req)).userId;
  await rate(req, "member-orders", 60, owner);
  return reply(await pendingOrders(owner));
});
export const POST = api(async (req) => {
  originGuard(req);
  const owner = "user:" + (await requireAccount(req)).userId;
  await rate(req, "order-actions", 30, owner);
  const data = z
    .discriminatedUnion("action", [
      z.strictObject({ action: z.literal("resume"), id: z.uuid() }),
      z.strictObject({
        action: z.literal("cancel"),
        id: z.uuid(),
        unpaid: z.literal(true),
      }),
    ])
    .parse(await json(req));
  return reply(await manageCheckout(owner, data.id, data.action));
});
