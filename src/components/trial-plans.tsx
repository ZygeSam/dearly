"use client";
import { request, errorMessage } from "@/lib/client";
import { useState } from "react";
import { samplePlans } from "@/modules/catalogue/public";
import Link from "next/link";
import { PlanMenu, planName, price } from "./plan-menu";
import { type CatalogueItem } from "@/lib/contracts";

export function TrialPlans({
  paystack,
  choose,
  catalogue = [],
  checkout = false,
  namespace,
  href,
  published = false,
  compact = false,
}: {
  paystack?: boolean;
  choose?: (plan: CatalogueItem) => void;
  catalogue?: CatalogueItem[];
  checkout?: boolean;
  namespace: string;
  href?: string;
  published?: boolean;
  compact?: boolean;
}) {
  const [choiceId, selectPrice] = useState("");
  if (compact && catalogue.some((item) => item.credits)) {
    const offers = catalogue.filter(
      (item) => item.credits && (namespace !== "guest" || item.credits <= 10),
    );
    const offer =
      offers.find((item) => item.priceVersionId === choiceId) ?? offers[0];
    return (
      <section className="editor-credits" aria-label="Pricing plans">
        <p>Keep writing for free. You will need credits or a plan to send.</p>
        {checkout && offer && choose && (
          <div>
            <select
              aria-label="Credit pack"
              value={offer.priceVersionId}
              onChange={(event) => selectPrice(event.target.value)}
            >
              {offers.map((item) => (
                <option key={item.priceVersionId} value={item.priceVersionId}>
                  {planName(item)} - {price(item)}
                </option>
              ))}
            </select>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => choose(offer)}
            >
              Review order
            </button>
          </div>
        )}
        <Link className="link-button" href="/pricing">
          View plans &amp; credits
        </Link>
      </section>
    );
  }
  return (
    <section className="premium-panel" aria-label="Pricing plans">
      <h3>More love to share?</h3>
      <p>
        Your complimentary letters have all been sent.{" "}
        {published
          ? "This letter is ready to share."
          : "Your next heartfelt message can still be written and saved."}{" "}
      </p>
      {!catalogue.some((i) => i.credits) && (
        <PlanChoice
          paystack={paystack}
          key={namespace}
          storageKey={"dearly:sample-plan:" + namespace}
        />
      )}
      <PlanMenu
        items={catalogue}
        guest={namespace === "guest"}
        enabled={checkout}
        choose={choose}
      />
      <Link className="link-button" href="/pricing">
        View all pricing
      </Link>
      {href && (
        <Link href={href} className="link-button">
          {published ? "Explore another experience" : "Change experience"}
        </Link>
      )}
    </section>
  );
}

const naira = new Intl.NumberFormat("en-NG", {
  style: "currency",
  currency: "NGN",
  minimumFractionDigits: 0,
  maximumFractionDigits: 0,
});
export function PlanChoice({
  storageKey,
  paystack,
}: {
  storageKey: string;
  paystack?: boolean;
}) {
  const [saved, setSaved] = useState(() => {
    try {
      return sessionStorage.getItem(storageKey);
    } catch {
      return null;
    }
  });
  const [choice, setChoice] = useState(saved);
  const [failed, setFailed] = useState(false);
  const selected = samplePlans.find((p) => p.id === choice);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function pay(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!paystack || busy || !selected) return;
    const email = String(new FormData(event.currentTarget).get("email")).trim();
    setBusy(true);
    setError("");
    remember();
    try {
      const result = await request<{ checkoutUrl: string }>(
        "/api/payments/sample",
        "POST",
        { plan: selected.id, email },
      );
      window.location.assign(result.checkoutUrl);
    } catch (e) {
      setError(errorMessage(e));
      setBusy(false);
    }
  }
  function remember() {
    if (!choice) return;
    try {
      sessionStorage.setItem(storageKey, choice);
      setSaved(choice);
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }
  return (
    <fieldset className="sample-plans" disabled={busy}>
      <legend>Choose a letter plan</legend>
      <p>
        {paystack
          ? "Paystack test checkout. No money will be charged and no credits will be added."
          : "Sample prices in Nigerian naira. No payment will be taken."}
      </p>
      {samplePlans.map((p) => (
        <label key={p.id} className="sample-choice">
          <input
            type="radio"
            name="sample-plan"
            value={p.id}
            checked={choice === p.id}
            onChange={() => {
              setChoice(p.id);
              setFailed(false);
            }}
          />
          <span>
            <strong>
              {p.letters} {p.letters === 1 ? "letter" : "letters"}
            </strong>
            <small>
              {naira.format(p.amountMinor / 100 / p.letters)} per letter
            </small>
          </span>
          <strong>{naira.format(p.amountMinor / 100)}</strong>
        </label>
      ))}
      {selected && (
        <div className="plan-review">
          <p aria-live="polite">
            Total for {selected.letters}{" "}
            {selected.letters === 1 ? "letter" : "letters"}{" "}
            <strong>{naira.format(selected.amountMinor / 100)}</strong>
          </p>
          {paystack ? (
            <form className="form-stack" onSubmit={pay}>
              <label>
                Checkout email
                <input
                  type="email"
                  name="email"
                  autoComplete="email"
                  required
                  maxLength={254}
                  placeholder="you@example.com"
                />
              </label>
              <button type="submit" className="btn btn-primary">
                {busy ? "Opening Paystack..." : "Continue to Paystack"}
              </button>
              {error && (
                <p role="alert" className="error">
                  {error}
                </p>
              )}
            </form>
          ) : (
            <>
              <button
                type="button"
                className="btn btn-primary"
                disabled={choice === saved}
                onClick={remember}
              >
                {choice === saved ? "Plan saved" : "Save plan choice"}
              </button>
              {choice === saved && (
                <p role="status">
                  Saved for this tab. Checkout is unavailable. No credits have
                  been added.
                </p>
              )}
            </>
          )}
          {failed && (
            <p role="alert">This browser could not save your choice.</p>
          )}
        </div>
      )}
    </fieldset>
  );
}
