import { guestSecret } from "@/composition/identity";
import { api, reply } from "@/lib/http";
import { originGuard, json, rate, hmac } from "@/lib/security";
import { mailbox, accountEmail } from "@/lib/form-input";
import { protectedLogin } from "@/composition/login-security";
import { adminPassword } from "@/composition/admin";
import { z } from "zod";
export const POST = api(async (req) => {
  originGuard(req);
  const { email, password } = z
    .strictObject({ email: accountEmail, password: z.string().min(1).max(128) })
    .parse(await json(req));
  await rate(req, "auth-password-login", 40);
  const bucket = hmac(await guestSecret(), "auth-email:" + mailbox(email));
  return reply(
    await protectedLogin(bucket, () => adminPassword(email, password)),
  );
});
