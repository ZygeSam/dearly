import { usedExtensions } from "@/composition/commerce";
import { extensionDays } from "@/shared/infrastructure/letter-plans";
import { creator, setGuest, requireAccount } from "@/composition/identity";
import { checkRisk, setDevice } from "@/composition/safety";
import { api, reply } from "@/lib/http";
import { json, originGuard, rate } from "@/lib/security";
import { letterSchema } from "@/lib/contracts";
import { letters } from "@/composition/letters";
import { z } from "zod";
export const POST = api(async (req) => {
  originGuard(req);
  const g = await creator(req, true);
  await rate(req, "create", 60, g.owner);
  const risk = g.cookie
    ? await checkRisk(req, "guest_create", g.owner)
    : { deviceCookie: null };
  const data = letterSchema.parse(await json(req));
  const letter = await letters.create(g.owner, data);
  return setDevice(
    setGuest(reply({ letter }, 201), g.cookie),
    risk.deviceCookie,
  );
});

export const GET = api(async (req) => {
  const account = await requireAccount(req);
  const owner = "user:" + account.userId;
  await rate(req, "dashboard", 120, owner);

  const cursor = z
    .uuid()
    .optional()
    .parse(req.nextUrl.searchParams.get("cursor") ?? undefined);
  const page = await letters.list(owner, cursor);
  if (!extensionDays()) return reply(page);
  const eligible = page.items
    .filter(
      (l) =>
        l.status === "published" &&
        l.expires_at &&
        l.template_key === "wax-seal",
    )
    .map((l) => l.id);
  if (!eligible.length) return reply(page);
  // A secondary lookup failure must not prevent access to the archive.
  const used = await usedExtensions(eligible).catch(() => null);
  return reply({
    ...page,
    items: page.items.map((l) =>
      eligible.includes(l.id)
        ? {
            ...l,
            extension: used
              ? used.has(l.id)
                ? "used"
                : "available"
              : "unknown",
          }
        : l,
    ),
  });
});
