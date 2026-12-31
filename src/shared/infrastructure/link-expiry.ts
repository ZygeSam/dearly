import "server-only";
import { DomainError } from "@/shared/domain/errors";
import { parseLinkDuration } from "@/shared/domain/duration";

// Development retains the previously approved three-day test default.
// Hosted environments must explicitly choose an approved policy.
export function configuredLinkDuration(env = process.env): number | null {
  const explicit = env.LETTER_LINK_EXPIRY;
  if (explicit !== undefined && explicit !== "")
    return parseLinkDuration(explicit);
  if (
    env.NODE_ENV === "production" ||
    env.APP_ENV === "staging" ||
    env.APP_ENV === "production"
  )
    return null;
  return parseLinkDuration("3d");
}

export function requireLinkDuration(): number {
  const duration = configuredLinkDuration();
  if (duration === null) throw new DomainError("not_configured");
  return duration;
}
