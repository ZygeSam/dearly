import { accountEmail, mailbox } from "@/lib/form-input";
import { api, reply } from "@/lib/http";
import { originGuard, json, rate, hmac } from "@/lib/security";
import {
  accounts,
  accountCookie,
  setAccount,
  guestSecret,
} from "@/composition/identity";
import { DomainError } from "@/shared/domain/errors";
import { z } from "zod";
const schema = z
  .object({
    email: accountEmail,
    code: z.string().regex(/^\d{6,10}$/),
  })
  .strict();
export const POST = api(async (req) => {
  originGuard(req);
  const { email, code } = schema.parse(await json(req));
  if (process.env.LEGACY_PASSWORDLESS_ENABLED !== "true")
    throw new DomainError("accounts_not_configured");
  await rate(
    req,
    "auth-verify",
    20,
    hmac(await guestSecret(), "auth-email:" + mailbox(email)),
  );
  const result = await accounts.verifyCode(email, code, accountCookie(req));
  return setAccount(reply({ ok: true }), result.token);
});
