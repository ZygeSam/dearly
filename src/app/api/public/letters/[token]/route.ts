import type { NextRequest } from "next/server";
import { handle, reply } from "@/lib/http";
import { resolvePublicLetter } from "@/lib/public-letter";
export const GET = (
  req: NextRequest,
  ctx: { params: Promise<{ token: string }> },
) =>
  handle(async () =>
    reply({ letter: await resolvePublicLetter(req, (await ctx.params).token) }),
  );
