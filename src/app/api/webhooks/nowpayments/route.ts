import { api, reply } from "@/lib/http";
import { body } from "@/lib/security";
import { commerce, cryptoEvent, refreshCrypto } from "@/composition/commerce";
import { DomainError } from "@/shared/domain/errors";
export const POST = api(async (req) => {
  try {
    const event = cryptoEvent(
      await body(req, 256000),
      req.headers.get("x-nowpayments-sig") || "",
    );
    if (event) {
      const record = await refreshCrypto(event.reference, event.payment);
      if (["finished", "overpaid", "refunded"].includes(record.state))
        await commerce.verifyPurchase(event.reference, null);
    }
    return reply({ ok: true });
  } catch (e) {
    if (e instanceof DomainError && e.code === "invalid_signature")
      return reply({ error: e.code }, 401);
    throw e;
  }
});
