"use client";
import { AdminGrid } from "./admin-grid";

import { useEffect, useState } from "react";
import type { AdminGroupEnterpriseStats } from "@/modules/group-enterprise/public";

type RiskEvent = {
  id: string;
  rule: string;
  severity: string;
  decision: string;
  event: string;
  status: string;
  time: string;
};
type RiskPayload = {
  open: number;
  blocked: number;
  challenged: number;
  events: RiskEvent[];
};
type ReferralAdminPayload = {
  settings: {
    directBps: number;
    overrideBps: number;
    maxRecruited: number;
    attributionDays: number;
    holdDays: number;
    minPayoutMinor: number;
  };
  ambassadors: Array<{
    user_id: string;
    member_email?: string;
    code: string;
    status: string;
    referred_users: number;
    eligible_buyers: number;
  }>;
  payouts: Array<{
    bank?: string;
    last4?: string;
    transferState?: string;
    mode?: string;
    feeMinor?: number;
    id: string;
    ambassador_user_id: string;
    member_email?: string;
    amount_minor: number;
    currency: string;
    status: string;
    reference: string | null;
    requested_at: string;
  }>;
};

type RevealStatsPayload = {
  totalReveals: number;
  flagshipCount: number;
  unlockedLetters: number;
  pointsSpent: number;
  byDirection: Array<{
    direction: string;
    catalogue_count: number;
    letter_uses: number;
  }>;
  topReveals: Array<{
    key: string;
    name: string;
    direction: string;
    tier: string;
    credit_cost: number;
    uses: number;
  }>;
};

type MediaStatsPayload = {
  totalAssets: number;
  readyAssets: number;
  pendingAssets: number;
  totalBytes: number;
  keepsakeLetters: number;
  r2Configured: boolean;
  cdnConfigured: boolean;
  byKind: Array<{ kind: string; assets: number; bytes: number }>;
};

