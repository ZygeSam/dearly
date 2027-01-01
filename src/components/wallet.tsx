"use client";
import { useEffect, useState } from "react";
import { CreditCalculator } from "./credit-calculator";
import { quote, creditPacks } from "@/shared/domain/credit-quote";
import type { CatalogueItem } from "@/lib/contracts";
import Link from "next/link";
import { WalletCards } from "lucide-react";
import { errorMessage, request, type DraftNamespace } from "@/lib/client";
import { price, type CatalogueResponse } from "./plan-menu";
import styles from "./wallet.module.css";

const labels = {
  addon: "Add-on",
  experience: "Experience",
  bonus: "Promotional credits",
  expired: "Promotion expired",
  extension: "Letter extended",
  purchase: "Credits added",
  letter: "Letter published",
  refunded: "Refund",
  disputed: "Dispute",
  reversed: "Reversal",
};
type Balance = {
  points: number;
  awards?: { balance: number; expiry: string }[];
  bonus?: number;
  history: { date: string; kind: keyof typeof labels; delta: number }[];
  pending: null | { reference: string; price: string; points: number };
};
export function Wallet({
  namespace,
  catalogue,
}: {
  namespace: DraftNamespace;
  catalogue: CatalogueResponse;
}) {
  const [balance, setBalance] = useState<Balance>();
  const [error, setError] = useState("");
  const [selection, select] = useState("");
  const [attempt, setAttempt] = useState<{ price: string; key: string }>();
  const [busy, setBusy] = useState(false);
  const [retry, refresh] = useState(0);
  useEffect(() => {
    let active = true;
    request<Balance>("/api/wallet", "GET", undefined, namespace)
      .then((b) => {
        if (active) {
          setBalance(b);
          setError("");
          select(b.pending?.price ?? "");
        }
      })
      .catch((e) => {
        if (active) setError(errorMessage(e));
      });
    return () => {
      active = false;
    };
  }, [namespace, retry]);
  const packs = catalogue.items.filter((i) => i.credits);
  const [custom, selectCustom] = useState<CatalogueItem>();
  const selected = packs.find((i) => i.priceVersionId === selection);
  const pending = balance?.pending;
  const calculated =
    pending && selected && pending.points !== selected.credits
      ? quote(creditPacks(packs, selected.currency), pending.points)
      : undefined;
  const item = pending
    ? pending.points === selected?.credits
      ? selected
      : calculated?.priceVersionId === selection
        ? calculated
        : undefined
    : (custom ?? selected);
  const flexible = pending ? !!calculated : !!custom;
  const currency = packs[0]?.currency ?? "NGN";
  async function topUp(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!item || busy) return;
    const form = new FormData(event.currentTarget);
    const key =
      attempt?.price === item.priceVersionId + ":" + item.credits
        ? attempt.key
        : crypto.randomUUID();
    setAttempt({ price: item.priceVersionId + ":" + item.credits, key });
    setBusy(true);
    setError("");
    try {
      const { checkoutUrl } = await request<{ checkoutUrl: string }>(
        "/api/payments/initialize",
        "POST",
        {
          letterId: "wallet",
          product: item.code,
          ...(flexible
            ? { customCredits: item.credits, quotedMinor: item.amountMinor }
            : {}),
          priceVersionId: item.priceVersionId,
          processor: form.get("processor"),
          email: String(form.get("email")).trim(),
          idempotencyKey: key,
        },
        namespace,
      );
      location.assign(checkoutUrl);
    } catch (e) {
      setBusy(false);
      setError(errorMessage(e));
    }
  }
  return (
    <section id="wallet" aria-label="Letter credits" className={styles.wallet}>
      <header>
        <div>
          <span className="eyebrow">
            <WalletCards size={17} /> LETTER CREDITS
          </span>
          {balance ? (
            <>
              <h2>
                {balance.points} {balance.points === 1 ? "credit" : "credits"}
              </h2>
              <strong>
                Enough for {Math.floor(balance.points / 10)} Wax-Sealed{" "}
                {Math.floor(balance.points / 10) === 1 ? "Letter" : "Letters"}
              </strong>
            </>
          ) : (
            !error && <p role="status">Checking your balance…</p>
          )}
        </div>
        <Link href="/create" className="btn btn-secondary btn-small">
          Write a letter
        </Link>
      </header>
      <p>
        A pass includes monthly letters. You can also buy credits without a
        pass. One letter costs 10 credits. Available allowances are used first,
        then promotional credits before purchased credits.
      </p>
      {balance && (
        <p>
          {balance.points - (balance.bonus ?? 0)} purchased ·{" "}
          {balance.bonus ?? 0} promotional
        </p>
      )}
      {balance?.awards?.map((a, i) => (
        <p key={i}>
          {a.balance} granted {a.balance === 1 ? "credit" : "credits"}{" "}
          {a.expiry === "infinity"
            ? "(no expiry)"
            : "until " + new Date(a.expiry).toLocaleString()}
        </p>
      ))}
      {error && (
        <p role="alert">
          {error}{" "}
          <button className="link-button" onClick={() => refresh(retry + 1)}>
            Refresh credits
          </button>
        </p>
      )}
      {balance?.pending && (
        <p>
          A payment is awaiting verification.{" "}
          <Link
            className="link-button"
            href={
              "/purchase/return?reference=" +
              encodeURIComponent(balance.pending.reference)
            }
          >
            Check payment
          </Link>{" "}
          <Link href="/dashboard#orders">View or cancel order</Link>
        </p>
      )}
      {balance &&
        (catalogue.checkoutEnabled &&
        catalogue.processors.length &&
        packs.length ? (
          <details open={!!balance.pending}>
            <summary>
              {balance.pending ? "Resume checkout" : "Buy credits"}
            </summary>
            <form className="form-stack" onSubmit={topUp}>
              {!pending && creditPacks(packs, currency).length > 0 ? (
                <CreditCalculator
                  items={packs}
                  currency={currency}
                  busy={busy}
                  onEdit={() => {
                    selectCustom(undefined);
                    select("");
                    setError("");
                  }}
                  action={(i) => (
                    <button
                      type="button"
                      className="btn btn-primary"
                      onClick={() => {
                        select("");
                        selectCustom(i);
                      }}
                    >
                      Choose {i.credits} credits
                    </button>
                  )}
                />
              ) : pending ? (
                <p>Pending order / {pending.points} credits</p>
              ) : (
                <div className={styles.packs}>
                  {packs.map((i) => (
                    <button
                      key={i.priceVersionId}
                      type="button"
                      aria-pressed={selection === i.priceVersionId}
                      disabled={
                        busy ||
                        (!!balance.pending &&
                          balance.pending.price !== i.priceVersionId)
                      }
                      onClick={() => select(i.priceVersionId)}
                    >
                      <strong>
                        {i.credits} {i.credits === 1 ? "credit" : "credits"}
                      </strong>
                      <span>
                        {Math.floor(i.credits! / 10)} letters ·{" "}
                        {i.memberPaidNoExpiry
                          ? "No automatic expiry"
                          : i.durationDays
                            ? i.durationDays + " days each"
                            : "No automatic expiry"}
                      </span>
                      <b>{price(i)}</b>
                    </button>
                  ))}
                </div>
              )}
              {item && (
                <>
                  <label>
                    Checkout email
                    <input
                      name="email"
                      type="email"
                      maxLength={254}
                      required
                      autoComplete="email"
                    />
                  </label>
                  <label>
                    Payment processor
                    <select name="processor">
                      {catalogue.processors.map((id) => (
                        <option key={id} value={id}>
                          {id === "nowpayments"
                            ? "NOWPayments (crypto)"
                            : id.charAt(0).toUpperCase() + id.slice(1)}
                        </option>
                      ))}
                    </select>
                  </label>
                  <small>
                    {catalogue.live
                      ? "You will be charged."
                      : "Sandbox only. Use test details."}{" "}
                    Your email goes to the processor. Pending orders keep their
                    original processor.
                  </small>
                  <button className="btn btn-primary" disabled={busy}>
                    {busy
                      ? "Opening checkout…"
                      : (catalogue.live ? "Checkout" : "Test checkout") +
                        " · " +
                        price(item)}
                  </button>
                </>
              )}
            </form>
          </details>
        ) : (
          <p>Top-ups are currently unavailable.</p>
        ))}
      {balance && (
        <details>
          <summary>Recent activity</summary>
          {balance.history.length === 0 ? (
            <p>No credits added or spent yet.</p>
          ) : (
            balance.history.map((entry, i) => (
              <div className={styles.entry} key={i}>
                <span>
                  {labels[entry.kind]}{" "}
                  <small>
                    {new Date(entry.date).toLocaleDateString(undefined, {
                      dateStyle: "medium",
                    })}
                  </small>
                </span>
                <strong>
                  {entry.delta > 0 ? "+" : ""}
                  {entry.delta}
                </strong>
              </div>
            ))
          )}
        </details>
      )}
    </section>
  );
}

export function Extension({
  id,
  days,
  namespace,
}: {
  id: string;
  days: number;
  namespace: DraftNamespace;
}) {
  const [busy, wait] = useState(false),
    [error, tell] = useState("");
  return (
    <>
      <button
        className="link-button"
        disabled={busy}
        onClick={async () => {
          if (
            !confirm(
              "Spend 1 point to add " +
                days +
                " days to this link? This is a one-time extension.",
            )
          )
            return;
          wait(true);
          try {
            await request("/api/wallet", "POST", { id, days }, namespace);
            location.reload();
          } catch (e) {
            tell(errorMessage(e));
            wait(false);
          }
        }}
      >
        Extend {days} days · 1 point
      </button>
      {error && <p role="alert">{error}</p>}
    </>
  );
}
