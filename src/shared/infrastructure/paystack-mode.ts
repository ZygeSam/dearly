export function livePaymentsReady(env: NodeJS.ProcessEnv = process.env) {
  return (
    env.NODE_ENV === "production" &&
    env.APP_ENV === "production" &&
    env.PRODUCTION_RELEASE_APPROVED === "true" &&
    env.COMMERCIAL_HOSTING_APPROVED === "true" &&
    env.LIVE_PAYMENTS_APPROVED === "true" &&
    env.PAYSTACK_MODE === "live" &&
    /^sk_live_[a-zA-Z0-9]+$/.test(env.PAYSTACK_SECRET_KEY || "") &&
    ((env.PAYSTACK_WEBHOOK_MODE === "timestamped" &&
      !!env.PAYSTACK_WEBHOOK_SECRET?.trim()) ||
      (env.PAYSTACK_WEBHOOK_MODE === "legacy" &&
        !env.PAYSTACK_WEBHOOK_SECRET?.trim())) &&
    /^https:\/\//.test(env.APP_BASE_URL || "")
  );
}

export function liveCheckoutReady(env: NodeJS.ProcessEnv = process.env) {
  return (
    livePaymentsReady(env) ||
    (env.NOWPAYMENTS_MODE === "live" && cryptoReady(env)) ||
    (env.NODE_ENV === "production" &&
      env.APP_ENV === "production" &&
      env.PRODUCTION_RELEASE_APPROVED === "true" &&
      env.COMMERCIAL_HOSTING_APPROVED === "true" &&
      env.LIVE_PAYMENTS_APPROVED === "true" &&
      !!env.APP_BASE_URL?.startsWith("https://") &&
      ["STRIPE", "BACHS"].some(
        (id) =>
          env[id + "_MODE"] === "live" &&
          env[id + "_SECRET_KEY"]?.startsWith("sk_live_") &&
          (env[id + "_WEBHOOK_SECRET"]?.length || 0) >= 16,
      ))
  );
}

export function cryptoReady(env: NodeJS.ProcessEnv = process.env) {
  if (
    env.NOWPAYMENTS_ENABLED !== "true" ||
    !env.NOWPAYMENTS_API_KEY?.trim() ||
    !env.NOWPAYMENTS_IPN_SECRET?.trim() ||
    !/^https:\/\/[^/?#@]+$/.test(env.APP_BASE_URL || "")
  )
    return false;
  if (env.NOWPAYMENTS_MODE === "sandbox") return env.APP_ENV !== "production";
  return (
    env.NOWPAYMENTS_MODE === "live" &&
    env.NODE_ENV === "production" &&
    env.APP_ENV === "production" &&
    env.PRODUCTION_RELEASE_APPROVED === "true" &&
    env.COMMERCIAL_HOSTING_APPROVED === "true" &&
    env.LIVE_PAYMENTS_APPROVED === "true"
  );
}
