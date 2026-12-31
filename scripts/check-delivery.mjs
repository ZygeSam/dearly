import * as webpush from "web-push";
import { pathToFileURL } from "node:url";
import { isIP } from "node:net";
export function inspectDelivery(env) {
  const e = env;
  let app;
  try {
    app = new URL(e.APP_BASE_URL);
  } catch {
    /* report below */
  }
  const origin =
    !!app &&
    app.origin === e.APP_BASE_URL &&
    app.protocol === "https:" &&
    app.hostname.includes(".") &&
    !isIP(app.hostname) &&
    !/(^|\.)(localhost|local|invalid|test|example)$/.test(app.hostname);
  const staging = e.APP_ENV === "staging" && origin;
  const test =
    e.PAYSTACK_MODE === "test" &&
    e.PAYSTACK_SECRET_KEY?.startsWith("sk_test_") &&
    e.APP_ENV !== "production";
  let vapid = false;
  try {
    webpush.setVapidDetails(
      e.VAPID_SUBJECT,
      e.VAPID_PUBLIC_KEY,
      e.VAPID_PRIVATE_KEY,
    );
    vapid = !!(e.VAPID_SUBJECT && e.VAPID_PUBLIC_KEY && e.VAPID_PRIVATE_KEY);
  } catch {
    /* no key material in output */
  }
  const alerts =
    e.ACCOUNT_AUTH_ENABLED === "true" && e.PRIVATE_RESPONSES_ENABLED === "true";
  const checks = {
    "Staging HTTPS origin": staging,
    "Matching browser origin": !!app && app.origin === e.NEXT_PUBLIC_APP_URL,
    "Paystack test credentials": !!test,
    "Paystack return path":
      !!app &&
      (!e.PAYSTACK_CALLBACK_URL ||
        e.PAYSTACK_CALLBACK_URL === app.origin + "/purchase/return"),
    "Webhook verification settings":
      !!test &&
      (e.PAYSTACK_WEBHOOK_MODE === "legacy" ||
        ((e.PAYSTACK_WEBHOOK_MODE || "timestamped") === "timestamped" &&
          !!e.PAYSTACK_WEBHOOK_SECRET)),
    "Member response alerts": alerts,
    "VAPID format": vapid,
    "Resend test adapter": !!(
      e.EMAIL_PROVIDER === "resend" &&
      e.RESEND_API_KEY &&
      e.EMAIL_FROM &&
      e.APP_ENV !== "production"
    ),
    "Single test inbox": /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(
      e.RESEND_TEST_INBOX ?? "",
    ),
    "Separate job credentials": !!(
      e.JOBS_SECRET?.length >= 32 &&
      e.GUEST_TOKEN_SECRET?.length >= 32 &&
      e.JOBS_SECRET !== e.GUEST_TOKEN_SECRET
    ),
  };
  return {
    checks,
    stagingUrl: staging ? app.origin : undefined,
    configured: Object.values(checks).every(Boolean),
  };
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const { checks, stagingUrl, configured } = inspectDelivery(process.env);
  for (const [label, ok] of Object.entries(checks))
    console.log(ok ? "PASS" : "CHECK", label);
  if (stagingUrl) {
    console.log("Paystack webhook", stagingUrl + "/api/webhooks/paystack");
    console.log("Browser return", stagingUrl + "/purchase/return");
  } else
    console.log(
      "Configure a dedicated HTTPS staging origin before testing provider delivery.",
    );
  console.log("Configuration only. No network requests or messages sent.");
  if (!configured) process.exitCode = 1;
}
