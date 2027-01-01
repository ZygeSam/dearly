import { liveCheckoutReady } from "@/shared/infrastructure/paystack-mode";
import "server-only";
export function letterPlansEnabled() {
  return (
    process.env.LETTER_PLANS_ENABLED === "true" &&
    (process.env.APP_ENV !== "production" || liveCheckoutReady())
  );
}

export function walletEnabled() {
  return letterPlansEnabled() && process.env.WALLET_ENABLED === "true";
}

export function extensionDays() {
  const days = Number(process.env.WALLET_EXTENSION_DAYS);
  return walletEnabled() && Number.isInteger(days) && days > 0 && days <= 365
    ? days
    : 0;
}

// Internal credits do not enable checkout or live gateway processing.
export function internalCreditsEnabled() {
  return (
    process.env.LETTER_PLANS_ENABLED === "true" &&
    process.env.WALLET_ENABLED === "true"
  );
}
