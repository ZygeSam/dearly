import { Tableau, hasTableau } from "./tableaux";
import christmas from "./christmas.json";
import { Landscape, worlds } from "./landscape";
import { useId } from "react";
import {
  Crown,
  Castle,
  DoorOpen,
  Mail,
  Armchair,
  Feather,
  Scroll,
  Star,
  Waves,
  Flower2,
  Music,
  PenLine,
  Globe,
  Orbit,
  Gift,
  CloudRain,
  KeyRound,
  BookOpen,
  Leaf,
  Snowflake,
  Sun,
  Flame,
  Disc,
  Map,
  Drama,
  Package,
  Keyboard,
  Rocket,
  TrainFront,
  Send,
  Lightbulb,
  Clock,
  Puzzle,
  Heart,
  CircleDot,
  Wind,
  UserRound,
  Phone,
  Diamond,
  Sparkles,
} from "lucide-react";
import { revealDirectionByKey } from "@/modules/reveals/public";
import s from "./unfold.module.css";
const icons = [
  Crown,
  Castle,
  DoorOpen,
  Mail,
  Armchair,
  Feather,
  Scroll,
  Star,
  Waves,
  Flower2,
  Music,
  PenLine,
  Globe,
  Orbit,
  Gift,
  CloudRain,
  KeyRound,
  BookOpen,
  Leaf,
  Snowflake,
  Sun,
  Flame,
  Disc,
  Map,
  Drama,
  Package,
  Keyboard,
  Rocket,
  TrainFront,
  Send,
  Lightbulb,
  Clock,
  Gift,
  Puzzle,
  Heart,
  CircleDot,
  Wind,
  UserRound,
  Phone,
  Diamond,
];
const palettes = {
  royal: ["#421530", "#9b3547", "#ffc66b"],
  romantic: ["#123856", "#368789", "#ffe5af"],
  magical: ["#172b48", "#655797", "#ffdd9e"],
  cinematic: ["#220f2c", "#89324c", "#ffca87"],
  playful: ["#0b4646", "#42927c", "#ffe5ab"],
};
export function RevealArt({
  revealKey,
  lit = 0,
  accent,
}: {
  revealKey: string;
  lit?: number;
  accent?: string;
}) {
  const id = useId().replace(/:/g, ""),
    dir = revealDirectionByKey[revealKey] ?? "playful",
    index = Object.keys(revealDirectionByKey).indexOf(revealKey),
    Mark = icons[index] ?? Sparkles;
  const theme = christmas.find((t) => t.key === revealKey);
  if (theme)
    return (
      <svg
        className={s.scene}
        viewBox="0 0 480 288"
        aria-hidden="true"
        preserveAspectRatio="xMidYMid slice"
      >
        <image
          href={theme.image}
          width="480"
          height="288"
          preserveAspectRatio="xMidYMid slice"
        />
      </svg>
    );
  if (worlds.includes(revealKey))
    return <Landscape kind={revealKey} step={0} />;
  if (hasTableau(revealKey))
    return (
      <svg
        className={s.scene}
        viewBox="0 0 480 288"
        aria-hidden="true"
        preserveAspectRatio="xMidYMid slice"
      >
        <Tableau name={revealKey} lit={lit} id={id} accent={accent} />
      </svg>
    );
  const [dark, light, gold] = palettes[dir];
  const ocean = revealKey === "message-in-a-bottle",
    book = revealKey === "enchanted-book",
    theatre = revealKey === "grand-theatre",
    royal = dir === "royal";

  const emblem =
    !royal && !theatre && !ocean && !book && revealKey !== "break-the-seal";
  const gift =
    revealKey.includes("gift") ||
    revealKey === "music-box" ||
    revealKey === "hidden-treasure";
  const glass =
    revealKey === "snow-globe" ||
    revealKey === "enchanted-mirror" ||
    revealKey === "wipe-to-discover";
  const sky = [
    "written-in-the-stars",
    "another-galaxy",
    "the-portal",
    "moment-in-time",
    "sky-letter",
  ].includes(revealKey);
  return (
    <svg
      className={s.scene}
      viewBox="0 0 480 288"
      aria-hidden="true"
      data-step={lit}
      preserveAspectRatio="xMidYMid slice"
    >
      <defs>
        <radialGradient id={id}>
          <stop stopColor={light} />
          <stop offset="1" stopColor={dark} />
        </radialGradient>
        <linearGradient id={id + "p"} x2=".3" y2="1">
          <stop stopColor="#fff9dd" />
          <stop offset="1" stopColor="#e1b476" />
        </linearGradient>
        <linearGradient id={id + "v"}>
          <stop stopColor="#4e1228" />
          <stop offset=".5" stopColor="#bd4051" />
          <stop offset="1" stopColor="#5a1024" />
        </linearGradient>
      </defs>
      <path fill={"url(#" + id + ")"} d="M0 0H480V288H0Z" />
      <circle
        cx="240"
        cy="144"
        r="105"
        stroke={accent || gold}
        strokeOpacity={accent ? ".94" : ".36"}
        fill="none"
      />
      <circle
        cx="240"
        cy="144"
        r="96"
        stroke={gold}
        strokeDasharray="1 6"
        fill="none"
      />
      <g className={s.stars}>
        {Array.from({ length: 52 }, (_, i) => (
          <g
            key={i}
            transform={
              "translate(" +
              ((i * 157 + index * 23 + 480) % 480) +
              " " +
              ((i * i * 19) % 277) +
              ")"
            }
          >
            <path
              d="M0 -7Q1 0 5 0Q0 1 0 7Q-1 0 -5 0Q0 -1 0 -7"
              fill={gold}
              opacity={i % 3 ? 0.55 : 0.95}
              transform={"scale(" + (i % 4 === 0 ? 1 : 0.36) + ")"}
            />
          </g>
        ))}
      </g>
      {(ocean || dir === "romantic") && (
        <>
          <circle cx="240" cy="117" r="65" fill="#ffdc9e" />
          {[0, 1, 2, 3, 4].map((i) => (
            <path
              key={i}
              d="M-60 165Q0 141 60 165T180 165T300 165T420 165T540 165V310H-60Z"
              transform={"translate(" + (i % 2 ? -48 : 0) + " " + i * 25 + ")"}
              stroke="#ffebbe"
              strokeOpacity=".62"
              fill={i % 2 ? dark : light}
            />
          ))}
        </>
      )}
      {royal &&
        [0, 1].map((i) => (
          <g
            key={i}
            transform={i ? "translate(480 0) scale(-1 1)" : ""}
            stroke={gold}
            fill="none"
          >
            <path
              d="M32 288V112Q32 30 164 0M45 288V112Q45 39 177 0"
              opacity=".55"
            />
            <path d="M153 245Q64 213 103 83" />
            {Array.from({ length: 9 }, (_, j) => (
              <path
                key={j}
                d="M0 0Q-22 -10 -20 -30Q-3 -21 0 0Q0 -20 15 -29Q19 -8 0 0"
                transform={
                  "translate(" +
                  (92 + (j - 2) ** 2 * 1.3) +
                  " " +
                  (110 + j * 16) +
                  ") rotate(" +
                  (j * 9 - 14) +
                  ")"
                }
                fill={gold}
                opacity=".75"
                stroke="none"
              />
            ))}
          </g>
        ))}
      <ellipse cx="240" cy="231" rx="94" ry="10" fill="#120e29" opacity=".23" />
      <g className={s.object}>
        {ocean ? (
          <g transform="rotate(31 240 144)">
            <rect
              className={s.cork}
              x="221"
              y="42"
              width="38"
              height="45"
              rx="6"
              fill="#b77848"
            />
            <path
              d="M216 63H264V107Q293 118 293 144V212Q293 230 275 230H205Q187 230 187 212V144Q187 117 216 107Z"
              fill="#86ccc7"
              fillOpacity=".65"
              stroke="#f4ffed"
              strokeWidth="3"
            />
            <path
              d="M215 69H266M202 146V208"
              stroke="white"
              strokeWidth="6"
              strokeLinecap="round"
              opacity=".72"
            />
            <rect
              x="213"
              y="129"
              width="51"
              height="88"
              rx="9"
              fill="#ffebbe"
            />
            <path d="M212 169H265" stroke="#b73642" strokeWidth="9" />
          </g>
        ) : book ? (
          <g fill={"url(#" + id + "p)"} stroke="#b28758" strokeWidth="3">
            <path d="M240 214Q186 189 123 205V83Q178 58 240 95Q302 58 357 83V205Q294 189 240 214V95" />
            {[0, 1, 2, 3].map((i) => (
              <path
                key={i}
                d="M146 109Q179 100 218 119M262 119Q301 100 334 109"
                transform={"translate(0 " + i * 18 + ")"}
                fill="none"
              />
            ))}
            <path
              className={s.page}
              d="M240 214Q294 189 357 205V83Q302 58 240 95Z"
              fill="#fff3d4"
              opacity=".53"
            />
          </g>
        ) : emblem ? (
          <g>
            {gift ? (
              <g>
                <rect
                  x="148"
                  y="113"
                  width="184"
                  height="114"
                  rx="6"
                  fill="#bc3a48"
                  stroke="#fcdaa1"
                  strokeWidth="3"
                />
                <path d="M226 116H254V226H226Z" fill={gold} />
                <g className={s.lid}>
                  <path
                    d="M240 109C101 73 201 3 240 109C279 3 379 73 240 109Z"
                    stroke={gold}
                    strokeWidth="12"
                    fill="none"
                  />
                  <rect
                    x="136"
                    y="98"
                    width="208"
                    height="30"
                    rx="5"
                    fill="#de6257"
                    stroke={gold}
                    strokeWidth="3"
                  />
                </g>
              </g>
            ) : glass ? (
              <g>
                <circle
                  cx="240"
                  cy="132"
                  r="94"
                  fill="#b8e3ee"
                  fillOpacity=".32"
                  stroke="#fff"
                  strokeWidth="3"
                />
                <path
                  d="M161 115Q170 75 210 59"
                  stroke="#fff"
                  strokeOpacity=".8"
                  strokeWidth="8"
                  strokeLinecap="round"
                  fill="none"
                />
                <path
                  d="M180 207H300L320 241H160Z"
                  fill={"url(#" + id + "p)"}
                />
                <path
                  d="M164 181Q198 155 240 179T316 181Q239 250 164 181"
                  fill="#f6f5ed"
                />
              </g>
            ) : sky ? (
              <g fill="none" stroke={gold}>
                {[24, 89, 155].map((n) => (
                  <ellipse
                    key={n}
                    cx="240"
                    cy="144"
                    rx="119"
                    ry="45"
                    transform={"rotate(" + n + " 240 144)"}
                  />
                ))}
                <circle cx="240" cy="144" r="63" fill={dark} strokeWidth="3" />
                <circle cx="341" cy="191" r="9" fill={gold} />
              </g>
            ) : (
              <g transform={"rotate(" + ((index % 5) - 2) * 4 + " 240 144)"}>
                <rect
                  x="158"
                  y="49"
                  width="164"
                  height="189"
                  rx="11"
                  fill={"url(#" + id + "p)"}
                />
                <rect
                  x="168"
                  y="59"
                  width="144"
                  height="169"
                  rx="6"
                  fill={dark}
                  stroke={light}
                  strokeWidth="3"
                />
                <path
                  d="M194 79H286M194 209H286"
                  stroke={gold}
                  strokeWidth="2"
                />
                <path
                  d="M240 70L249 79L240 88L231 79ZM240 200L249 209L240 218L231 209Z"
                  fill={gold}
                />
              </g>
            )}
            <g className={s.mark}>
              {gift && (
                <circle
                  cx="240"
                  cy="165"
                  r="29"
                  fill={dark}
                  stroke={gold}
                  strokeWidth="3"
                />
              )}
              <Mark
                x={gift ? 220 : 198}
                y={gift ? 145 : glass ? 92 : 102}
                width={gift ? 40 : 84}
                height={gift ? 40 : 84}
                strokeWidth={1.25}
                color={glass ? "#fff7db" : gold}
              />
            </g>
          </g>
        ) : (
          <g transform={"rotate(" + ((index % 5) - 2) * 2 + " 240 151)"}>
            <rect
              x="135"
              y="87"
              width="210"
              height="135"
              rx="7"
              fill={"url(#" + id + "p)"}
            />
            <path
              d="M136 219L240 139L344 219"
              fill="#ffe8ba"
              stroke="#cc985f"
            />
            <path
              d="M135 91L229 167Q240 176 251 167L345 91"
              fill="#b88958"
              opacity=".5"
            />
            <path
              d="M135 88L229 160Q240 169 251 160L345 88"
              fill="#fff3d4"
              stroke="#e0be87"
            />
            <g className={s.seal}>
              <circle
                cx="240"
                cy="154"
                r="30"
                fill={accent || light}
                stroke={gold}
                strokeWidth="3"
              />
              <circle cx="240" cy="154" r="25" fill={dark} />
              <Mark
                x="225"
                y="139"
                width="30"
                height="30"
                color={gold}
                strokeWidth="1.45"
              />
            </g>
          </g>
        )}
        {royal && (
          <path
            d="M197 70L186 32L219 53L240 20L261 53L294 32L283 70ZM198 77H282"
            fill={gold}
            stroke={gold}
            strokeWidth="4"
            strokeLinejoin="round"
          />
        )}
      </g>
      {theatre &&
        [0, 1].map((i) => (
          <g key={i} transform={i ? "translate(480 0) scale(-1 1)" : ""}>
            <g className={s.curtain}>
              {[0, 1, 2, 3, 4].map((j) => (
                <path
                  key={j}
                  d="M0 0H68Q57 96 19 174L51 288H0Z"
                  transform={"translate(" + j * 34 + " 0)"}
                  fill={"url(#" + id + "v)"}
                />
              ))}
              <path
                d="M0 180Q60 193 153 173"
                fill="none"
                stroke={gold}
                strokeWidth="9"
              />
            </g>
          </g>
        ))}
    </svg>
  );
}
