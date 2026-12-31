import { creator } from "@/composition/identity";
import { NextRequest } from "next/server";
import { handle, reply } from "@/lib/http";
import { json, originGuard, rate } from "@/lib/security";
import { uuidSchema, letterSchema } from "@/lib/contracts";
import { letters, accessFor } from "@/composition/letters";
type Context = { params: Promise<{ id: string }> };
export const GET = (req: NextRequest, ctx: Context) =>
  handle(async () => {
    const g = await creator(req);
    await rate(req, "draft-read", 160, g.owner);
    const id = uuidSchema.parse((await ctx.params).id);
    const letter = await letters.read(g.owner, id);
    if (
      letter.status !== "draft" &&
      !g.owner.startsWith("user:") &&
      (!letter.published_at ||
        Date.parse(letter.published_at) + 7 * 86400000 <= Date.now())
    )
      return reply({ error: "not_found" }, 404);
    const canRotate =
      letter.status === "published" &&
      g.owner.startsWith("user:") &&
      (await accessFor(g.owner)
        .then((a) => Boolean(a.plan))
        .catch(() => false));
    return reply({ letter, canRotate });
  });
export const PATCH = (req: NextRequest, ctx: Context) =>
  handle(async () => {
    originGuard(req);
    const g = await creator(req);
    await rate(req, "draft-update", 120, g.owner);
    const id = uuidSchema.parse((await ctx.params).id);
    return reply({
      letter: await letters.update(
        g.owner,
        id,
        letterSchema.parse(await json(req)),
      ),
    });
  });