import panel from "./admin-grid.module.css";
function Stats({
  title,
  values,
}: {
  title: string;
  values: Record<string, string | number>;
}) {
  return (
    <>
      <h3>{title}</h3>
      <dl className={panel.stats}>
        {Object.entries(values).map(([key, value]) => (
          <div key={key}>
            <dt>{key}</dt>
            <dd
              style={
                key === "Suppressed" && value ? { color: "#ffb9b4" } : undefined
              }
            >
              {value}
            </dd>
          </div>
        ))}
      </dl>
    </>
  );
}
export function AdminGrowthPanels({
  token,
  tab,
}: {
  token: string;
  tab: "risk" | "referrals" | "groups" | "reveals" | "media";
}) {
  const [risk, setRisk] = useState<RiskPayload | null>(null);
  const [refs, setRefs] = useState<ReferralAdminPayload | null>(null);
  const [ge, setGe] = useState<AdminGroupEnterpriseStats | null>(null);
  const [rev, setRev] = useState<RevealStatsPayload | null>(null);
  const [med, setMed] = useState<MediaStatsPayload | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    if (!token) return;
    let active = true;
    const url =
      tab === "risk"
        ? "/api/admin?section=risk&days=30"
        : tab === "referrals"
          ? "/api/admin/referrals"
          : tab === "groups"
            ? "/api/admin/group-enterprise?days=30"
            : tab === "reveals"
              ? "/api/admin/reveals"
              : "/api/admin/media";
    fetch(url, {
      headers: { Authorization: "Bearer " + token },
      cache: "no-store",
    })
      .then(async (r) => {
        const body = await r.json();
        if (!r.ok) throw new Error(body.error || "Request failed");
        return body;
      })
      .then((body) => {
        if (!active) return;
        if (tab === "risk") setRisk(body);
        else if (tab === "referrals") setRefs(body);
        else if (tab === "groups") setGe(body);
        else if (tab === "reveals") setRev(body);
        else setMed(body);
        setError("");
      })
      .catch((e: Error) => {
        if (active) setError(e.message);
      });
    return () => {
      active = false;
    };
  }, [tab, token, tick]);

  async function post(url: string, payload: object, okText: string) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: "Bearer " + token,
        },
        body: JSON.stringify(payload),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error || "Action failed");
      setNotice(okText);
      setTick((t) => t + 1);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Action failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="admin-panel" aria-label={tab}>
      {!error && !risk && !refs && !ge && !rev && !med && (
        <p role="status">Loading records...</p>
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {notice && <p role="status">{notice}</p>}

      {tab === "risk" && risk && (
        <div>
          <h3>
            Risk overview (30d) — {risk.open} open · {risk.blocked} blocked ·{" "}
            {risk.challenged} challenged
          </h3>
          {risk.events.length === 0 ? (
            <p className="muted">No risk events recorded.</p>
          ) : (
            <ul>
              <li>
                <AdminGrid label="events" rows={risk.events}>
                  {(ev) => (
                    <div key={ev.id} className="share-row">
                      <span>
                        <strong>{ev.rule}</strong> ({ev.severity} ·{" "}
                        {ev.decision}) on {ev.event} — {ev.status}
                      </span>
                      {ev.status === "open" && (
                        <>
                          <button
                            type="button"
                            className="btn btn-secondary btn-small"
                            disabled={busy}
                            onClick={() =>
                              void post(
                                "/api/admin",
                                {
                                  action: "risk_review",
                                  id: ev.id,
                                  status: "resolved",
                                },
                                "Risk event resolved.",
                              )
                            }
                          >
                            Resolve
                          </button>
                          <button
                            type="button"
                            className="link-button"
                            disabled={busy}
                            onClick={() =>
                              void post(
                                "/api/admin",
                                {
                                  action: "risk_review",
                                  id: ev.id,
                                  status: "dismissed",
                                },
                                "Risk event dismissed.",
                              )
                            }
                          >
                            Dismiss
                          </button>
                        </>
                      )}
                    </div>
                  )}
                </AdminGrid>
              </li>
            </ul>
          )}
        </div>
      )}

      {tab === "referrals" && refs && (
        <div>
          <Stats
            title="Ambassador programme"
            values={{
              Ambassadors: refs.ambassadors.length,
              Direct: (refs.settings.directBps / 100).toFixed(1) + "%",
              Override: (refs.settings.overrideBps / 100).toFixed(1) + "%",
              Hold: refs.settings.holdDays + " days",
            }}
          />
          <div className="share-row">
            <span>Override rate:</span>
            {([0, 20, 50] as const).map((bps) => (
              <button
                key={bps}
                type="button"
                className={
                  refs.settings.overrideBps === bps
                    ? "btn btn-primary btn-small"
                    : "btn btn-secondary btn-small"
                }
                disabled={busy}
                onClick={() =>
                  void post(
                    "/api/admin/referrals",
                    { action: "admin_set_override", overrideBps: bps },
                    `Override set to ${(bps / 100).toFixed(1)}%.`,
                  )
                }
              >
                {(bps / 100).toFixed(1)}%
              </button>
            ))}
          </div>
          <h4>Ambassadors ({refs.ambassadors.length})</h4>
          {refs.ambassadors.length === 0 ? (
            <p className="muted">No ambassadors yet.</p>
          ) : (
            <ul>
              <li>
                <AdminGrid label="ambassadors" rows={refs.ambassadors}>
                  {(a) => (
                    <div key={a.user_id} className="share-row">
                      <span>
                        <strong>{a.member_email}</strong> <code>{a.code}</code>{" "}
                        ({a.status}) · {a.referred_users} referred ·{" "}
                        {a.eligible_buyers} buyers
                      </span>
                      {a.status === "active" ? (
                        <button
                          type="button"
                          className="link-button"
                          disabled={busy}
                          onClick={() =>
                            void post(
                              "/api/admin/referrals",
                              {
                                action: "admin_status",
                                userId: a.user_id,
                                status: "paused",
                              },
                              `Paused ${a.code}.`,
                            )
                          }
                        >
                          Pause
                        </button>
                      ) : (
                        <button
                          type="button"
                          className="btn btn-secondary btn-small"
                          disabled={busy}
                          onClick={() =>
                            void post(
                              "/api/admin/referrals",
                              {
                                action: "admin_status",
                                userId: a.user_id,
                                status: "active",
                              },
                              `Activated ${a.code}.`,
                            )
                          }
                        >
                          Activate
                        </button>
                      )}
                    </div>
                  )}
                </AdminGrid>
              </li>
            </ul>
          )}
          <h4>Payout requests ({refs.payouts.length})</h4>
          {refs.payouts.length === 0 ? (
            <p className="muted">No payout requests.</p>
          ) : (
            <ul>
              <li>
                <AdminGrid label="payouts" rows={refs.payouts}>
                  {(p) => (
                    <div key={p.id} className="share-row">
                      <span>
                        {p.member_email} {p.currency}{" "}
                        {(p.amount_minor / 100).toFixed(2)} — {p.status}{" "}
                        {p.bank} {p.last4 && " ending " + p.last4} {p.mode}{" "}
                        {p.transferState}{" "}
                        {p.currency === "NGN" && p.status === "requested" && (
                          <small>
                            Estimated Paystack fee NGN{" "}
                            {p.amount_minor <= 500000
                              ? 10
                              : p.amount_minor <= 5000000
                                ? 25
                                : 50}
                            {p.amount_minor >= 1000000
                              ? " + NGN 50 stamp duty"
                              : ""}
                          </small>
                        )}
                        {p.feeMinor != null &&
                          " / fee " + (p.feeMinor / 100).toFixed(2)}
                      </span>
                      {(p.status === "requested" ||
                        p.status === "approved") && (
                        <>
                          <button
                            type="button"
                            className="btn btn-secondary btn-small"
                            disabled={busy}
                            onClick={() => {
                              const send = p.status === "requested";
                              if (
                                send &&
                                !window.confirm(
                                  "Approve and send " +
                                    p.currency +
                                    " " +
                                    (p.amount_minor / 100).toFixed(2) +
                                    " to " +
                                    p.bank +
                                    " ending " +
                                    p.last4 +
                                    " (" +
                                    p.mode +
                                    ")?",
                                )
                              )
                                return;
                              const otp =
                                p.transferState === "otp"
                                  ? window
                                      .prompt(
                                        "Paystack transfer OTP. Leave empty to check status.",
                                      )
                                      ?.trim()
                                  : undefined;
                              void post(
                                "/api/admin/referrals",
                                {
                                  action: "process_payout",
                                  id: p.id,
                                  status: send ? "approved" : "check",
                                  ...(otp ? { otp } : {}),
                                },
                                "Payout updated. Check the transfer status.",
                              );
                            }}
                          >
                            {p.status === "approved"
                              ? p.transferState === "otp"
                                ? "Enter Paystack OTP"
                                : "Check transfer"
                              : "Approve and send"}
                          </button>
                          <button
                            type="button"
                            className="link-button"
                            disabled={busy || p.status !== "requested"}
                            onClick={() =>
                              void post(
                                "/api/admin/referrals",
                                {
                                  action: "process_payout",
                                  id: p.id,
                                  status: "rejected",
                                },
                                "Payout rejected.",
                              )
                            }
                          >
                            Reject
                          </button>
                        </>
                      )}
                    </div>
                  )}
                </AdminGrid>
              </li>
            </ul>
          )}
        </div>
      )}

      {tab === "groups" && ge && (
        <div>
          <Stats
            title="Group letters / 30 days"
            values={{
              Total: ge.groups.total,
              Collecting: ge.groups.collecting,
              Published: ge.groups.published,
              "Approved notes":
                ge.groups.contributionsApproved +
                " / " +
                ge.groups.contributionsTotal,
            }}
          />
          {ge.groups.topGroups.length > 0 && (
            <AdminGrid label="group letters" rows={ge.groups.topGroups} />
          )}
          <Stats
            title="Team campaigns / 30 days"
            values={{
              Organisations: ge.enterprise.organisations,
              Campaigns: ge.enterprise.campaigns,
              Sent: ge.enterprise.recipientsSent,
              Opened: ge.enterprise.recipientsOpened,
              Suppressed: ge.enterprise.recipientsSuppressed,
            }}
          />
          {ge.enterprise.topOrganisations.length > 0 && (
            <AdminGrid
              label="organisations"
              rows={ge.enterprise.topOrganisations}
            />
          )}
        </div>
      )}

      {tab === "reveals" && rev && (
        <div>
          <Stats
            title="Experience library"
            values={{
              Experiences: rev.totalReveals,
              Flagship: rev.flagshipCount,
              "Paid unlocks": rev.unlockedLetters,
              "Credits spent": rev.pointsSpent,
            }}
          />
          <AdminGrid label="themes" rows={rev.byDirection} />
          <h4>Most used experiences</h4>
          <AdminGrid label="experiences" rows={rev.topReveals} />
        </div>
      )}

      {tab === "media" && med && (
        <div>
          <h3>
            Media Storage (Cloudflare R2:{" "}
            {med.r2Configured ? "configured" : "not configured"} · CDN:{" "}
            {med.cdnConfigured ? "active" : "R2 presigned"}) — {med.readyAssets}{" "}
            ready ({med.pendingAssets} pending) ·{" "}
            {Math.ceil(med.totalBytes / 1024)} KB · {med.keepsakeLetters}{" "}
            keepsakes
          </h3>
          <AdminGrid label="media" rows={med.byKind} />
        </div>
      )}
    </section>
  );
}
