import { api, reply } from "@/lib/http";
import { requireAccount } from "@/composition/identity";
import { mailOpenTracker } from "@/composition/mail-images";
import { originGuard, rate, json } from "@/lib/security";
import { DomainError } from "@/shared/domain/errors";
import { z } from "zod";
export const GET = api(async (req) => {
  const { userId: member } = await requireAccount(req);
  if (!mailOpenTracker.enabled) return reply({ available: false });
  await rate(req, "mail-images", 60, "user:" + member);
  return reply(await mailOpenTracker.status(member));
});
export const POST = api(async (req) => {
  originGuard(req);
  const { userId: member } = await requireAccount(req);
  if (!mailOpenTracker.enabled) throw new DomainError("not_found");
  await rate(req, "mail-images-change", 15, "user:" + member);
  const { enabled } = z
    .strictObject({ enabled: z.boolean() })
    .parse(await json(req));
  return reply(await mailOpenTracker.setConsent(member, enabled));
});
