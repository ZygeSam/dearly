import "server-only";
import { createClient } from "@supabase/supabase-js";
import { DomainError } from "@/shared/domain/errors";
import { z } from "zod";
import type { AccountProvider } from "../application/ports";

export const accountAuthConfigured = (env = process.env) =>
  env.ACCOUNT_AUTH_ENABLED === "true" &&
  !!env.NEXT_PUBLIC_SUPABASE_URL &&
  !!env.NEXT_PUBLIC_SUPABASE_ANON_KEY &&
  !!env.SUPABASE_SERVICE_ROLE_KEY;

const googleEnabled = () =>
  accountAuthConfigured() && process.env.GOOGLE_AUTH_ENABLED === "true";

const pkceKey = "dearly-google-pkce";
const pkceState = z
  .object({
    flowId: z.string().max(100).nullable(),
    entries: z.record(z.string(), z.string().max(512)),
  })
  .strict();
function authClient(storage?: Map<string, string>) {
  if (!accountAuthConfigured())
    throw new DomainError("accounts_not_configured");
  // Per-request anon Auth client. No service-role Auth calls and no browser JWT.
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      auth: {
        persistSession: Boolean(storage),
        ...(storage
          ? {
              flowType: "pkce" as const,
              storageKey: pkceKey,
              storage: {
                getItem: (key: string) => storage.get(key) ?? null,
                setItem: (key: string, value: string) => {
                  storage.set(key, value);
                },
                removeItem: (key: string) => {
                  storage.delete(key);
                },
              },
            }
          : {}),
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
      global: {
        fetch: (input, init) => {
          const timeout = AbortSignal.timeout(12000);
          return fetch(input, {
            ...init,
            cache: "no-store",
            signal: init?.signal
              ? AbortSignal.any([init.signal, timeout])
              : timeout,
          });
        },
      },
    },
  );
}
type ProviderError = { status?: number; code?: string } | null;
function providerError(error: ProviderError, invalid: string, generic = false) {
  if (!error) return;
  if (error.status === 429 || error.code === "over_email_send_rate_limit")
    throw new DomainError("rate_limited");
  if (
    [
      "signup_disabled",
      "email_provider_disabled",
      "otp_disabled",
      "email_address_not_authorized",
    ].includes(error.code || "") ||
    !error.status ||
    error.status >= 500
  )
    throw new DomainError("auth_provider_unavailable");
  if (!generic) throw new DomainError(invalid);
}

function verifiedIdentity(
  data: {
    session: unknown;
    user: { id: string; email?: string; email_confirmed_at?: string } | null;
  },
  failure: string,
) {
  if (
    !data.session ||
    !data.user?.email_confirmed_at ||
    !data.user.email ||
    !z.uuid().safeParse(data.user.id).success
  )
    throw new DomainError(failure);
  return {
    userId: data.user.id.toLowerCase(),
    email: data.user.email.toLowerCase(),
  };
}

