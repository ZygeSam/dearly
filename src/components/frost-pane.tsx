"use client";
import {
  useRef,
  useEffect,
  useImperativeHandle,
  type Ref,
  type PointerEvent,
} from "react";
import styles from "./opening-effects.module.css";

export type FrostControl = { clearStrip: () => void };
export function FrostCanvas({
  control,
  onProgress,
  className,
  wide = false,
}: {
  control: Ref<FrostControl>;
  onProgress: (value: number) => void;
  className?: string;
  wide?: boolean;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const last = useRef<[number, number] | null>(null);
  const w = wide ? 360 : 600,
    h = wide ? 180 : 450;
  const checked = useRef(0);
  useEffect(() => {
    const ctx = canvas.current?.getContext("2d", { willReadFrequently: true });
    if (!ctx) return;
    const ice = ctx.createLinearGradient(0, 0, w, h);
    ice.addColorStop(0, "#f3fcff");
    ice.addColorStop(0.5, "#cde7f6e6");
    ice.addColorStop(1, "#a3c6d9");
    ctx.globalCompositeOperation = "source-over";
    ctx.fillStyle = ice;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = "#ffffff91";
    for (let i = 0; i < (w * h) / 36; i++)
      ctx.fillRect(Math.random() * w, Math.random() * h, Math.random() * 3, 1);
    ctx.font = wide ? "18px serif" : "30px serif";
    for (let i = 0; i < (w * h) / 7100; i++)
      ctx.fillText("\u2744", Math.random() * w, Math.random() * h);
    ctx.globalCompositeOperation = "destination-out";
  }, [w, h, wide]);
  function measure(ctx: CanvasRenderingContext2D, release: boolean) {
    const now = performance.now();
    if (!release && now - checked.current < 110) return;
    checked.current = now;
    const pixels = ctx.getImageData(0, 0, w, h).data;
    let remaining = 0;
    for (let i = 3; i < pixels.length; i += 4) if (pixels[i] > 10) remaining++;
    // Clean up tiny edge flecks only after the reader lifts their finger.
    if (release && remaining <= w * h * 0.005) {
      ctx.clearRect(0, 0, w, h);
      onProgress(100);
    } else
      onProgress(Math.min(99, Math.floor(100 * (1 - remaining / (w * h)))));
  }
  useImperativeHandle(control, () => ({
    clearStrip() {
      const ctx = canvas.current?.getContext("2d");
      if (!ctx) return;
      for (let i = 0; i < 3; i++) {
        const strip = ctx.getImageData(0, (i * h) / 3, w, h / 3).data;
        if (strip.some((alpha, index) => index % 4 === 3 && alpha > 10)) {
          ctx.clearRect(0, (i * h) / 3, w, h / 3);
          break;
        }
      }
      measure(ctx, true);
    },
  }));
  function wipe(e: PointerEvent<HTMLCanvasElement>) {
    if (!e.isPrimary || e.button > 0) return;
    const c = e.currentTarget;
    if (e.type === "pointerdown") {
      last.current = null;
      c.setPointerCapture(e.pointerId);
    }
    if (!c.hasPointerCapture(e.pointerId)) return;
    const ctx = c.getContext("2d");
    if (!ctx) return;
    const r = c.getBoundingClientRect(),
      x = ((e.clientX - r.left) * w) / r.width,
      y = ((e.clientY - r.top) * h) / r.height;
    const [a, b] = last.current ?? [x, y];
    last.current = [x, y];
    ctx.lineWidth = wide ? 64 : 94;
    ctx.lineCap = "round";
    ctx.strokeStyle = "black";
    ctx.beginPath();
    ctx.moveTo(a, b);
    ctx.lineTo(x + 0.01, y);
    ctx.stroke();
    measure(ctx, false);
  }
  return (
    <canvas
      ref={canvas}
      className={className}
      width={w}
      height={h}
      aria-hidden
      onPointerDown={wipe}
      onPointerMove={wipe}
      onLostPointerCapture={(e) => {
        if (!e.isPrimary) return;
        last.current = null;
        const ctx = e.currentTarget.getContext("2d");
        if (ctx) measure(ctx, true);
      }}
    />
  );
}
export function FrostPane({
  image,
  control,
  percent,
  onProgress,
}: {
  image: string;
  control: Ref<FrostControl>;
  percent: number;
  onProgress: (n: number) => void;
}) {
  return (
    <div
      className={styles.pane}
      style={{ backgroundImage: "url(" + image + ")" }}
    >
      <FrostCanvas control={control} onProgress={onProgress} />
      <span aria-hidden>
        {percent ? percent + "%" : "Swipe to clear the frost"}
      </span>
    </div>
  );
}
