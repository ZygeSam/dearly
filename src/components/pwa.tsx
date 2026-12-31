"use client";
import { useEffect, useState } from "react";
import { RefreshCw, X } from "lucide-react";
export function PwaControls() {
  const [waiting, setWaiting] = useState<ServiceWorker | null>(null),
    [dismissed, setDismissed] = useState(false);
  useEffect(() => {
    if (
      !("serviceWorker" in navigator) ||
      process.env.NODE_ENV !== "production"
    )
      return;
    let live = true;
    void navigator.serviceWorker
      .register("/sw.js")
      .then((reg) => {
        if (!live) return;
        if (reg.waiting && navigator.serviceWorker.controller)
          setWaiting(reg.waiting);
        reg.addEventListener("updatefound", () => {
          const installing = reg.installing;
          installing?.addEventListener("statechange", () => {
            if (
              installing.state === "installed" &&
              navigator.serviceWorker.controller &&
              live
            )
              setWaiting(installing);
          });
        });
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, []);
  if (!waiting || dismissed) return null;
  return (
    <aside className="pwa-toast" role="status">
      <RefreshCw size={20} />
      <div>
        <strong>Dearly has an update.</strong>
        <p>You can update when you’re ready.</p>
      </div>
      <button
        className="btn btn-small btn-primary"
        onClick={() => {
          navigator.serviceWorker.addEventListener(
            "controllerchange",
            () => location.reload(),
            { once: true },
          );
          waiting.postMessage({ type: "SKIP_WAITING" });
        }}
      >
        Update now
      </button>
      <button
        className="icon-btn"
        aria-label="Later"
        onClick={() => setDismissed(true)}
      >
        <X size={18} />
      </button>
    </aside>
  );
}
