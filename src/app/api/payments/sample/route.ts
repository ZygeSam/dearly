import { api, reply } from "@/lib/http";
import { creator, setGuest } from "@/composition/identity";
import { originGuard, rate, json } from "@/lib/security";
import {
  startSample,
  sampleCheckoutEnabled,
} from "@/composition/sample-checkout";
import { z } from "zod";
import { DomainError } from "@/shared/domain/errors";
export const POST = api(async (req) => {
  originGuard(req);
  if (!sampleCheckoutEnabled())
    throw new DomainError("payments_not_configured");
  await rate(req, "sample-payment", 12);
  const input = z
    .object({ plan: z.string().max(32), email: z.string().trim().pipe(z.email().max(254)) })
    .strict()
    .parse(await json(req));
  const identity = await creator(req, true);
  const result = await startSample(identity.owner, input.plan, input.email);
  return setGuest(reply(result), identity.cookie);
});
