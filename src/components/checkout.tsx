"use client";
import { useState, useEffect } from "react";
import Link from "next/link";
import {
  getDraftNamespace,
  loadDraft,
  saveDraft,
  draftHref,
  request,
  errorMessage,
  type DraftNamespace,
} from "@/lib/client";
import { type CatalogueItem, type CreatorLetter } from "@/lib/contracts";
import { price, planName, type CatalogueResponse } from "./plan-menu";
type Order = {
  namespace: DraftNamespace;
  item: CatalogueItem;
  letter: CreatorLetter;
  live?: boolean;
  processors: string[];
};
export default function Checkout({
  scope,
  priceId,
  invalidScope,
}: {
  scope?: string;
  priceId?: string;
  invalidScope: boolean;
}) {
  const [order, setOrder] = useState<Order>();
  const [processor, setProcessor] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let live = true;
    async function load() {
      const namespace = await getDraftNamespace();
      const draft = loadDraft(scope, namespace);
      if (!draft.id || invalidScope || !priceId) throw Error();
      const [{ letter }, catalogue] = await Promise.all([
        request<{ letter: CreatorLetter }>(
          "/api/letters/" + draft.id,
          "GET",
          undefined,
          namespace,
        ),
        request<CatalogueResponse>("/api/catalogue"),
      ]);
      const item = catalogue.items.find(
        (i) =>
          i.priceVersionId === priceId && i.template === letter.template_key,
      );
      if (
        !item ||
        !catalogue.checkoutEnabled ||
        !catalogue.processors?.length ||
        letter.status !== "draft" ||
        (namespace === "guest" && (item.credits ?? 0) > 10)
      )
        throw Error();
      if (live) {
        setOrder({
          live: catalogue.live,
          namespace,
          item,
          letter,
          processors: catalogue.processors,
        });
        setProcessor(catalogue.processors[0]);
      }
    }
    void load().catch(() => {
      if (live)
        setError(
          "This draft or price is unavailable. Return to your letter to check the current plans.",
        );
    });
    return () => {
      live = false;
    };
  }, [scope, priceId, invalidScope]);
  async function pay(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!order || busy) return;
    const email = String(new FormData(event.currentTarget).get("email")).trim();
    const { namespace, item, letter } = order;
    const draft = loadDraft(scope, namespace);
    if (draft.id !== letter.id || draft.letter.template !== item.template) {
      setError("Your draft changed. Review it again.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const idempotencyKey = draft.idempotencyKey || crypto.randomUUID();
      saveDraft({ ...draft, idempotencyKey }, scope, namespace);
      if (loadDraft(scope, namespace).idempotencyKey !== idempotencyKey) {
        setBusy(false);
        setError(
          "Enable browser storage to keep your order linked to this draft.",
        );
        return;
      }
      const response = await request<{ checkoutUrl: string }>(
        "/api/payments/initialize",
        "POST",
        {
          letterId: letter.id,
          product: item.code,
          priceVersionId: item.priceVersionId,
          processor,
          email,
          idempotencyKey,
        },
        namespace,
      );
      location.assign(response.checkoutUrl);
    } catch (e) {
      setError(errorMessage(e));
      setBusy(false);
    }
  }
  return (
    <main className="container narrow legal plan-page">
      <span className="eyebrow">
        {order?.live ? "CHECKOUT" : "SANDBOX CHECKOUT"}
      </span>
      <h1>Review your order.</h1>
      {order&&order.namespace!=="guest"&&<a href="/dashboard#orders">View or cancel pending orders</a>}
      {!order && !error && <p role="status">Checking your draft and price?</p>}
      {order && (
        <>
          <div className="order-summary">
            <p>
              For <strong>{order.letter.recipient_name}</strong>
            </p>
            <p>{planName(order.item)}</p>
            <p>
              {order.namespace !== "guest" && order.item.memberPaidNoExpiry
                ? "Paid member letters have no automatic expiry"
                : order.item.durationDays
                  ? order.item.durationDays +
                    " days of recipient access per letter"
                  : "No automatic expiry"}
            </p>
            <p>
              Total <strong>{price(order.item)}</strong>
            </p>
          </div>
          <form className="form-stack" onSubmit={pay}>
            <label>
              Checkout email
              <input
                type="email"
                name="email"
                required
                autoComplete="email"
                maxLength={254}
              />
            </label>
            <label>
              Payment processor
              <select
                value={processor}
                onChange={(e) => setProcessor(e.target.value)}
                disabled={busy}
              >
                {order.processors.map((id) => (
                  <option key={id} value={id}>
                    {id === "nowpayments"
                      ? "NOWPayments (crypto)"
                      : id.charAt(0).toUpperCase() + id.slice(1)}
                  </option>
                ))}
              </select>
            </label>
            <p>
              {order?.live ? "You will be charged." : "Use test details only."}{" "}
              Your email goes to the payment processor. A pending checkout stays
              with its original processor.
            </p>
            <button className="btn btn-primary" disabled={busy}>
              {busy
                ? "Preparing checkout..."
                : processor === "paystack"
                  ? "Continue to Paystack"
                  : "Continue to payment"}
            </button>
          </form>
        </>
      )}
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      <p>
        <Link href={draftHref("/create", scope)} className="link-button">
          Return to editor
        </Link>
      </p>
    </main>
  );
}
