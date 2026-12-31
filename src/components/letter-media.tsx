"use client";
import { useEffect, useState } from "react";
import { errorMessage, request, type DraftNamespace } from "@/lib/client";
import type { MediaAsset, MediaKind } from "@/modules/media/public";

const maxBytesByKind: Record<MediaKind, number> = {
  image: 2 * 1024 * 1024,
  audio: 5 * 1024 * 1024,
  video: 15 * 1024 * 1024,
};

export function LetterMedia({
  letterId,
  namespace,
}: {
  letterId: string;
  namespace: DraftNamespace;
}) {
  const [items, setItems] = useState<MediaAsset[]>([]);
  const [r2Configured, setR2Configured] = useState(false);
  const [cdnConfigured, setCdnConfigured] = useState(false);
  const [available, setAvailable] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [tick, setTick] = useState(0);

  useEffect(() => {
    let active = true;
    request<{
      r2Configured: boolean;
      cdnConfigured: boolean;
      items: MediaAsset[];
    }>(`/api/media?letterId=${encodeURIComponent(letterId)}`, "GET", undefined, namespace)
      .then((res) => {
        if (!active) return;
        setItems(res.items);
        setR2Configured(res.r2Configured);
        setCdnConfigured(res.cdnConfigured);
        setAvailable(true);
      })
      .catch(() => {
        if (active) setAvailable(false);
      });
    return () => {
      active = false;
    };
  }, [letterId, namespace, tick]);

  if (!available) return null;

  async function handleFile(file: File) {
    setError("");
    setNotice("");
    const kind: MediaKind = file.type.startsWith("image/")
      ? "image"
      : file.type.startsWith("audio/")
        ? "audio"
        : "video";

    if (file.size > maxBytesByKind[kind]) {
      setError(
        `File is too large. Max ${kind} size is ${Math.round(maxBytesByKind[kind] / (1024 * 1024))} MB.`,
      );
      return;
    }

    setBusy(true);
    try {
      const headerSlice = new Uint8Array(await file.slice(0, 16).arrayBuffer());
      const headerBase64 = btoa(String.fromCharCode(...headerSlice));
      const reserved = await request<{
        id: string;
        uploadUrl: string;
        headers: Record<string, string>;
      }>(
        "/api/media",
        "POST",
        {
          action: "reserve",
          letterId,
          kind,
          mimeType: file.type,
          byteSize: file.size,
          headerBase64,
        },
        namespace,
      );

      const putRes = await fetch(reserved.uploadUrl, {
        method: "PUT",
        headers: reserved.headers,
        body: file,
      });
      if (!putRes.ok) throw new Error("Upload to storage failed.");

      await request(
        "/api/media",
        "POST",
        { action: "confirm", assetId: reserved.id },
        namespace,
      );
      setNotice("Media uploaded securely.");
      setTick((t) => t + 1);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="rounded-lg border p-4 my-6 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2>Media &amp; Keepsake</h2>
        <a
          href={`/api/keepsake/${encodeURIComponent(letterId)}`}
          target="_blank"
          rel="noreferrer"
          className="btn btn-secondary btn-small"
        >
          Printable Keepsake
        </a>
      </div>
      <p className="muted">
        Cloudflare R2{" "}
        {r2Configured
          ? cdnConfigured
            ? "(R2 + Cloudflare CDN active)"
            : "(R2 signed URLs active)"
          : "(awaiting R2_* credentials in .env.local)"}
        . Max image size: 2 MB (JPEG/PNG/WebP/AVIF). Audio: 5 MB. Video: 15 MB.
      </p>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {notice && <p role="status">{notice}</p>}
      <input
        type="file"
        disabled={busy || !r2Configured}
        accept="image/jpeg,image/png,image/webp,image/avif,audio/mpeg,audio/mp4,audio/ogg,audio/webm,video/mp4,video/webm"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void handleFile(f);
        }}
      />
      {items.length > 0 && (
        <ul className="space-y-2 text-sm">
          {items.map((m) => (
            <li key={m.id} className="share-row">
              <span>
                {m.kind} · {m.mimeType} ({Math.ceil(m.byteSize / 1024)} KB)
              </span>
              <button
                type="button"
                disabled={busy}
                className="link-button danger"
                onClick={async () => {
                  setBusy(true);
                  try {
                    await request(
                      "/api/media",
                      "POST",
                      { action: "delete", assetId: m.id },
                      namespace,
                    );
                    setTick((t) => t + 1);
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                Remove
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
