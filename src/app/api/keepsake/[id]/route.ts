import { NextRequest } from "next/server";
import { z } from "zod";
import { handle } from "@/lib/http";
import { rate } from "@/lib/security";
import { requireAccount } from "@/composition/identity";
import { letters } from "@/composition/letters";
import { addons, addonsEnabled } from "@/composition/addons";
import { renderKeepsakeHtml } from "@/modules/media/public";
import { DomainError } from "@/shared/domain/errors";

export const GET = (
  req: NextRequest,
  ctx: { params: Promise<{ id: string }> },
) =>
  handle(async () => {
    const account = await requireAccount(req);
    const owner = "user:" + account.userId;
    await rate(req, "keepsake-export", 30, owner);
    const letterId = z.uuid().parse((await ctx.params).id);
    const letter = await letters.read(owner, letterId);

    if (letter.template_key === "wax-seal" && addonsEnabled()) {
      const { items } = await addons.listForLetter(owner, letterId);
      if (!items.some((a) => a.code === "keepsake-export")) {
        throw new DomainError("premium_required");
      }
    }

    const html = renderKeepsakeHtml(letter);
    return new Response(html, {
      status: 200,
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "Content-Security-Policy":
          "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'",
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "private, no-store",
        "X-Robots-Tag": "noindex, nofollow",
      },
    }) as unknown as import("next/server").NextResponse;
  });
