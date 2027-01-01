import { recordSignupTrials } from "@/composition/identity";
import { completeReferral, finishReferral } from "@/composition/referrals";
import { NextRequest, NextResponse } from "next/server";
import { handle } from "@/lib/http";
import { appOrigin, rate } from "@/lib/security";
import {
  accounts,
  accountCookie,
  setAccount,
  requireGoogleRequest,
  clearGoogleRequest,
  stageAdminGoogle,
} from "@/composition/identity";
import { DomainError } from "@/shared/domain/errors";

export async function GET(req: NextRequest) {
  let admin = false;
  const result = await handle(async () => {
    const state = await requireGoogleRequest(req);
    admin = state.startsWith("admin:");
    const code = req.nextUrl.searchParams.get("code");
    if (!code || code.length > 1024 || req.nextUrl.searchParams.has("error"))
      throw new DomainError("google_signin_failed");

    await rate(req, "auth-google-callback", 20);
    if (admin)
      return stageAdminGoogle(
        NextResponse.redirect(
          new URL("/admin?google=continue", appOrigin(req)),
          303,
        ),
        code,
        state.slice(6),
      );
    const account = await accounts.finishGoogle(
      code,
      state,
      accountCookie(req),
    );
    await recordSignupTrials(req,account.identity.userId).catch(()=>console.warn("Signup trial snapshot unavailable"));
    const fresh = await completeReferral(req, account.identity.userId).catch(
      () => false,
    );
    return finishReferral(
      setAccount(
        NextResponse.redirect(
          new URL(
            fresh ? "/dashboard?welcome=1&cashback=1" : "/dashboard?welcome=1",
            appOrigin(req),
          ),
          303,
        ),
        account.token,
      ),
    );
  });
  // Pass only a fixed, safe error category and server-generated reference.
  // Never include provider messages, codes, or caller-supplied redirect URLs.
  if (result.status === 303) return clearGoogleRequest(result);
  const failure = await result.json().catch(() => ({}));
  const allowed = [
    "database_upgrade_required",
    "database_access_configuration",
    "not_configured",
    "auth_provider_unavailable",
    "service_unavailable",
    "rate_limited",
  ];
  const target = new URL(admin ? "/admin" : "/account", appOrigin(req));
  target.searchParams.set(
    "authError",
    allowed.includes(failure?.error) ? failure.error : "google",
  );
  const reference = result.headers.get("X-Request-Id");
  if (reference) target.searchParams.set("ref", reference);
  return clearGoogleRequest(NextResponse.redirect(target, 303));
}
