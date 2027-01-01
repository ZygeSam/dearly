"use client";
import { useState, useRef, useEffect } from "react";
import { Star, Snowflake } from "lucide-react";
import { FrostCanvas, type FrostControl } from "./frost-pane";
import themes from "./christmas.json";
import s from "./christmas.module.css";
export function ChristmasStory({
  id,
  recipient,
  finish,
  skip,
}: {
  id: string;
  recipient: string;
  finish: (token: string) => void;
  skip: () => void;
}) {
  const theme = themes.find((t) => t.key === id)!;
  const [lit, setLit] = useState<string[]>([]);
  const [distance, move] = useState(0);
  const frost = useRef<FrostControl>(null);
  const [chosen, choose] = useState("");
  const { mode, choices } = theme;
  const ready =
    mode === "light"
      ? lit.length === choices.length
      : mode === "rub" || mode === "slide"
        ? distance === 100
        : !!chosen;
  const token = chosen || lit.join(" / ") || choices[0];
  useEffect(() => {
    if (!ready) return;
    const timer = window.setTimeout(
      () => finish(token),
      matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 950,
    );
    return () => clearTimeout(timer);
  }, [ready, finish, token]);
  function collect(token: string) {
    if (mode === "rub") return frost.current?.clearStrip();
    if (mode === "slide") return move(100);
    if (mode !== "light") return choose(token);
    const next = [...lit, token];
    setLit(next);
  }
  return (
    <section
      className={s.stage}
      data-christmas={id}
      onPointerMove={(e) => {
        if (
          e.pointerType !== "mouse" ||
          matchMedia("(prefers-reduced-motion: reduce)").matches
        )
          return;
        const el = e.currentTarget,
          r = el.getBoundingClientRect(),
          x = (e.clientX - r.left) / r.width,
          y = (e.clientY - r.top) / r.height;
        el.style.setProperty("--x", x * 100 + "%");
        el.style.setProperty("--y", y * 100 + "%");
        el.style.setProperty("--dx", (x - 0.5) * 18 + "px");
        el.style.setProperty("--dy", (y - 0.5) * 14 + "px");
      }}
    >
      <div
        className={s.photo}
        style={{ backgroundImage: "url(" + theme.image + ")" }}
      />
      <div className={s.snow} aria-hidden>
        {Array.from({ length: 14 }, (_, i) => (
          <i
            key={i}
            style={{
              left: ((i * 37) % 100) + "%",
              animationDelay: -i * 0.63 + "s",
              animationDuration: 6 + (i % 5) + "s",
            }}
          />
        ))}
      </div>
      {mode === "rub" && (
        <FrostCanvas
          wide
          className={s.frost}
          control={frost}
          onProgress={move}
        />
      )}
      {mode === "light" && (
        <div className={s.stars} aria-hidden>
          {choices.map((c, i) => (
            <Star
              key={c}
              style={{
                marginTop: i === 1 ? 0 : 50,
                fill: lit.includes(c) ? "gold" : "transparent",
              }}
            />
          ))}
        </div>
      )}
      <div className={s.panel}>
        <small>Christmas for {recipient}</small>
        <h2>{theme.name}</h2>
        <p>{theme.tagline}</p>
        {mode === "slide" && (
          <div className={s.track}>
            <Snowflake
              aria-hidden
              style={{
                left: "calc(" + distance + "% - " + distance * 0.24 + "px)",
              }}
            />
            <input
              aria-label={theme.tagline}
              type="range"
              value={distance}
              onChange={(e) => {
                const n = +e.target.value;
                move(n);
              }}
            />
          </div>
        )}
        {mode === "light" && (
          <span role="status">{lit.length} of 3 complete</span>
        )}
        {mode === "rub" && (
          <progress aria-label="Frost cleared" value={distance} max="100" />
        )}
        <div className={s.actions}>
          {choices.map((c) => (
            <button
              type="button"
              key={c}
              aria-pressed={mode === "choose" ? chosen === c : undefined}
              disabled={lit.includes(c) || ready}
              onClick={() => collect(c)}
            >
              {mode === "rub"
                ? "Clear the frost"
                : mode === "slide"
                  ? "Complete the journey"
                  : c}
            </button>
          ))}
        </div>
        {ready && <span role="status">Opening cover?</span>}
        <button type="button" className={s.skip} onClick={skip}>
          Skip to letter
        </button>
      </div>
    </section>
  );
}
