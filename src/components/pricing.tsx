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
import m from "./membership.module.css";
import s from "./choices.module.css";
export default function Pricing() {
  const [data, set] = useState<CatalogueResponse>(),
    [access, status] = useState<TrialUsage["access"]>(),
    [ns, identity] = useState<DraftNamespace>("guest"),
    [cycle, bill] = useState<"month" | "quarter" | "year">("quarter"),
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
          if (c.items[0]?.currency === "USD") {
            market("USD");
            bill("year");
          }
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
  const months = cycle === "year" ? 12 : cycle === "quarter" ? 3 : 1;
  const money = (n: number) =>
    new Intl.NumberFormat("en-NG", {
      style: "currency",
      currency,
      maximumFractionDigits: currency === "NGN" ? 0 : 2,
      minimumFractionDigits: 0,
    }).format(n);
  function offer(name: string, term: string) {
    return data?.offers?.find(
      (i) =>
        i.code === "plan-" + name.toLowerCase() + "-" + term &&
        i.currency === currency,
    );
  }
  function cost(p: (typeof memberships)[number], term: typeof cycle) {
    const i = offer(p.name, term);
    return i
      ? i.amountMinor / 100
      : term === "quarter"
        ? p.NGN[2]
        : p[currency][term === "year" ? 1 : 0];
  }
  const selected = memberships.find((p) => attempt?.name === p.name);
  const quarter =
    selected && currency === "NGN"
      ? offer(selected.name, "quarter")
      : undefined;
  function button(item: CatalogueItem | undefined, name: string) {
    if (guest)
      return (
        <Link className="btn btn-secondary" href="/account?intent=signup">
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
        {name === "Basic"
          ? "Start with Basic"
          : name === "Premium"
            ? "Go Premium"
            : "Choose " + name}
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
    <main className="container legal plan-page" style={{ maxWidth: 1240 }}>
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
          Currency{" "}
          <select
            disabled={busy}
            value={currency}
            onChange={(e) => {
              if (e.target.value === "USD" && cycle === "quarter") bill("year");
              market(e.target.value as "NGN" | "USD");
              save(undefined);
            }}
          >
            <option>NGN</option>
            <option>USD</option>
          </select>
        </label>
      </div>
      <div className={m.toggle} role="group" aria-label="Billing cycle">
        {(["month", "quarter", "year"] as const)
          .filter((c) => currency === "NGN" || c !== "quarter")
          .map((c) => (
            <button
              key={c}
              disabled={busy}
              aria-pressed={cycle === c}
              onClick={() => {
                bill(c);
                save(undefined);
              }}
            >
              {c === "month"
                ? "Pay monthly"
                : c === "quarter"
                  ? "Quarterly"
                  : "Annual"}
              {currency === "NGN" && c !== "month" && (
                <small>
                  {c === "quarter" ? "Save 10%" : "Save 20% \u00b7 Best value"}
                </small>
              )}
            </button>
          ))}
      </div>
      <div className={m.grid}>
        <article>
          <h2>Free</h2>
          <p>For your first letters</p>
          <div>
            <strong>{money(0)}</strong> / month
          </div>
          <small>No payment required</small>
          <ul>
            <li>Two guest letters</li>
            <li>One new trial after registration</li>
            <li>Choose any experience during your trial</li>
            <li>Guest links last 3 days</li>
            <li>No cash commissions</li>
          </ul>
          <Link className="btn btn-secondary" href="/create?new=1">
            Write a free letter
          </Link>
        </article>
        {memberships.map((p, index) => {
          const total = cost(p, cycle),
            saving = cost(p, "month") * months - total;
          return (
            <article key={p.name}>
              {index !== 0 && (
                <b>{index === 1 ? "Most Popular" : "Maximum Value"}</b>
              )}
              <h2>{p.name}</h2>
              <p>
                {
                  [
                    "For occasional heartfelt notes",
                    "For regular writers and thoughtful planners",
                    "For power users, couples and event planners",
                  ][index]
                }
              </p>
              <div>
                <strong>{money(total / months)}</strong> / month
              </div>
              <small>
                {months === 1
                  ? "Billed for one month. No automatic renewal."
                  : "Billed " +
                    money(total) +
                    " upfront for " +
                    months +
                    " months."}
              </small>
              {saving > 0 && (
                <b>
                  Save {money(saving)}
                  {saving > 2 * cost(p, "month")
                    ? " \u00b7 Over 2 months free"
                    : ""}
                </b>
              )}
              <ul>
                <li>{p.letters} custom letters every month</li>
                {p.extras > 0 && (
                  <li>{p.extras} included add-ons every month</li>
                )}
                <li>Premium letter experiences</li>
                <li>Creator dashboard and letter management</li>
                <li>Shareable links without automatic expiry</li>
                <li>Optional ambassador programme</li>
              </ul>
              {!access?.plan && button(offer(p.name, cycle), p.name)}
            </article>
          );
        })}
      </div>
      <p>
        Allowances refresh monthly. Each payment covers one term without
        automatic renewal. Paid experiences cost extra.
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
          {selected ? (
            <div className={m.review}>
              <p>
                {selected.name} Plan (
                {months === 1
                  ? "Monthly"
                  : months === 3
                    ? "Quarterly"
                    : "Annual"}
                )
              </p>
              <p>
                {selected.letters} letters + {selected.extras} add-ons each
                month for {months} {months === 1 ? "month" : "months"}
              </p>
              {months > 1 && (
                <p>
                  Regular price <s>{money(cost(selected, "month") * months)}</s>{" "}
                  / Discount{" "}
                  {money(
                    cost(selected, "month") * months -
                      attempt.item.amountMinor / 100,
                  )}
                </p>
              )}
              <strong>Total due today {price(attempt.item)}</strong>
              {cycle === "month" &&
                quarter &&
                quarter.amountMinor < attempt.item.amountMinor * 3 && (
                  <>
                    <p>
                      Switch to quarterly and save{" "}
                      {money(
                        (attempt.item.amountMinor * 3 - quarter.amountMinor) /
                          100,
                      )}{" "}
                      over three months. Pay {price(quarter)} today, equivalent
                      to {money(quarter.amountMinor / 300)} per month.
                    </p>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => {
                        bill("quarter");
                        save({
                          name: selected.name,
                          item: quarter,
                          key: crypto.randomUUID(),
                        });
                      }}
                    >
                      Switch to quarterly and save
                    </button>
                  </>
                )}
              <small>
                Secure checkout in {currency}. Access starts after payment
                verification.
              </small>
            </div>
          ) : (
            <p>{price(attempt.item)} / Single purchase</p>
          )}
          <label>
            Receipt email
            <input type="email" maxLength={254} required name="email" />
          </label>
          <label>
            Payment provider
            <select name="processor">
              {data?.processors.map((p) => (
                <option key={p} value={p}>
                  {p.charAt(0).toUpperCase() + p.slice(1)}
                </option>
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
