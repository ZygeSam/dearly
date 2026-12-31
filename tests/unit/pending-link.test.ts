import { describe, expect, it } from "vitest";
import {
  issueLinkRequest,
  readLinkRequest,
  LINK_REQUEST_SECONDS,
} from "@/modules/identity/infrastructure/pending-link";

describe("browser-bound email links", () => {
  const secret = "synthetic-secret".repeat(3);
  const now = 1_800_000_000_000;
  const email = "sample@example.test";
  it("uses a signed email digest rather than the actual email or token", () => {
    const cookie = issueLinkRequest(secret, email, now);
    expect(cookie).not.toContain(email);
    const pending = readLinkRequest(secret, cookie, now);
    expect(pending?.matchesEmail("SAMPLE@example.test")).toBe(true);
    expect(pending?.matchesEmail("someone-else@example.test")).toBe(false);
  });
  it("rejects expired, malformed, forged, and other-environment requests", () => {
    const cookie = issueLinkRequest(secret, email, now);
    expect(
      readLinkRequest(secret, cookie, now + (LINK_REQUEST_SECONDS - 1) * 1000),
    ).not.toBeNull();
    expect(
      readLinkRequest(secret, cookie, now + LINK_REQUEST_SECONDS * 1000),
    ).toBeNull();
    expect(readLinkRequest(secret, "forged", now)).toBeNull();
    expect(
      readLinkRequest(
        secret,
        cookie.replace(/.$/, cookie.endsWith("a") ? "b" : "a"),
        now,
      ),
    ).toBeNull();
    expect(
      readLinkRequest("different-secret".repeat(3), cookie, now),
    ).toBeNull();
    expect(readLinkRequest(secret, undefined, now)).toBeNull();
  });
});
