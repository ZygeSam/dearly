export const mediaKinds = ["image", "audio", "video"] as const;
export type MediaKind = (typeof mediaKinds)[number];

export const mediaLimits: Record<
  MediaKind,
  { maxBytes: number; mimes: readonly string[] }
> = {
  image: {
    maxBytes: 2 * 1024 * 1024, // 2 MB strict image cap
    mimes: ["image/jpeg", "image/png", "image/webp", "image/avif"],
  },
  audio: {
    maxBytes: 5 * 1024 * 1024, // 5 MB audio cap
    mimes: ["audio/mpeg", "audio/mp4", "audio/ogg", "audio/webm"],
  },
  video: {
    maxBytes: 15 * 1024 * 1024, // 15 MB video cap
    mimes: ["video/mp4", "video/webm"],
  },
};

const mimeToExt: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/avif": "avif",
  "audio/mpeg": "mp3",
  "audio/mp4": "m4a",
  "audio/ogg": "ogg",
  "audio/webm": "weba",
  "video/mp4": "mp4",
  "video/webm": "webm",
};

export function validateMediaRequest(
  kind: MediaKind,
  mimeType: string,
  byteSize: number,
): { ok: true; ext: string } | { ok: false; code: "invalid_input" | "payload_too_large" } {
  const normalized = mimeType.trim().toLowerCase();
  const rule = mediaLimits[kind];
  if (!rule || !rule.mimes.includes(normalized)) {
    return { ok: false, code: "invalid_input" };
  }
  if (!Number.isSafeInteger(byteSize) || byteSize <= 0 || byteSize > rule.maxBytes) {
    return { ok: false, code: "payload_too_large" };
  }
  return { ok: true, ext: mimeToExt[normalized] ?? "bin" };
}

/**
 * Generates a strictly opaque object key (never uses user-supplied filenames)
 * so path traversal, collisions, and PII leaks in URLs/logs are impossible.
 */
export function buildOpaqueObjectKey(
  ownerDigest: string,
  letterId: string,
  assetToken: string,
  ext: string,
): string {
  const safeOwner = ownerDigest.replace(/[^a-f0-9]/gi, "").slice(0, 16) || "anon";
  const safeExt = ext.replace(/[^a-z0-9]/gi, "").slice(0, 8) || "bin";
  return `media/${safeOwner}/${letterId}/${assetToken}.${safeExt}`;
}

/** Validates file header magic bytes to reject spoofed MIME types (e.g. HTML/SVG disguised as PNG). */
export function hasValidMagicBytes(mimeType: string, bytes: Uint8Array): boolean {
  if (bytes.length < 12) return false;
  switch (mimeType.toLowerCase()) {
    case "image/jpeg":
      return bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
    case "image/png":
      return (
        bytes[0] === 0x89 &&
        bytes[1] === 0x50 &&
        bytes[2] === 0x4e &&
        bytes[3] === 0x47
      );
    case "image/webp":
      return (
        bytes[0] === 0x52 &&
        bytes[1] === 0x49 &&
        bytes[2] === 0x46 &&
        bytes[3] === 0x46 &&
        bytes[8] === 0x57 &&
        bytes[9] === 0x45 &&
        bytes[10] === 0x42 &&
        bytes[11] === 0x50
      );
    case "image/avif":
    case "video/mp4":
    case "audio/mp4":
      return (
        bytes[4] === 0x66 &&
        bytes[5] === 0x74 &&
        bytes[6] === 0x79 &&
        bytes[7] === 0x70
      );
    case "audio/mpeg":
      return (
        (bytes[0] === 0x49 && bytes[1] === 0x44 && bytes[2] === 0x33) || // ID3
        (bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0)
      );
    case "audio/ogg":
      return (
        bytes[0] === 0x4f &&
        bytes[1] === 0x67 &&
        bytes[2] === 0x67 &&
        bytes[3] === 0x53
      );
    case "video/webm":
    case "audio/webm":
      return (
        bytes[0] === 0x1a &&
        bytes[1] === 0x45 &&
        bytes[2] === 0xdf &&
        bytes[3] === 0xa3
      );
    default:
      return false;
  }
}

export type MediaAsset = {
  id: string;
  kind: MediaKind;
  mimeType: string;
  objectKey: string;
  byteSize: number;
  status: "pending" | "ready" | "deleted";
  createdAt: string;
  url?: string;
};

function escapeHtml(s: string) {
  return s
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

export function renderKeepsakeHtml(letter: {
  recipient_name: string;
  sender_name: string;
  occasion: string;
  message_text: string;
  signoff: string;
  published_at: string | null;
}): string {
  const date = letter.published_at
    ? new Date(letter.published_at).toLocaleDateString("en-US", {
        year: "numeric",
        month: "long",
        day: "numeric",
      })
    : new Date().toLocaleDateString("en-US", {
        year: "numeric",
        month: "long",
        day: "numeric",
      });

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="robots" content="noindex, nofollow" />
<title>Dearly Keepsake — ${escapeHtml(letter.recipient_name)}</title>
<style>
  body { font-family: Georgia, serif; background: #faf6ee; color: #1b2a22; margin: 0; padding: 3rem 1.5rem; }
  .card { max-width: 680px; margin: 0 auto; background: #fffdf8; border: 1px solid #d9cfb8; padding: 3rem; border-radius: 12px; }
  .eyebrow { font-family: system-ui, sans-serif; font-size: 11px; letter-spacing: 0.2em; text-transform: uppercase; color: #6c624e; }
  h1 { font-size: 2rem; margin: 0.75rem 0 1.5rem; font-weight: normal; }
  .body { white-space: pre-wrap; line-height: 1.8; font-size: 1.05rem; }
  .signoff { margin-top: 2.5rem; font-style: italic; }
  .footer { margin-top: 2.5rem; padding-top: 1rem; border-top: 1px solid #ece3cf; font-family: system-ui, sans-serif; font-size: 12px; color: #6c624e; display: flex; justify-content: space-between; }
  @media print { body { background: #fff; padding: 0; } .card { border: none; } }
</style>
</head>
<body>
  <article class="card">
    <div class="eyebrow">Dearly Keepsake · ${escapeHtml(letter.occasion)}</div>
    <h1>For ${escapeHtml(letter.recipient_name)}</h1>
    <div class="body">${escapeHtml(letter.message_text)}</div>
    <p class="signoff">${escapeHtml(letter.signoff || "With warmth,")}<br /><strong>${escapeHtml(letter.sender_name)}</strong></p>
    <div class="footer"><span>Preserved on ${escapeHtml(date)}</span><span>dearly.</span></div>
  </article>
</body>
</html>`;
}
