"use client";
import { useState, type FormEvent } from "react";
import { type Data, type Row, serialize, reconcile } from "./statement";
import s from "./finance.module.css";
const day = new Date().toISOString().slice(0, 10);
const labels = {
  report: "Financial period",
  insights: "Customers & activity",
  controls: "Rules & audit",
  reconcile: "Paystack settlements",
};
const label = (v: string) =>
  v.replaceAll("_", " ").replace(/([a-z])([A-Z])/g, "$1 $2");
function download(data: Data, excel: boolean) {
  const url = URL.createObjectURL(
    new Blob([serialize(data, excel)], {
      type: excel ? "application/vnd.ms-excel" : "text/csv;charset=utf-8",
    }),
  );
  const a = document.createElement("a");
  a.href = url;
  a.download = "Dearly-report." + (excel ? "xml" : "csv");
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
export function Management({ token }: { token: string }) {
  const [from, start] = useState(day.slice(0, 8) + "01"),
    [to, end] = useState(day),
    [currency, code] = useState("NGN"),
    [tab, choose] = useState<keyof typeof labels>("report"),
    [data, set] = useState<Data>(),
    [busy, wait] = useState(false),
    [notice, say] = useState("");
  function clear() {
    set(undefined);
    say("");
  }
  async function run(op: string, values: Row = {}) {
    if (!from || !to || from > to || !/^[A-Z]{3}$/.test(currency)) {
      say("Choose dates in order and enter a three-letter currency code.");
      return;
    }
    wait(true);
    say("");
    try {
      const res = await fetch("/api/admin/management", {
        method: "POST",
        headers: {
          Authorization: "Bearer " + token,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ op, from, to, currency, ...values }),
      });
      if (!res.ok) {
        say(
          res.status === 403
            ? "This report requires a different role."
            : "Could not confirm. Check the dates, permissions and connection, then reload the report.",
        );
        set(undefined);
        return;
      }
      const body = await res.json();
      const sections: Data = { period: [{ from, to, currency }] };
      for (const [k, v] of Object.entries(body))
        sections[k] = Array.isArray(v) ? v : [v as Row];
      if (sections.orders?.length > 1000) {
        set(undefined);
        say(
          "Choose a shorter date range to review all orders (1,000 maximum).",
        );
        return;
      }
      set(sections);
      if (op !== tab) say("Saved and recorded in the audit log.");
    } catch {
      set(undefined);
      say("Could not confirm. Reload the report before retrying.");
    } finally {
      wait(false);
    }
  }
  function change(op: string, params: Row) {
    return (e: FormEvent<HTMLFormElement>) => {
      e.preventDefault();
      const values: Row = { ...params };
      for (const [k, v] of new FormData(e.currentTarget))
        values[k] =
          k === "tier" ? String(v) : k === "active" ? v === "yes" : Number(v);
      void run(op, values);
    };
  }
  function n(
    name: string,
    title: string,
    initial: Row[string],
    max: number,
    min = 0,
  ) {
    return (
      <label>
        {title}
        <input
          type="number"
          name={name}
          required
          min={min}
          max={max}
          defaultValue={Number(initial ?? min)}
        />
      </label>
    );
  }
  const save = (
    <button disabled={busy} className="btn btn-secondary">
      Save
    </button>
  );
  return (
    <section className={s.panel} id="period-report">
      <h2>Reports and controls</h2>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void run(tab);
        }}
      >
        <label>
          Report
          <select
            value={tab}
            disabled={busy}
            onChange={(e) => {
              choose(e.target.value as keyof typeof labels);
              clear();
            }}
          >
            {Object.entries(labels).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </label>
        <label>
          From (UTC)
          <input
            required
            type="date"
            disabled={busy}
            value={from}
            onChange={(e) => {
              start(e.target.value);
              clear();
            }}
          />
        </label>
        <label>
          Through
          <input
            required
            type="date"
            disabled={busy}
            value={to}
            onChange={(e) => {
              end(e.target.value);
              clear();
            }}
          />
        </label>
        <label>
          Currency
          <input
            required
            pattern="[A-Z]{3}"
            maxLength={3}
            disabled={busy}
            value={currency}
            onChange={(e) => {
              code(e.target.value.toUpperCase());
              clear();
            }}
          />
        </label>
        <button className="btn btn-primary" disabled={busy}>
          Load report
        </button>
      </form>
      <p role="status">{busy ? "Checking..." : notice}</p>
      {data && (
        <>
          <h3>
            {labels[tab]} / {from} to {to} / {currency}
          </h3>
          <div className={"share-row " + s.tools}>
            <button
              className="btn btn-secondary"
              onClick={() => download(data, false)}
            >
              CSV
            </button>
            <button
              className="btn btn-secondary"
              onClick={() => download(data, true)}
            >
              Excel XML
            </button>
            <button
              className="btn btn-secondary"
              onClick={() => window.print()}
            >
              Print / Save PDF
            </button>
          </div>
          {data.metrics && (
            <>
              <p>
                Estimates use current paid orders and credit redemptions. Cash
                movement assumes recorded costs were paid. The 30-day sales
                projection uses average daily sales. Monthly OPEX budgets are
                prorated. Straight-line depreciation starts in the acquisition
                month and excludes assets without a useful life. Figures exclude
                tax.
              </p>
              <dl>
                {Object.entries(data.metrics[0]).map(([k, v]) => (
                  <div key={k}>
                    <dt>{label(k.replace("_minor", ""))}</dt>
                    <dd>
                      {k.endsWith("_minor") ? format(Number(v), currency) : v}
                    </dd>
                  </div>
                ))}
              </dl>
              <form onSubmit={change("budget", {})}>
                {n(
                  "amount",
                  "OPEX budget for " + from.slice(0, 7) + " in minor units",
                  0,
                  1e12,
                )}
                {save}
              </form>
              {data.assets.map((a) => (
                <form
                  key={String(a.expense)}
                  onSubmit={change("asset", { expense: a.expense })}
                >
                  {n(
                    "months",
                    String(a.description) + " - useful life in months",
                    a.months,
                    600,
                    1,
                  )}
                  {save}
                </form>
              ))}
            </>
          )}
          {data.orders && (
            <>
              <p>
                Choose a normalized settlement CSV for orders created in this
                period. Comparison runs in this browser. Use Verify payment in
                Payments for discrepancies. No funds move here.
              </p>
              <code style={{ overflowWrap: "anywhere" }}>
                reference,transaction_id,currency,gross_minor,fees_minor,net_minor
              </code>
              <input
                aria-label="Settlement CSV"
                type="file"
                accept=".csv"
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  try {
                    if (file.size > 2000000) throw Error("File exceeds 2 MB.");
                    const checks = reconcile(data.orders, await file.text());
                    set((current) =>
                      current === data ? { ...data, checks } : current,
                    );
                    say(
                      checks.filter((i) => i.result !== "Matched").length +
                        " discrepancies",
                    );
                  } catch (err) {
                    say(err instanceof Error ? err.message : "Check CSV");
                    set((current) =>
                      current === data
                        ? { period: data.period, orders: data.orders }
                        : current,
                    );
                  }
                }}
              />
            </>
          )}
          {data.rates && (
            <>
              {data.policy?.[0] && (
                <>
                  <h3>Account lockout</h3>
                  <p>
                    After repeated password failures, pause password sign-in
                    across devices. A verified password reset clears the lock.
                    Changes apply to future lockouts.
                  </p>
                  <form
                    key={JSON.stringify(data.policy[0])}
                    onSubmit={change("lockout", {})}
                  >
                    {n(
                      "attempts",
                      "Failed attempts",
                      data.policy[0].attempts,
                      20,
                      3,
                    )}
                    {n(
                      "window_minutes",
                      "Count failures within (minutes)",
                      data.policy[0].window_minutes,
                      1440,
                      1,
                    )}
                    {n(
                      "lock_minutes",
                      "Lock for (minutes)",
                      data.policy[0].lock_minutes,
                      1440,
                      1,
                    )}
                    <button className="btn btn-primary" disabled={busy}>
                      Save lockout policy
                    </button>
                  </form>
                </>
              )}
              <h3>Experience access and pricing</h3>
              <p>
                Choose a catalogue price per letter. Premium is included with a
                remaining plan letter. Built-in openings are included with their
                stationery.
              </p>
              {data.experiences?.map((r) => (
                <form
                  key={String(r.key) + r.tier + r.credit_cost}
                  onSubmit={change("experience", { key: r.key })}
                >
                  <label>
                    {String(r.name)}
                    <select name="tier" defaultValue={String(r.tier)}>
                      <option value="classic">Basic</option>
                      <option value="signature">Premium</option>
                      <option value="prestige">Paid</option>
                    </select>
                  </label>
                  <label>
                    Credits
                    <select name="cost" defaultValue={String(r.credit_cost)}>
                      {[10, 15, 20].map((n) => (
                        <option key={n} value={n}>
                          {n}
                        </option>
                      ))}
                    </select>
                  </label>
                  {save}
                </form>
              ))}
              <h3>Add-on prices</h3>
              {data.addons?.map((r) => (
                <form
                  key={String(r.code) + r.credit_cost}
                  onSubmit={change("addon", { code: r.code })}
                >
                  {n("cost", String(r.name), r.credit_cost, 100, 1)}
                  {save}
                </form>
              ))}
              <h3>Commission terms for future referrals</h3>
              <form onSubmit={change("commission", {})}>
                {n(
                  "bps",
                  "Commission in basis points (100 = 1%)",
                  data.rates[0].direct_bps,
                  3000,
                )}
                {n("hold", "Hold days", data.rates[0].hold_days, 90)}
                {n(
                  "days",
                  "Attribution days",
                  data.rates[0].attribution_days,
                  365,
                  1,
                )}
                {save}
              </form>
              <h3>Experience points</h3>
              <p>
                Zero disables event XP. Profile and first-letter awards stay
                once per member. Challenge claims remain once per challenge.
              </p>
              {data.rules.map((r) => (
                <form
                  key={String(r.event_code)}
                  onSubmit={change("rule", { event: r.event_code })}
                >
                  {n(
                    "points",
                    label(String(r.event_code)) + " XP",
                    r.points,
                    1000,
                  )}
                  {n("limit", "Daily maximum", r.daily_limit, 1000, 1)}
                  {save}
                </form>
              ))}
              <h3>Challenge rewards</h3>
              {data.challenges.map((r) => (
                <form
                  key={String(r.code)}
                  onSubmit={change("challenge", { code: r.code })}
                >
                  {n(
                    "points",
                    String(r.name) + " - bonus credits",
                    r.promo_points_reward,
                    1000,
                  )}
                  <select
                    aria-label="Challenge status"
                    name="active"
                    defaultValue={r.active ? "yes" : "no"}
                  >
                    <option value="yes">Active</option>
                    <option value="no">Paused</option>
                  </select>
                  {save}
                </form>
              ))}
            </>
          )}
          {Object.entries(data)
            .filter(
              ([k]) =>
                ![
                  "addons",
                  "experiences",
                  "rates",
                  "rules",
                  "metrics",
                  "period",
                  "challenges",
                ].includes(k),
            )
            .map(([k, rows]) => (
              <div key={k}>
                <h3>
                  {label(k)} ({rows.length})
                </h3>
                <div className={s.scroll}>
                  <table>
                    <thead>
                      <tr>
                        {Object.keys(rows[0] ?? {}).map((col) => (
                          <th key={col}>{label(col.replace("_minor", ""))}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {rows.map((r, i) => (
                        <tr key={i}>
                          {Object.keys(rows[0]).map((col) => (
                            <td key={col}>
                              {col.endsWith("_minor") && r[col] != null
                                ? format(
                                    Number(r[col]),
                                    String(r.currency ?? currency),
                                  )
                                : String(r[col] ?? "-")}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            ))}
        </>
      )}
    </section>
  );
}
function format(v: number, currency: string) {
  const f = new Intl.NumberFormat("en-NG", { style: "currency", currency });
  return f.format(v / 10 ** (f.resolvedOptions().maximumFractionDigits ?? 2));
}
