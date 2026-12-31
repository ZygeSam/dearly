import { accountEmail, mailbox } from "@/lib/form-input";
import { api, reply } from "@/lib/http";
import { originGuard, json, rate, hmac, appOrigin } from "@/lib/security";
import { accounts, guestSecret, setLinkRequest } from "@/composition/identity";
import { DomainError } from "@/shared/domain/errors";
import { z } from "zod";
const schema = z
  .object({
    email: accountEmail,
  })
  .strict();
export const POST = api(async (req) => {
  originGuard(req);
  if (process.env.LEGACY_PASSWORDLESS_ENABLED !== "true")
    throw new DomainError("accounts_not_configured");
  const { email } = schema.parse(await json(req));
  await rate(
    req,
    "auth-code",
    12,
    hmac(await guestSecret(), "auth-email:" + mailbox(email)),
  );
  await accounts.sendCode(email, appOrigin(req) + "/account/confirm");
  return setLinkRequest(reply({ ok: true }), email);
});
