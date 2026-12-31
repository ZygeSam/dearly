"use client";
import { useEffect, useState } from "react";
import { AdminGrid } from "./admin-grid";
import s from "./admin-grid.module.css";
type Report = {
  bytes: number;
  unprotected: number;
  devices: number;
  email: boolean;
  push: boolean;
  payments: boolean;
  backup?: { uploaded_at: string; run_id: string };
  checks: {
    checked_at: string;
    healthy: boolean;
    connections: number;
    blocked: number;
    bytes: number;
  }[];
  jobs: { jobname: string; status: string; end_time: string }[];
  queues: { channel: string; state: string; total: number }[];
};
export function Infrastructure({ token }: { token: string }) {
  const [data, set] = useState<Report>(),
    [err, fail] = useState(false),
    [tick, reload] = useState(0),
    [now, time] = useState(0);
  useEffect(() => {
    const c = new AbortController();
    async function load() {
      try {
        const r = await fetch("/api/admin/infrastructure", {
          headers: { Authorization: "Bearer " + token },
          cache: "no-store",
          signal: c.signal,
        });
        if (!r.ok) throw Error();
        const d = await r.json();
        if (!c.signal.aborted) {
          set(d);
          time(Date.now());
          fail(false);
        }
      } catch {
        if (!c.signal.aborted) fail(true);
      }
    }
    void load();
    const timer = setInterval(load, 60000);
    return () => {
      c.abort();
      clearInterval(timer);
    };
  }, [token, tick]);
  const current = data?.checks[0],
    backup = data?.backup;
  const fresh = current && now - Date.parse(current.checked_at) < 40 * 60000;
  const stale = !backup || now - Date.parse(backup.uploaded_at) > 30 * 3600000;
  return (
    <section>
      <button
        className="btn btn-secondary"
        onClick={() => reload((n) => n + 1)}
      >
        Refresh health
      </button>
      {err ? (
        <p role="alert">Health data unavailable. Refresh or sign in again.</p>
      ) : !data ? (
        <p role="status">Checking services...</p>
      ) : (
        <>
          <dl className={s.stats}>
            {Object.entries({
              Database: (data.bytes / 1048576).toFixed(1) + " MB",
              "Last check": !fresh
                ? "Stale or missing"
                : current.healthy
                  ? "Healthy"
                  : "Review",
              Connections: current?.connections ?? "Unknown",
              "Tables without RLS": data.unprotected,
              "Push devices": data.devices,
            }).map(([k, v]) => (
              <div key={k}>
                <dt>{k}</dt>
                <dd>{v}</dd>
              </div>
            ))}
          </dl>
          <h3>Encrypted application backup</h3>
          <p role={stale ? "alert" : "status"}>
            {backup
              ? "Last upload reported " +
                new Date(backup.uploaded_at).toLocaleString()
              : "No upload reported."}{" "}
            {stale && "Check the backup workflow."}
          </p>
          <p>
            Scheduled daily at 01:23 UTC. Retained for 14 days. Upload status
            does not confirm recovery.
          </p>
          <a
            className="link-button"
            href="https://github.com/ZygeSam/dearly-recovery/actions"
            target="_blank"
            rel="noreferrer"
          >
            View private backup runs
          </a>
          <h3>Service configuration</h3>
          <AdminGrid
            label="services"
            rows={[
              {
                service: "Email",
                status: data.email ? "Configured" : "Disabled",
              },
              {
                service: "Web Push",
                status: data.push ? "Configured" : "Disabled",
              },
              {
                service: "Checkout",
                status: data.payments ? "Configured" : "Disabled",
              },
            ]}
          />
          <h3>Delivery queues</h3>
          <AdminGrid label="deliveries" rows={data.queues} />
          <h3>Scheduled jobs</h3>
          <AdminGrid label="job runs" rows={data.jobs} />
          <h3>Database checks</h3>
          <AdminGrid label="health history" rows={data.checks} />
        </>
      )}
    </section>
  );
}
