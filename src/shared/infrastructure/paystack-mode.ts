export function livePaymentsReady(env: NodeJS.ProcessEnv = process.env) {
  return (
    env.NODE_ENV === "production" &&
    env.APP_ENV === "production" &&
    env.PRODUCTION_RELEASE_APPROVED === "true" &&
    env.COMMERCIAL_HOSTING_APPROVED === "true" &&
    env.LIVE_PAYMENTS_APPROVED === "true" &&
    env.PAYSTACK_MODE === "live" &&
    /^sk_live_[a-zA-Z0-9]+$/.test(env.PAYSTACK_SECRET_KEY || "") &&
    env.PAYSTACK_WEBHOOK_MODE === "timestamped" &&
    !!env.PAYSTACK_WEBHOOK_SECRET?.trim() &&
    /^https:\/\//.test(env.APP_BASE_URL || "")
  );
}
