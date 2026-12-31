"use client";
import { useEffect, useRef, useState } from "react";
import { Heart, Snowflake, TreePine } from "lucide-react";
import { gsap } from "gsap";
import { Flourish } from "./flourish";
import s from "./group-reveal.module.css";

export function GroupReveal({
  group,
  onRead,
}: {
  group: { recipientName: string; template: string; contributions: unknown[] };
  onRead: () => void;
}) {
  const stage = useRef<HTMLElement>(null);
  const timeline = useRef<gsap.core.Timeline | null>(null);
  const [opening, start] = useState(false);
  const count = group.contributions.length;
  const frost = group.template === "frosted-window",
    christmas = group.template === "christmas-tree";
  const Seal = frost ? Snowflake : christmas ? TreePine : Heart;
  useEffect(
    () => () => {
      timeline.current?.kill();
    },
    [],
  );
  function open() {
    if (!stage.current || timeline.current) return;
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return onRead();
    start(true);
    const q = gsap.utils.selector(stage.current);
    timeline.current = gsap
      .timeline({ onComplete: onRead, defaults: { ease: "power2.out" } })
      .timeScale(0.72)
      .to(q("[data-seal]"), { scale: 1.22, rotation: -14, duration: 0.16 })
      .to(q("[data-seal]"), { opacity: 0, scale: 0.3, duration: 0.16 })
      .to(
        q("[data-flap]"),
        { rotationX: 180, duration: 0.48, ease: "power2.inOut" },
        "-=.08",
      )
      .set(q("[data-flap]"), { zIndex: 0 }, "-=.24")
      .to(
        q("[data-paper]"),
        {
          yPercent: -72,
          xPercent: (i: number) =>
            count === 1 ? 0 : i === 0 ? -22 : i === 1 ? 22 : 0,
          rotation: (i: number) =>
            count === 1 ? 0 : i === 0 ? -13 : i === 1 ? 13 : 0,
          stagger: 0.09,
          duration: 0.6,
          ease: "back.out(1.3)",
        },
        "-=.06",
      )
      .to(q("[data-envelope]"), { y: 38, duration: 0.55 }, "<")
      .to(
        q("[data-scene]"),
        { scale: 1.07, opacity: 0, duration: 0.36 },
        "+=.14",
      );
  }
  return (
    <main ref={stage} className={s.stage} data-template={group.template}>
      <div data-scene>
        <p className={s.label}>A group letter</p>
        <h1>For {group.recipientName}</h1>
        <p>
          {count === 1
            ? "One note, written just for you."
            : count + " notes, gathered just for you."}
        </p>
        <button
          className={s.open}
          onClick={open}
          disabled={opening}
          aria-label="Open group letter"
        >
          <span className={s.scene} aria-hidden>
            <Flourish
              key={String(opening)}
              theme={
                opening ? "confetti" : frost || christmas ? "snow" : "stars"
              }
            />
            <span className={s.envelope} data-envelope>
              <span className={s.flap} data-flap />
              {Array.from({ length: Math.min(count, 3) }, (_, i) => (
                <span className={s.paper} data-paper key={i}>
                  <Heart size={20} fill="currentColor" />
                </span>
              ))}
              <span className={s.pocket} />
              <span className={s.seal} data-seal>
                <Seal size={27} />
              </span>
            </span>
          </span>
          <span className={s.action}>
            {opening ? "Opening..." : "Open your letter"}
          </span>
        </button>
      </div>
      <button className={s.skip} onClick={onRead}>
        Skip reveal
      </button>
    </main>
  );
}
