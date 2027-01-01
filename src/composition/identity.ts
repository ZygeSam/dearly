import "server-only";
import {rpc as trialRpc} from "@/shared/infrastructure/database";
import type { NextRequest, NextResponse } from "next/server";
import { randomBytes } from "node:crypto";
import { sha } from "@/shared/infrastructure/crypto";
import { configuredTrialLimit } from "@/shared/infrastructure/trial-limit";
import { DomainError } from "@/shared/domain/errors";
import {
  createAccountService,
  ACCOUNT_SESSION_SECONDS,
  type AccountStatus,
  type DraftNamespace,
} from "@/modules/identity/public";
import { accountRepository } from "@/modules/identity/infrastructure/account-repository";
import { supabaseAccountProvider } from "@/modules/identity/infrastructure/supabase-account-provider";
import {
  guest,
  setGuest,
  guestSecret,
  rotatedGuest,
} from "@/modules/identity/infrastructure/guest-session";

import {
  issueLinkRequest,
  readLinkRequest,
  LINK_REQUEST_SECONDS,
} from "@/modules/identity/infrastructure/pending-link";

import {
  issueGoogleRequest,
  readGoogleRequest,
  GOOGLE_REQUEST_SECONDS,
} from "@/modules/identity/infrastructure/pending-google";

export const accounts = createAccountService(
  accountRepository,
  supabaseAccountProvider,
  {
    generate: () => randomBytes(32).toString("base64url"),
    hash: sha,
  },
);
const cookie = "dearly_account";
const linkCookie = "dearly_signin_request";
const namespace = (userId: string): DraftNamespace =>
  `account:${sha("dearly-account:" + userId)}`;
export const accountCookie = (req: NextRequest) =>
  req.cookies.get(cookie)?.value;
