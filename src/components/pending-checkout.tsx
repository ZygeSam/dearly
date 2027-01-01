"use client";
import {useRouter} from "next/navigation";
import { useState, useEffect } from "react";
import { request, errorMessage, type DraftNamespace } from "@/lib/client";
import styles from "./pending-checkout.module.css";
type Order = {
  id: string;
  currency: string;
  amount_minor: number;
  product_code: string;
  credits: number;
  gateway: string;
  created_at: string;
  resume: boolean;
};
const path = "/api/account/orders/pending";
export function CheckoutActions({
  id,
  namespace,
  resume = true,
  done,
}: {
  id: string;
  namespace: DraftNamespace;
  resume?: boolean;
  done: () => void;
}) {
  const router=useRouter();
  const [confirm, ask] = useState(false),
    [busy, setBusy] = useState(false),
    [error, say] = useState("");
  async function run(action: "resume" | "cancel") {
    if (busy) return;
    setBusy(true);
    say("");
    try {
      const result = await request<{ checkoutUrl?: string; status?: string }>(
        path,
        "POST",
        { action, id, ...(action === "cancel" ? { unpaid: true } : {}) },
        namespace,
      );
      if (result.checkoutUrl) {
        location.assign(result.checkoutUrl);
        return;
      }
      if (result.status === "abandoned") {
        done();
        return;
      }
      if (result.status === "paid") {
        router.push("/purchase/return?order=" + id);
        return;
      }
      say("Please check your payment status before continuing.");
    } catch (e) {
      say(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className={styles.actions}>
      {confirm ? (
        <>
          <p role="alert">
            Cancel this order in Dearly? Only continue if you have not sent
            money or approved a bank request. Close the payment page and do not use its old link.
            Cancellation does not reverse a payment.
          </p>
          <button
            type="button"
            className="btn btn-secondary"
            disabled={busy}
            onClick={() => ask(false)}
          >
            Keep order
          </button>
          <button
            type="button"
            className="btn btn-primary"
            disabled={busy}
            onClick={() => void run("cancel")}
          >
            {busy ? "Checking payment..." : "I haven't paid. Cancel order"}
          </button>
        </>
      ) : (
        <>
          {resume && (
            <button
              type="button"
              className="btn btn-primary"
              disabled={busy}
              onClick={() => void run("resume")}
            >
              {busy ? "Opening..." : "Resume checkout"}
            </button>
          )}
          <a
            className="btn btn-secondary"
            href={"/purchase/return?order=" + id}
          >
            Check payment status
          </a>
          <button
            type="button"
            className={styles.cancel}
            disabled={busy}
            onClick={() => {
              say("");
              ask(true);
            }}
          >
            Cancel order
          </button>
        </>
      )}
      {error && (
        <p role="alert">
          {error} <a href={"/purchase/return?order=" + id}>Check status</a>
        </p>
      )}
    </div>
  );
}
export function PendingCheckout({
  namespace,
  onCancel,
}: {
  namespace: DraftNamespace;
  onCancel?: () => void;
}) {
  const [items, set] = useState<Order[]>([]),
    [notice, say] = useState("");
  useEffect(() => {
    let active = true;
    function load() {
      void request<{ items: Order[] }>(path, "GET", undefined, namespace)
        .then((v) => {
          if (active && Array.isArray(v.items)) set(v.items);
        })
        .catch(() => {
          if (active)
            say(
              "Unable to load pending orders. Check Orders & receipts before paying again.",
            );
        });
    }
    load();
    window.addEventListener("pageshow", load);
    return () => {
      active = false;
      window.removeEventListener("pageshow", load);
    };
  }, [namespace]);
  return (
    <>
      {notice && (
        <p className="notice" role="status">
          {notice}
        </p>
      )}
      {items.map((o) => (
        <section key={o.id} className={styles.card} aria-label="Pending order">
          <span>Awaiting payment &middot; {o.gateway}</span>
          <h2>
            {o.product_code?.startsWith("plan-")
              ? o.product_code
                  .slice(5)
                  .replace("-quarter", " / 3 months")
                  .replace("-month", " / 1 month")
                  .replace("-year", " / 12 months")
              : o.credits
                ? o.credits + " credits"
                : (o.product_code || "Order").replaceAll("-", " ")}{" "}
            &middot;{" "}
            {new Intl.NumberFormat("en-NG", {
              style: "currency",
              currency: o.currency,
            }).format(o.amount_minor / 100)}
          </h2>
          <small>
            {new Date(o.created_at).toLocaleDateString()} &middot; Order #
            {o.id.slice(0, 8)}
          </small>
          <CheckoutActions
            id={o.id}
            namespace={namespace}
            resume={o.resume}
            done={() => {
              set((rows) => rows.filter((row) => row.id !== o.id));
              say("Order cancelled. You can start a new checkout.");
              onCancel?.();
            }}
          />
        </section>
      ))}
    </>
  );
}