async function verifiedEmail(
  client: ReturnType<typeof authClient>,
  params: Parameters<ReturnType<typeof authClient>["auth"]["verifyOtp"]>[0],
) {
  const { data, error } = await client.auth.verifyOtp(params);
  providerError(error, "invalid_code");
  const verified = verifiedIdentity(data, "invalid_code");
  // Provider credentials never reach the browser; Dearly uses opaque sessions.
  await client.auth.signOut({ scope: "local" }).catch(() => {});
  return verified;
}
export const supabaseAccountProvider: AccountProvider = {
  enabled: accountAuthConfigured,
  googleEnabled,
  async register(email, password) {
    const client = authClient();
    const { data, error } = await client.auth.signUp({ email, password });
    // Keep registration responses identical for existing addresses.
    if (error?.code === "weak_password") throw new DomainError("weak_password");
    providerError(error, "invalid_credentials", true);
    if (data.session) {
      await client.auth.signOut({ scope: "local" }).catch(() => {});
      throw new DomainError("auth_confirmation_configuration");
    }
  },
  async resendVerification(email) {
    const { error } = await authClient().auth.resend({ type: "signup", email });
    providerError(error, "invalid_code", true);
  },
  async verifyRegistration(email, token) {
    const verified = await verifiedEmail(authClient(), {
      email,
      token,
      type: "signup",
    });
    if (verified.email !== email) throw new DomainError("invalid_code");
    return { userId: verified.userId };
  },
  async login(email, password) {
    const client = authClient();
    const { data, error } = await client.auth.signInWithPassword({
      email,
      password,
    });
    providerError(error, "invalid_credentials");
    const verified = verifiedIdentity(data, "invalid_credentials");
    await client.auth.signOut({ scope: "local" }).catch(() => {});
    if (verified.email !== email) throw new DomainError("invalid_credentials");
    return { userId: verified.userId };
  },
  async requestReset(email) {
    const { error } = await authClient().auth.resetPasswordForEmail(email);
    providerError(error, "invalid_code", true);
  },
  async resetPassword(email, code, password) {
    const client = authClient();
    const { data, error } = await client.auth.verifyOtp({
      email,
      token: code,
      type: "recovery",
    });
    providerError(error, "invalid_code");
    const verified = verifiedIdentity(data, "invalid_code");
    try {
      if (verified.email !== email) throw new DomainError("invalid_code");
      const { error: updateError } = await client.auth.updateUser({ password });
      providerError(updateError, "password_update_failed");
      // Dearly sessions are independently invalidated by the credential revision
      // migration. Revoke provider refresh tokens as well.
      await client.auth.signOut({ scope: "global" }).catch(() => {});
    } finally {
      await client.auth.signOut({ scope: "local" }).catch(() => {});
    }
  },
  async startGoogle(redirectTo) {
    if (!googleEnabled()) throw new DomainError("accounts_not_configured");
    const storage = new Map<string, string>();
    const { data, error } = await authClient(storage).auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo, skipBrowserRedirect: true },
    });
    providerError(error, "google_signin_failed");
    if (!data.url) throw new DomainError("google_signin_failed");
    const url = new URL(data.url);
    if (
      url.origin !== new URL(process.env.NEXT_PUBLIC_SUPABASE_URL!).origin ||
      url.pathname !== "/auth/v1/authorize" ||
      url.searchParams.get("code_challenge_method") !== "s256"
    )
      throw new DomainError("google_signin_failed");
    const entries = Object.fromEntries(
      [...storage].filter(([key]) => key.startsWith(pkceKey + "-")),
    );
    const state = JSON.stringify(
      pkceState.parse({ flowId: data.flowId ?? null, entries }),
    );
    if (!Object.keys(entries).length || state.length > 2000)
      throw new DomainError("google_signin_failed");
    return { url: url.toString(), state };
  },
  async finishGoogle(code, state) {
    const { client, verified } = await exchangeGoogle(code, state);
    await client.auth.signOut({ scope: "local" }).catch(() => {});
    return { userId: verified.userId };
  },
  async sendCode(email, redirectTo) {
    const client = authClient();
    const { error } = await client.auth.signInWithOtp({
      email,
      options: { shouldCreateUser: true, emailRedirectTo: redirectTo },
    });
    if (error) {
      if (error.status === 429) throw new DomainError("rate_limited");
      // Do not disclose whether this email belongs to an account.
      if (error.status && error.status < 500) return;
      throw new DomainError("auth_provider_unavailable");
    }
  },
  async verifyCode(email, token) {
    const verified = await verifiedEmail(authClient(), {
      email,
      token,
      type: "email",
    });
    if (verified.email !== email) throw new DomainError("invalid_code");
    return { userId: verified.userId };
  },
  verifyLink(tokenHash) {
    // Both signup confirmation and returning-user magic links use email OTP verification.
    return verifiedEmail(authClient(), {
      token_hash: tokenHash,
      type: "email",
    });
  },
};

async function exchangeGoogle(code: string, state: string) {
  if (!googleEnabled()) throw new DomainError("accounts_not_configured");
  const { flowId, entries } = pkceState.parse(JSON.parse(state));
  const storage = new Map(Object.entries(entries));
  const client = authClient(storage);
  const { data, error } = await client.auth.exchangeCodeForSession(
    code,
    flowId ? { flowId } : undefined,
  );
  providerError(error, "google_signin_failed");
  const verified = verifiedIdentity(data, "google_signin_failed");

  if (!data.session) throw new DomainError("google_signin_failed");
  return { client, verified, session: data.session };
}
export async function exchangeAdminGoogle(code: string, state: string) {
  const { client, verified, session } = await exchangeGoogle(code, state);
  if (
    !process.env.ADMIN_ALLOWLIST?.split(",").some(
      (id) => id.trim() === verified.userId,
    )
  ) {
    await client.auth.signOut({ scope: "local" }).catch(() => {});
    throw new DomainError("admin_required");
  }
  return {
    access_token: session.access_token,
    refresh_token: session.refresh_token,
  };
}
