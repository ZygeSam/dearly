import { api, reply } from "@/lib/http";
import { creator, accountCookie, optionalGuest } from "@/composition/identity";
import { letters, accessFor } from "@/composition/letters";
import { rate } from "@/lib/security";
import { DomainError } from "@/shared/domain/errors";

export const dynamic = "force-dynamic";

export const GET = api(async (req) => {
  // Merely checking allowance must not create or overwrite a guest cookie.
  const expected = req.headers.get("x-dearly-draft-context");
  if (!accountCookie(req) && expected && expected !== "guest")
    throw new DomainError("identity_changed");
  const identity = accountCookie(req)
    ? await creator(req)
    : await optionalGuest(req);
  await rate(req, "trial-status", 120, identity?.owner);
  const usage = await letters.trials(
    identity?.owner ?? null,
    identity?.trialOwner ?? null,
  );
  const access = identity?.owner.startsWith("user:")
    ? await accessFor(identity.owner)
    : undefined;
  if (access && !access.purchased) {
    delete usage.credits;
    delete usage.purchasedPoints;
  }
  return reply({ ...usage, access, letterCost: 10 });
});
