import { api, reply } from "@/lib/http";
import { requireAccount, memberDisplayName } from "@/composition/identity";
import { rate, originGuard, json } from "@/lib/security";
import { z } from "zod";
export const GET = api(async (req) => {
  const { userId } = await requireAccount(req);
  await rate(req, "profile-read", 90, "user:" + userId);
  return reply({ name: await memberDisplayName(userId) });
});
export const POST = api(async (req) => {
  originGuard(req);
  const { userId } = await requireAccount(req);
  await rate(req, "profile-save", 15, "user:" + userId);
  const { name } = z
    .strictObject({
      name: z
        .string()
        .trim()
        .max(60)
        .refine((s) => !/[\p{Cc}\p{Cf}]/u.test(s)),
    })
    .parse(await json(req));
  return reply({ name: await memberDisplayName(userId, name) });
});
