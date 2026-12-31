import { z } from "zod";
import { api, reply } from "@/lib/http";
import { json, originGuard, rate } from "@/lib/security";
import { requireAccount } from "@/composition/identity";
import { gamification, gamificationEnabled } from "@/composition/gamification";
import { DomainError } from "@/shared/domain/errors";

const postSchema = z.discriminatedUnion("action", [
  z.strictObject({
    action: z.literal("set_timezone"),
    timezone: z.string().trim().min(2).max(64),
  }),
  z.strictObject({
    action: z.literal("claim_challenge"),
    code: z.string().regex(/^[a-z0-9_]{3,60}$/),
  }),
]);

export const GET = api(async (req) => {
  if (!gamificationEnabled()) throw new DomainError("not_found");
  const identity = await requireAccount(req);
  await rate(req, "progression-read", 90, "user:" + identity.userId);
  return reply(await gamification.summary(identity.userId));
});

export const POST = api(async (req) => {
  originGuard(req);
  if (!gamificationEnabled()) throw new DomainError("not_found");
  const identity = await requireAccount(req);
  await rate(req, "progression-write", 20, "user:" + identity.userId);
  const data = postSchema.parse(await json(req));
  if (data.action === "set_timezone") {
    return reply(await gamification.setTimezone(identity.userId, data.timezone));
  }
  return reply(await gamification.claimChallenge(identity.userId, data.code));
});
