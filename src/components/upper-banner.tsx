"use client";
import { Mail } from "lucide-react";
import { useEffect, useRef, useState } from "react";

export function UpperBanner() {
  const slot = useRef<HTMLElement>(null);
  const [unit, setUnit] = useState<"desktop" | "mobile" | null>(null);
  useEffect(() => {
    const el = slot.current;
    if (!el || process.env.NEXT_PUBLIC_ADSTERRA_ENABLED !== "true") return;
    const observer = new ResizeObserver(([entry]) => {
      const width = entry.target.getBoundingClientRect().width;
      setUnit(width >= 728 ? "desktop" : width >= 320 ? "mobile" : null);
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return (
    <aside
      className="sample-ad upper-sponsor"
      ref={slot}
      aria-label="Sponsored placement"
    >
      {unit ? (
        <>
          <small>ADVERTISEMENT</small>
          <iframe
            key={unit}
            src={"/sponsor-frame?unit=" + unit}
            width={unit === "desktop" ? 728 : 320}
            height={unit === "desktop" ? 90 : 50}
            title="Sponsored content"
            referrerPolicy="no-referrer"
            sandbox="allow-scripts allow-popups allow-popups-to-escape-sandbox"
            loading="lazy"
          />
        </>
      ) : (
        <>
          <Mail aria-hidden size={32} />
          <div>
            <small>ADVERTISEMENT &middot; DEARLY</small>
            <strong>Send a little joy</strong>
            <span>Turn a thank-you into a letter they can keep.</span>
          </div>
        </>
      )}
    </aside>
  );
}
