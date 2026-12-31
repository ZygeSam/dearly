import { describe, expect, it } from "vitest";
import {
  computeCommissionMinor,
  isValidReferralCode,
  normalizeReferralCode,
} from "@/modules/referrals/public";

describe("referral domain helpers", () => {
  it("normalizes and validates referral codes", () => {
    expect(normalizeReferralCode("  DRL-Ab12  ")).toBe("drl-ab12");
    expect(isValidReferralCode("drl-ab12")).toBe(true);
    expect(isValidReferralCode("ambassador-2026")).toBe(true);
    expect(isValidReferralCode("ab")).toBe(false);
    expect(isValidReferralCode("-badstart")).toBe(false);
    expect(isValidReferralCode("bad space")).toBe(false);
    expect(isValidReferralCode("a".repeat(25))).toBe(false);
  });

  it("computes integer floor commissions in minor units", () => {
    expect(computeCommissionMinor(100000, 1000)).toBe(10000); // 10%
    expect(computeCommissionMinor(75000, 1000)).toBe(7500);
    expect(computeCommissionMinor(999, 1000)).toBe(99); // floor
    expect(computeCommissionMinor(100000, 20)).toBe(200); // 0.2%
    expect(computeCommissionMinor(100000, 50)).toBe(500); // 0.5%
    expect(computeCommissionMinor(0, 1000)).toBe(0);
    expect(computeCommissionMinor(-500, 1000)).toBe(0);
  });
});
