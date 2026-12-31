import { useId } from "react";
import s from "./worlds.module.css";
export const worlds = [
  "a-thousand-roses",
  "north-pole-express",
  "museum-of-kindness",
];
export function Landscape({
  kind,
  step,
  chosen = 0,
}: {
  kind: string;
  step: number;
  chosen?: number;
}) {
  const id = useId().replace(/:/g, "");
  const winter = kind === worlds[1],
    rose = kind === worlds[0];
  const pair = winter
    ? ["#061937", "#60a7ad"]
    : rose
      ? ["#281330", "#ed897e"]
      : ["#233842", "#d99c64"];
  return (
    <svg className={s.land} viewBox="0 0 600 400" aria-hidden="true">
      <defs>
        <linearGradient id={id + "sky"} x2="0" y2="1">
          <stop stopColor={pair[0]} />
          <stop offset="1" stopColor={pair[1]} />
        </linearGradient>
        <radialGradient id={id + "lit"}>
          <stop stopColor="#fff5c5" />
          <stop offset="1" stopColor="#ffca76" stopOpacity="0" />
        </radialGradient>
        <g id={id + "bloom"}>
          <path
            d="M0 8Q-34 6 -32 -17Q-8 -18 0 8M0 5Q20 -15 30 -6Q22 10 0 5"
            fill="#589378"
          />
          <circle r="17" fill="#8e153e" />
          {[0, 90, 180, 270].map((a) => (
            <path
              key={a}
              transform={"rotate(" + a + ")"}
              d="M-14 4Q-20 -21 7 -15Q-10 -10 -7 6Z"
              fill="#ed6883"
              stroke="#ffb2af"
              strokeWidth="1.5"
            />
          ))}
          <path d="M-6 2Q-1 -11 6 0Q5 8 -2 6Q5 3 0 0Z" fill="#ffbc9a" />
        </g>
        <g id={id + "pine"}>
          <path d="M0 0L-28 68H-16L-44 112H44L16 68H28Z" fill="#12374a" />
          <path
            d="M0 0L-20 50L0 37L18 50Z M-16 68L-35 96L-4 76L34 98L16 68Z"
            fill="#ceeafa"
          />
        </g>
      </defs>
      <rect width="600" height="400" fill={"url(#" + id + "sky)"} />
      {Array.from({ length: 54 }, (_, i) => (
        <circle
          key={i}
          cx={(i * 173) % 600}
          cy={(i * 73) % 230}
          r={i % 4 === 0 ? 2 : 1}
          fill="#ffefcf"
          opacity=".75"
        />
      ))}
      {winter ? (
        <>
          <circle cx="455" cy="72" r="44" fill="#fff4cf" />
          <path
            d="M0 220L130 75L220 155L300 55L455 198L543 105L600 155V350H0"
            fill="#7892b4"
          />
          <path
            d="M78 133L130 75L188 128L126 105Z M230 143L300 55L390 137L314 100L300 130L285 96Z"
            fill="#e6f6ff"
          />
          <g className={step === 1 ? s.journey : undefined}>
            {Array.from({ length: 14 }, (_, i) => (
              <use
                key={i}
                href={"#" + id + "pine"}
                x={i * 59 - 48}
                y={112 + ((i * 53) % 80)}
              />
            ))}
          </g>
          <path d="M0 250Q300 185 600 248V400H0" fill="#cce3ef" />
          <path d="M0 321H600M0 331H600" stroke="#1e374b" strokeWidth="5" />
          <g
            className={s.train}
            style={{
              transform:
                step >= 2
                  ? "translateX(490px)"
                  : step
                    ? "translateX(36px)"
                    : "translateX(0px)",
            }}
          >
            <rect
              x="-22"
              y="196"
              width="294"
              height="104"
              rx="12"
              fill="#a32e39"
              stroke="#ffbf72"
              strokeWidth="4"
            />
            {[6, 73, 140, 207].map((x) => (
              <rect
                key={x}
                x={x}
                y="211"
                width="48"
                height="47"
                rx="6"
                fill="#ffd685"
              />
            ))}
            <path
              d="M295 295V163H404V203H475V155H519V206H542V295Z"
              fill="#132938"
              stroke="#efac64"
              strokeWidth="5"
            />
            <path
              d="M279 167V151H418V167M462 155V135H532V155M295 255H542V275H295"
              fill="#c9413e"
            />
            <rect
              x="313"
              y="180"
              width="70"
              height="59"
              rx="7"
              fill="#ffdf93"
            />
            <circle cx="544" cy="226" r="52" fill={"url(#" + id + "lit)"} />
            {[26, 92, 238, 325, 397, 469, 523].map((x) => (
              <g key={x}>
                <circle
                  cx={x}
                  cy="296"
                  r="25"
                  fill="#192e40"
                  stroke="#edb069"
                  strokeWidth="5"
                />
                <circle cx={x} cy="296" r="8" fill="#bd4140" />
              </g>
            ))}
            {[0, 1, 2, 3].map((i) => (
              <circle
                key={i}
                cx={495 - i * 32}
                cy={116 - i * 24}
                r={15 + i * 6}
                fill="#f0ffff"
                opacity=".55"
              />
            ))}
          </g>
          {step >= 2 && (
            <g>
              <rect x="210" y="156" width="180" height="136" fill="#8b4430" />
              <path d="M178 175L300 72L422 175Z" fill="#fff9eb" />
              <rect x="271" y="200" width="58" height="92" fill="#ffd56a" />
              <circle cx="300" cy="234" r="100" fill={"url(#" + id + "lit)"} />
            </g>
          )}
          {Array.from({ length: 60 }, (_, i) => (
            <circle
              key={i}
              cx={(i * 83) % 600}
              cy={(i * 97) % 370}
              r={1 + (i % 3)}
              className={s.snow}
              style={{ animationDelay: -i / 7 + "s" }}
              fill="white"
            />
          ))}
        </>
      ) : rose ? (
        <>
          <circle cx="300" cy="122" r="58" fill="#ffecbc" />
          <circle cx="300" cy="122" r="145" fill={"url(#" + id + "lit)"} />
          <path
            d="M0 212Q180 175 300 230Q500 140 600 206V400H0"
            fill="#153f40"
          />
          <path d="M277 224H323L488 400H104Z" fill="#c58878" />
          {[0, 1].map((side) => (
            <g
              key={side}
              transform={side ? "translate(600 0) scale(-1 1)" : ""}
            >
              <path
                d="M95 400V208Q95 20 300 20"
                stroke="#162b30"
                strokeWidth="34"
                fill="none"
              />
              {Array.from({ length: 28 }, (_, i) => (
                <use
                  key={i}
                  href={"#" + id + "bloom"}
                  transform={
                    "translate(" +
                    (93 +
                      Math.max(0, 190 - i * 15) ** 2 / 180 +
                      Math.sin(i * 4) * 22) +
                    " " +
                    (24 + 13 * i) +
                    ") scale(" +
                    (0.6 + (i % 5) / 6) +
                    ")"
                  }
                />
              ))}
              <g
                className={s.gate}
                style={{ transform: step ? "translateX(-185px)" : "none" }}
              >
                {[122, 155, 188, 221, 254, 287].map((x) => (
                  <path
                    key={x}
                    d={
                      "M" +
                      x +
                      " 354V" +
                      (182 - (x - 122) * 0.36) +
                      "l-6 12h12l-6 -12"
                    }
                    stroke="#372238"
                    strokeWidth="6"
                    fill="#f4d39b"
                  />
                ))}
                <path
                  d="M109 182L300 112V350H109Z"
                  fill="#28112955"
                  stroke="#f6c58b"
                  strokeWidth="5"
                />
              </g>
              {Array.from({ length: 18 }, (_, i) => (
                <use
                  key={i}
                  href={"#" + id + "bloom"}
                  transform={
                    "translate(" +
                    ((i * 83) % 204) +
                    " " +
                    (278 + i * 7) +
                    ") scale(" +
                    (0.8 + i / 14) +
                    ")"
                  }
                />
              ))}
            </g>
          ))}
          {step >= 1 &&
            [0, 1, 2].map((i) => (
              <g
                key={i}
                transform={
                  "translate(" +
                  (198 + i * 102) +
                  " " +
                  (215 + (i % 2) * 30) +
                  ")"
                }
              >
                <circle
                  r="70"
                  fill={"url(#" + id + "lit)"}
                  opacity={chosen === i ? 1 : 0.3}
                />
                <use
                  href={"#" + id + "bloom"}
                  transform={"scale(" + (chosen === i ? 2.1 : 1.4) + ")"}
                />
              </g>
            ))}
        </>
      ) : (
        <>
          <path d="M0 0H600L504 87H96Z" fill="#13252c" />
          <path d="M0 400V296H600V400" fill="#be875c" />
          {[0, 1, 2, 3, 4, 5, 6].map((i) => (
            <path
              key={i}
              d={"M300 205L" + (i * 156 - 170) + " 420"}
              stroke="#7b5744"
              strokeWidth="2"
            />
          ))}
          <path d="M235 296H365L446 400H154Z" fill="#873b34" />
          {[0, 1, 2].map((i) => (
            <g key={i} transform={"translate(" + (120 + 180 * i) + " 0)"}>
              <path
                d="M-82 307V131A82 82 0 0 1 82 131V307Z"
                fill="#152a34"
                stroke="#be9665"
                strokeWidth="6"
              />
              <path
                d="M0 44L-87 282H87Z"
                fill="#ffdf96"
                opacity={step && chosen === i ? 0.45 : 0.08}
              />
              <path d="M-60 250H60L71 317H-71Z" fill="#ead0a6" />
              <rect x="-41" y="271" width="82" height="17" fill="#a66e44" />
              <circle
                cy="187"
                r="80"
                fill={"url(#" + id + "lit)"}
                opacity={step && chosen === i ? 1 : 0.25}
              />
              <g fill="#d99c56" stroke="#ffedba" strokeWidth="4">
                {i === 0 ? (
                  <path d="M-44 172H31V209Q0 247 -44 209Z M31 180Q76 173 31 207 M-22 161Q-37 144 -19 127 M6 161Q-9 144 7 127" />
                ) : i === 1 ? (
                  <path d="M-45 144H45V224H-45Z M-30 210L-7 171L10 191L24 170L38 210Z" />
                ) : (
                  <path d="M-45 174Q0 119 45 174L0 217Z M-45 174V226H45V174" />
                )}
              </g>
            </g>
          ))}
        </>
      )}
    </svg>
  );
}
