import type { AccountStatus, DraftNamespace } from "@/modules/identity/public";
export type { AccountStatus, DraftNamespace } from "@/modules/identity/public";
import { type Draft, saveDraft } from "./draft-store";
export * from "./draft-store";
export class ClientError extends Error {
  constructor(
    public code: string,
    public requestId?: string,
  ) {
    super(code);
  }
}
export async function request<T>(
  url: string,
  method = "GET",
  data?: unknown,
  namespace?: DraftNamespace,
): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20000);
  try {
    const res = await fetch(url, {
      method,
      headers: {
        ...(data !== undefined ? { "Content-Type": "application/json" } : {}),
        ...(namespace ? { "X-Dearly-Draft-Context": namespace } : {}),
      },
      body: data !== undefined ? JSON.stringify(data) : undefined,
      cache: "no-store",
      signal: controller.signal,
    });
    const requestId = res.headers.get("X-Request-Id") || undefined;
    const result = await res.json().catch(() => {
      throw new ClientError("service_unavailable", requestId);
    });
    if (!res.ok)
      throw new ClientError(result?.error || "service_unavailable", requestId);
    return result as T;
  } finally {
    clearTimeout(timer);
  }
}
export function errorMessage(e: unknown) {
  const code = e instanceof ClientError ? e.code : "network";
  return (
    (
      {
        collaboration_trial_used:"You have used your one-time trial. Choose a paid pass to send more.",
        collaboration_limit:"You have used this monthly allowance. Your draft is saved until your next monthly refresh.",
        already_contributed:
          "This note has already been submitted. Write a different message to add another note.",
        contributor_cap_reached:
          "This letter is full. No more notes can be added.",
        gmail_alias: "Use your main Gmail address without a + tag.",
        account_locked:
          "Password sign-in is temporarily locked. Try again later or reset your password.",
        invalid_credentials:
          "That email or password is incorrect, or your email is not verified. Check your details, verify your email, or reset your password.",
        weak_password:
          "Choose a stronger password with at least 12 characters.",
        password_update_failed:
          "Your password could not be updated. Request a new reset code and try a different password.",
        google_signin_failed:
          "Google sign-in could not be completed. Try again or sign in with your email.",
        auth_confirmation_configuration:
          "Account registration is temporarily unavailable. Please contact support.",
        invalid_code:
          "That link or code is invalid or expired. Request a new sign-in email and try again.",
        link_request_required:
          "Open the email link in the same browser where you requested it, within 30 minutes. Otherwise, request a new sign-in email here.",
        link_email_mismatch:
          "This link does not match the email requested in this browser. Request a new sign-in email.",
        auth_provider_unavailable:
          "Account sign-in is temporarily unavailable. Please try again later.",
        accounts_not_configured: "Account sign-in is not available yet.",
        sign_in_required: "Sign in to access your account.",
        session_expired: "Your account session expired. Sign in again.",
        identity_changed:
          "Your creator session changed. Refresh this page before continuing.",
        claim_conflict:
          "This guest archive is already linked to another account.",
        claim_pending_purchase:
          "Resolve the pending purchase before moving this archive.",
        invalid_input: "Please check the required fields and try again.",
        not_found: "This letter is no longer available.",
        ownership_required:
          "The original guest session or owning account is required. Sign in if you moved your letters into an account.",
        trial_limit_reached:
          "Your complimentary letters have all been sent. Explore paid plans to keep sharing.",
        database_access_configuration:
          "Dearly cannot access its database. Please contact support.",
        database_upgrade_required:
          "The letter service needs a database update before it can verify sending access.",
        trial_limit_invalid:
          "The free-letter limit is not configured correctly.",
        premium_required: "This reveal requires a verified premium purchase.",
        payments_not_configured:
          "Premium checkout is not configured yet. You can still preview it or choose the free template.",
        product_unavailable:
          "This premium experience is not available for purchase yet.",
        rate_limited:
          "You've made several requests. Please wait a moment before trying again.",
        message_too_long: "Your message exceeds the current character limit.",
        already_published:
          "This letter has already been published. Manage it from My letters.",
        invalid_state:
          "This action is unavailable for this letter’s current status.",
        price_changed_conflict:
          "The price changed. Refresh and review the price before retrying.",
        payment_in_progress: "Payment activity detected. Check the payment status before trying again.",
        pending_purchase_conflict:
          "An earlier payment is pending. Verify it before starting another.",
        not_draft: "This letter has already been published.",
        service_unavailable:
          "The service is temporarily unavailable. Your draft has not been lost.",
        provider_unavailable:
          "Payment provider is temporarily unavailable. Please try again.",
        network: "Could not connect. Check your connection and try again.",
        origin_rejected:
          "This request was not accepted. Refresh and try again.",
        not_configured:
          "Dearly’s service configuration is incomplete. Please try again later.",
        already_entitled:
          "This letter already has an entitlement. Try publishing it.",
      } as Record<string, string>
    )[code] || "Something went wrong. Please try again."
  );
}
export function accountErrorMessage(e: unknown) {
  const code = e instanceof ClientError ? e.code : "network";
  return (
    (
      {
        enter_email: "Enter your email address first.",
        service_unavailable:
          "We couldn't check your account right now. Please try again. Your letters remain private.",
        database_upgrade_required:
          "Account access needs a database update. Please contact support.",
        database_access_configuration:
          "Dearly cannot access its account database. Please contact support.",
        invalid_code:
          "That code is incorrect or has expired. Check the code or request a new one.",
        auth_provider_unavailable:
          "Sign-in is temporarily unavailable. Please try again shortly.",
        network: "We couldn't connect. Check your connection and try again.",
      } as Record<string, string>
    )[code] || errorMessage(e)
  );
}
export async function getAccountStatus() {
  return request<AccountStatus>("/api/account");
}
export async function getDraftNamespace(): Promise<DraftNamespace> {
  const status = await getAccountStatus();
  if (!status.namespace) throw new ClientError("session_expired");
  return status.namespace;
}
export async function persistDraft(
  draft: Draft,
  scope?: string,
  namespace: DraftNamespace = "guest",
) {
  if (draft.id) {
    await request("/api/letters/" + draft.id, "PATCH", draft.letter, namespace);
    return draft;
  }
  const result = await request<{ letter: { id: string } }>(
    "/api/letters",
    "POST",
    draft.letter,
    namespace,
  );
  const next = { ...draft, id: result.letter.id };
  saveDraft(next, scope, namespace);
  return next;
}
export function track(event: string, properties: object) {
  let journey = "";
  try {
    journey = sessionStorage.getItem("dearly:journey") || crypto.randomUUID();
    sessionStorage.setItem("dearly:journey", journey);
  } catch {}
  void fetch("/api/analytics", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Dearly-Journey": journey,
    },
    body: JSON.stringify({ event, properties }),
    keepalive: true,
  }).catch(() => {});
}
export async function copyText(text: string) {
  if (navigator.clipboard && window.isSecureContext) {
    await navigator.clipboard.writeText(text);
    return;
  }
  const node = document.createElement("textarea");
  node.value = text;
  node.style.position = "fixed";
  node.style.opacity = "0";
  document.body.append(node);
  node.select();
  const ok = document.execCommand("copy");
  node.remove();
  if (!ok) throw new Error("copy failed");
}
