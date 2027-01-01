import { api, reply } from "@/lib/http";
import { body } from "@/lib/security";
import { commerce, hostedEvent } from "@/composition/commerce";
import { DomainError } from "@/shared/domain/errors";
export const POST = api(async (req) => {
  const raw = await body(req, 256000);
  try {
    const reference = await hostedEvent("stripe", raw, req.headers);
    if (reference) await commerce.verifyPurchase(reference, null);
    return reply({ ok: true });
  } catch (e) {
    if (e instanceof DomainError && e.code === "invalid_signature")
      return reply({ error: e.code }, 401);
    throw e;
  }
});
