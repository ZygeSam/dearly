import { recordSignupTrials } from "@/composition/identity";
import {
  startReferral,
  completeReferral,
  finishReferral,
} from "@/composition/referrals";
import { guard, protectedLogin } from "@/composition/login-security";
import { accountEmail, mailbox, taggedGmail } from "@/lib/form-input";
import { api, reply } from "@/lib/http";
import { originGuard, json, rate, hmac } from "@/lib/security";
import {
  accounts,
  accountCookie,
  setAccount,
  clearAccount,
  guestSecret,
} from "@/composition/identity";
import { checkRisk, setDevice } from "@/composition/safety";
import { DomainError } from "@/shared/domain/errors";
import { z } from "zod";

const email = accountEmail;
const password = z
  .string()
  .min(12)
  .max(128)
  .refine((v) => v.trim().length > 0);
const code = z.string().regex(/^\d{6,10}$/);
const schema = z.discriminatedUnion("action", [
  z
    .object({
      action: z.literal("register"),
      email,
      password,
      referralId: z
        .string()
        .trim()
        .toLowerCase()
        .regex(/^[a-z0-9][a-z0-9-]{4,23}$/)
        .optional(),
    })
    .strict(),
  z.object({ action: z.literal("resend"), email }).strict(),
  z.object({ action: z.literal("verify"), email, code }).strict(),
  z
    .object({
      action: z.literal("login"),
      email,
      password: z.string().min(1).max(128),
    })
    .strict(),
  z.object({ action: z.literal("request-reset"), email }).strict(),
  z.object({ action: z.literal("reset"), email, code, password }).strict(),
]);
export const POST = api(async (req) => {
  originGuard(req);
  const input = schema.parse(await json(req));
  if (!accounts.enabled()) throw new DomainError("accounts_not_configured");
  if (input.action === "register" && taggedGmail(input.email))
    throw new DomainError("gmail_alias");
  const owner = hmac(await guestSecret(), "auth-email:" + mailbox(input.email));
  // Share the email send bucket with the legacy code/link flows.
  const scope =
    input.action === "login"
      ? "auth-password-login"
      : input.action === "reset" || input.action === "verify"
        ? "auth-verify"
        : "auth-code";
  await rate(
    req,
    scope,
    input.action === "login"
      ? 40
      : input.action === "reset" || input.action === "verify"
        ? 20
        : 12,
    input.action === "login" ? undefined : owner,
  );
  const risk =
    input.action === "register" || input.action === "login"
      ? await checkRisk(
          req,
          input.action === "register" ? "account_register" : "account_login",
          owner,
          { email: input.email },
        )
      : { deviceCookie: null };
  switch (input.action) {
    case "register": {
      const attach = await startReferral(req, input.referralId);
      await accounts.register(input.email, input.password);
      return attach(setDevice(reply({ ok: true }), risk.deviceCookie));
    }
    case "resend":
      await accounts.resendVerification(input.email);
      break;
    case "verify": {
      const result = await accounts.verifyRegistration(
        input.email,
        input.code,
        accountCookie(req),
      );
      await recordSignupTrials(req,result.identity.userId).catch(()=>console.warn("Signup trial snapshot unavailable"));
    const fresh = await completeReferral(req, result.identity.userId).catch(
        () => false,
      );
      return finishReferral(
        setAccount(reply({ ok: true, fresh }), result.token),
      );
    }
    case "login": {
      const result = await protectedLogin(owner, () =>
        accounts.login(input.email, input.password, accountCookie(req)),
      );
      return setDevice(
        setAccount(reply({ ok: true }), result.token),
        risk.deviceCookie,
      );
    }
    case "request-reset":
      await accounts.requestReset(input.email);
      break;
    case "reset":
      await accounts.resetPassword(input.email, input.code, input.password);
      // Credential revision invalidates all sessions on the server.
      // Clear the current browser session; never sign in after a reset.
      await guard("reset", owner);
      await accounts.signOut(accountCookie(req));
      return clearAccount(reply({ ok: true }));
  }
  return setDevice(reply({ ok: true }), risk.deviceCookie);
});
