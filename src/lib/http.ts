import "server-only";
import { NextRequest, NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { ZodError } from "zod";
import { ApiError } from "./security";
import { assertReleaseConfiguration } from "@/shared/infrastructure/release";
import { DomainError, requireResult } from "@/shared/domain/errors";
export const reply = (value: unknown, status = 200) =>
  NextResponse.json(value, {
    status,
    headers: {
      "Cache-Control": "private, no-store",
      "X-Robots-Tag": "noindex, nofollow",
    },
  });
export async function handle(fn: () => Promise<NextResponse>) {
  const requestId = randomUUID();
  const started = performance.now();
  let response: NextResponse;
  let errorCode: string | undefined;
  try {
    assertReleaseConfiguration();
    response = await fn();
  } catch (e) {
    if (e instanceof DomainError) {
      errorCode = e.code;
      response = reply({ error: e.code }, statusFor(e.code));
    } else if (e instanceof ApiError) {
      errorCode = e.code;
      response = reply({ error: e.code }, e.status);
    } else if (e instanceof ZodError) {
      errorCode = "invalid_input";
      response = reply({ error: errorCode }, 400);
    } else {
      errorCode = "service_unavailable";
      response = reply({ error: errorCode }, 503);
    }
  }
  response.headers.set("X-Request-Id", requestId);
  if (
    response.status >= 500 ||
    process.env.OPERATIONAL_LOGS_ENABLED === "true"
  ) {
    const record = {
      event: "api_request",
      requestId,
      status: response.status,
      durationMs: Math.round(performance.now() - started),
      ...(errorCode ? { errorCode } : {}),
    };
    // Never serialize exception messages, routes or request payloads.
    console.info(JSON.stringify(record));
  }
  if (response.status === 429 && errorCode !== "account_locked")
    response.headers.set("Retry-After", "600");
  return response;
}
function statusFor(code: string) {
  if (code === "account_locked") return 429;
  if (code === "not_found") return 404;
  if (code === "message_too_long") return 400;
  if (
    code === "ownership_required" ||
    code === "sign_in_required" ||
    code === "session_expired"
  )
    return 401;
  if (
    code === "collaboration_trial_used" ||
    code === "collaboration_limit" ||
    code === "premium_required" ||
    code === "trial_limit_reached" ||
    code === "media_quota_exceeded"
  )
    return 402;
  if (
    code === "admin_required" ||
    code === "forbidden" ||
    code === "mfa_required" ||
    code === "fraud_blocked"
  )
    return 403;
  if (code === "rate_limited" || code === "risk_challenge_required") return 429;
  if (
    [
      "already_contributed",
      "contributor_cap_reached",
      "not_draft",
      "identity_changed",
      "claim_pending_purchase",
      "already_entitled",
      "already_published",
      "token_unavailable",
      "invalid_state",
      "payment_in_progress",
      "verification_mismatch",
      "purchase_already_processed",
    ].includes(code) ||
    code.includes("conflict")
  )
    return 409;
  if (
    [
      "product_unavailable",
      "payments_not_configured",
      "provider_unavailable",
      "auth_provider_unavailable",
      "auth_confirmation_configuration",
      "not_configured",
      "accounts_not_configured",
      "database_upgrade_required",
      "database_access_configuration",
      "trial_limit_invalid",
      "service_unavailable",
    ].includes(code)
  )
    return 503;
  return 400;
}
export const check = requireResult;
export const api =
  (fn: (req: NextRequest) => Promise<NextResponse>) => (req: NextRequest) =>
    handle(() => fn(req));
