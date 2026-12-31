"use client";
import { tierName } from "@/shared/domain/offers";
import { Reveal } from "./reveal";
import styles from "./unfold.module.css";
import type { PublicLetter } from "@/lib/contracts";
import { useEffect, useState } from "react";
import { errorMessage, request, type DraftNamespace } from "@/lib/client";
import type { RevealCatalogueItem } from "@/modules/reveals/public";

export function RevealPicker({
  letter,
  letterId,
  namespace,
}: {
  letter: PublicLetter;
  letterId: string;
  namespace: DraftNamespace;
}) {
  const [items, setItems] = useState<RevealCatalogueItem[]>([]);
  const [selected, setSelected] = useState("");
  const [paper, setPaper] = useState("ivory");
  const [greeting, setGreeting] = useState("");
  const [recipientTitle, setRecipientTitle] = useState("");
  const [accentColor, setAccentColor] = useState("#b8860b");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    request<{ items: RevealCatalogueItem[] }>("/api/reveals", "GET")
      .then((res) => {
        if (active) {
          setItems(res.items);
          setSelected(
            res.items.find((i) => !i.creditCost)?.key ??
              res.items[0]?.key ??
              "",
          );
        }
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  if (items.length === 0) return null;

  const current = items.find((i) => i.key === selected);

  return (
    <details className={styles.picker}>
      <summary>Change the opening</summary>
      <p className="muted">
        Try an opening before applying it. Paid reveals unlock once per letter.
      </p>

      <div className="grid gap-3 sm:grid-cols-2">
        <label className="text-sm space-y-1">
          <span>Reveal experience</span>
          <select
            value={selected}
            onChange={(e) => {
              setSelected(e.target.value);
              setError("");
              setNotice("");
            }}
            className="w-full rounded border px-3 py-2 text-sm"
          >
            {items.map((item) => (
              <option key={item.key} value={item.key}>
                #{item.number} {item.name} ({tierName(item.tier)}
                {item.creditCost > 0
                  ? ` · ${item.creditCost} credits`
                  : " / Included"}
                )
              </option>
            ))}
          </select>
        </label>
        <label className="text-sm space-y-1">
          <span>Recipient title (optional, e.g. Her Majesty)</span>
          <input
            maxLength={40}
            value={recipientTitle}
            onChange={(e) => setRecipientTitle(e.target.value)}
            placeholder="Optional title"
            className="w-full rounded border px-3 py-2 text-sm"
          />
        </label>
        <label className="text-sm space-y-1">
          <span>Custom reveal greeting (optional)</span>
          <input
            maxLength={100}
            value={greeting}
            onChange={(e) => setGreeting(e.target.value)}
            placeholder="e.g. Today, the kingdom celebrates you."
            className="w-full rounded border px-3 py-2 text-sm"
          />
        </label>
        <label className="text-sm space-y-1">
          <span>Accent colour</span>
          <input
            type="color"
            value={accentColor}
            onChange={(e) => setAccentColor(e.target.value)}
            className="h-10 w-full rounded border px-2"
          />
        </label>
      </div>
      <label>
        Letter paper
        <select value={paper} onChange={(e) => setPaper(e.target.value)}>
          {["ivory", "parchment", "blush", "midnight"].map((x) => (
            <option key={x}>{x}</option>
          ))}
        </select>
      </label>
      <Reveal
        key={selected}
        preview
        letter={{
          ...letter,
          revealKey: selected,
          revealConfig: {
            accentColor,
            greeting,
            recipientTitle,
            paperStyle: paper,
          },
        }}
      />
      <button
        type="button"
        disabled={busy || !current}
        onClick={async () => {
          setBusy(true);
          setError("");
          setNotice("");
          try {
            const res = await request<{ creditCost: number }>(
              "/api/reveals",
              "POST",
              {
                letterId,
                revealKey: selected,
                revealConfig: {
                  ...(greeting.trim() ? { greeting: greeting.trim() } : {}),
                  ...(recipientTitle.trim()
                    ? { recipientTitle: recipientTitle.trim() }
                    : {}),
                  accentColor,
                  paperStyle: paper,
                },
              },
              namespace,
            );
            setNotice(
              `Reveal updated to "${current?.name ?? selected}"` +
                (res.creditCost > 0 ? ` (${res.creditCost} credits).` : "."),
            );
          } catch (e) {
            setError(errorMessage(e));
          } finally {
            setBusy(false);
          }
        }}
        className="btn btn-secondary btn-small"
      >
        {busy
          ? "Applying…"
          : `Apply experience${current && current.creditCost > 0 ? ` (${current.creditCost} credits)` : " (Basic)"}`}
      </button>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {notice && <p role="status">{notice}</p>}
    </details>
  );
}
