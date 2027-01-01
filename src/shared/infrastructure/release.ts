import { livePaymentsReady } from "@/shared/infrastructure/paystack-mode";
import "server-only";
import { DomainError } from "@/shared/domain/errors";
import { configuredTrialLimit } from "./trial-limit";
import { configuredLinkDuration } from "./link-expiry";

function secureOrigin(value: string | undefined) {
  if (!value) return false;
  try {
    const u = new URL(value);
    return u.protocol === "https:" && u.origin === value;
  } catch {
    return false;
  }
}
export function configurationReady(
  env = process.env,
  requireTrialPolicy = true,
) {
  if (
    configuredLinkDuration(env) === null ||
    (requireTrialPolicy &&
      (configuredTrialLimit(env) === null ||
        configuredTrialLimit(env, true) === null))
  )
    return false;
  if (
    env.ACCOUNT_AUTH_ENABLED === "true" &&
    (!env.NEXT_PUBLIC_SUPABASE_URL ||
      !env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
      !env.SUPABASE_SERVICE_ROLE_KEY)
  )
    return false;
  if (
    env.DATABASE_PROVIDER &&
    !["pglite", "supabase"].includes(env.DATABASE_PROVIDER)
  )
    return false;
  if (
    env.DATABASE_PROVIDER === "pglite" &&
    (env.NODE_ENV === "production" || env.NEXT_PUBLIC_SUPABASE_URL)
  )
    return false;
  if (env.DATABASE_PROVIDER === "supabase" && !env.NEXT_PUBLIC_SUPABASE_URL)
    return false;
  // Never silently fall back to an embedded database after partial configuration.
  if (!!env.NEXT_PUBLIC_SUPABASE_URL !== !!env.SUPABASE_SERVICE_ROLE_KEY)
    return false;
  if (env.GUEST_TOKEN_SECRET && env.GUEST_TOKEN_SECRET.length < 32)
    return false;
  if (env.JOBS_SECRET && env.JOBS_SECRET.length < 32) return false;
  if (
    !livePaymentsReady(env) &&
    !["", "disabled", "test"].includes(env.PAYSTACK_MODE || "")
  )
    return false;
  if (
    !["", "disabled", "test"].includes(env.FLUTTERWAVE_MODE || "") ||
    !["", "paystack", "flutterwave", "stripe", "bachs", "nowpayments"].includes(
      env.PAYMENT_DEFAULT_PROVIDER || "",
    )
  )
    return false;
  if (env.APP_ENV === "production" && env.FLUTTERWAVE_MODE === "test")
    return false;
  if (env.NODE_ENV !== "production") return env.APP_ENV !== "production";
  const environment = env.APP_ENV;
  if (environment !== "staging" && environment !== "production") return false;
  if (
    environment === "production" &&
    (env.PRODUCTION_RELEASE_APPROVED !== "true" ||
      (!livePaymentsReady(env) &&
        !["", "disabled"].includes(env.PAYSTACK_MODE || "")))
  )
    return false;
  if (
    !secureOrigin(env.APP_BASE_URL) ||
    !secureOrigin(env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/$/, "")) ||
    !env.GUEST_TOKEN_SECRET ||
    env.GUEST_TOKEN_SECRET.length < 32 ||
    !env.JOBS_SECRET ||
    env.JOBS_SECRET.length < 32 ||
    env.GUEST_TOKEN_SECRET === env.JOBS_SECRET ||
    !env.SUPABASE_SERVICE_ROLE_KEY ||
    !env.TRUSTED_CLIENT_IP_HEADER ||
    !/^[a-zA-Z0-9-]+$/.test(env.TRUSTED_CLIENT_IP_HEADER) ||
    /^(authorization|cookie|host|origin|referer|connection|content-length)$/i.test(
      env.TRUSTED_CLIENT_IP_HEADER,
    )
  )
    return false;
  return true;
}
export function assertReleaseConfiguration() {
  // A malformed new trial policy must block new publishing/allowance checks,
  // not invalidate already published recipient links. Readiness still checks it.
  if (!configurationReady(process.env, false))
    throw new DomainError("not_configured");
}
