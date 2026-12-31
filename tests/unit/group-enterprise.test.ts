import { describe, expect, it } from "vitest";
import { parseBulkRecipients } from "@/modules/group-enterprise/public";

describe("enterprise bulk recipient parser", () => {
  it("parses valid CSV lines, deduplicates emails, and skips malformed entries", () => {
    const raw = `
      Ada Lovelace, ADA@example.org, Thank you
      Ada Duplicate, ada@example.org, Duplicate email
      Invalid Row Missing Email
      Grace Hopper, grace@example.org
      Bad Email, not-an-email, note
      Too long, ${"a".repeat(260)}@example.org, note
      Double dot, a..b@example.org, note
    `;
    const parsed = parseBulkRecipients(raw, "consent");
    expect(parsed).toEqual([
      {
        name: "Ada Lovelace",
        email: "ada@example.org",
        consentBasis: "consent",
        note: "Thank you",
      },
      {
        name: "Grace Hopper",
        email: "grace@example.org",
        consentBasis: "consent",
        note: "",
      },
    ]);
  });
});
