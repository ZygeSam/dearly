import { api, reply } from "@/lib/http";
import { originGuard, rate } from "@/lib/security";
import { accounts, accountCookie, clearAccount } from "@/composition/identity";
export const POST = api(async (req) => {
  originGuard(req);
  await rate(req, "account-logout", 30);
  await accounts.signOut(accountCookie(req));
  return clearAccount(reply({ ok: true }));
});
