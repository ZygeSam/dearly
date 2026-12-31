import type { Template } from "@/modules/letters/public";

export const revealDirections = [
  "royal",
  "romantic",
  "magical",
  "cinematic",
  "playful",
] as const;

export type RevealDirection = (typeof revealDirections)[number];

export const revealTiers = ["classic", "signature", "prestige"] as const;
export type RevealTier = (typeof revealTiers)[number];

export const directionMeta: Record<
  RevealDirection,
  { label: string; subtitle: string; defaultAccent: string }
> = {
  royal: {
    label: "Royal & Prestigious",
    subtitle: "Make the recipient feel like a VIP",
    defaultAccent: "#b8860b",
  },
  romantic: {
    label: "Romantic & Intimate",
    subtitle: "Make the recipient feel deeply loved",
    defaultAccent: "#9d2235",
  },
  magical: {
    label: "Magical & Mysterious",
    subtitle: "Build curiosity, suspense and wonder",
    defaultAccent: "#3b2f63",
  },
  cinematic: {
    label: "Cinematic & Immersive",
    subtitle: "Make the letter feel like a movie scene",
    defaultAccent: "#15483b",
  },
  playful: {
    label: "Playful & Interactive",
    subtitle: "Let the recipient participate in the reveal",
    defaultAccent: "#0f5257",
  },
};

export type RevealCatalogueItem = {
  key: string;
  number: number;
  name: string;
  direction: RevealDirection;
  tier: RevealTier;
  creditCost: number;
  isFlagship: boolean;
  tagline: string;
  interactionLabel: string;
};

export type RevealConfig = {
  greeting?: string;
  recipientTitle?: string;
  accentColor?: string;
  paperStyle?: "ivory" | "parchment" | "midnight" | "blush";
};

export const paperStyles = ["ivory", "parchment", "midnight", "blush"] as const;

export function sanitizeRevealConfig(
  raw: Record<string, unknown> | undefined,
): RevealConfig {
  if (!raw || typeof raw !== "object") return {};
  const str = (v: unknown, max: number) =>
    typeof v === "string" ? v.trim().slice(0, max) : "";
  const greeting = str(raw.greeting, 100);
  const recipientTitle = str(raw.recipientTitle, 40);
  const accentRaw = str(raw.accentColor, 10);
  const accentColor = /^#[0-9a-fA-F]{6}$/.test(accentRaw)
    ? accentRaw
    : undefined;
  const paperRaw = str(raw.paperStyle, 20);
  const paperStyle = (paperStyles as readonly string[]).includes(paperRaw)
    ? (paperRaw as RevealConfig["paperStyle"])
    : undefined;

  return {
    ...(greeting ? { greeting } : {}),
    ...(recipientTitle ? { recipientTitle } : {}),
    ...(accentColor ? { accentColor } : {}),
    ...(paperStyle ? { paperStyle } : {}),
  };
}

export function defaultRevealForTemplate(template: Template): string {
  switch (template) {
    case "wax-seal":
      return "break-the-seal";
    case "frosted-window":
      return "wipe-to-discover";
    case "christmas-tree":
      return "snow-globe";
  }
}

export const revealDirectionByKey: Record<string, RevealDirection> = {
  "royal-dispatch": "royal",
  "crown-ceremony": "royal",
  "palace-gates": "royal",
  "royal-invitation": "royal",
  "empty-throne": "royal",
  "kings-scribe": "royal",
  "golden-decree": "royal",
  "red-carpet": "royal",
  "message-in-a-bottle": "romantic",
  "rose-petal-reveal": "romantic",
  "music-box": "romantic",
  "handwritten-confession": "romantic",
  "across-the-distance": "romantic",
  "written-in-the-stars": "romantic",
  "precious-gift": "romantic",
  "window-message": "romantic",
  "hidden-treasure": "magical",
  "enchanted-book": "magical",
  "butterfly-transformation": "magical",
  "snow-globe": "magical",
  "enchanted-mirror": "magical",
  "firefly-messenger": "magical",
  "the-portal": "magical",
  "secret-map": "magical",
  "grand-theatre": "cinematic",
  "special-delivery": "cinematic",
  "the-typewriter": "cinematic",
  "another-galaxy": "cinematic",
  "midnight-express": "cinematic",
  "sky-letter": "cinematic",
  "the-lighthouse": "cinematic",
  "moment-in-time": "cinematic",
  "impossible-gift-box": "playful",
  "piece-by-piece": "playful",
  "break-the-seal": "playful",
  "bubble-pop": "playful",
  "wipe-to-discover": "playful",
  "guess-who": "playful",
  "unexpected-call": "playful",
  "shattered-reality": "playful",
  "a-thousand-roses": "romantic",
  "north-pole-express": "cinematic",
  "museum-of-kindness": "magical",
  "christmas-village": "magical",
  "christmas-cookie": "playful",
  "christmas-aurora": "cinematic",
  "christmas-tree": "magical",
  "christmas-sleigh": "cinematic",
  "christmas-workshop": "playful",
  "christmas-star": "royal",
  "christmas-wreath": "romantic",
  "christmas-cane": "playful",
  "christmas-post": "magical",
  "christmas-cocoa": "romantic",
  "christmas-market": "cinematic",
  "christmas-globe": "magical",
  "christmas-book": "romantic",
  "christmas-deer": "cinematic",
  "christmas-candle": "romantic",
  "christmas-angel": "royal",
  "christmas-cabin": "cinematic",
  "christmas-bell": "royal",
  "christmas-socks": "playful",
};
