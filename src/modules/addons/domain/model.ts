export const addonCategories = [
  "personalisation",
  "presentation",
  "media",
  "sharing",
  "keepsake",
] as const;

export type AddonCategory = (typeof addonCategories)[number];

export type AddonCatalogueItem = {
  code: string;
  name: string;
  description: string;
  category: AddonCategory;
  creditCost: number;
  illustrativeUsdCents: number;
  maxPerLetter: number;
  requiresMediaStorage: boolean;
  active: boolean;
};

export type LetterAddon = {
  id: string;
  code: string;
  name: string;
  category: AddonCategory;
  creditsSpent: number;
  metadata: Record<string, unknown>;
  status: "active" | "revoked";
  createdAt: string;
};

export const licensedMusicTracks = [
  "warm-hearth-piano",
  "quiet-snowfall-strings",
  "golden-hour-acoustic",
  "gentle-midnight-chimes",
] as const;

export type TimelineEntry = {
  date: string;
  title: string;
  note?: string;
};

/**
 * Validates and sanitizes add-on payload metadata so arbitrary fields or
 * oversized/HTML-heavy content cannot be stored on a letter.
 */
export function sanitizeAddonMetadata(
  code: string,
  raw: Record<string, unknown> | undefined,
): Record<string, unknown> {
  if (!raw || typeof raw !== "object") return {};
  const str = (v: unknown, max: number) =>
    typeof v === "string" ? v.trim().slice(0, max) : "";

  switch (code) {
    case "custom-hook":
      return {
        hook: str(raw.hook, 120),
        punchline: str(raw.punchline, 160),
      };
    case "custom-cover":
      return {
        title: str(raw.title, 80),
        accent: ["evergreen", "midnight", "ivory", "gold"].includes(
          str(raw.accent, 20),
        )
          ? str(raw.accent, 20)
          : "evergreen",
      };
    case "licensed-music": {
      const track = str(raw.track, 60);
      return {
        track: (licensedMusicTracks as readonly string[]).includes(track)
          ? track
          : licensedMusicTracks[0],
      };
    }
    case "memory-timeline": {
      const items = Array.isArray(raw.entries) ? raw.entries.slice(0, 12) : [];
      const clean: TimelineEntry[] = items
        .filter((item): item is Record<string, unknown> =>
          Boolean(item && typeof item === "object"),
        )
        .map((item) => ({
          date: str(item.date, 40),
          title: str(item.title, 80),
          note: str(item.note, 240),
        }))
        .filter((item) => item.date || item.title);
      return { entries: clean };
    }
    case "extra-recipient":
      return { label: str(raw.label, 80) };
    case "animated-reveal":
      return {
        reducedMotionFallback: true,
        style: ["gentle", "shimmer", "envelope"].includes(str(raw.style, 20))
          ? str(raw.style, 20)
          : "gentle",
      };
    default:
      return {};
  }
}
