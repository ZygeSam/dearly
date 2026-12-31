"use client";
import ui from "./member-space.module.css";
import { HeartHandshake } from "lucide-react";
import { useEffect, useState } from "react";
import Link from "next/link";
import { errorMessage, request } from "@/lib/client";
import {
  referralMilestones,
  type ReferralSummary,
} from "@/modules/referrals/public";

import { price, type CatalogueResponse } from "./plan-menu";
type SummaryWithPending = ReferralSummary & {
  packs: CatalogueResponse["items"];
  pendingCode?: string;
};

function formatMoney(minor: number, currency: string) {
  try {
    const f = new Intl.NumberFormat(undefined, {
      style: "currency",
      currency,
    });
    return f.format(
      minor / 10 ** (f.resolvedOptions().maximumFractionDigits ?? 2),
    );
  } catch {
    return `${(minor / 100).toFixed(2)} ${currency}`;
  }
}

export function ReferralsCentre({ enabled }: { enabled: boolean }) {
  const [data, setData] = useState<SummaryWithPending | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [codeInput, setCodeInput] = useState("");
  const [refInput, setRefInput] = useState("");
  const [accepted, accept] = useState(false);
  const [choice, choose] = useState<{ price: string; key: string }>();
  const [busy, setBusy] = useState(false);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    if (!enabled) return;
    let active = true;
    request<SummaryWithPending>("/api/referrals", "GET")
      .then((res) => {
        if (active) {
          setData(res);
          setError("");
        }
      })
      .catch((e) => {
        if (active) setError(errorMessage(e));
      });
    return () => {
      active = false;
    };
  }, [enabled, tick]);

  if (!enabled) {
    return (
      <main className="mx-auto max-w-2xl px-6 py-16">
        <h1 className="text-2xl font-semibold">Ambassador centre</h1>
        <p className="mt-3 text-sm opacity-80">
          Referrals are currently disabled in this environment.
        </p>
        <Link href="/dashboard" className="mt-6 inline-block underline">
          Back to My letters
        </Link>
      </main>
    );
  }

  async function submit(action: () => Promise<void>) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await action();
      setTick((t) => t + 1);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  const shareUrl =
    data?.enrolled && typeof window !== "undefined"
      ? `${window.location.origin}/api/referrals/go/${data.code}`
      : "";

  return (
    <main className={ui.desk} data-space="referrals">
      <header>
        <HeartHandshake aria-hidden />
        <Link href="/dashboard">My letters</Link>
        <h1>
          {data?.enrolled ? "Ambassador centre" : "Ambassador preferences"}
        </h1>
        <p>
          {data?.enrolled
            ? "Share your personal link and follow eligible purchases from review to cleared earnings."
            : "Joining is optional. Review the terms before you decide."}
        </p>
      </header>

      {error && (
        <p role="alert" className="rounded border border-red-300 p-3 text-sm">
          {error}
        </p>
      )}
      {notice && (
        <p role="status" className="rounded border p-3 text-sm">
          {notice}
        </p>
      )}

      {!data && !error && <p className="text-sm opacity-75">Loading…</p>}

      {data && !data.enrolled && (
        <section className="rounded-lg border p-6 space-y-4">
          <h2 className="text-lg font-medium">Join as an ambassador</h2>
          <p className="text-sm opacity-80">
            Earn {(data.settings.directBps / 100).toFixed(1)}% on eligible net
            sales for {data.settings.attributionDays} days after referral
            attribution. Commissions clear after a {data.settings.holdDays}-day
            review window.
          </p>
          <label className="block text-sm space-y-1">
            <span>
              Custom code (optional, 5–24 lowercase letters/digits/hyphens)
            </span>
            <input
              value={codeInput}
              onChange={(e) => setCodeInput(e.target.value)}
              placeholder="leave blank to auto-generate"
              className="w-full rounded border px-3 py-2"
            />
          </label>
          <label>
            <input
              type="checkbox"
              checked={accepted}
              onChange={(e) => accept(e.target.checked)}
            />{" "}
            I agree to join the ambassador programme. Refunded or disputed sales
            can reverse earnings. Only cleared funds can be spent on credits.
          </label>
          <button
            type="button"
            disabled={busy || !accepted}
            onClick={() =>
              submit(async () => {
                await request("/api/referrals", "POST", {
                  action: "enroll",
                  accepted: true,
                  ...(codeInput.trim() ? { code: codeInput.trim() } : {}),
                });
                setNotice("You are enrolled as an ambassador.");
              })
            }
            className="rounded border px-4 py-2 text-sm font-medium"
          >
            {busy ? "Enrolling…" : "Create my referral link"}
          </button>
        </section>
      )}

      {data?.enrolled && (
        <>
          <section className="rounded-lg border p-6 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-xs uppercase opacity-70">
                  Your referral code
                </p>
                <p className="font-mono text-lg font-semibold">{data.code}</p>
              </div>
              <span className="rounded border px-2 py-1 text-xs uppercase">
                {data.status}
              </span>
            </div>
            {shareUrl && (
              <div className="flex flex-wrap items-center gap-2">
                <input
                  readOnly
                  value={shareUrl}
                  aria-label="Referral link"
                  className="flex-1 rounded border px-3 py-2 text-sm font-mono"
                />
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(shareUrl);
                    setNotice("Referral link copied.");
                  }}
                  className="rounded border px-3 py-2 text-sm"
                >
                  Copy link
                </button>
              </div>
            )}
            <dl className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-2 text-sm">
              <div>
                <dt className="opacity-70">Referred users</dt>
                <dd className="text-lg font-semibold">{data.referredUsers}</dd>
              </div>
              <div>
                <dt className="opacity-70">Eligible buyers</dt>
                <dd className="text-lg font-semibold">{data.eligibleBuyers}</dd>
              </div>
              <div>
                <dt className="opacity-70">Direct rate</dt>
                <dd className="text-lg font-semibold">
                  {(data.settings.directBps / 100).toFixed(1)}%
                </dd>
              </div>
              <div>
                <dt className="opacity-70">Recruited</dt>
                <dd className="text-lg font-semibold">
                  {data.recruited} / {data.maxRecruited}
                </dd>
              </div>
            </dl>
          </section>

          <section className="rounded-lg border p-6 space-y-3">
            <h2 className="text-lg font-medium">Earnings wallet</h2>
            {data.balances.length === 0 ? (
              <p className="text-sm opacity-75">No commissions recorded yet.</p>
            ) : (
              <div className="space-y-4">
                {data.balances.map((b) => (
                  <div
                    key={b.currency}
                    className="rounded border p-4 space-y-3 text-sm"
                  >
                    <div className="flex flex-wrap justify-between gap-2">
                      <strong>{b.currency}</strong>
                      <span>
                        Eligible sales:{" "}
                        {formatMoney(b.eligible_sales_minor, b.currency)}
                      </span>
                    </div>
                    <dl className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      <div>
                        <dt className="opacity-70">Pending</dt>
                        <dd>{formatMoney(b.pending_minor, b.currency)}</dd>
                      </div>
                      <div>
                        <dt className="opacity-70">Available</dt>
                        <dd>{formatMoney(b.available_minor, b.currency)}</dd>
                      </div>
                      <div>
                        <dt className="opacity-70">Paid</dt>
                        <dd>{formatMoney(b.paid_minor, b.currency)}</dd>
                      </div>
                      <div>
                        <dt className="opacity-70">Reversed</dt>
                        <dd>{formatMoney(b.reversed_minor, b.currency)}</dd>
                      </div>
                    </dl>
                    {data.status === "active" &&
                      data.packs
                        .filter((i) => i.currency === b.currency)
                        .map((i) => (
                          <div key={i.priceVersionId}>
                            {choice?.price === i.priceVersionId ? (
                              <div>
                                <p>
                                  Spend {price(i)} from your earnings for{" "}
                                  {i.credits} letter credits? You will have{" "}
                                  {formatMoney(
                                    b.available_minor - i.amountMinor,
                                    b.currency,
                                  )}{" "}
                                  left.
                                </p>
                                <button
                                  className="btn btn-primary"
                                  disabled={
                                    busy || b.available_minor < i.amountMinor
                                  }
                                  onClick={() =>
                                    submit(async () => {
                                      const r = await request<{
                                        credits: number;
                                      }>("/api/referrals", "POST", {
                                        action: "exchange",
                                        ...choice,
                                        currency: i.currency,
                                      });
                                      choose(undefined);
                                      setNotice(
                                        "Added " +
                                          r.credits +
                                          " letter credits. View them in My letters.",
                                      );
                                    })
                                  }
                                >
                                  Confirm purchase
                                </button>
                                <button
                                  className="link-button"
                                  disabled={busy}
                                  onClick={() => choose(undefined)}
                                >
                                  Cancel
                                </button>
                              </div>
                            ) : (
                              <button
                                className="btn btn-secondary"
                                disabled={
                                  busy || b.available_minor < i.amountMinor
                                }
                                onClick={() =>
                                  choose({
                                    price: i.priceVersionId,
                                    key: crypto.randomUUID(),
                                  })
                                }
                              >
                                Buy {i.credits} credits for {price(i)}
                              </button>
                            )}
                          </div>
                        ))}
                    {data.status === "active" &&
                      b.available_minor >= data.settings.minPayoutMinor && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            submit(async () => {
                              await request("/api/referrals", "POST", {
                                action: "request_payout",
                                currency: b.currency,
                                amountMinor: b.available_minor,
                              });
                              setNotice(`Payout requested for ${b.currency}.`);
                            })
                          }
                          className="rounded border px-3 py-1.5 text-sm"
                        >
                          Request payout (
                          {formatMoney(b.available_minor, b.currency)})
                        </button>
                      )}
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="rounded-lg border p-6 space-y-3">
            <h2 className="text-lg font-medium">Milestones</h2>
            <ul className="space-y-2 text-sm">
              {referralMilestones.map((m) => {
                const unlocked = data.milestones.some(
                  (u) => u.threshold === m.threshold,
                );
                return (
                  <li
                    data-earned={unlocked}
                    key={m.threshold}
                    className="flex items-center justify-between border-b pb-2 last:border-b-0"
                  >
                    <span>
                      <progress
                        aria-label={m.label}
                        max={m.threshold}
                        value={
                          unlocked
                            ? m.threshold
                            : Math.min(data.eligibleBuyers, m.threshold)
                        }
                      />
                      <strong>{m.threshold}</strong> buyers — {m.label}
                    </span>
                    <span className="text-xs uppercase opacity-75">
                      {unlocked
                        ? "Unlocked"
                        : Math.max(0, m.threshold - data.eligibleBuyers) +
                          " more eligible buyers"}
                    </span>
                  </li>
                );
              })}
            </ul>
          </section>

          <section className="rounded-lg border p-6 space-y-3">
            <h2 className="text-lg font-medium">Recent ledger activity</h2>
            {data.history.length === 0 ? (
              <p className="text-sm opacity-75">No activity yet.</p>
            ) : (
              <ul className="space-y-2 text-sm">
                {data.history.map((h) => (
                  <li
                    key={h.id}
                    className="flex flex-wrap justify-between gap-2 border-b pb-2 last:border-b-0"
                  >
                    <span>
                      {h.type === "adjustment" && h.amount_minor < 0
                        ? "Credit purchase"
                        : h.type + " (L" + h.level + ")"}{" "}
                      · {h.status}
                      {h.order_ref ? ` · #${h.order_ref}` : ""}
                    </span>
                    <span className="font-mono">
                      {formatMoney(h.amount_minor, h.currency)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}

      {data && (
        <section className="rounded-lg border p-6 space-y-3">
          <h2 className="text-base font-medium">Were you invited?</h2>
          <div className="flex flex-wrap gap-2">
            <input
              aria-label="Invitation code"
              value={refInput || data.pendingCode || ""}
              onChange={(e) => setRefInput(e.target.value)}
              placeholder="Enter ambassador code"
              className="flex-1 rounded border px-3 py-2 text-sm"
            />
            <button
              type="button"
              disabled={busy || !(refInput.trim() || data.pendingCode)}
              onClick={() =>
                submit(async () => {
                  const code = (
                    refInput.trim() ||
                    data.pendingCode ||
                    ""
                  ).toLowerCase();
                  await request("/api/referrals", "POST", {
                    action: "attribute",
                    code,
                  });
                  setNotice("Referral code applied.");
                  setRefInput("");
                })
              }
              className="rounded border px-4 py-2 text-sm"
            >
              Apply code
            </button>
          </div>
        </section>
      )}
    </main>
  );
}
