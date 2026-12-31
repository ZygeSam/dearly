import { describe, expect, it } from "vitest";
import {
  defaultRevealForTemplate,
  revealDirectionByKey,
  sanitizeRevealConfig,
} from "@/modules/reveals/public";

describe("reveal marketplace domain helpers", () => {
  it("maps all 63 reveals to their 5 creative directions and maps legacy templates", () => {
    expect(Object.keys(revealDirectionByKey).length).toBe(63);
    expect(defaultRevealForTemplate("wax-seal")).toBe("break-the-seal");
    expect(defaultRevealForTemplate("frosted-window")).toBe("wipe-to-discover");
    expect(defaultRevealForTemplate("christmas-tree")).toBe("snow-globe");
  });

  it("sanitizes personalization config safely", () => {
    expect(
      sanitizeRevealConfig({
        greeting: "  Today, the kingdom celebrates you.  ",
        recipientTitle: "Her Majesty",
        accentColor: "#b8860b",
        paperStyle: "parchment",
      }),
    ).toEqual({
      greeting: "Today, the kingdom celebrates you.",
      recipientTitle: "Her Majesty",
      accentColor: "#b8860b",
      paperStyle: "parchment",
    });

    expect(
      sanitizeRevealConfig({
        accentColor: "javascript:alert(1)",
        paperStyle: "unknown",
      }),
    ).toEqual({});
  });
});
