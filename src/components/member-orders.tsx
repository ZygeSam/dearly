"use client";
import { useState, useEffect } from "react";
import Link from "next/link";
import { CheckoutActions } from "./pending-checkout";
import { request, type DraftNamespace } from "@/lib/client";
import styles from "./desk.module.css";
type Order = {
  funding_source?: string;
  id: string;
  currency: string;
  amount_minor: number;
  credits: number;
  status: string;
  product_code: string;
  paid_at: string | null;
  created_at: string;
  template_key: string;
};
type History = { items: Order[]; more: boolean };
export function MemberOrders({
  namespace,
  free,
}: {
  namespace: DraftNamespace;
  free: boolean;
}) {
  const [offset, page] = useState(0),
    [attempt, retry] = useState(0);
  const [history, set] = useState<History>(),
    [failed, fail] = useState(false),
    [ad, show] = useState(false);
  useEffect(() => {
    let active = true;
    request<History>(
      "/api/account/orders?offset=" + offset,
      "GET",
      undefined,
      namespace,
    )
      .then((h) => {
        if (!active) return;
        if (!Array.isArray(h.items)) throw Error();
        set(h);
        if (free && offset === 0 && h.more === false && !h.items.length) {
          try {
            const key = "dearly-house:" + namespace;
            if (!sessionStorage.getItem(key)) {
              sessionStorage.setItem(key, "seen");
              show(true);
            }
          } catch {
            /* No storage, no ad. */
          }
        }
      })
      .catch(() => {
        if (active) fail(true);
      });
    return () => {
      active = false;
    };
  }, [namespace, offset, attempt, free]);
  function go(n: number) {
    set(undefined);
    fail(false);
    page(n);
    retry((x) => x + 1);
  }
  return (
    <>
      <details open id="orders" className={styles.orders}>
        <summary>Order history &amp; receipts</summary>
        {history && (
          <button className="link-button" onClick={() => go(offset)}>
            Refresh orders
          </button>
        )}
        {failed ? (
          <p role="alert">
            Couldn’t load orders.{" "}
            <button className="link-button" onClick={() => go(offset)}>
              Retry orders
            </button>
          </p>
        ) : !history ? (
          <p role="status">Loading orders…</p>
        ) : !history.items.length ? (
          <p>
            No purchases yet. Your receipts will appear here after verification.
          </p>
        ) : (
          history.items.map((o) => {
            const amount = new Intl.NumberFormat("en-NG", {
              style: "currency",
              currency: o.currency,
            });
            const total = amount.format(
              o.amount_minor /
                10 ** (amount.resolvedOptions().maximumFractionDigits ?? 2),
            );
            const label = o.product_code?.startsWith("plan-")
              ? o.product_code.replaceAll("-", " ")
              : o.credits
                ? o.credits + " app " + (o.credits === 1 ? "credit" : "credits")
                : o.template_key.replaceAll("-", " ") + " reveal";
            const date = new Date(o.paid_at ?? o.created_at);
            const receipt = [
              "Dearly · Sandbox receipt",
              o.funding_source === "earnings"
                ? "Paid with referral earnings"
                : "Test payment only",
              o.id,
              date.toISOString(),
              o.product_code,
              label,
              total,
              o.status,
            ].join("\n");
            return (
              <article key={o.id}>
                <div>
                  <strong>{label}</strong>
                  {o.funding_source === "earnings" && (
                    <p>Paid with referral earnings</p>
                  )}
                  <p>
                    {date.toLocaleDateString()} ·{" "}
                    {o.status === "abandoned" ? "Cancelled" : o.status} ·{" "}
                    {total}
                  </p>
                </div>
                {o.status === "pending" && (
                  <CheckoutActions
                    id={o.id}
                    namespace={namespace}
                    done={() => go(offset)}
                  />
                )}
                {o.status === "paid" && o.paid_at && (
                  <a
                    download={"dearly-" + o.id + ".txt"}
                    href={
                      "data:text/plain;charset=utf-8," +
                      encodeURIComponent(receipt)
                    }
                  >
                    Download test receipt
                  </a>
                )}
              </article>
            );
          })
        )}
        {offset > 0 && (
          <button className="link-button" onClick={() => go(offset - 20)}>
            Newer orders
          </button>
        )}
        {history?.more && (
          <button className="link-button" onClick={() => go(offset + 20)}>
            Older orders
          </button>
        )}
      </details>
      {free &&
        ad &&
        history?.more === false &&
        offset === 0 &&
        !history.items.length && (
          <aside aria-label="Dearly house ad" className={styles.house}>
            <small>Ad · Dearly</small>
            <p>
              Want a letter that lasts? A purchased member point keeps a
              Wax-Sealed Letter open without automatic expiry.
            </p>
            <Link href="/pricing">Explore plans</Link>{" "}
            <button className="link-button" onClick={() => show(false)}>
              Dismiss
            </button>
          </aside>
        )}
    </>
  );
}
