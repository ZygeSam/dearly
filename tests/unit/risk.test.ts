import { describe, expect, it } from "vitest";
import {
  extractSubnetPrefix,
  normalizeEmailForRisk,
} from "@/modules/safety/public";

describe("risk domain helpers", () => {
  it("normalizes plus tags and Gmail dot/domain aliases", () => {
    expect(normalizeEmailForRisk("  Jane.Doe+ref1@Gmail.com ")).toBe(
      "janedoe@gmail.com",
    );
    expect(normalizeEmailForRisk("j.a.n.e.doe+2@googlemail.com")).toBe(
      "janedoe@gmail.com",
    );
    expect(normalizeEmailForRisk("Alex.Smith+promo@example.org")).toBe(
      "alex.smith@example.org",
    );
  });

  it("extracts IPv4 /24 and IPv6 /48 prefixes while ignoring loopback/untrusted values", () => {
    expect(extractSubnetPrefix("192.0.2.42")).toBe("v4:192.0.2.0/24");
    expect(extractSubnetPrefix("102.89.44.201")).toBe("v4:102.89.44.0/24");
    expect(extractSubnetPrefix("2001:db8:abcd:0012::1")).toBe(
      "v6:2001:0db8:abcd::/48",
    );
    expect(extractSubnetPrefix("127.0.0.1")).toBeNull();
    expect(extractSubnetPrefix("::1")).toBeNull();
    expect(extractSubnetPrefix("local-untrusted")).toBeNull();
    expect(extractSubnetPrefix("not-an-ip")).toBeNull();
  });
});
