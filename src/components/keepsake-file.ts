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
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><meta http-equiv="Content-Security-Policy" content="default-src 'none';img-src data:;style-src 'unsafe-inline'"><title>My Dearly letter</title><style>body{background:${color};margin:6vh auto;padding:0 5vw;max-width:36rem;font:1.2rem/1.7 Georgia;color:#342821}details{background:${paper};color:${ink};border:6px double #bc9553;padding:0;overflow-wrap:anywhere}summary{cursor:pointer;text-align:center;padding:14rem 1rem 2rem;color:white;background:linear-gradient(transparent,#101520ed),${art} center ${focus}%/cover no-repeat,#243442;list-style:none}article{padding:1rem 2rem}details[open] summary{padding-top:5rem}small{text-transform:uppercase;letter-spacing:.16em}b{display:block;font-size:2rem}p{white-space:pre-wrap}@media(prefers-reduced-motion:no-preference){details[open] article{animation:unfold .8s ease-out;transform-origin:top}@keyframes unfold{from{transform:perspective(900px) rotateX(-80deg);opacity:0}}}</style><details><summary><small>Dearly / ${esc(theme)}</small><b>${esc(title)}</b>Open or close your letter</summary><article>${lines.map((x) => "<p>" + esc(x) + "</p>").join("")}</article></details></html>`;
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
