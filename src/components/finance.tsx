"use client";
import { AdminGrid } from "./admin-grid";

import { useState } from "react";
import styles from "./finance.module.css";
type Row = Record<string, string | number | boolean | null>;
type Report = {
  currency: string;
  orders: number;
  sales: number;
  revenue: number;
  unused: number;
  exchanges: number;
  refunds: number;
  gross: number;
  profit: number;
  direct: number;
  commissions: number;
  opex: number;
  capex: number;
  expenses: Row[];
};
type Boards = {
  metrics: Record<string, number | Row[]>;
  leaderboards?: Record<string, Row[]>;
  catalogue?: Row[];
};
function money(n: number, c: string) {
  const f = new Intl.NumberFormat("en-NG", { style: "currency", currency: c });
  return f.format(n / 10 ** (f.resolvedOptions().maximumFractionDigits ?? 2));
}
function title(s: string) {
  return s
    .replace(/_minor$/, "")
    .replaceAll("_", " ")
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/^./, (x) => x.toUpperCase());
}
function Rows({ rows, currency }: { rows: Row[]; currency?: string }) {
  if (!rows.length) return <p>No activity yet.</p>;
  const keys = Object.keys(rows[0]).filter(
    (k) => !k.endsWith("_id") && k !== "id",
  );
  return (
    <div className={styles.scroll}>
      <AdminGrid
        label="Financial records"
        rows={rows}
        columns={keys}
        format={(k, r) =>
          k.endsWith("_minor") && typeof r[k] === "number"
            ? money(r[k], String(r.currency ?? currency))
            : undefined
        }
      />
    </div>
  );
}
export function Finance({ token }: { token: string }) {
  const [currency, setCurrency] = useState("NGN"),
    [report, set] = useState<Report>(),
    [boards, show] = useState<Boards>(),
    [busy, wait] = useState(false),
    [notice, say] = useState(""),
    [section, select] = useState("finance"),
    [attempt, save] = useState<{ body: string; id: string }>();
  async function load(system: string, expense?: Record<string, unknown>) {
    if (system === "finance" && !/^[A-Z]{3}$/.test(currency)) {
      select("finance");
      show(undefined);
      say("Enter a three-letter currency code.");
      return;
    }
    wait(true);
    say("");
    select(system);
    show(undefined);
    if (!expense) set(undefined);
    try {
      const url =
        "/api/admin/finance?" +
        (system === "finance" ? "currency=" + currency : "system=" + system);
      const response = await fetch(url, {
        method: expense ? "POST" : "GET",
        headers: {
          Authorization: "Bearer " + token,
          "Content-Type": "application/json",
        },
        cache: "no-store",
        body: expense ? JSON.stringify(expense) : undefined,
      });
      if (!response.ok) throw Error();
      const result = await response.json();
      if (system === "finance") set(result);
      else show(result);
      if (expense) {
        save(undefined);
        say("Expense recorded.");
        return true;
      }
    } catch {
      say(
        expense
          ? "Could not confirm the entry. Retry with the same details."
          : "Report unavailable. Check your admin role and configuration.",
      );
    } finally {
      wait(false);
    }
  }
  return (
    <section className={styles.panel} aria-label="Business reports">
      <h2>Business reports</h2>
      <div className="share-row">
        {["finance", "referrals", "commerce", "gamification", "addons"].map(
          (s) => (
            <button
              className={
                "btn btn-small " +
                (s === section ? "btn-primary" : "btn-secondary")
              }
              key={s}
              disabled={busy}
              onClick={() => load(s)}
            >
              {s === "addons" ? "Add-ons" : title(s)}
            </button>
          ),
        )}
      </div>
      {section === "finance" && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void load("finance");
          }}
        >
          <label>
            Currency
            <input
              required
              pattern="[A-Z]{3}"
              maxLength={3}
              value={currency}
              disabled={busy}
              onChange={(e) => {
                set(undefined);
                setCurrency(e.target.value.toUpperCase());
              }}
            />
          </label>
          <button className="btn btn-secondary" disabled={busy}>
            View lifetime totals
          </button>
        </form>
      )}
      <p role="status">{busy ? "Loading..." : notice}</p>
      {report && (
        <>
          <h3>
            All time / {currency} / {report.orders} external orders
          </h3>
          <dl>
            {Object.entries({
              "External sales": report.sales,
              Refunds: report.refunds,
              "Earnings spent on credits": report.exchanges,
              "Unused credit value": report.unused,
              "Estimated revenue": report.revenue,
              "Cost of sales": report.direct,
              "Gross profit": report.gross,
              OPEX: report.opex,
              Commissions: report.commissions,
              CAPEX: report.capex,
              "Estimated operating profit": report.profit,
            }).map(([label, n]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd
                  style={{
                    color:
                      n < 0 || (label === "Refunds" && n > 0)
                        ? "#b22335"
                        : undefined,
                  }}
                >
                  {money(n, currency)}
                </dd>
              </div>
            ))}
          </dl>
          <p
            style={{
              color:
                report.revenue && report.profit / report.revenue < 0
                  ? "#b22335"
                  : undefined,
            }}
          >
            Operating margin{" "}
            {report.revenue
              ? new Intl.NumberFormat("en", {
                  style: "percent",
                  maximumFractionDigits: 1,
                }).format(report.profit / report.revenue)
              : "unavailable until revenue is recorded"}
          </p>
          <p>
            External sales count currently paid orders. Revenue counts direct
            purchases and the used share of each credit pack. Operating profit
            deducts direct costs, OPEX and commissions including pending
            amounts. CAPEX is separate. Estimates depend on recorded costs and
            exclude tax and depreciation.
          </p>
          <details>
            <summary>Record an expense</summary>
            <p>
              Enter costs once. Commissions are already included. Entries are
              permanent.
            </p>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const form = e.currentTarget,
                  fields = Object.fromEntries(new FormData(form));
                const digits =
                  new Intl.NumberFormat("en", {
                    style: "currency",
                    currency,
                  }).resolvedOptions().maximumFractionDigits ?? 2;
                const [whole, fraction = ""] = String(fields.amount).split(".");
                if (fraction.length > digits) {
                  say("Too many decimal places for " + currency);
                  return;
                }
                const amount = Number(whole + fraction.padEnd(digits, "0"));
                if (
                  !Number.isSafeInteger(amount) ||
                  amount < 1 ||
                  amount > 1e12
                ) {
                  say("Check the amount.");
                  return;
                }
                const payload = { ...fields, currency, amount },
                  body = JSON.stringify(payload),
                  id =
                    attempt?.body === body ? attempt.id : crypto.randomUUID();
                save({ body, id });
                if (await load("finance", { ...payload, id })) form.reset();
              }}
            >
              <label>
                Category
                <select name="kind">
                  <option value="opex">OPEX</option>
                  <option value="capex">CAPEX</option>
                  <option value="cost">Cost of sales</option>
                </select>
              </label>
              <label>
                Date
                <input
                  type="date"
                  name="date"
                  required
                  max={new Date().toISOString().slice(0, 10)}
                />
              </label>
              <label>
                Supplier and purpose
                <input name="description" maxLength={160} required />
              </label>
              <label>
                Amount in {currency}
                <input
                  name="amount"
                  inputMode="decimal"
                  pattern="[0-9]+([.][0-9]+)?"
                  required
                />
              </label>
              <button className="btn btn-primary" disabled={busy}>
                Save expense
              </button>
            </form>
          </details>
          <h3>Latest expenses</h3>
          <Rows rows={report.expenses} currency={currency} />
        </>
      )}
      {boards && (
        <>
          <h3>{title(section)} / All time</h3>
          <dl>
            {Object.entries(boards.metrics).map(
              ([key, v]) =>
                typeof v === "number" && (
                  <div key={key}>
                    <dt>{title(key)}</dt>
                    <dd>{v}</dd>
                  </div>
                ),
            )}
          </dl>
          {Object.entries({
            ...boards.metrics,
            ...boards.leaderboards,
            catalogue: boards.catalogue,
          }).map(
            ([key, v]) =>
              Array.isArray(v) && (
                <details key={key}>
                  <summary>{title(key)}</summary>
                  <Rows rows={v} />
                </details>
              ),
          )}
        </>
      )}
    </section>
  );
}
