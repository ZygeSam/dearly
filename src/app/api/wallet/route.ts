import { accessFor } from "@/composition/letters";
import { api, reply } from "@/lib/http";
import { creator } from "@/composition/identity";
import { extendLetter, walletFor } from "@/composition/commerce";
import {
  extensionDays,
  internalCreditsEnabled,
} from "@/shared/infrastructure/letter-plans";
import { z } from "zod";
import { json, originGuard, rate } from "@/lib/security";
import { DomainError } from "@/shared/domain/errors";
export const GET = api(async (req) => {
  if (!internalCreditsEnabled()) throw new DomainError("not_found");
  const user = await creator(req);
  if (!user.owner.startsWith("user:"))
    throw new DomainError("sign_in_required");
  await rate(req, "wallet", 90, user.owner);
  const wallet = (await walletFor(user.owner)) as { points: number };
  if (!wallet.points && !(await accessFor(user.owner)).purchased)
    throw new DomainError("not_found");
  return reply(wallet);
});

export const POST = api(async (req) => {
  originGuard(req);
  const duration = extensionDays();
  if (!duration) throw new DomainError("not_found");
  const user = await creator(req);
  if (!user.owner.startsWith("user:"))
    throw new DomainError("sign_in_required");
  await rate(req, "extend", 20, user.owner);
  const data = z
    .strictObject({ id: z.uuid(), days: z.number().int() })
    .parse(await json(req));
  if (data.days !== duration) throw new DomainError("price_changed_conflict");
  return reply(await extendLetter(user.owner, data.id, duration));
});
