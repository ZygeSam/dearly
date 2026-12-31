"use client";
import { mediaPaused } from "@/shared/domain/offers";
import { useEffect, useState } from "react";
import { errorMessage, request, type DraftNamespace } from "@/lib/client";
import type { AddonCatalogueItem, LetterAddon } from "@/modules/addons/public";

export function LetterAddons({
  letterId,
  namespace,
}: {
  letterId: string;
  namespace: DraftNamespace;
}) {
  const [catalogue, setCatalogue] = useState<AddonCatalogueItem[]>([]);
  const [attached, setAttached] = useState<LetterAddon[]>([]);
  const [available, setAvailable] = useState(true);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [tick, setTick] = useState(0);

  useEffect(() => {
    let active = true;
    request<{ catalogue: AddonCatalogueItem[]; attached: LetterAddon[] }>(
      `/api/addons?letterId=${encodeURIComponent(letterId)}`,
      "GET",
      undefined,
      namespace,
    )
      .then((res) => {
        if (!active) return;
        setCatalogue(res.catalogue);
        setAttached(res.attached);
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

  async function attach(code: string) {
    setBusy(code);
    setError("");
    setNotice("");
    try {
      await request(
        "/api/addons",
        "POST",
        { action: "attach", letterId, code },
        namespace,
      );
      setNotice(`Added "${code}" to this letter.`);
      setTick((t) => t + 1);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy("");
    }
  }

  return (
    <section className="rounded-lg border p-4 my-6 space-y-4">
      <h2>Add-ons</h2>
      <p className="muted">
        Optional upgrades funded from your letter credits (promotional points
        with earliest expiry are used first).
      </p>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {notice && <p role="status">{notice}</p>}
      {attached.length > 0 && (
        <div>
          <h3>Active on this letter</h3>
          <ul>
            {attached.map((a) => (
              <li key={a.id}>
                <strong>{a.name}</strong> ({a.creditsSpent} pt)
              </li>
            ))}
          </ul>
        </div>
      )}
      <div className="space-y-2">
        {catalogue.map((item) => {
          const count = attached.filter((a) => a.code === item.code).length;
          const paused = mediaPaused(item.code);
          const maxed = count >= item.maxPerLetter;
          return (
            <div key={item.code} className="share-row">
              <span>
                <strong>{item.name}</strong> — {item.creditCost}{" "}
                {item.creditCost === 1 ? "pt" : "pts"}
                {item.requiresMediaStorage ? " (coming soon)" : ""}
              </span>
              <button
                type="button"
                className="btn btn-secondary btn-small"
                disabled={paused || maxed || busy === item.code}
                onClick={() => {
                  if (
                    !paused &&
                    confirm(
                      "Use up to " +
                        item.creditCost +
                        " credits for " +
                        item.name +
                        "? Included add-ons are used first.",
                    )
                  )
                    void attach(item.code);
                }}
              >
                {paused
                  ? "Coming soon"
                  : maxed
                    ? "Added"
                    : busy === item.code
                      ? "Adding…"
                      : `Add (${item.creditCost} pt)`}
              </button>
            </div>
          );
        })}
      </div>
    </section>
  );
}
