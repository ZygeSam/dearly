import { api, reply } from "@/lib/http";
import { originGuard, rate, appOrigin } from "@/lib/security";
import { accounts, setGoogleRequest } from "@/composition/identity";

export const POST = api(async (req) => {
  originGuard(req);
  if (accounts.googleEnabled()) await rate(req, "auth-google", 20);
  const result = await accounts.startGoogle(
    appOrigin(req) + "/account/google/callback",
  );
  const admin = req.nextUrl.searchParams.get("intent") === "admin";
  return setGoogleRequest(
    reply({ url: result.url }),
    admin ? "admin:" + result.state : result.state,
  );
});
