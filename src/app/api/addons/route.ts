import { mediaPaused } from "@/shared/domain/offers";
import { z } from "zod";
import { api, reply } from "@/lib/http";
import { json, originGuard, rate } from "@/lib/security";
import { creator } from "@/composition/identity";
import { addons, addonsEnabled } from "@/composition/addons";
import { sanitizeAddonMetadata } from "@/modules/addons/public";
import { DomainError } from "@/shared/domain/errors";

const postSchema = z.discriminatedUnion("action", [
  z.strictObject({
    action: z.literal("attach"),
    letterId: z.uuid(),
    code: z.string().regex(/^[a-z0-9][a-z0-9-]{2,40}$/),
    metadata: z.record(z.string(), z.unknown()).optional(),
  }),
  z.strictObject({
    action: z.literal("update"),
    id: z.uuid(),
    code: z.string().regex(/^[a-z0-9][a-z0-9-]{2,40}$/),
    metadata: z.record(z.string(), z.unknown()),
  }),
  z.strictObject({
    action: z.literal("revoke"),
    id: z.uuid(),
  }),
]);

export const GET = api(async (req) => {
  if (!addonsEnabled()) throw new DomainError("not_found");
  const letterId = req.nextUrl.searchParams.get("letterId");
  const catalogue = await addons.catalogue();
  if (!letterId) return reply(catalogue);
  const user = await creator(req);
  if (!user.owner.startsWith("user:"))
    throw new DomainError("sign_in_required");
  await rate(req, "addons-read", 90, user.owner);
  const attached = await addons.listForLetter(
    user.owner,
    z.uuid().parse(letterId),
  );
  return reply({ catalogue: catalogue.items, attached: attached.items });
});

export const POST = api(async (req) => {
  originGuard(req);
  if (!addonsEnabled()) throw new DomainError("not_found");
  const user = await creator(req);
  if (!user.owner.startsWith("user:"))
    throw new DomainError("sign_in_required");
  await rate(req, "addons-write", 30, user.owner);
  const data = postSchema.parse(await json(req));

  if (data.action !== "revoke" && mediaPaused(data.code))
    return reply({ error: "coming_soon" }, 409);
  if (data.action === "attach") {
    const clean = sanitizeAddonMetadata(data.code, data.metadata);
    return reply(
      await addons.attachWithPoints(
        user.owner,
        data.letterId,
        data.code,
        clean,
      ),
      201,
    );
  }
  if (data.action === "update") {
    const clean = sanitizeAddonMetadata(data.code, data.metadata);
    return reply(await addons.updatePayload(user.owner, data.id, clean));
  }
  return reply(await addons.revoke(user.owner, data.id));
});
