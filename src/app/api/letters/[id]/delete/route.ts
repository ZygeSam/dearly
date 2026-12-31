import { creator } from "@/composition/identity";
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
    const g = await creator(req);
    await rate(req, "delete", 60, g.owner);
    await letters.delete(g.owner, uuidSchema.parse((await ctx.params).id));
    return reply({ ok: true });
  });
