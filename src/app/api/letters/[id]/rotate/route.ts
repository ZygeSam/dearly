import { requireAccount } from "@/composition/identity";
import { NextRequest } from "next/server";
import { handle, reply } from "@/lib/http";
import { originGuard, rate, appOrigin } from "@/lib/security";
import { uuidSchema } from "@/lib/contracts";
import {letters,accessFor} from "@/composition/letters";
export const POST = (
  req: NextRequest,
  ctx: { params: Promise<{ id: string }> },
) =>
  handle(async () => {
    originGuard(req);
    const account = await requireAccount(req);
    const owner = "user:" + account.userId;
    await rate(req, "rotate", 12, owner);
    if(!(await accessFor(owner)).plan)return reply({error:"not_found"},404);const result = await letters.publish(
      owner,
      uuidSchema.parse((await ctx.params).id),
      true,
    );
    return reply({
      url: appOrigin(req) + "/open/" + result.token,
      expiresAt: result.expiresAt,
    });
  });
