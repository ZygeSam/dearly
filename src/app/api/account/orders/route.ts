import { api, reply } from "@/lib/http";
import { requireAccount } from "@/composition/identity";
import { rate } from "@/lib/security";
import { ordersFor } from "@/composition/commerce";
import { z } from "zod";
export const GET = api(async (req) => {
  const { userId } = await requireAccount(req);
  const user = { owner: "user:" + userId };
  await rate(req, "member-orders", 60, user.owner);
  const offset = z.coerce
    .number()
    .int()
    .min(0)
    .max(1000000)
    .parse(req.nextUrl.searchParams.get("offset") ?? 0);
  const rows = await ordersFor(user.owner, offset);
  return reply({ items: rows.slice(0, 20), more: rows.length > 20 });
});
