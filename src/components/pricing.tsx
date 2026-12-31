"use client";
import { CreditCalculator } from "./credit-calculator";
import Link from "next/link";
import { useEffect, useState } from "react";
import { memberships } from "@/shared/domain/offers";
import {
  getDraftNamespace,
  request,
  errorMessage,
  type DraftNamespace,
} from "@/lib/client";
import type { CatalogueItem, TrialUsage } from "@/lib/contracts";
import { price, type CatalogueResponse } from "./plan-menu";
import s from "./choices.module.css";
export default function Pricing() {
  const [data, set] = useState<CatalogueResponse>(),
    [access, status] = useState<TrialUsage["access"]>(),
    [ns, identity] = useState<DraftNamespace>("guest"),
    [year, bill] = useState(false),
    [currency, market] = useState<"NGN" | "USD">("NGN"),
    [error, say] = useState(""),
    [busy, wait] = useState(false),
    [attempt, save] = useState<{
      item: CatalogueItem;
      key: string;
      name: string;
    }>();
  useEffect(() => {
    let live = true;
    Promise.all([
      request<CatalogueResponse>("/api/catalogue"),
      getDraftNamespace(),
    ])
      .then(async ([c, n]) => {
        const u =
          n === "guest"
            ? undefined
            : await request<TrialUsage>("/api/trials", "GET", undefined, n);
        if (live) {
          set(c);
          identity(n);
          status(u?.access);
          if (c.items[0]?.currency === "USD") market("USD");
        }
      })
      .catch(() => {
        if (live)
          say("Checkout is unavailable right now. Please try again shortly.");
      });
    return () => {
      live = false;
    };
  }, []);
  const guest = ns === "guest";
  function button(item: CatalogueItem | undefined, name: string) {
    if (guest)
      return (
        <Link className="btn btn-secondary" href="/account?intent=signin">
          Register to choose {name}
        </Link>
      );
    if (!item || !data?.checkoutEnabled || !data.processors.length)
      return <small>Checkout unavailable for this currency</small>;
    return (
      <button
        className="btn btn-primary"
        disabled={busy}
        onClick={() => {
          save(
            attempt?.item.priceVersionId === item.priceVersionId &&
              attempt.item.credits === item.credits &&
              attempt.item.amountMinor === item.amountMinor
              ? attempt
              : { item, key: crypto.randomUUID(), name },
          );
          say("");
          requestAnimationFrame(() =>
            document
              .getElementById("order-review")
              ?.scrollIntoView({ block: "center" }),
          );
        }}
      >
        Choose {name}
      </button>
    );
  }
  async function buy(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!attempt || busy || guest) return;
    const f = new FormData(e.currentTarget);
    wait(true);
    say("");
    try {
      const { checkoutUrl } = await request<{ checkoutUrl: string }>(
        "/api/payments/initialize",
        "POST",
        {
          letterId: "wallet",
          product: attempt.item.code,
          ...(!attempt.item.code.startsWith("plan-")
            ? {
                customCredits: attempt.item.credits,
                quotedMinor: attempt.item.amountMinor,
              }
            : {}),
          priceVersionId: attempt.item.priceVersionId,
          processor: f.get("processor"),
          email: String(f.get("email")).trim(),
          idempotencyKey: attempt.key,
        },
        ns,
      );
      location.assign(checkoutUrl);
    } catch (err) {
      say(errorMessage(err));
      wait(false);
    }
  }
  return (
    <main className="container legal plan-page">
      <span className="eyebrow">DEARLY / PLANS & CREDITS</span>
      <h1>Give them a moment to keep.</h1>
      <p>
        Send two basic letters as a guest. Register for one fresh trial, then
        choose a plan or buy credits when you need them.
      </p>
      {access?.purchased && (
        <Link className="link-button" href="/dashboard#wallet">
          Check my credits
        </Link>
      )}
      {access?.plan && (
        <p className="notice">
          {access.plan} is active. You have {access.letters} letters and{" "}
          {access.extras} included add-ons left this month.
        </p>
      )}
      <div className={s.controls}>
        <label>
          Billing{" "}
          <select
            disabled={busy}
            value={year ? "annual" : "monthly"}
            onChange={(e) => {
              bill(e.target.value === "annual");
              save(undefined);
            }}
          >
            <option value="monthly">Monthly</option>
            <option value="annual">Annual</option>
          </select>
        </label>
        <label>
          Currency{" "}
          <select
            disabled={busy}
            value={currency}
            onChange={(e) => {
              market(e.target.value as "NGN" | "USD");
              save(undefined);
            }}
          >
            <option>NGN</option>
            <option>USD</option>
          </select>
        </label>
      </div>
      <div className={s.plans}>
        <article>
          <h2>Free</h2>
          <strong>{currency === "NGN" ? "\u20a6" : "$"}0</strong>
          <p>
            2 guest letters
            <br />
            Basic experiences
            <br />
            3-day links
            <br />
            Sign in to revisit saved account letters
          </p>
          <Link href="/create?new=1" className="btn btn-secondary">
            Write a letter
          </Link>
        </article>
        {memberships.map((p) => {
          const item = data?.offers?.find(
            (i) =>
              i.code ===
                "plan-" +
                  p.name.toLowerCase() +
                  "-" +
                  (year ? "year" : "month") && i.currency === currency,
          );
          const amount = p[currency][year ? 1 : 0];
          return (
            <article key={p.name}>
              <h2>{p.name}</h2>
              <strong>
                {item
                  ? price(item)
                  : (currency === "NGN" ? "\u20a6" : "$") +
                    amount.toLocaleString("en-US")}{" "}
                / {year ? "year" : "month"}
              </strong>
              <p>
                {p.letters} letters per month
                <br />
                {p.extras || "No"} included add-ons per month
                <br />
                Premium experiences
                <br />
                Creator dashboard
                <br />
                Letter management
              </p>
              {!access?.plan && button(item, p.name)}
            </article>
          );
        })}
      </div>
      <p>
        Annual plans are paid upfront. Allowances refresh monthly. Each purchase
        covers one term, with no automatic renewal. Paid experiences are priced
        separately.
      </p>
      <h2 id="pay-as-you-go">Pay as you go</h2>
      <p>
        One letter costs 10 credits after your allowance. We ask before
        charging. Add-ons have individual prices. You can revisit saved account
        letters. Replacing a private link requires an active plan.
      </p>
      {data && (
        <CreditCalculator
          key={currency}
          currency={currency}
          items={data.items}
          busy={busy}
          onEdit={() => {
            save(undefined);
            say("");
          }}
          action={(i) => button(i, i.credits + " credits")}
        />
      )}
      {attempt && (
        <form id="order-review" className="form-stack" onSubmit={buy}>
          <h2>Review {attempt.name}</h2>
          <p>
            {price(attempt.item)} /{" "}
            {attempt.item.code.startsWith("plan-")
              ? year
                ? "One year"
                : "One month"
              : "Single purchase"}
          </p>
          <label>
            Receipt email
            <input type="email" maxLength={254} required name="email" />
          </label>
          <label>
            Payment provider
            <select name="processor">
              {data?.processors.map((p) => (
                <option key={p}>{p}</option>
              ))}
            </select>
          </label>
          <p>
            {data?.live
              ? "Your payment method will be charged."
              : "Sandbox checkout. Use test payment details only."}
          </p>
          <button disabled={busy} className="btn btn-primary">
            Continue to checkout
          </button>
        </form>
      )}
      {error && <p role="alert">{error}</p>}
    </main>
  );
}
