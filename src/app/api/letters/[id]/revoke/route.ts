import { requireAccount } from "@/composition/identity";
import { NextRequest } from "next/server";
import { handle, reply } from "@/lib/http";
import { originGuard, rate } from "@/lib/security";
import { uuidSchema } from "@/lib/contracts";
import { letters } from "@/composition/letters";
export const POST = (
  req: NextRequest,
  ctx: { params: Promise<{ id: string }> },
) =>
  handle(async () => {
    originGuard(req);
    const account = await requireAccount(req);
    const owner = "user:" + account.userId;
    await rate(req, "revoke", 30, owner);
    await letters.revoke(owner, uuidSchema.parse((await ctx.params).id));
    return reply({ ok: true });
  });
