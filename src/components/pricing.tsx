"use client";
import { PendingCheckout } from "./pending-checkout";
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
  const [invoice, showInvoice] = useState<{
    key: string;
    reference: string;
    amount: number;
    url: string;
  }>();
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
  const hasPacks = data?.items.some(
    (i) => i.currency === currency && !!i.credits,
  );
  const guest = ns === "guest";
  const months = cycle === "year" ? 12 : cycle === "quarter" ? 3 : 1;
  const money = (n: number) =>
    new Intl.NumberFormat("en-NG", {
      style: "currency",
      currency,
      maximumFractionDigits: currency === "NGN" ? 0 : 2,
      minimumFractionDigits: currency === "USD" && !Number.isInteger(n) ? 2 : 0,
    })
      .format(n)
      .replace(/^\$/, "US$");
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
        ? p[currency][2]
        : p[currency][term === "year" ? 1 : 0];
  }
  const selected = memberships.find((p) => attempt?.name === p.name);
  const quarter = selected ? offer(selected.name, "quarter") : undefined;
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
        {item.code.startsWith("plan-") ? "Choose " : "Review "} {name}
      </button>
    );
  }
  async function buy(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!attempt || busy || guest) return;
    const f = new FormData(e.currentTarget);
    const switching = invoice?.key === attempt.key && f.get("unpaid") === "on";
    wait(true);
    say("");
    try {
      const result = await request<
        { checkoutUrl: string } | { invoice: NonNullable<typeof invoice> }
      >(
        "/api/payments/initialize?currency=" + currency + "&switch=offer",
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
          ...(switching ? { replaceCrypto: invoice.reference } : {}),
          email: String(f.get("email")).trim(),
          idempotencyKey: attempt.key,
        },
        ns,
      );
      if ("invoice" in result) {
        showInvoice({ ...result.invoice, key: attempt.key });
        wait(false);
        return;
      }
      location.assign(result.checkoutUrl);
    } catch (err) {
      say(errorMessage(err));
      wait(false);
    }
  }
  return (
    <main className="container legal plan-page" style={{ maxWidth: 1240 }}>
      <span className="eyebrow">DEARLY / PASSES & CREDITS</span>
      <h1>How often do you write?</h1>
      {!guest && (
        <>
          <Link href="/dashboard#orders" className="link-button">
            Orders &amp; receipts
          </Link>
          <PendingCheckout
            key={ns}
            namespace={ns}
            onCancel={() => {
              save(undefined);
              showInvoice(undefined);
              say("");
            }}
          />
        </>
      )}
      <p>
        <strong>Write regularly?</strong> Pay once for a pass. Your letters
        refresh monthly. No automatic renewal.{" "}
        {hasPacks && (
          <a className="link-button" href="#pay-as-you-go">
            Only need a letter or two? Buy credits
          </a>
        )}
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
            onChange={async (e) => {
              const next = e.target.value as "NGN" | "USD";
              save(undefined);
              wait(true);
              say("");
              try {
                const list = await request<CatalogueResponse>(
                  "/api/catalogue?currency=" + next,
                );
                set(list);
                market(next);
              } catch {
                say("Could not switch currency. Please try again.");
              } finally {
                wait(false);
              }
            }}
          >
            <option>NGN</option>
            <option>USD</option>
          </select>
        </label>
      </div>
      <div className={m.toggle} role="group" aria-label="Billing cycle">
        {(["month", "quarter", "year"] as const).map((c) => (
          <button
            key={c}
            disabled={busy}
            aria-pressed={cycle === c}
            onClick={() => {
              bill(c);
              save(undefined);
            }}
          >
            {currency === "USD"
              ? c === "month"
                ? "1 Month"
                : c === "quarter"
                  ? "3 Months"
                  : "12 Months"
              : c === "month"
                ? "Pay monthly"
                : c === "quarter"
                  ? "Quarterly"
                  : "Annual"}
            {c !== "month" && (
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
            <strong>{money(0)}</strong>
          </div>
          <small>No payment required</small>
          <ul>
            <li>Two guest letters</li>
            <li>
              Keep unused guest letters and get one extra when you register.
              Start with three if you sign up directly.
            </li>
            <li>
              One group publication and one enterprise campaign per registered
              account, once only
            </li>
            <li>Choose any experience during your trial</li>
            <li>Guest links last 3 days</li>
            <li>No cash commissions</li>
          </ul>
          <Link className="btn btn-secondary" href="/create?new=1">
            Write a letter
          </Link>
        </article>
        {memberships.map((p, index) => {
          const total = cost(p, cycle),
            saving = cost(p, "month") * months - total;
          return (
            <article key={p.name}>
              {index !== 0 && (
                <b>
                  {index === 1
                    ? "\u2b50 Most Popular"
                    : "\u{1f48e} Maximum Value"}
                </b>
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
              <div className={m.billing} data-billing="">
                <div className={m.due}>
                  Billed <strong>{money(total)}</strong>
                </div>
                <div>
                  {currency === "USD" ? "Once" : "Upfront"} for {months}{" "}
                  {months === 1 ? "month" : "months"}.
                </div>
                <span>No automatic renewal.</span>
              </div>
              {months > 1 && (
                <div className={m.equivalent}>
                  {money(total / months)} / month equivalent
                </div>
              )}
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
                <li>{p.groups} group messages every month</li>
                <li>
                  {p.enterprise} enterprise{" "}
                  {p.enterprise === 1 ? "message" : "messages"} every month
                </li>
                {p.extras > 0 && (
                  <li>{p.extras} included add-ons every month</li>
                )}
                <li>Premium letter experiences</li>
                <li>Creator dashboard and letter management</li>
                <li>Shareable links without automatic expiry</li>
                <li>
                  Optional ambassador programme (earn 10%&ndash;20% referring
                  friends)
                </li>
              </ul>
              {!access?.plan && button(offer(p.name, cycle), p.name)}
            </article>
          );
        })}
      </div>
      <p>
        Allowances refresh monthly. Each payment covers one term without
        automatic renewal. One published group letter or launched enterprise
        campaign counts as one message in its category, regardless of recipient
        count. You don&apos;t need credits to use included letters.
      </p>

      {hasPacks && (
        <>
          <h2 id="pay-as-you-go">Pay as you go with credits</h2>
          <p>
            No pass required. One letter costs 10 credits after any included
            letters. We ask before charging. Add-ons have individual prices. You
            can revisit saved account letters. Resend an unchanged letter for
            free with a personal trial left, 10 or more credits, or an active
            pass.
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
        </>
      )}
      {attempt && (
        <form id="order-review" className="form-stack" onSubmit={buy}>
          <h2>Review {attempt.name}</h2>
          <button
            type="button"
            className="link-button"
            disabled={busy}
            onClick={() => {
              save(undefined);
              showInvoice(undefined);
              say("");
            }}
          >
            Close review
          </button>
          <Link href="/dashboard#orders">View or cancel pending orders</Link>
          {selected ? (
            <div className={m.review}>
              <p>
                {selected.name} {months}-Month Pass
                {currency === "NGN" && (
                  <>
                    {" "}
                    (
                    {months === 1
                      ? "Monthly"
                      : months === 3
                        ? "Quarterly"
                        : "Annual"}
                    )
                  </>
                )}
              </p>
              <p>
                {selected.letters} letters, {selected.groups} group messages,{" "}
                {selected.enterprise} enterprise{" "}
                {selected.enterprise === 1 ? "message" : "messages"}
                {selected.extras > 0 && (
                  <> and {selected.extras} add-ons</>
                )}{" "}
                each month for {months} {months === 1 ? "month" : "months"}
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
                      Upgrade to a 3-Month Pass and save{" "}
                      {money(
                        (attempt.item.amountMinor * 3 - quarter.amountMinor) /
                          100,
                      )}{" "}
                      over three months. Pay {price(quarter)} today, equivalent
                      to {money(quarter.amountMinor / 300)} per month. Letters
                      refresh monthly. No recurring charges.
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
                      {currency === "USD"
                        ? "Switch to 3-Month Pass & Save 10%"
                        : "Switch to quarterly and save"}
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
                  {p === "nowpayments"
                    ? "NOWPayments (crypto)"
                    : p.charAt(0).toUpperCase() + p.slice(1)}
                </option>
              ))}
            </select>
          </label>
          <p>
            {data?.live
              ? "Your payment method will be charged."
              : "Sandbox checkout. Use test payment details only."}
          </p>
          {invoice?.key === attempt.key && (
            <aside
              key={invoice.reference}
              role="region"
              aria-label="Pending crypto checkout"
            >
              <h3 role="status">
                You already have a US${(invoice.amount / 100).toFixed(2)} crypto
                invoice
              </h3>
              <p>
                If you sent crypto, wait for confirmation. Paying again could
                charge you twice.
              </p>
              <a href={invoice.url} className="btn btn-secondary">
                Return to NOWPayments
              </a>
              <label
                style={{
                  display: "flex",
                  gap: 12,
                  alignItems: "center",
                  marginBlock: 16,
                }}
              >
                <input
                  style={{ width: 22, height: 22 }}
                  type="checkbox"
                  name="unpaid"
                  required
                />
                I have not sent crypto. Switch to Paystack and retire this
                invoice in Dearly. I will not pay the old link.
              </label>
            </aside>
          )}
          <button disabled={busy} className="btn btn-primary">
            {invoice?.key === attempt.key
              ? "Switch to Paystack"
              : "Continue to checkout"}
          </button>
          <small>
            {currency === "USD"
              ? "One-time USD price. Available methods and network minimums depend on your provider."
              : "One-time payment in NGN."}{" "}
            No subscription lock-in or automatic charges.
          </small>
        </form>
      )}
      {error && <p role="alert">{error}</p>}
    </main>
  );
}
