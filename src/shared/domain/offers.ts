export const memberships = [
  {
    name: "Basic",
    letters: 5,
    extras: 0,
    NGN: [1500, 14400, 4000],
    USD: [1, 6],
  },
  {
    name: "Standard",
    letters: 15,
    extras: 3,
    NGN: [7000, 67200, 18900],
    USD: [5, 36],
  },
  {
    name: "Premium",
    letters: 25,
    extras: 6,
    NGN: [13000, 124800, 35100],
    USD: [10, 64],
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
