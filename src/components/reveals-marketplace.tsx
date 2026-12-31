"use client";
import previews from "./reveal-previews.json";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, Search, X } from "lucide-react";
import Link from "next/link";
import { TemplateArt } from "./art";
import { sampleLetter, templates, templateInfo } from "@/lib/contracts";
import {
  revealDirections,
  directionMeta,
  type RevealCatalogueItem,
} from "@/modules/reveals/public";
import { tierName } from "@/shared/domain/offers";
import { worlds } from "./landscape";
import { RevealArt } from "./reveal-art";
import { Reveal } from "./reveal";
import s from "./unfold.module.css";
type Preview = (typeof previews)[number] & {
  creditCost?: number;
  tagline?: string;
  tier?: string;
};
export function RevealsMarketplace() {
  const [live, setLive] = useState<RevealCatalogueItem[]>(),
    [offline, setOffline] = useState(false),
    [attempt, retry] = useState(0);
  const items: Preview[] = live ?? previews;
  useEffect(() => {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 14000);
    let current = true;
    fetch("/api/reveals", { signal: controller.signal, cache: "no-store" })
      .then(async (res) => {
        if (!res.ok) throw Error();
        const body = await res.json();
        if (
          !Array.isArray(body?.items) ||
          !body.items.every(
            (i: RevealCatalogueItem) =>
              typeof i?.key === "string" &&
              typeof i.name === "string" &&
              typeof i.direction === "string" &&
              typeof i.isFlagship === "boolean" &&
              Number.isSafeInteger(i.creditCost) &&
              i.creditCost >= 0,
          )
        )
          throw Error();
        if (current) setLive(body.items);
      })
      .catch(() => {
        if (current) setOffline(true);
      })
      .finally(() => clearTimeout(timeout));
    return () => {
      current = false;
      clearTimeout(timeout);
      controller.abort();
    };
  }, [attempt]);
  const availability = !live && (
    <div role="status" className="text-center my-3">
      {offline ? (
        <>
          <p>
            Previews are available. Prices and availability are temporarily
            unavailable.
          </p>
          <button
            type="button"
            className="link-button"
            onClick={() => {
              setOffline(false);
              retry((n) => n + 1);
            }}
          >
            Retry catalogue
          </button>
        </>
      ) : (
        "Checking availability..."
      )}
    </div>
  );
  const [category, filter] = useState("all"),
    [query, search] = useState(""),
    [free, toggle] = useState(false),
    [selected, choose] = useState<Preview>(),
    [name, rename] = useState("Ada"),
    [sender, from] = useState("Sam"),
    [error, fail] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null),
    router = useRouter();
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("collection") === "christmas")
      requestAnimationFrame(() => filter("christmas"));
    const id = params.get("preview");
    if (!id || (!worlds.includes(id) && !id.startsWith("christmas-"))) return;
    const match = previews.find((i) => i.key === id);
    if (!match) return;
    const frame = requestAnimationFrame(() => {
      choose(match);
      dialog.current?.showModal();
    });
    return () => cancelAnimationFrame(frame);
  }, []);
  const active = live?.find((i) => i.key === selected?.key);
  const item = active ?? selected;
  const shown = items
    .filter(
      (i) =>
        (category === "all" ||
          i.direction === category ||
          (category === "christmas" && i.key.startsWith("christmas-"))) &&
        (!free || i.tier === "classic") &&
        [
          i.name,
          i.key === "wipe-to-discover"
            ? "frosted window"
            : i.key === "break-the-seal"
              ? "wax seal"
              : "",
          i.key.startsWith("christmas-") ? "christmas" : "",
          i.tagline,
          i.direction,
          tierName(i.tier),
        ]
          .join(" ")
          .toLowerCase()
          .includes(query.trim().toLowerCase()),
    )
    .sort(
      (a, b) =>
        Number(worlds.includes(b.key)) - Number(worlds.includes(a.key)) ||
        Number(b.isFlagship) - Number(a.isFlagship),
    );
  const builtIns = templates.filter(
    (t) =>
      category === "all" &&
      (!free || !templateInfo[t].premium) &&
      [
        templateInfo[t].official,
        t,
        templateInfo[t].premium ? "premium" : "basic",
      ]
        .join(" ")
        .toLowerCase()
        .replaceAll("-", " ")
        .includes(query.toLowerCase().trim().replaceAll("-", " ")),
  );
  const total = shown.length + builtIns.length;
  function useChoice() {
    if (!active) return;
    const id = crypto.randomUUID();
    try {
      sessionStorage.setItem("dearly:opening:" + id, active.key);
    } catch {
      fail(true);
      return;
    }
    router.push("/create?draft=" + id);
  }
  return (
    <main className={"container " + s.gallery}>
      <header>
        <span className="eyebrow">The experience collection</span>
        <h1>
          How should it <em>begin?</em>
        </h1>
        <p>
          Choose an opening. Preview for free. Catalogue prices are per letter
          and separate from publishing.
        </p>
        <button
          type="button"
          className="btn btn-secondary"
          aria-pressed={category === "christmas"}
          onClick={() => {
            filter(category === "christmas" ? "all" : "christmas");
            search("");
            toggle(false);
          }}
        >
          {category === "christmas"
            ? "See all experiences"
            : "Explore Christmas"}
        </button>
      </header>
      {availability}
      <div className={s.filters}>
        <label className={s.search}>
          <Search size={18} />
          <input
            type="search"
            placeholder="Find a reveal"
            aria-label="Find a reveal"
            value={query}
            onChange={(e) => search(e.target.value)}
          />
        </label>
        <select
          aria-label="Mood"
          value={category}
          onChange={(e) => filter(e.target.value)}
        >
          <option value="all">All moods</option>
          <option value="christmas">Christmas</option>
          {revealDirections.map((d) => (
            <option key={d} value={d}>
              {directionMeta[d].label}
            </option>
          ))}
        </select>
        <label>
          <input
            type="checkbox"
            disabled={!live}
            checked={free}
            onChange={(e) => toggle(e.target.checked)}
          />{" "}
          Basic only
        </label>
        <small role="status">
          {total} {total === 1 ? "experience" : "experiences"}
        </small>
      </div>
      <div className={s.grid}>
        {builtIns.map((t) => (
          <Link
            key={"base-" + t}
            className={s.card}
            href={"/examples?template=" + t}
            aria-label={"Preview " + templateInfo[t].official}
          >
            <div className={s.stationery}>
              <TemplateArt template={t} lit={3} />
            </div>
            <span className={s.meta}>
              {templateInfo[t].premium ? "Premium letter" : "Basic letter"}
              <b>Included</b>
            </span>
            <strong>{templateInfo[t].official}</strong>
            <span className={s.try}>
              Try this experience <ArrowRight size={17} />
            </span>
          </Link>
        ))}
        {shown.map((i) => (
          <button
            key={i.key}
            className={s.card}
            aria-label={"Preview " + i.name}
            onClick={() => {
              choose(i);
              fail(false);
              dialog.current?.showModal();
              requestAnimationFrame(() => {
                if (dialog.current) {
                  dialog.current.scrollTop = 0;
                  dialog.current
                    .querySelector("button")
                    ?.focus({ preventScroll: true });
                }
              });
            }}
          >
            <RevealArt revealKey={i.key} />
            <span className={s.meta}>
              {i.direction}
              {i.tier ? " / " + tierName(i.tier) : ""}{" "}
              <b>
                {i.creditCost === undefined
                  ? "Preview"
                  : i.creditCost
                    ? i.creditCost +
                      (i.creditCost === 1 ? " credit" : " credits")
                    : "Basic"}
              </b>
            </span>
            <strong>{i.name}</strong>
            <span className={s.try}>
              Try this experience <ArrowRight size={17} />
            </span>
          </button>
        ))}
      </div>
      {!total && (
        <div className={s.empty}>
          <p>No experiences match these filters.</p>
          <button
            className="btn btn-secondary"
            onClick={() => {
              filter("all");
              search("");
              toggle(false);
            }}
          >
            Show all experiences
          </button>
        </div>
      )}
      <dialog
        ref={dialog}
        aria-label="Reveal preview"
        className={s.modal}
        onClose={() => choose(undefined)}
      >
        {item && (
          <>
            <div className={s.bar}>
              <strong>{item.name}</strong>
              <button
                aria-label="Close preview"
                onClick={() => dialog.current?.close()}
              >
                <X />
              </button>
            </div>
            <Reveal
              key={item.key}
              preview
              letter={{
                ...sampleLetter,
                ...(item.key === "museum-of-kindness"
                  ? {
                      occasion: "gratitude" as const,
                      message:
                        "I still remember the chair you pulled up beside me on my first day. You stayed through lunch, introduced me to everyone, and made a strange place feel familiar. I keep a chair free for newcomers now, too.",
                      signoff: "With gratitude,",
                    }
                  : item.direction === "romantic"
                    ? {
                        occasion: "love" as const,
                        message:
                          "You left a single rose in a water glass beside my books the morning of my exam. I pressed a petal between the pages. Years later, it still falls into my lap whenever I open that chapter.",
                        signoff: "All my love,",
                      }
                    : item.key === "north-pole-express" ||
                        item.key === "snow-globe" ||
                        item.key.startsWith("christmas-")
                      ? {}
                      : {
                          occasion: "friendship" as const,
                          message:
                            "Yesterday I took the long way home past our old meeting spot. I could almost hear you laughing. Let us meet there again soon, with nowhere else to be.",
                          signoff: "Your friend,",
                        }),
                recipientDisplayName: name.trim() || "Ada",
                senderDisplayName: sender.trim() || "Sam",
                revealKey: item.key,
              }}
            />
            <details className={s.fields}>
              <summary>Try different names</summary>
              <label>
                To
                <input
                  value={name}
                  maxLength={60}
                  onChange={(e) => rename(e.target.value)}
                />
              </label>
              <label>
                From
                <input
                  value={sender}
                  maxLength={60}
                  onChange={(e) => from(e.target.value)}
                />
              </label>
            </details>
            <div className={s.choose}>
              {active ? (
                <>
                  <button className="btn btn-primary" onClick={useChoice}>
                    Use in a letter <ArrowRight size={17} />
                  </button>
                  <small>
                    {active.creditCost
                      ? active.creditCost +
                        (active.creditCost === 1 ? " credit" : " credits") +
                        " to unlock. Members only."
                      : "Basic experience"}
                  </small>
                </>
              ) : live ? (
                <p>This opening is currently unavailable.</p>
              ) : (
                availability
              )}
              {error && (
                <p role="alert">Allow browser storage to keep your choice.</p>
              )}
            </div>
          </>
        )}
      </dialog>
    </main>
  );
}
