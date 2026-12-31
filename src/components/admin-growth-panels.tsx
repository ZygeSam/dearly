"use client";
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
    code: string;
    status: string;
    referred_users: number;
    eligible_buyers: number;
  }>;
  payouts: Array<{
    id: string;
    ambassador_user_id: string;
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

export function AdminGrowthPanels({ token }: { token: string }) {
  const [tab, setTab] = useState<
    "none" | "risk" | "referrals" | "groups" | "reveals" | "media"
  >("none");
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
    if (tab === "none" || !token) return;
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
    <section className="admin-panel" aria-label="Risk and referrals">
      <div className="share-row">
        <button
          type="button"
          className={
            tab === "risk"
              ? "btn btn-primary btn-small"
              : "btn btn-secondary btn-small"
          }
          onClick={() => setTab(tab === "risk" ? "none" : "risk")}
        >
          Risk &amp; fraud events
        </button>
        <button
          type="button"
          className={
            tab === "referrals"
              ? "btn btn-primary btn-small"
              : "btn btn-secondary btn-small"
          }
          onClick={() => setTab(tab === "referrals" ? "none" : "referrals")}
        >
          Ambassadors &amp; payouts
        </button>
        <button
          type="button"
          className={
            tab === "groups"
              ? "btn btn-primary btn-small"
              : "btn btn-secondary btn-small"
          }
          onClick={() => setTab(tab === "groups" ? "none" : "groups")}
        >
          Groups &amp; enterprise
        </button>
        <button
          type="button"
          className={
            tab === "reveals"
              ? "btn btn-primary btn-small"
              : "btn btn-secondary btn-small"
          }
          onClick={() => setTab(tab === "reveals" ? "none" : "reveals")}
        >
          40 Reveals
        </button>
        <button
          type="button"
          className={
            tab === "media"
              ? "btn btn-primary btn-small"
              : "btn btn-secondary btn-small"
          }
          onClick={() => setTab(tab === "media" ? "none" : "media")}
        >
          Media &amp; R2
        </button>
      </div>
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
              {risk.events.map((ev) => (
                <li key={ev.id} className="share-row">
                  <span>
                    <strong>{ev.rule}</strong> ({ev.severity} · {ev.decision})
                    on {ev.event} — {ev.status}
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
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {tab === "referrals" && refs && (
        <div>
          <h3>
            Referrals — Direct {(refs.settings.directBps / 100).toFixed(1)}% ·
            Override {(refs.settings.overrideBps / 100).toFixed(1)}% · Hold{" "}
            {refs.settings.holdDays}d
          </h3>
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
              {refs.ambassadors.map((a) => (
                <li key={a.user_id} className="share-row">
                  <span>
                    <code>{a.code}</code> ({a.status}) · {a.referred_users}{" "}
                    referred · {a.eligible_buyers} buyers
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
                </li>
              ))}
            </ul>
          )}
          <h4>Payout requests ({refs.payouts.length})</h4>
          {refs.payouts.length === 0 ? (
            <p className="muted">No payout requests.</p>
          ) : (
            <ul>
              {refs.payouts.map((p) => (
                <li key={p.id} className="share-row">
                  <span>
                    {p.currency} {(p.amount_minor / 100).toFixed(2)} —{" "}
                    {p.status}
                  </span>
                  {(p.status === "requested" || p.status === "approved") && (
                    <>
                      <button
                        type="button"
                        className="btn btn-secondary btn-small"
                        disabled={busy}
                        onClick={() => {
                          if (p.status === "requested") {
                            void post(
                              "/api/admin/referrals",
                              {
                                action: "process_payout",
                                id: p.id,
                                status: "approved",
                              },
                              "Payout approved. No money has been transferred.",
                            );
                            return;
                          }
                          const reference = window
                            .prompt(
                              "Enter the completed bank transfer reference. This only records a transfer already made.",
                            )
                            ?.trim();
                          if (reference && reference.length >= 3)
                            void post(
                              "/api/admin/referrals",
                              {
                                action: "process_payout",
                                id: p.id,
                                status: "paid",
                                reference,
                              },
                              "Transfer recorded.",
                            );
                        }}
                      >
                        {p.status === "approved"
                          ? "Record completed transfer"
                          : "Approve payout"}
                      </button>
                      <button
                        type="button"
                        className="link-button"
                        disabled={busy}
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
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {tab === "groups" && ge && (
        <div>
          <h3>
            Group Appreciation (30d) — {ge.groups.total} total ·{" "}
            {ge.groups.collecting} collecting · {ge.groups.published} published
            · {ge.groups.contributionsApproved}/{ge.groups.contributionsTotal}{" "}
            contributions approved
          </h3>
          {ge.groups.topGroups.length > 0 && (
            <ul>
              {ge.groups.topGroups.map((g) => (
                <li key={g.id} className="share-row">
                  <span>
                    <strong>{g.title}</strong> ({g.status}) · {g.organiser} ·{" "}
                    {g.approved_contributions}/{g.total_contributions} notes
                  </span>
                </li>
              ))}
            </ul>
          )}
          <h3>
            Enterprise Campaigns (30d) — {ge.enterprise.organisations} orgs ·{" "}
            {ge.enterprise.campaigns} campaigns · {ge.enterprise.recipientsSent}{" "}
            sent · {ge.enterprise.recipientsOpened} opened ·{" "}
            {ge.enterprise.recipientsSuppressed} suppressed
          </h3>
          {ge.enterprise.topOrganisations.length > 0 && (
            <ul>
              {ge.enterprise.topOrganisations.map((o) => (
                <li key={o.id} className="share-row">
                  <span>
                    <strong>{o.name}</strong> (<code>{o.slug}</code>) ·{" "}
                    {o.campaigns} campaigns · {o.recipients} recipients (
                    {o.sent} sent, {o.opened} opened)
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {tab === "reveals" && rev && (
        <div>
          <h3>
            Reveal Marketplace — {rev.totalReveals} reveals ({rev.flagshipCount}{" "}
            flagship) · {rev.unlockedLetters} paid unlocks · {rev.pointsSpent}{" "}
            pts spent
          </h3>
          <ul>
            {rev.byDirection.map((d) => (
              <li key={d.direction} className="share-row">
                <span>
                  <strong>{d.direction}</strong>: {d.catalogue_count} reveals ·{" "}
                  {d.letter_uses} letter uses
                </span>
              </li>
            ))}
          </ul>
          <h4>Top Reveals</h4>
          <ul>
            {rev.topReveals.map((r) => (
              <li key={r.key} className="share-row">
                <span>
                  <strong>{r.name}</strong> ({r.direction} · {r.tier}) —{" "}
                  {r.uses} uses
                </span>
              </li>
            ))}
          </ul>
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
          <ul>
            {med.byKind.map((k) => (
              <li key={k.kind} className="share-row">
                <span>
                  <strong>{k.kind}</strong>: {k.assets} assets (
                  {Math.ceil(k.bytes / 1024)} KB)
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
