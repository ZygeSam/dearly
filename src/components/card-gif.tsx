"use client";
import { useState, useEffect } from "react";
import type { PublicLetter } from "@/lib/contracts";
import { coverStyle } from "./keepsake-file";
async function render(letter: PublicLetter, caption: string) {
  const { GIFEncoder, quantize, applyPalette } = await import("gifenc");
  const gif = GIFEncoder(),
    art = coverStyle(letter),
    img = new Image();
  let hasImg = false;
  try {
    img.src = art.image;
    await img.decode();
    hasImg = img.width > 0 && img.height > 0;
  } catch {
    hasImg = false;
  }
  const c = document.createElement("canvas");
  c.width = 400;
  c.height = 460;
  const ctx = c.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw Error();
  const ratio = hasImg ? Math.max(300 / img.width, 372 / img.height) : 1,
    w = hasImg ? img.width * ratio : 300,
    h = hasImg ? img.height * ratio : 372;
  for (let i = 0; i <= 24; i++) {
    const t = (1 - Math.cos((Math.PI * i) / 24)) / 2,
      angle = t * 2.8;
    ctx.fillStyle = "#133831";
    ctx.fillRect(0, 0, 400, 460);
    ctx.save();
    ctx.translate(50 + t * 110, 44 + t * 47);
    ctx.scale(1 - t * 0.27, 1 - t * 0.27);
    ctx.fillStyle = art.paper;
    ctx.fillRect(0, 0, 300, 372);
    ctx.fillStyle = art.ink;
    ctx.textAlign = "center";
    ctx.font = "italic 26px Georgia";
    ctx.fillText("dearly.", 150, 64);
    ctx.font = "bold 28px Georgia";
    const chars = Array.from(caption.trim() || "Thinking of you"),
      lines: string[] = [];
    let line = "";
    for (const char of chars) {
      if (ctx.measureText(line + char).width > 240) {
        const split = line.lastIndexOf(" ");
        lines.push(split > 0 ? line.slice(0, split) : line);
        line = split > 0 ? line.slice(split + 1) : "";
      }
      line += char;
    }
    lines.push(line);
    lines.forEach((l, j) =>
      ctx.fillText(l, 150, 185 + (j - (lines.length - 1) / 2) * 35, 244),
    );
    ctx.font = "36px Georgia";
    ctx.fillText("\u2665", 150, 330);
    ctx.save();
    ctx.transform(Math.cos(angle), 0, 0, 1, 0, 0);
    ctx.beginPath();
    ctx.rect(0, 0, 300, 372);
    ctx.clip();
    if (hasImg) {
      ctx.drawImage(img, (300 - w) / 2, ((372 - h) * art.focus) / 100, w, h);
    } else {
      ctx.fillStyle = art.color;
      ctx.fillRect(0, 0, 300, 372);
    }
    ctx.fillStyle = "rgba(0,0,0," + (0.06 + 0.3 * Math.sin(angle)) + ")";
    ctx.fillRect(0, 0, 300, 372);
    ctx.strokeStyle = "#ffe4ae";
    ctx.lineWidth = 2;
    ctx.strokeRect(10, 10, 280, 352);
    ctx.restore();
    const shade = ctx.createLinearGradient(0, 0, 42, 0);
    shade.addColorStop(0, "#26180355");
    shade.addColorStop(1, "#26180300");
    ctx.fillStyle = shade;
    ctx.fillRect(0, 0, 42, 372);
    ctx.restore();
    const pixels = ctx.getImageData(0, 0, 400, 460).data,
      palette = quantize(pixels, 128);
    gif.writeFrame(applyPalette(pixels, palette), 400, 460, {
      palette,
      repeat: 0,
      delay: i === 24 ? 3000 : i === 0 ? 900 : 80,
    });
    await new Promise((r) => setTimeout(r, 0));
  }
  gif.finish();
  return new File([new Uint8Array(gif.bytes())], "Dearly-card.gif", {
    type: "image/gif",
  });
}
export function CardGif({ letter }: { letter: PublicLetter }) {
  const [caption, set] = useState("Thinking of you"),
    [busy, wait] = useState(false),
    [result, save] = useState<{ file: File; url: string }>(),
    [error, fail] = useState("");
  useEffect(
    () => () => {
      if (result) URL.revokeObjectURL(result.url);
    },
    [result],
  );
  return (
    <details className="card-gif">
      <summary>Make a shareable GIF</summary>
      <p>
        Only the artwork and your caption appear. Your private letter and link
        stay out of the GIF.
      </p>
      <label>
        Caption
        <input
          maxLength={48}
          value={caption}
          disabled={busy}
          onChange={(e) => {
            set(e.target.value);
            save(undefined);
          }}
        />
      </label>
      <button
        className="btn btn-primary"
        disabled={busy || !caption.trim()}
        onClick={async () => {
          wait(true);
          fail("");
          try {
            const file = await render(letter, caption);
            save({ file, url: URL.createObjectURL(file) });
          } catch {
            fail(
              "Could not create your GIF. Try again with an internet connection.",
            );
          } finally {
            wait(false);
          }
        }}
      >
        {busy ? "Making your GIF..." : "Create GIF"}
      </button>
      {error && <p role="alert">{error}</p>}
      {result && (
        <>
          <a
            className="btn btn-secondary"
            download={result.file.name}
            href={result.url}
          >
            Save GIF
          </a>
          {navigator.canShare?.({ files: [result.file] }) && (
            <button
              className="btn btn-secondary"
              onClick={() =>
                navigator
                  .share({ files: [result.file] })
                  .catch(() =>
                    fail("Sharing stopped. You can still save the GIF."),
                  )
              }
            >
              Share GIF
            </button>
          )}
        </>
      )}
    </details>
  );
}
