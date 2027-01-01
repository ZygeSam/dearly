export const memberships = [
  {
    name: "Basic",
    letters: 5,
    groups: 2,
    enterprise: 1,
    extras: 0,
    NGN: [1500, 14400, 4000],
    USD: [1, 9.6, 2.7],
  },
  {
    name: "Standard",
    letters: 15,
    groups: 5,
    enterprise: 2,
    extras: 3,
    NGN: [7000, 67200, 18900],
    USD: [5, 48, 13.5],
  },
  {
    name: "Premium",
    letters: 25,
    groups: 15,
    enterprise: 7,
    extras: 6,
    NGN: [13000, 124800, 35100],
    USD: [10, 96, 27],
  },
] as const;
export const mediaPaused = (code: string) =>
  [
    "voice-note",
    "licensed-music",
    "video-message",
    "extra-photo-pack",
  ].includes(code);
export const tierName = (tier?: string) =>
  tier === "classic"
    ? "Basic"
    : tier === "signature"
      ? "Premium"
      : tier === "prestige"
        ? "Paid"
        : tier;
