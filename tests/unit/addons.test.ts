import { describe, expect, it } from "vitest";
import { sanitizeAddonMetadata } from "@/modules/addons/public";

describe("add-on metadata sanitization", () => {
  it("sanitizes custom-hook and custom-cover metadata", () => {
    expect(
      sanitizeAddonMetadata("custom-hook", {
        hook: "  Dear friend  ",
        punchline: "You stayed when it mattered.",
        extra: "ignored",
      }),
    ).toEqual({
      hook: "Dear friend",
      punchline: "You stayed when it mattered.",
    });

    expect(
      sanitizeAddonMetadata("custom-cover", {
        title: "Our Year",
        accent: "invalid-color",
      }),
    ).toEqual({ title: "Our Year", accent: "evergreen" });
  });

  it("bounds memory-timeline entries and enforces licensed music tracks", () => {
    expect(
      sanitizeAddonMetadata("licensed-music", { track: "unlicensed-mp3" }),
    ).toEqual({ track: "warm-hearth-piano" });

    const many = Array.from({ length: 20 }, (_, i) => ({
      date: `2026-01-${i + 1}`,
      title: `Moment ${i + 1}`,
      note: "Memory",
    }));
    const cleaned = sanitizeAddonMetadata("memory-timeline", { entries: many });
    expect((cleaned.entries as unknown[]).length).toBe(12);
  });
});
