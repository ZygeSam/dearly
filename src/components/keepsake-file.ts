import { stationery } from "./stationery";
import type { PublicLetter } from "@/lib/contracts";
export function coverStyle(l: PublicLetter) {
  const art = stationery(l);
  const color = l.revealConfig?.accentColor;
  return {
    ...art,
    title: l.revealConfig?.greeting || "A letter for " + l.recipientDisplayName,
    theme: (l.revealKey || l.template).replaceAll("-", " "),
    color:
      color && /^#[0-9a-f]{6}$/i.test(color) && color !== "#783346"
        ? color
        : art.ink,
  };
}
export function keepsake(l: PublicLetter, interactive: boolean, embedded = "") {
  const { title, color, theme, paper, ink, focus } = coverStyle(l);
  const art = /^data:image\/webp;base64,[a-zA-Z0-9+/]+=*$/.test(embedded)
    ? "url(" + embedded + ")"
    : "none";

  const lines = [
    "Dear " + l.recipientDisplayName + ",",
    l.message,
    l.signoff || "With warmth,",
    l.senderDisplayName,
  ];
  if (!interactive) return lines.join("\n\n");
  const esc = (v: string) =>
    v
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;");
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:"><title>Dearly | ${esc(title)}</title><style>
*{box-sizing:border-box}body{margin:0;min-height:100svh;display:grid;place-items:center;background:radial-gradient(ellipse at top,#456557,#102c29);font:19px/1.65 Georgia,serif;padding:18px}
details{width:min(450px,92vw);position:relative;perspective:1600px;color:${ink};background:${paper};border-radius:5px 20px 20px 5px;box-shadow:0 2px #ddd,0 5px #baa98a,0 28px 65px #0006}
summary,article{height:min(78svh,650px);min-height:320px;border-radius:inherit}
summary{cursor:pointer;display:flex;flex-direction:column;align-items:center;justify-content:end;text-align:center;padding:26px;background:linear-gradient(transparent 10%,#091714ee),${art} center ${focus}%/cover,${color};color:white;box-shadow:inset 9px 0 14px #0004;transform-origin:left;outline-offset:6px}
summary::-webkit-details-marker{display:none}summary b{font-size:clamp(25px,6vw,39px);line-height:1.14;margin:18px 0;overflow-wrap:anywhere}small{font:14px system-ui;letter-spacing:.08em}summary span,summary:after{font:600 15px system-ui;background:#fff3d7;color:#173e35;padding:14px 20px;border-radius:40px}
details[open] summary{position:absolute;inset:0;transform:rotateY(-158deg);border-radius:3px 16px 16px 3px;z-index:2}details[open] summary>*{visibility:hidden}
article{padding:clamp(20px,6vw,44px);overflow:auto;white-space:pre-wrap;overflow-wrap:anywhere;box-shadow:inset 10px 0 24px #4321;scrollbar-color:${ink} ${paper}}
article:before{display:block;content:"";height:78px;background:${art} center ${focus}%/cover,${color};border-radius:8px}
p:first-child{font-size:1.42em}p:nth-last-child(-n+2){font-style:italic;margin:0}
@media(min-width:970px){details[open]{translate:48% 0}details[open] summary:after{content:"Close card";transform:rotateY(180deg)}}
@media(max-width:969px){details[open]{margin-top:60px}details[open] summary{height:48px;min-height:0;inset:-58px 0 auto;transform:none;padding:0;background:none;box-shadow:none;justify-content:center}details[open] summary>*{display:none}details[open] summary:after{content:"Close card"}}
@media(prefers-reduced-motion:no-preference){summary,details{transition:transform 1.1s ease,translate 1.1s ease}details[open] article{animation:turn .95s ease-out;transform-origin:left}@keyframes turn{from{transform:rotateY(83deg)}}}
</style><details><summary aria-label="Open or close card"><small>Dearly &middot; ${esc(theme)}</small><b>${esc(title)}</b><span>Open your letter</span></summary><article tabindex="0" aria-label="Letter">${lines.map((x) => "<p>" + esc(x) + "</p>").join("")}</article></details></html>`;
}
async function embeddedArt(l: PublicLetter) {
  try {
    const res = await fetch(coverStyle(l).image, {
      signal: AbortSignal.timeout(4000),
    });
    if (!res.ok) return "";
    const blob = await res.blob();
    return await new Promise<string>((resolve) => {
      const reader = new FileReader();
      reader.onerror = () => resolve("");
      reader.onload = () => resolve(String(reader.result));
      reader.readAsDataURL(blob);
    });
  } catch {
    return "";
  }
}
export async function downloadLetter(l: PublicLetter, interactive: boolean) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(
    new Blob(
      [keepsake(l, interactive, interactive ? await embeddedArt(l) : "")],
      {
        type: interactive
          ? "text/html;charset=utf-8"
          : "text/plain;charset=utf-8",
      },
    ),
  );
  a.download = interactive ? "Dearly-experience.html" : "Dearly-letter.txt";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}
export async function coverImage(l: PublicLetter) {
  const { title, theme, color, image, focus } = coverStyle(l),
    c = document.createElement("canvas");
  c.width = 1080;
  c.height = 1080;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, 1080, 1080);
  const photo = new Image();
  photo.src = image;
  try {
    await photo.decode();
    const side = Math.min(photo.naturalWidth, photo.naturalHeight);
    ctx.drawImage(
      photo,
      (photo.naturalWidth - side) / 2,
      ((photo.naturalHeight - side) * focus) / 100,
      side,
      side,
      0,
      0,
      1080,
      1080,
    );
  } catch {
    /* Solid cover when artwork is unavailable. */
  }
  const shade = ctx.createLinearGradient(0, 0, 0, 1080);
  shade.addColorStop(0, "#09111dbb");
  shade.addColorStop(0.35, "#09111d11");
  shade.addColorStop(0.72, "#09111dbb");
  shade.addColorStop(1, "#09111ded");
  ctx.fillStyle = shade;
  ctx.fillRect(0, 0, 1080, 1080);
  ctx.strokeStyle = "#e4c585";
  ctx.lineWidth = 4;
  ctx.strokeRect(52, 52, 976, 976);
  ctx.strokeRect(66, 66, 948, 948);
  ctx.textAlign = "center";
  ctx.fillStyle = "#fff6dc";
  ctx.font = "italic 64px Georgia";
  ctx.fillText("Dearly", 540, 215);
  ctx.font = "64px Georgia";
  ctx.fillText(title, 540, 740, 850);
  ctx.font = "30px Georgia";
  ctx.fillText(theme.toUpperCase(), 540, 855, 820);
  return new Promise<File>((resolve, reject) =>
    c.toBlob((blob) =>
      blob
        ? resolve(new File([blob], "Dearly.png", { type: "image/png" }))
        : reject(Error("Cover unavailable")),
    ),
  );
}
