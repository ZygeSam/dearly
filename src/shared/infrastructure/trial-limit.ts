import "server-only";
import { DomainError } from "@/shared/domain/errors";

export function configuredTrialLimit(
  env = process.env,
  registered = false,
): number | null {
  // Existing installations can keep FREE_TRIAL_LIMIT as a guest-only alias.
  const value = registered
    ? env.REGISTERED_FREE_TRIAL_LIMIT
    : (env.GUEST_FREE_TRIAL_LIMIT ?? env.FREE_TRIAL_LIMIT);
  if (value === undefined || value === "") {
    return env.NODE_ENV === "production" ||
      env.APP_ENV === "staging" ||
      env.APP_ENV === "production"
      ? null
      : registered
        ? 1
        : 2;
  }
  if (!/^(0|[1-9]\d{0,4})$/.test(value)) return null;
  const limit = Number(value);
  return limit <= 10000 ? limit : null;
}

export function requireTrialLimit(owner: string | null = null): number {
  const limit = configuredTrialLimit(
    process.env,
    owner?.startsWith("user:") ?? false,
  );
  if (limit === null) throw new DomainError("trial_limit_invalid");
  if (owner?.startsWith("user:") && limit > 0)
    return Math.min(10000, limit + requireTrialLimit());
  return limit;
}
