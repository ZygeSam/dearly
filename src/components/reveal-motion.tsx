"use client";
import { useEffect, useRef } from "react";
const reduced = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
export function WinterScene({
  globe,
  stage,
}: {
  globe: boolean;
  stage: number;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || reduced() || !window.WebGL2RenderingContext) return;
    let active = true,
      dispose: (() => void) | undefined;
    void import("./winter-scene")
      .then(({ winter }) => {
        if (active) dispose = winter(el, globe);
      })
      .catch(() => {
        el.style.opacity = "0";
      });
    return () => {
      active = false;
      dispose?.();
    };
  }, [globe]);
  return (
    <canvas
      aria-hidden
      ref={ref}
      data-step={stage}
      style={{
        position: "absolute",
        inset: 0,
        width: "100%",
        height: "100%",
        opacity: 0,
        borderRadius: 18,
        transition: "opacity .45s",
        background: "radial-gradient(ellipse at 50% 65%,#30595e,#102337 72%)",
      }}
    />
  );
}
export function useRevealMotion(phase: string, reduce: boolean) {
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (reduce || reduced()) return;
    let active = true,
      stop: (() => void) | undefined;
    void import("gsap")
      .then(({ gsap }) => {
        if (!active || !root.current) return;
        const el = root.current;
        const ctx = gsap.context(() => {
          const tl = gsap.timeline({
            defaults: { ease: "power3.out", clearProps: "transform,opacity" },
          });
          const heading = el.querySelectorAll(".reveal-intro > *");
          const cover = el.querySelector('[aria-label="Open letter"]');
          const text = el.querySelector('[aria-label="Letter text"]');
          if (phase === "cover" && cover)
            tl.from(cover.parentElement, {
              rotationY: -14,
              y: 14,
              duration: 0.94,
              ease: "back.out(1.2)",
            });
          else if (phase === "read" && text)
            tl.from(text, { opacity: 0, y: 16, duration: 0.74 });
          else if (phase === "intro" && heading.length)
            tl.from(heading, {
              opacity: 0,
              y: 10,
              stagger: 0.08,
              duration: 0.65,
            });
          else if (phase === "opening") {
            const stars = el.querySelectorAll(".art-star");
            if (stars.length)
              tl.to(stars, {
                scale: 2.4,
                rotation: 130,
                opacity: 0,
                stagger: 0.08,
                duration: 0.88,
              });
          }
        }, el);
        stop = () => ctx.revert();
      })
      .catch(() => {});
    return () => {
      active = false;
      stop?.();
    };
  }, [phase, reduce]);
  return root;
}