const accountOptions = {
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "lax" as const,
  path: "/",
};
const googleCookie = "dearly_google_request";
const googleOptions = { ...accountOptions, path: "/account/google/callback" };
export async function setGoogleRequest(res: NextResponse, state: string) {
  res.cookies.set(
    googleCookie,
    issueGoogleRequest(await guestSecret(), state),
    {
      ...googleOptions,
      maxAge: GOOGLE_REQUEST_SECONDS,
    },
  );
  return res;
}
export async function requireGoogleRequest(req: NextRequest) {
  const state = readGoogleRequest(
    await guestSecret(),
    req.cookies.get(googleCookie)?.value,
  );
  if (!state) throw new DomainError("google_signin_failed");
  return state;
}
export function clearGoogleRequest(res: NextResponse) {
  res.cookies.set(googleCookie, "", { ...googleOptions, maxAge: 0 });
  return res;
}
export async function setLinkRequest(res: NextResponse, email: string) {
  res.cookies.set(linkCookie, issueLinkRequest(await guestSecret(), email), {
    ...accountOptions,
    maxAge: LINK_REQUEST_SECONDS,
  });
  return res;
}
export async function requireLinkRequest(req: NextRequest) {
  const pending = readLinkRequest(
    await guestSecret(),
    req.cookies.get(linkCookie)?.value,
  );
  if (!pending) throw new DomainError("link_request_required");
  return pending;
}
function clearLinkRequest(res: NextResponse) {
  res.cookies.set(linkCookie, "", { ...accountOptions, maxAge: 0 });
  return res;
}
export function setAccount(res: NextResponse, token: string) {
  res.cookies.set(cookie, token, {
    ...accountOptions,
    maxAge: ACCOUNT_SESSION_SECONDS,
  });
  return clearLinkRequest(res);
}
export function clearAccount(res: NextResponse) {
  res.cookies.set(cookie, "", { ...accountOptions, maxAge: 0 });
  return clearLinkRequest(res);
}
export async function rotateClaimedGuest(req: NextRequest, res: NextResponse) {
  return setGuest(res, await rotatedGuest(req));
}
export async function requireAccount(req: NextRequest) {
  const identity = await accounts.resolve(accountCookie(req));
  if (!identity) throw new DomainError("sign_in_required");
  const expected = req.headers.get("x-dearly-draft-context");
  if (expected && expected !== namespace(identity.userId))
    throw new DomainError("identity_changed");
  return identity;
}
export async function optionalGuest(req: NextRequest) {
  try {
    return await guest(req);
  } catch (e) {
    if (e instanceof DomainError && e.code === "ownership_required")
      return null;
    throw e;
  }
}
export async function accountStatus(req: NextRequest): Promise<AccountStatus> {
  const token = accountCookie(req);
  const enabled = accounts.enabled();
  const google = accounts.googleEnabled() ? { googleEnabled: true } : {};
  const trialLimit = enabled ? configuredTrialLimit(process.env, true) : null;
  const registration =
    trialLimit === null ? {} : { registeredTrialLimit: trialLimit };
  if (!token)
    return {
      enabled,
      ...google,
      ...registration,
      signedIn: false,
      namespace: "guest",
      sessionExpired: false,
      claimAvailable: false,
    };
  const identity = await accounts.resolve(token);
  if (!identity)
    return {
      enabled,
      ...google,
      ...registration,
      signedIn: false,
      namespace: null,
      sessionExpired: true,
      claimAvailable: false,
    };
  // A verified account remains verified even if the optional guest archive
  // lookup is unavailable. Never catch or downgrade a failed session read.
  let claimAvailable = false;
  let claimUnavailable = false;
  try {
    const g = await optionalGuest(req);
    if (g)
      claimAvailable = await accounts.claimAvailable(g.owner, identity.userId);
  } catch (error) {
    claimUnavailable = true;
    console.info(
      JSON.stringify({
        event: "account_guest_lookup_unavailable",
        errorCode:
          error instanceof DomainError ? error.code : "service_unavailable",
      }),
    );
  }
  return {
    enabled,
    ...google,
    ...registration,
    signedIn: true,
    namespace: namespace(identity.userId),
    sessionExpired: false,
    claimAvailable,
    ...(claimUnavailable ? { claimUnavailable: true } : {}),
  };
}
// All creator APIs take authorization exclusively from verified cookies.
export async function creator(req: NextRequest, create = false) {
  const token = accountCookie(req);
  const expected = req.headers.get("x-dearly-draft-context");
  if (token) {
    const identity = await accounts.resolve(token);
    if (!identity) throw new DomainError("session_expired");
    const scope = namespace(identity.userId);
    if (expected && expected !== scope)
      throw new DomainError("identity_changed");
    return { owner: "user:" + identity.userId, trialOwner: null, cookie: null };
  }
  if (expected && expected !== "guest")
    throw new DomainError("identity_changed");
  return guest(req, create);
}
export { setGuest };
export { guestSecret };

export { exchangeAdminGoogle } from "@/modules/identity/infrastructure/supabase-account-provider";
const adminCookie = "dearly_admin_google";
const adminOptions = { ...accountOptions, path: "/api/admin/google" };
export async function stageAdminGoogle(
  res: NextResponse,
  code: string,
  state: string,
) {
  const payload = issueGoogleRequest(
    await guestSecret(),
    JSON.stringify({ code, state, expires: Date.now() + 60000 }),
  );
  if (payload.length > 3500) throw new DomainError("google_signin_failed");
  res.cookies.set(adminCookie, payload, { ...adminOptions, maxAge: 60 });
  return res;
}
export async function adminGoogleRequest(req: NextRequest) {
  const raw = readGoogleRequest(
    await guestSecret(),
    req.cookies.get(adminCookie)?.value,
  );
  if (!raw || !raw.startsWith("{"))
    throw new DomainError("google_signin_failed");
  const { code, state, expires } = JSON.parse(raw);
  if (!code || !state || !Number.isFinite(expires) || expires <= Date.now())
    throw new DomainError("google_signin_failed");
  return { code, state };
}
export function clearAdminGoogle(res: NextResponse) {
  res.cookies.set(adminCookie, "", { ...adminOptions, maxAge: 0 });
  return res;
}

export { memberDisplayName } from "@/shared/infrastructure/database";

export async function recordSignupTrials(req: NextRequest,userId:string){
 const g=await optionalGuest(req);
 await trialRpc("app_signup_trials_v51",{p_user:userId,p_guest:g?.trialOwner??null});
}
