"use client";
import { useState, type ReactNode } from "react";
import {
  affordable,
  budgetMinor,
  creditPacks,
  quote,
  maxCredits,
} from "@/shared/domain/credit-quote";
import { price } from "./plan-menu";
import type { CatalogueItem } from "@/lib/contracts";
import s from "./credit-calculator.module.css";
export function CreditCalculator({
  items,
  currency,
  onEdit,
  action,
  busy,
}: {
  items: CatalogueItem[];
  currency: string;
  onEdit: () => void;
  action: (i: CatalogueItem) => ReactNode;
  busy: boolean;
}) {
  const packs = creditPacks(items, currency),
    base = packs[0];
  const [mode, choose] = useState("Credits"),
    [count, setCount] = useState(String(base?.credits ?? 10)),
    [limit, setLimit] = useState(String((base?.amountMinor ?? 0) / 100)),
    [letters, setLetters] = useState("1"),
    [extra, setExtra] = useState("0"),
    [opening, setOpening] = useState(0);
  if (!base) return <p>Custom top-ups are unavailable in {currency}.</p>;
  const cap = budgetMinor(limit);
  const plan = mode === "Letters";
  const qty = plan
    ? Number(letters) * (10 + opening) + Number(extra)
    : Number(count);
  const valid = plan
    ? /^[1-9]\d{0,2}$/.test(letters) && /^\d{1,4}$/.test(extra)
    : /^\d{1,4}$/.test(count);
  const result =
    mode === "Budget"
      ? affordable(packs, cap)
      : valid
        ? quote(packs, qty)
        : undefined;
  const money = (amountMinor: number) => price({ ...base, amountMinor });
  function update(n: string) {
    setCount(n);
    onEdit();
  }
  return (
    <fieldset className={s.box} disabled={busy}>
      <legend>Build your own top-up</legend>
      <div className={s.modes}>
        {["Credits", "Budget", "Letters"].map((m) => (
          <button
            type="button"
            key={m}
            onClick={() => {
              choose(m);
              onEdit();
            }}
            aria-pressed={mode === m}
          >
            {m}
          </button>
        ))}
      </div>
      <div className={s.columns}>
        <div className={s.inputs}>
          {mode === "Budget" ? (
            <>
              <label>
                Spending limit ({currency})
                <input
                  inputMode="decimal"
                  value={limit}
                  maxLength={11}
                  onChange={(e) => {
                    setLimit(e.target.value);
                    onEdit();
                  }}
                />
              </label>
              <small>
                We calculate the most whole credits you can buy without going
                over your limit.
              </small>
            </>
          ) : plan ? (
            <>
              <label>
                Letters to pay for
                <input
                  inputMode="numeric"
                  maxLength={3}
                  value={letters}
                  onChange={(e) => {
                    setLetters(e.target.value);
                    onEdit();
                  }}
                />
              </label>
              <label>
                Experience per letter
                <select
                  value={opening}
                  onChange={(e) => {
                    setOpening(Number(e.target.value));
                    onEdit();
                  }}
                >
                  <option value={0}>Included opening</option>
                  {[10, 15, 20].map((c) => (
                    <option value={c} key={c}>
                      {c} extra credits
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Other add-ons (total credits)
                <input
                  inputMode="numeric"
                  maxLength={4}
                  value={extra}
                  onChange={(e) => {
                    setExtra(e.target.value);
                    onEdit();
                  }}
                />
              </label>
              <small>
                Count only letters outside your allowance. This buys credits, so
                you can choose your experiences later.
              </small>
            </>
          ) : (
            <>
              <label>
                Credits to buy
                <input
                  inputMode="numeric"
                  maxLength={4}
                  value={count}
                  onChange={(e) => update(e.target.value)}
                />
              </label>
              <input
                type="range"
                aria-label="Adjust credit quantity"
                min={base.credits}
                max={maxCredits}
                step={1}
                value={result?.credits ?? base.credits}
                onChange={(e) => update(e.target.value)}
              />
              <div className={s.presets}>
                {packs.map((p) => (
                  <button
                    type="button"
                    key={p.code}
                    aria-pressed={result?.credits === p.credits}
                    onClick={() => update(String(p.credits))}
                  >
                    {p.credits}
                  </button>
                ))}
              </div>
            </>
          )}
          <small>
            {base.credits} to {maxCredits.toLocaleString("en-US")} credits per
            purchase
          </small>
        </div>
        <div className={s.total}>
          <div aria-live="polite" aria-atomic="true">
            {result ? (
              <>
                <small>One-time payment</small>
                <strong>{price(result)}</strong>
                <b>{result.credits} credits</b>
                <p>
                  {plan
                    ? letters +
                      " letters at " +
                      (10 + opening) +
                      " credits each + " +
                      extra +
                      " for extras"
                    : Math.floor(result.credits / 10) +
                      " basic " +
                      (result.credits < 20 ? "letter" : "letters") +
                      (result.credits % 10
                        ? " + " + (result.credits % 10) + " credits left"
                        : "")}
                </p>
                {mode === "Budget" && (
                  <p>{money(cap - result.amountMinor)} below your limit</p>
                )}
              </>
            ) : (
              <p>
                {mode === "Budget"
                  ? "Enter a budget of at least " +
                    price(base) +
                    " with up to two decimal places."
                  : "Enter whole numbers for a total between " +
                    base.credits +
                    " and " +
                    maxCredits +
                    " credits."}
              </p>
            )}
          </div>
          {result && action(result)}
        </div>
      </div>
      <details>
        <summary>How we calculate the price</summary>
        <p>
          {packs.map((i) => i.credits + " credits for " + price(i)).join(" / ")}
          . Between these amounts, each extra credit costs an equal share of the
          difference, rounded up on the total. Above the last amount, its
          average rate applies.
        </p>
      </details>
    </fieldset>
  );
}
