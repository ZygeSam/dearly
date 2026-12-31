import { z } from "zod";
import { api, reply } from "@/lib/http";
import { json, originGuard, rate } from "@/lib/security";
import { creator } from "@/composition/identity";
import { reveals } from "@/composition/reveals";
import { sanitizeRevealConfig } from "@/modules/reveals/public";

const postSchema = z.strictObject({
  letterId: z.uuid(),
  revealKey: z.string().regex(/^[a-z0-9][a-z0-9-]{2,48}$/),
  revealConfig: z.record(z.string(), z.unknown()).optional(),
});

export const GET = api(async (req) => {
  await rate(req, "reveals-catalogue", 120);
  const direction = req.nextUrl.searchParams.get("direction");
  const tier = req.nextUrl.searchParams.get("tier");
  const { items } = await reveals.catalogue();
  return reply({
    items: items.filter(
      (item) =>
        (!direction || item.direction === direction) &&
        (!tier || item.tier === tier),
    ),
  });
});

export const POST = api(async (req) => {
  originGuard(req);
  const g = await creator(req);
  await rate(req, "reveals-set", 40, g.owner);
  const data = postSchema.parse(await json(req));
  const clean = sanitizeRevealConfig(data.revealConfig);
  return reply(
    await reveals.setLetterReveal(g.owner, data.letterId, data.revealKey, clean),
  );
});
