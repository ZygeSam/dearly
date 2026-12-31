"use client";
import { useState, useEffect } from "react";
import { request } from "@/lib/client";
import { templates, templateInfo, type Template } from "@/lib/contracts";
import { tierName } from "@/shared/domain/offers";
import type { RevealCatalogueItem } from "@/modules/reveals/public";
import { TemplateArt } from "./art";
import { RevealArt } from "./reveal-art";
import s from "./choices.module.css";
export function ExperienceSelect({
  template,
  chooseTemplate,
  value,
  select,
}: {
  template: Template;
  chooseTemplate: (t: Template) => void;
  value?: string;
  select: (item: RevealCatalogueItem) => void;
}) {
  const [items, set] = useState<RevealCatalogueItem[]>([]),
    [error, fail] = useState(false),
    [attempt, retry] = useState(0),
    [query, search] = useState(""),
    [filter, show] = useState("All");
  useEffect(() => {
    let live = true;
    request<{ items: RevealCatalogueItem[] }>("/api/reveals")
      .then((r) => {
        if (!live) return;
        if (!Array.isArray(r?.items)) return fail(true);
        set(r.items);
      })
      .catch(() => {
        if (live) fail(true);
      });
    return () => {
      live = false;
    };
  }, [attempt]);
  const match = (text: string) =>
    text
      .toLowerCase()
      .replaceAll("-", " ")
      .includes(query.trim().toLowerCase().replaceAll("-", " "));
  const bases = templates.filter(
    (t) =>
      (["All", "Included"].includes(filter) &&
        match(
          t +
            " " +
            templateInfo[t].official +
            " " +
            (templateInfo[t].premium ? "premium" : "basic"),
        )) ||
      (filter === "Christmas" &&
        t === "christmas-tree" &&
        match(templateInfo[t].official)),
  );
  const choices = items.filter(
    (i) =>
      (filter === "All" ||
        filter === i.creditCost + " credits" ||
        (filter === "Christmas" && i.key.startsWith("christmas-"))) &&
      match(
        [i.name, i.key, i.direction, tierName(i.tier), i.tagline].join(" "),
      ),
  );
  const current = items.find((i) => value === i.key);
  return (
    <section className={s.picker}>
      <h2>Choose one experience</h2>
      <p>
        Built-in openings come with their letter. Catalogue experiences unlock
        separately, once per letter. Preview before spending credits.
      </p>
      <label className="field-label">
        Find an experience ({items.length + templates.length})
        <input
          type="search"
          placeholder="Try Christmas, wax seal or romantic"
          value={query}
          onChange={(e) => search(e.target.value)}
        />
      </label>
      <div className={s.filters}>
        {[
          "All",
          "Included",
          "Christmas",
          "10 credits",
          "15 credits",
          "20 credits",
        ].map((f) => (
          <button
            type="button"
            key={f}
            aria-pressed={filter === f}
            onClick={() => show(f)}
          >
            {f}
          </button>
        ))}
      </div>
      <p role="status" className={s.chosen}>
        Selected &middot;{" "}
        {value
          ? (current?.name ?? "Loading experience")
          : templateInfo[template].official}
        {current
          ? " / " + current.creditCost + " credits"
          : !value && templateInfo[template].premium
            ? " / Premium letter"
            : ""}
      </p>
      <div
        className={s.grid}
        key={query + filter}
        aria-label="Letter experiences"
      >
        {bases.map((t) => (
          <button
            type="button"
            key={"base-" + t}
            aria-pressed={!value && template === t}
            onClick={() => chooseTemplate(t)}
          >
            <div className="mini-art">
              <TemplateArt template={t} lit={3} />
            </div>
            <strong>{templateInfo[t].official}</strong>
            <small>
              {templateInfo[t].premium ? "Premium letter" : "Basic letter"} /
              Included
            </small>
          </button>
        ))}
        {choices.map((i) => (
          <button
            key={i.key}
            type="button"
            aria-pressed={value === i.key}
            onClick={() => select(i)}
          >
            <RevealArt revealKey={i.key} />
            <strong>{i.name}</strong>
            <small>
              {tierName(i.tier)} / {i.creditCost} credits
            </small>
          </button>
        ))}
      </div>
      {error ? (
        <button
          type="button"
          className="link-button"
          onClick={() => {
            fail(false);
            retry(attempt + 1);
          }}
        >
          Retry catalogue
        </button>
      ) : !items.length ? (
        <p>Loading catalogue...</p>
      ) : !bases.length && !choices.length ? (
        <button
          type="button"
          className="link-button"
          onClick={() => {
            show("All");
            search("");
          }}
        >
          No matches. Show all experiences
        </button>
      ) : null}
    </section>
  );
}
