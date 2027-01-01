import { requireAccount } from "@/composition/identity";
import { NextRequest } from "next/server";
import { handle, reply } from "@/lib/http";
import { originGuard, rate, appOrigin } from "@/lib/security";
import { uuidSchema } from "@/lib/contracts";
import { resendLetter } from "@/composition/letters";
export const POST = (
  req: NextRequest,
  ctx: { params: Promise<{ id: string }> },
) =>
  handle(async () => {
    originGuard(req);
    const account = await requireAccount(req);
    const owner = "user:" + account.userId;
    await rate(req, "rotate", 12, owner);
    const mode = req.nextUrl.searchParams.get("mode");
    const result = await resendLetter(
      owner,
      uuidSchema.parse((await ctx.params).id),
      mode === "permanent" ? "permanent" : "rotate",
    );
    if (!result.eligible) return reply({ error: "trial_limit_reached" }, 402);
    return reply({
      url: result.token ? appOrigin(req) + "/open/" + result.token : undefined,
      expiresAt: result.expiresAt,
    });
  });
