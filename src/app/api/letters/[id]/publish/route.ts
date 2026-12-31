import { letterPlansEnabled } from "@/shared/infrastructure/letter-plans";
import { DomainError } from "@/shared/domain/errors";
import { creator } from "@/composition/identity";
import { checkRisk, setDevice } from "@/composition/safety";
import { recordMemberXp } from "@/composition/gamification";
import { NextRequest } from "next/server";
import { handle, reply } from "@/lib/http";
import { originGuard, rate, appOrigin } from "@/lib/security";
import { uuidSchema } from "@/lib/contracts";
import { letters } from "@/composition/letters";
export const POST = (
  req: NextRequest,
  ctx: { params: Promise<{ id: string }> },
) =>
  handle(async () => {
    originGuard(req);
    const g = await creator(req);
    await rate(req, "publish", 60, g.owner);
    const paidOnly = req.nextUrl.searchParams.get("funding") === "purchased";
    if (paidOnly && (!g.owner.startsWith("user:") || !letterPlansEnabled()))
      throw new DomainError("invalid_action");
    const risk = await checkRisk(req, "letter_publish", g.owner);
    let result: { token: string; expiresAt: string | null };
    const letterId = uuidSchema.parse((await ctx.params).id);
    try {
      result = await letters.publish(
        g.owner,
        letterId,
        false,
        g.trialOwner,
        paidOnly,
        req.nextUrl.searchParams.get("acceptCredits") === "10",
      );
    } catch (err) {
      if (err instanceof DomainError && err.code === "trial_limit_reached") {
        await checkRisk(req, "trial_exhausted", g.trialOwner ?? g.owner);
      }
      throw err;
    }
    await recordMemberXp(g.owner, "publish_letter", `publish:${letterId}`);
    return setDevice(
      reply({
        url: appOrigin(req) + "/open/" + result.token,
        expiresAt: result.expiresAt,
      }),
      risk.deviceCookie,
    );
  });
