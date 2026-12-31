"use client";
import { useEffect, useRef } from "react";
import { revealDirectionByKey } from "@/modules/reveals/public";
import type { PublicLetter } from "@/lib/contracts";

type Theme = "hearts" | "snow" | "stars" | "flowers" | "confetti" | "post";
export function cardMotion(letter: PublicLetter): Theme {
  const key = letter.revealKey ?? "",
    mood = revealDirectionByKey[key];
  if (/rose|butterfly|garden|kindness/.test(key)) return "flowers";
  if (/christmas-|snow-globe|north-pole|wipe-to-discover/.test(key))
    return "snow";
  if (mood === "romantic") return "hearts";
  if (mood === "royal" || mood === "magical" || mood === "cinematic")
    return "stars";
  if (mood === "playful" && key !== "break-the-seal") return "confetti";
  if (
    letter.template === "frosted-window" ||
    letter.template === "christmas-tree" ||
    letter.occasion === "christmas"
  )
    return "snow";
  return letter.occasion === "birthday"
    ? "confetti"
    : letter.occasion === "gratitude"
      ? "flowers"
      : "hearts";
}
const palettes = {
  hearts: ["#ed9c95", "#b34659", "#ffdb9d"],
  snow: ["#fcffff", "#a5daee", "#d7ebff"],
  flowers: ["#e98689", "#e2ad52", "#f6c0a4"],
  stars: ["#ffcf68", "#fff6cc", "#d4a65e"],
  confetti: ["#f29a83", "#efbf53", "#63b9a4", "#a699cf"],
};
function color(hex: string) {
  return [1, 3, 5]
    .map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .concat(1);
}
function key(t: number, s: number[]) {
  return { t, s, i: { x: [0.55], y: [1] }, o: { x: [0.25], y: [0.1] } };
}
function polygon(points: number[][], fill: string) {
  const zero = points.map(() => [0, 0]);
  return [
    { ty: "sh", ks: { a: 0, k: { c: true, v: points, i: zero, o: zero } } },
    { ty: "fl", c: { a: 0, k: color(fill) }, o: { a: 0, k: 100 }, r: 1 },
  ];
}
function motif(theme: Exclude<Theme, "post">) {
  if (theme === "confetti")
    return [
      [-3, -8],
      [3, -8],
      [3, 8],
      [-3, 8],
    ];
  return Array.from({ length: theme === "stars" ? 8 : 48 }, (_, i) => {
    const a = (2 * Math.PI * i) / (theme === "stars" ? 8 : 48);
    if (theme === "hearts")
      return [
        9 * Math.sin(a) ** 3,
        -0.55 *
          (13 * Math.cos(a) -
            5 * Math.cos(a * 2) -
            2 * Math.cos(a * 3) -
            Math.cos(a * 4)),
      ];
    const r =
      theme === "snow"
        ? [12, 2, 3, 5, 3, 5, 3, 2][i % 8]
        : theme === "flowers"
          ? 6 + 3 * Math.cos(6 * a)
          : i % 2
            ? 3
            : 12;
    return [r * Math.sin(a), r * Math.cos(a)];
  });
}
function animation(theme: Theme) {
  const post = theme === "post";
  const layers = Array.from({ length: post ? 3 : 18 }, (_, i) => {
    const side = i % 2 ? 1 : -1,
      x = 200 + side * (135 + ((i * 17) % 52)),
      y = 65 + ((i * 37) % 170);
    const start = (i % 6) * 2;
    const fall = theme === "snow" || theme === "confetti";
    const scale = 65 + ((i * 23) % 58);
    const shapes =
      theme === "post"
        ? [
            polygon(
              [
                [-45, -29],
                [45, -29],
                [0, 4],
              ],
              "#e9bc79",
            ),
            polygon(
              [
                [-45, 29],
                [0, -5],
                [45, 29],
              ],
              "#f5d5a4",
            ),
            polygon(
              [
                [-45, -29],
                [45, -29],
                [45, 29],
                [-45, 29],
              ],
              "#fff1ce",
            ),
          ][i]
        : polygon(motif(theme), palettes[theme][i % palettes[theme].length]);
    const pos = post
      ? [key(0, [55, 67, 0]), key(24, [65, 49, 0]), key(48, [55, 67, 0])]
      : theme === "stars"
        ? [key(start, [x, y, 0]), key(62, [x, y - 16, 0])]
        : [
            key(start, [x, fall ? y - 120 : y + 60, 0]),
            key(30, [x - side * 22, y, 0]),
            key(63, [x + side * 8, fall ? y + 131 : y - 98, 0]),
          ];
    return {
      ty: 4,
      ind: i + 1,
      nm: theme,
      ip: 0,
      op: post ? 48 : 65,
      st: 0,
      sr: 1,
      shapes,
      ks: {
        a: { a: 0, k: [0, 0, 0] },
        p: { a: 1, k: pos },
        o: post
          ? { a: 0, k: 100 }
          : {
              a: 1,
              k: [
                key(start, [0]),
                key(start + 10, [100]),
                key(40, [95]),
                key(63, [0]),
              ],
            },
        s: { a: 0, k: post ? [100, 100, 100] : [scale, scale, 100] },
        r: {
          a: 1,
          k: post
            ? [key(0, [-8]), key(24, [7]), key(48, [-8])]
            : [
                key(start, [0]),
                key(64, [
                  side *
                    (theme === "hearts"
                      ? 25
                      : theme === "confetti"
                        ? 340
                        : 125),
                ]),
              ],
        },
      },
    };
  });
  return {
    v: "5.12.2",
    fr: 30,
    ip: 0,
    op: post ? 48 : 65,
    w: post ? 120 : 400,
    h: post ? 120 : 300,
    assets: [],
    layers,
  };
}
export function Flourish({ theme }: { theme: Theme }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const pref = matchMedia("(prefers-reduced-motion: reduce)");
    let live = true,
      stop: (() => void) | undefined;
    function halt() {
      if (pref.matches) {
        live = false;
        stop?.();
      }
    }
    if (pref.matches) return;
    pref.addEventListener("change", halt);
    void import("lottie-web")
      .then(({ default: lottie }) => {
        if (!live || !ref.current) return;
        const a = lottie.loadAnimation({
          container: ref.current,
          renderer: "svg",
          loop: theme === "post",
          autoplay: true,
          animationData: animation(theme),
        });
        if (theme !== "post") a.setSpeed(0.76);
        stop = () => a.destroy();
      })
      .catch(() => {});
    return () => {
      live = false;
      pref.removeEventListener("change", halt);
      stop?.();
    };
  }, [theme]);
  return (
    <div
      aria-hidden
      ref={ref}
      data-motion={theme}
      style={{
        position: "absolute",
        inset: 0,
        pointerEvents: "none",
        zIndex: 4,
      }}
    />
  );
}
