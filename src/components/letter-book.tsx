"use client";
import { Tableau, hasTableau } from "./tableaux";
import Image from "next/image";
import {
  Maximize2,
  Flower2,
  TrainFront,
  Snowflake,
  Landmark,
} from "lucide-react";
import { useState, useRef, useEffect, useId } from "react";
import type { PublicLetter } from "@/lib/contracts";
import { coverStyle } from "./keepsake-file";
import { ReadingView } from "./reading-view";
import { fitPages } from "./letter-pages";
import s from "./letter-book.module.css";
export function BookCover({
  letter,
  open,
  reduce,
  memento,
}: {
  letter: PublicLetter;
  open: () => void;
  reduce: boolean;
  memento: string;
}) {
  const art = coverStyle(letter);
  const illustrationId = useId().replace(/:/g, "");
  const [attempt, retry] = useState(0);
  const coverSrc = art.image + (attempt === 1 ? "?retry=1" : "");
  const Motif =
    letter.revealKey === "a-thousand-roses"
      ? Flower2
      : letter.revealKey === "north-pole-express"
        ? TrainFront
        : letter.revealKey?.startsWith("christmas-")
          ? Snowflake
          : Landmark;
  const [unfolded, showPage] = useState(false);
  const miniature = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (unfolded) miniature.current?.focus({ preventScroll: true });
  }, [unfolded]);
  const [angle, turn] = useState(0),
    [opening, start] = useState(false);
  const [dragging, drag] = useState(false);
  const pointer = useRef<{ x: number; y: number; id: number } | null>(null),
    ignore = useRef(false),
    timer = useRef<number>(undefined),
    button = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    button.current?.focus({ preventScroll: true });
    button.current?.scrollIntoView({ block: "nearest" });
    return () => clearTimeout(timer.current);
  }, []);
  function unfold() {
    if (opening || unfolded) return;
    if (reduce) {
      turn(180);
      showPage(true);
      return;
    }
    start(true);
    turn(180);
    timer.current = window.setTimeout(() => showPage(true), 860);
  }
  return (
    <section className={s.book}>
      <div className={s.binding} data-spread={opening || unfolded}>
        <div
          className={s.inside}
          style={{ backgroundColor: art.paper }}
          aria-hidden="true"
        >
          <div className={s.thumbnail}>
            <ReadingView letter={letter} />
          </div>
        </div>
        <div
          className={s.endpaper}
          aria-hidden="true"
          style={{
            transform: "rotateY(" + (180 - angle) + "deg)",
            transitionDuration: opening ? "860ms" : dragging ? "0ms" : "250ms",
            backgroundColor: art.paper,
            borderColor: art.color,
          }}
        >
          <div
            style={{
              backgroundImage:
                attempt < 2
                  ? "url(" + coverSrc + ")"
                  : "linear-gradient(145deg," + art.color + ",#dbb577)",
              backgroundPosition: "50% " + art.focus + "%",
            }}
          />
          <span>{letter.recipientDisplayName}</span>
        </div>
        {unfolded && (
          <button
            ref={miniature}
            type="button"
            className={s.expand}
            onClick={open}
            aria-label="Read full letter"
          />
        )}
        <button
          type="button"
          ref={button}
          disabled={unfolded}
          aria-hidden={unfolded}
          className={s.cover}
          aria-label="Open letter"
          style={{
            backgroundColor: art.color,
            transform: "rotateY(-" + angle + "deg)",
            transitionDuration: opening ? "860ms" : dragging ? "0ms" : "250ms",
          }}
          onPointerDown={(e) => {
            if (opening || !e.isPrimary || e.button !== 0) return;
            ignore.current = false;
            drag(true);
            pointer.current = { x: e.clientX, y: e.clientY, id: e.pointerId };
            e.currentTarget.setPointerCapture(e.pointerId);
          }}
          onPointerMove={(e) => {
            const p = pointer.current;
            if (!p || p.id !== e.pointerId) return;
            const dx = p.x - e.clientX;
            if (Math.abs(dx) > 7) ignore.current = true;
            if (!reduce) turn(Math.min(110, Math.max(0, dx * 0.46)));
          }}
          onPointerCancel={() => {
            drag(false);
            pointer.current = null;
            turn(0);
          }}
          onPointerUp={(e) => {
            const p = pointer.current;
            if (!p || p.id !== e.pointerId) return;
            drag(false);
            pointer.current = null;
            const dx = p.x - e.clientX;
            if (dx > 50 && dx > Math.abs(e.clientY - p.y)) {
              ignore.current = true;
              unfold();
            } else turn(0);
          }}
          onClick={(e) => {
            if (!e.detail || !ignore.current) unfold();
            ignore.current = false;
          }}
        >
          <svg
            className={s.coverFallback}
            aria-hidden="true"
            viewBox="0 0 320 440"
            preserveAspectRatio="xMidYMid slice"
          >
            <rect width="320" height="440" fill={art.ink} />
            <circle
              cx="160"
              cy="135"
              r="98"
              fill={art.color}
              stroke="#ffdc99"
              strokeWidth="1"
            />
            <circle
              cx="160"
              cy="135"
              r="82"
              fill="none"
              stroke="#ffdc99"
              strokeDasharray="2 7"
            />
            <path d="M100 102h120v78H100z" fill="#ffebbc" />
            <path d="m100 102 60 46 60-46" fill="#d2995c" />
            <path d="m100 180 60-46 60 46" fill="#f8d99e" />
            <circle cx="160" cy="143" r="13" fill="#913e35" />
            <path d="M18 18H302V422H18Z" fill="none" stroke="#ffdc99" />
          </svg>
          {attempt < 2 && (
            <Image
              unoptimized
              loading="eager"
              fetchPriority="high"
              key={coverSrc}
              className={s.coverPhoto}
              src={coverSrc}
              alt=""
              width={680}
              height={920}
              draggable={false}
              style={{ objectPosition: "50% " + art.focus + "%" }}
              onError={() => retry((a) => Math.min(a + 1, 2))}
            />
          )}
          {letter.revealKey && hasTableau(letter.revealKey) && (
            <svg
              className={s.frontispiece}
              viewBox="0 0 480 288"
              aria-hidden="true"
              preserveAspectRatio="xMidYMid slice"
            >
              <Tableau
                name={letter.revealKey}
                lit={0}
                id={illustrationId}
                accent={letter.revealConfig?.accentColor}
              />
            </svg>
          )}
          <small>
            {letter.revealConfig?.greeting || "A private letter for"}
          </small>
          <strong>{letter.recipientDisplayName}</strong>
          <span aria-hidden style={{ backgroundColor: art.color }}>
            {memento ? (
              <Motif size={28} />
            ) : (
              Array.from(letter.recipientDisplayName.trim())[0]
            )}
          </span>
          {memento && <small>{memento}</small>}
          <em>From {letter.senderDisplayName}</em>
        </button>
      </div>
      {unfolded && (
        <button type="button" onClick={open} className={s.readMore}>
          <Maximize2 size={15} />
          Open full size
        </button>
      )}
      {!unfolded && (
        <>
          <button className="btn btn-primary" onClick={unfold}>
            Open my letter
          </button>
          <p>Tap the cover or swipe left to open</p>
        </>
      )}
    </section>
  );
}
export function LetterBook({ letter }: { letter: PublicLetter }) {
  const [pages, split] = useState<string[]>([letter.message]);
  const [page, setPage] = useState(0);
  const [paged, mode] = useState(true);
  const [back, reverse] = useState(false);
  const text = useRef<HTMLParagraphElement>(null);
  const touch = useRef<{ x: number; y: number } | null>(null);
  const scrollPage = useRef(0);
  const offsets = useRef<number[]>([0]);
  const hint = useId();
  const multi = pages.length > 1;
  const index = Math.min(page, pages.length - 1);
  const flipping = multi && paged;

  useEffect(() => {
    const el = text.current;
    if (!el) return;
    let live = true;
    function measure() {
      if (!live || !el || !el.clientWidth || !el.clientHeight) return;
      const probe = el.cloneNode(false) as HTMLElement;
      probe.removeAttribute("tabindex");
      probe.removeAttribute("id");
      probe.setAttribute("aria-hidden", "true");
      Object.assign(probe.style, {
        position: "absolute",
        visibility: "hidden",
        pointerEvents: "none",
        inset: "0 auto auto 0",
        height: "auto",
        maxHeight: "none",
        minHeight: "0",
        width: el.offsetWidth + "px",
        animation: "none",
        overflow: "auto",
      });
      el.parentElement!.appendChild(probe);
      try {
        const fitted = fitPages(letter.message, (value) => {
          probe.textContent = value;
          return probe.scrollHeight <= el.clientHeight;
        });
        let prefix = "";
        offsets.current = fitted.map((part) => {
          probe.textContent = prefix + "X";
          const offset = Math.max(
            0,
            probe.scrollHeight - parseFloat(getComputedStyle(probe).lineHeight),
          );
          prefix += part;
          return Math.round(offset);
        });
        split(fitted);
        setPage((n) => Math.min(n, fitted.length - 1));
      } finally {
        probe.remove();
      }
    }
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    void document.fonts.ready.then(measure);
    return () => {
      live = false;
      observer.disconnect();
    };
  }, [letter.message]);
  function turn(n: number) {
    if (n < 0 || n >= pages.length) return;
    reverse(n < index);
    setPage(n);
    mode(true);
    if (text.current) text.current.scrollTop = 0;
  }
  function changeMode(next: boolean) {
    if (next === flipping) return;
    const el = text.current;
    if (next) turn(Math.min(scrollPage.current, pages.length - 1));
    else {
      mode(false);
      requestAnimationFrame(() => {
        if (el) el.scrollTop = offsets.current[index] ?? 0;
      });
    }
  }
  function progress() {
    const el = text.current;
    if (!el) return;
    const max = el.scrollHeight - el.clientHeight;
    const ratio = max > 0 ? el.scrollTop / max : 0;
    el.parentElement?.style.setProperty("--read", String(ratio * 100) + "%");
    if (!flipping)
      scrollPage.current =
        ratio >= 0.999
          ? pages.length - 1
          : Math.max(
              0,
              offsets.current.findLastIndex(
                (value) => value <= el.scrollTop + 1,
              ),
            );
  }
  return (
    <section
      className={s.reader}
      aria-label="Letter reader"
      onKeyDown={(e) => {
        if (!multi || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
        const dir = e.key === "ArrowLeft" ? -1 : e.key === "ArrowRight" ? 1 : 0;
        if (dir) {
          e.preventDefault();
          turn((flipping ? index : scrollPage.current) + dir);
        }
      }}
    >
      {multi && (
        <div className={s.bar} role="group" aria-label="Reading mode">
          <button
            type="button"
            aria-pressed={!flipping}
            onClick={() => changeMode(false)}
          >
            Scroll
          </button>
          <button
            type="button"
            aria-pressed={flipping}
            onClick={() => changeMode(true)}
          >
            Pages
          </button>
        </div>
      )}
      <div className={s.panel} role="region" aria-label="Letter text">
        {flipping && (
          <div className={s.meter} aria-hidden="true">
            <i style={{ width: ((index + 1) / pages.length) * 100 + "%" }} />
          </div>
        )}
        <ReadingView
          letter={letter}
          body={
            <div
              className={s.viewport}
              data-scroll={multi && !flipping}
              data-multi={multi}
            >
              <p
                className="letter-message"
                tabIndex={multi ? 0 : undefined}
                ref={text}
                aria-describedby={multi ? hint : undefined}
                onScroll={progress}
                onTouchStart={(e) => {
                  const t = e.touches[0];
                  touch.current =
                    e.touches.length === 1
                      ? { x: t.clientX, y: t.clientY }
                      : null;
                }}
                onTouchCancel={() => {
                  touch.current = null;
                }}
                onTouchEnd={(e) => {
                  const start = touch.current;
                  touch.current = null;
                  if (!start || !multi || window.getSelection()?.toString())
                    return;
                  const t = e.changedTouches[0],
                    dx = start.x - t.clientX,
                    dy = start.y - t.clientY;
                  if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.6)
                    turn(
                      (flipping ? index : scrollPage.current) +
                        (dx > 0 ? 1 : -1),
                    );
                }}
              >
                <span
                  key={flipping ? index : -1}
                  className={flipping ? (back ? s.back : s.next) : undefined}
                >
                  {flipping ? pages[index] : letter.message}
                </span>
              </p>
            </div>
          }
        />
      </div>
      {multi && (
        <>
          <p className={s.hint} id={hint}>
            Swipe sideways or use the left and right arrow keys to turn pages.
          </p>
          {flipping && (
            <div className={s.bar}>
              <button
                type="button"
                disabled={!index}
                onClick={() => turn(index - 1)}
              >
                Previous
              </button>
              <span className={s.counter} role="status" aria-atomic="true">
                Page {index + 1} of {pages.length}
              </span>
              <button
                type="button"
                disabled={index === pages.length - 1}
                onClick={() => turn(index + 1)}
              >
                Next
              </button>
            </div>
          )}
        </>
      )}
    </section>
  );
}
