import christmas from "./christmas.json";
import type { PublicLetter } from "@/lib/contracts";
const themes: Record<
  string,
  { image: string; ink: string; paper: string; focus: number; keys: string[] }
> = {
  alpine: {
    image: "/covers/alpine-8459280.webp",
    ink: "#304661",
    paper: "#f2f4fa",
    focus: 52,
    keys: ["snow-globe"],
  },
  train: {
    image: "/covers/train-19648034.webp",
    ink: "#7e2d32",
    paper: "#f2f6fa",
    focus: 64,
    keys: ["north-pole-express", "midnight-express"],
  },
  rose: {
    image: "/covers/rose-6596442.webp",
    ink: "#88243f",
    paper: "#fff1f3",
    focus: 55,
    keys: ["a-thousand-roses", "rose-petal-reveal", "handwritten-confession"],
  },
  gallery: {
    image: "/covers/gallery-4916257.webp",
    ink: "#385671",
    paper: "#eff4f8",
    focus: 49,
    keys: ["museum-of-kindness", "enchanted-mirror"],
  },
  winter: {
    image: "/covers/winter-35584241.webp",
    ink: "#28543c",
    paper: "#f8f5e8",
    focus: 46,
    keys: ["christmas-tree"],
  },
  night: {
    image: "/covers/night-5191867.webp",
    ink: "#413a68",
    paper: "#f4f2fc",
    focus: 48,
    keys: [
      "written-in-the-stars",
      "another-galaxy",
      "sky-letter",
      "the-portal",
    ],
  },
  forest: {
    image: "/covers/forest-6017053.webp",
    ink: "#30543c",
    paper: "#f1f6e9",
    focus: 48,
    keys: ["firefly-messenger", "enchanted-book"],
  },
  ocean: {
    image: "/covers/ocean-6943098.webp",
    ink: "#125662",
    paper: "#eaf7f6",
    focus: 55,
    keys: ["message-in-a-bottle", "across-the-distance"],
  },
  castle: {
    image: "/covers/castle-33646357.webp",
    ink: "#673628",
    paper: "#fcf0df",
    focus: 37,
    keys: [
      "royal-dispatch",
      "crown-ceremony",
      "palace-gates",
      "royal-invitation",
      "empty-throne",
      "golden-decree",
    ],
  },
  party: {
    image: "/covers/party-37896231.webp",
    ink: "#7c365d",
    paper: "#fff1f7",
    focus: 47,
    keys: ["guess-who", "piece-by-piece"],
  },
  keys: {
    image: "/covers/keys-4160132.webp",
    ink: "#304a44",
    paper: "#f7f3e7",
    focus: 70,
    keys: ["the-typewriter"],
  },
  stage: {
    image: "/covers/stage-6899765.webp",
    ink: "#772032",
    paper: "#fff5e9",
    focus: 42,
    keys: ["grand-theatre", "red-carpet"],
  },
  gift: {
    image: "/covers/gift-7561034.webp",
    ink: "#714322",
    paper: "#fff6e7",
    focus: 61,
    keys: ["precious-gift", "impossible-gift-box", "special-delivery"],
  },
  frost: {
    image: "/covers/frost-14716541.webp",
    ink: "#364c61",
    paper: "#eef5fc",
    focus: 42,
    keys: [
      "frosted-window",
      "wipe-to-discover",
      "window-message",
      "shattered-reality",
    ],
  },
  wings: {
    image: "/covers/wings-2447124.webp",
    ink: "#703058",
    paper: "#fcf0f7",
    focus: 54,
    keys: ["butterfly-transformation"],
  },
  beacon: {
    image: "/covers/beacon-30528005.webp",
    ink: "#763d39",
    paper: "#fff0e8",
    focus: 39,
    keys: ["the-lighthouse"],
  },
  seal: {
    image: "/covers/seal-10834122.webp",
    ink: "#743b2e",
    paper: "#fbf1e2",
    focus: 52,
    keys: ["wax-seal", "break-the-seal", "kings-scribe"],
  },
  compass: {
    image: "/covers/compass-14436272.webp",
    ink: "#684b24",
    paper: "#fff7df",
    focus: 40,
    keys: ["secret-map", "hidden-treasure", "moment-in-time"],
  },
  music: {
    image: "/covers/music-10222326.webp",
    ink: "#653933",
    paper: "#fdf1e6",
    focus: 56,
    keys: ["music-box"],
  },
  village: {
    image: "/covers/village-30407453.webp",
    ink: "#4d392d",
    paper: "#fff4df",
    focus: 45,
    keys: ["christmas"],
  },
  phone: {
    image: "/covers/phone-13796737.webp",
    ink: "#594130",
    paper: "#faf0e6",
    focus: 50,
    keys: ["unexpected-call"],
  },
  bubble: {
    image: "/covers/bubble-12956135.webp",
    ink: "#365049",
    paper: "#f0f9f3",
    focus: 51,
    keys: ["bubble-pop"],
  },
};
for (const t of christmas) themes[t.key] = { ...t, keys: [t.key], focus: 50 };
const index = new Map(
  Object.entries(themes).flatMap(([name, t]) =>
    t.keys.map((key) => [key, name] as const),
  ),
);
export function stationery(l: PublicLetter) {
  const fallback =
    l.template === "wax-seal"
      ? (
          {
            christmas: "village",
            birthday: "party",
            love: "rose",
            friendship: "wings",
            gratitude: "forest",
            other: "seal",
          } as const
        )[l.occasion]
      : index.get(l.template);
  const id = (l.revealKey && index.get(l.revealKey)) || fallback || "seal";
  const art = themes[id];
  const style = l.revealConfig?.paperStyle;
  const paper =
    style === "midnight"
      ? "#132d37"
      : style === "parchment"
        ? "#f7e7c9"
        : style === "blush"
          ? "#fff0ed"
          : art.paper;
  return { ...art, id, paper, ink: style === "midnight" ? "#fff2d9" : art.ink };
}
