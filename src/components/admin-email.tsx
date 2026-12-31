"use client";
import { useCallback, useEffect, useState, useRef } from "react";
import s from "./admin-email.module.css";
const names: Record<string, string> = {
  resend: "Resend",
  brevo: "Brevo",
  postmark: "Postmark",
  mailgun: "Mailgun",
  nodemailer: "Nodemailer / SMTP",
};
type Signal = {
  service: string;
  channel: string;
  result: string;
  observed_at: string;
  attempts: number;
  failures: number;
  last_failure?: string;
  last_reason?: string;
};
type Report = {
  active: boolean;
  enabled: boolean;
  queue: number;
  held: number;
  mode: string;
  providers: { id: string; configured: boolean }[];
  signals: Signal[];
  previews: { subject: string; html: string }[];
};
const failed = (s: Signal) =>
  !["accepted", "reachable", "delivered", "pending"].includes(s.result);
const date = (value: string) => new Date(value).toLocaleString();
export function AdminEmail({ token }: { token: string }) {
  const [data, set] = useState<Report | null>(null),
    [draft, edit] = useState(""),
    [busy, wait] = useState(false),
    [notice, say] = useState(""),
    [error, warn] = useState(""),
    [preview, select] = useState(0);
  const [refreshed, stamp] = useState(0);
  const running = useRef(false);
  const load = useCallback(
    async (action: "report" | "configure" | "check", service?: string) => {
      if (!token || running.current) return;
      running.current = true;
      if (action !== "report") {
        wait(true);
        say("");
      }
      try {
        const res = await fetch("/api/admin/email", {
          method: "POST",
          cache: "no-store",
          headers: {
            "Content-Type": "application/json",
            Authorization: "Bearer " + token,
          },
          body: JSON.stringify({ action, service }),
        });
        if (res.status === 403) {
          set(null);
          warn("Super admin access is required for email settings.");
          return;
        }
        if (!res.ok) throw Error();
        const report: Report = await res.json();
        set(report);
        stamp(Date.now());
        warn("");
        if (action === "configure") {
          edit("");
          say("Routing saved. New attempts will use this setting.");
        }
        if (action === "check") say("Checks complete. No email was sent.");
      } catch {
        warn("Email status unavailable. Displayed results may be outdated.");
      } finally {
        running.current = false;
        wait(false);
      }
    },
    [token],
  );
  useEffect(() => {
    const initial = setTimeout(() => void load("report"), 0);
    const timer = setInterval(() => {
      if (!document.hidden) void load("report");
    }, 60000);
    return () => {
      clearTimeout(initial);
      clearInterval(timer);
    };
  }, [load]);
  const alerts = data?.signals.filter(failed) ?? [];
  const mode = draft || data?.mode;
  const usable =
    data?.providers.filter(
      (p) => p.configured && (mode === "auto" || p.id === mode),
    ) ?? [];
  return (
    <section className={s.mail} aria-label="Email delivery">
      <h2>Email delivery</h2>
      {error && <p role="alert">{error}</p>}
      {data && (
        <>
          <p>
            {data.queue} queued &middot; {data.held} awaiting confirmation
            &middot; Current route <b>{names[data.mode] || "Automatic"}</b>
          </p>
          {!data.active || !data.enabled ? (
            <p className={s.alert}>
              Sending paused.{" "}
              {!data.active
                ? "Enable EMAIL_PROVIDER on the server."
                : "The member mail queue is disabled."}
            </p>
          ) : null}
          {alerts.length > 0 && (
            <p className={s.alert} role="status">
              {alerts
                .map(
                  (a) => names[a.service] + " (" + a.channel + ") " + a.result,
                )
                .join(" / ")}
            </p>
          )}
          {data.held > 0 && (
            <p className={s.alert}>
              Check the provider logs before retrying uncertain sends. Automatic
              resending is blocked.
            </p>
          )}
          <div className={s.row}>
            <label>
              Delivery route
              <select
                value={mode}
                disabled={busy}
                onChange={(e) => {
                  edit(e.target.value);
                  say("");
                }}
              >
                <option value="auto">Automatic failover</option>
                {data.providers.map((p) => (
                  <option key={p.id} disabled={!p.configured} value={p.id}>
                    {names[p.id]} only
                  </option>
                ))}
              </select>
            </label>
            <button
              className="btn btn-primary"
              disabled={busy || mode === data.mode}
              onClick={() => load("configure", mode)}
            >
              Save route
            </button>
            <button
              className="btn btn-secondary"
              disabled={busy}
              onClick={() => load("check")}
            >
              {busy ? "Working..." : "Check connections"}
            </button>
          </div>
          <p>
            {usable.length
              ? usable.map((p) => names[p.id]).join(" \u2192 ")
              : "No configured provider for this route."}{" "}
            {mode !== "auto"
              ? "Automatic fallback is off."
              : usable.length === 1
                ? "Add a second provider to enable fallback."
                : ""}
          </p>
          {notice && <p role="status">{notice}</p>}
          <div className={s.grid}>
            {data.providers.map(({ id, configured }) => {
              const find = (channel: string) =>
                data.signals.find(
                  (s) => s.service === id && s.channel === channel,
                );
              const send = find("send"),
                check = find("check"),
                delivery = find("delivery");
              const stale =
                check &&
                refreshed - Date.parse(check.observed_at) > 30 * 60 * 1000;
              const status = !configured
                ? "Not configured"
                : send && failed(send)
                  ? "Send issue"
                  : check && failed(check)
                    ? "Check failed"
                    : stale
                      ? "Check overdue"
                      : check || send
                        ? "Connected"
                        : "Not checked";
              return (
                <article key={id}>
                  <h3>{names[id]}</h3>
                  <b
                    data-error={
                      configured &&
                      (stale ||
                        [send, check, delivery].some((v) => v && failed(v)))
                    }
                  >
                    {status}
                  </b>
                  {configured && (
                    <>
                      <p>
                        {send ? send.attempts - send.failures : 0} accepted
                        &middot; {send?.failures ?? 0} unsuccessful attempts
                      </p>
                      {[check, send, delivery].map(
                        (item) =>
                          item && (
                            <p key={item.channel}>
                              <strong>{item.channel}</strong> &middot;{" "}
                              {item.result}
                              <br />
                              {date(item.observed_at)}
                            </p>
                          ),
                      )}
                      {send?.last_failure && (
                        <p>
                          Last send issue &middot; {send.last_reason}
                          <br />
                          {date(send.last_failure)}
                        </p>
                      )}
                      {id !== "resend" && <p>Acceptance tracking only</p>}
                    </>
                  )}
                </article>
              );
            })}
          </div>
          <p>
            Connection checks use read access or SMTP verification. Restricted
            keys may send successfully even if a check fails. Results refresh
            every minute. Verification and password resets use Supabase Auth
            separately.
          </p>
          <details>
            <summary>Preview email templates</summary>
            <label>
              Message
              <select value={preview} onChange={(e) => select(+e.target.value)}>
                {data.previews.map((p, i) => (
                  <option key={p.subject} value={i}>
                    {p.subject}
                  </option>
                ))}
              </select>
            </label>
            <iframe
              title="Sample email"
              sandbox=""
              srcDoc={data.previews[preview].html}
            />
          </details>
        </>
      )}
    </section>
  );
}
