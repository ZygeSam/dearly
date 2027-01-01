"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, Clock, CheckCircle, AlertCircle } from "lucide-react";
import {
  request,
  getDraftNamespace,
  type DraftNamespace,
  errorMessage,
  findDraftForLetter,
  draftHref,
  saveDraft,
} from "@/lib/client";
export default function PaymentReturn() {
  const [status, setStatus] = useState("checking"),
    [credits, setCredits] = useState(0),
    [membership, member] = useState(false),
    [planName, identifyPlan] = useState(""),
    [detail, setDetail] = useState(""),
    [previewHref, setPreviewHref] = useState("/dashboard");
  useEffect(() => {
    let live = true;
    let timer: ReturnType<typeof setTimeout>;
    let attempt = 0;
    const params = new URLSearchParams(location.search);
    const ref =
      params.get("reference") || params.get("trxref") || params.get("tx_ref");
    const order = params.get("order");
    if (!ref && !order) {
      setStatus("unknown");
      return;
    }
    let namespace: DraftNamespace | undefined;
    async function verify() {
      try {
        namespace ??= await getDraftNamespace();
        const result = await request<{
          status: string;
          letterId: string;
          credits?: number;
          membership?: boolean;
          planCode?: string;
        }>(
          "/api/payments/verify?" +
            (ref
              ? "reference=" + encodeURIComponent(ref)
              : "order=" + encodeURIComponent(order!)),
          "GET",
          undefined,
          namespace,
        );
        if (!live) return;
        setStatus(result.status);
        setDetail("");
        if ("sample" in result && result.sample) {
          setPreviewHref("/pricing");
          if (result.status === "pending" && ++attempt < 6)
            timer = setTimeout(verify, 4000);
          return;
        }
        member(!!result.membership);
        identifyPlan(result.planCode?.split("-")[1] || "");
        setCredits(result.credits ?? 0);
        if (result.letterId === "wallet") {
          setPreviewHref("/dashboard#wallet");
          if (result.status === "pending" && ++attempt < 6)
            timer = setTimeout(verify, 4000);
          return;
        }
        const cached = findDraftForLetter(result.letterId, namespace);
        if (cached) {
          setPreviewHref(draftHref("/create/preview", cached.scope));
          if (["failed", "abandoned"].includes(result.status))
            saveDraft(
              { ...cached.draft, idempotencyKey: undefined },
              cached.scope,
              namespace,
            );
        } else {
          setPreviewHref("/create/manage/" + result.letterId);
        }
        if (result.status === "pending" && ++attempt < 6)
          timer = setTimeout(verify, 4000);
      } catch (e) {
        if (live) {
          setStatus("error");
          setDetail(errorMessage(e));
        }
      }
    }
    void verify();
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, []);
  return (
    <main className="container narrow state-box payment-state">
      {status === "sample_verified" ? (
        <>
          <CheckCircle size={48} />
          <h1>Paystack test verified.</h1>
          <p>No money was charged or credits added. Your draft is unchanged.</p>
        </>
      ) : status === "paid" ? (
        <>
          <CheckCircle size={48} />
          <h1>Payment verified.</h1>
          <p>
            {membership
              ? "Your " +
                (planName
                  ? planName[0].toUpperCase() + planName.slice(1) + " "
                  : "") +
                "plan is active. Your allowances refresh monthly."
              : credits
                ? credits +
                  " app " +
                  (credits === 1 ? "credit" : "credits") +
                  " purchased."
                : "Your premium reveal is unlocked."}{" "}
            {membership
              ? "Open your dashboard to start writing."
              : previewHref.endsWith("#wallet")
                ? "Your credits are ready to use."
                : "Return to the preview to publish your letter."}
          </p>
          {membership && (
            <section>
              <h2>Want to earn 10% to 20% sharing the love?</h2>
              <p>
                Earn on eligible new subscriptions. Basic referrals pay 10%.
                Review the terms before joining.
              </p>
              <a className="btn btn-primary" href="/referrals">
                Activate my ambassador link
              </a>
              <a className="link-button" href="/dashboard">
                No thanks, take me to my dashboard
              </a>
            </section>
          )}
        </>
      ) : status === "checking" || status === "pending" ? (
        <>
          <Clock size={48} />
          <h1>Confirming your payment.</h1>
          <p>
            We’re waiting for the payment processor to verify the transaction.
            {!previewHref.endsWith("#wallet") &&
              "Your letter hasn’t been published yet."}
          </p>
          <button
            className="btn btn-secondary"
            onClick={() => location.reload()}
          >
            Check again
          </button>
          <a className="btn btn-secondary" href="/dashboard#orders">Manage pending orders</a>
        </>
      ) : (
        <>
          <AlertCircle size={48} />
          <h1>
            {status === "reversed"
              ? "Payment reversed."
              : status === "disputed"
                ? "Payment under review."
                : status === "failed"
                  ? "Payment failed."
                  : status === "abandoned"
                    ? "Checkout cancelled."
                    : status === "refunded"
                      ? "Payment refunded."
                      : "Payment not confirmed."}
          </h1>
          <p>
            {detail ||
              (previewHref.endsWith("#wallet")
                ? "Check your credit activity before trying another payment."
                : "Check the payment status before trying again. Your draft is saved.")}
          </p>
          {status === "error" && (
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => location.reload()}
            >
              Check again
            </button>
          )}
        </>
      )}
      <Link className="btn btn-primary" href={previewHref}>
        {previewHref.endsWith("#wallet")
          ? "View wallet"
          : previewHref === "/pricing"
            ? "Return to pricing"
            : previewHref.startsWith("/create/preview")
              ? "Return to preview"
              : previewHref.startsWith("/create/manage/")
                ? "Open your letter"
                : "My letters"}{" "}
        <ArrowRight size={18} />
      </Link>
    </main>
  );
}
