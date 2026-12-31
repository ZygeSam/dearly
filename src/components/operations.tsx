"use client";
import { useState, useEffect, type ReactNode } from "react";
import {
  LayoutDashboard,
  Users,
  UserRound,
  Mail,
  WalletCards,
  MessagesSquare,
  ScrollText,
  Settings2,
  ShieldCheck,
  RotateCw,
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  Search,
} from "lucide-react";
import s from "./operations.module.css";
const tabs = [
  ["overview", "Overview", LayoutDashboard],
  ["members", "Members", Users],
  ["guests", "Guests", UserRound],
  ["letters", "Letters", Mail],
  ["payments", "Payments", WalletCards],
  ["responses", "Responses", MessagesSquare],
  ["audit", "Audit log", ScrollText],
  ["plans", "Plans & points", Settings2],
  ["review", "Moderation", ShieldCheck],
] as const;
export type Section = (typeof tabs)[number][0];
type Row = Record<string, string | number | null>;
type Breakdown = { label: string; total: number };
type Sale = {
  plan: string;
  currency: string;
  amount: number;
  buyers: number;
  points: number;
  purchases: number;
};
type Report = Record<
  | "members"
  | "guests"
  | "published"
  | "created"
  | "active"
  | "free"
  | "premium"
  | "paidLetters"
  | "promoLetters"
  | "purchases"
  | "packs"
  | "buyers"
  | "pending"
  | "failed"
  | "refunded"
  | "points"
  | "bonus"
  | "spent"
  | "extended"
  | "outstanding"
  | "promoBalance"
  | "responses"
  | "reported"
  | "openReports"
  | "reactions",
  number
> & {
  sales: Sale[];
  daily: { day: string; letters: number; purchases: number }[];
  types: Breakdown[];
  sentiment: Breakdown[];
  alerts: Breakdown[];
  mail: Breakdown[];
  mailImages?: { accepted: number; loaded: number };
};
const labels: Record<string, string> = {
  "wax-seal": "Wax-Sealed Letter",
  "frosted-window": "Frosted Window",
  "christmas-tree": "Christmas Tree",
  "wax-single": "Single",
  "wax-five": "Five letters",
  "wax-fifteen": "Fifteen letters",
  made_my_day: "Made my day",
  feel_appreciated: "Feel appreciated",
  unexpected: "Unexpected",
  grateful: "Grateful",
  say_something_back: "Say something back",
};
const name = (v: string) => labels[v] || v.replaceAll("_", " ");
const num = (v: number) => v.toLocaleString("en-NG");
function money(amount: number, currency: string) {
  const f = new Intl.NumberFormat("en-NG", { style: "currency", currency });
  return f.format(
    amount / 10 ** (f.resolvedOptions().maximumFractionDigits ?? 2),
  );
}
function BreakdownList({
  title,
  items,
}: {
  title: string;
  items: Breakdown[];
}) {
  const sum = items.reduce((a, x) => a + x.total, 0);
  return (
    <section className={s.panel}>
      <h3>{title}</h3>
      {!sum ? (
        <p>No activity in this period.</p>
      ) : (
        items.map((i) => (
          <div key={i.label} className={s.breakdown}>
            <div>
              <span>{name(i.label)}</span>
              <b>
                {num(i.total)} · {Math.round((100 * i.total) / sum)}%
              </b>
            </div>
            <progress value={i.total} max={sum} />
          </div>
        ))
      )}
    </section>
  );
}
function Overview({
  r,
  go,
}: {
  r: Report;
  go: (v: Section, q?: string) => void;
}) {
  const amounts = new Map<string, number>();
  for (const item of r.sales)
    amounts.set(item.currency, (amounts.get(item.currency) ?? 0) + item.amount);
  const max = Math.max(...r.daily.flatMap((d) => [d.letters, d.purchases]), 1);
  const top = r.sales.find((x) => x.points > 0);
  const metrics: [string, string, string, Section][] = [
    [
      "Paid revenue",
      Array.from(amounts, ([c, a]) => money(a, c)).join(" + ") || "—",
      r.purchases ? num(r.purchases) + " paid orders" : "No paid orders",
      "payments",
    ],
    [
      "Plans purchased",
      num(r.packs),
      num(r.buyers) + " distinct paying accounts or guests",
      "payments",
    ],
    [
      "Published letters",
      num(r.published),
      num(r.active) + " still active · " + num(r.created) + " created",
      "letters",
    ],
    [
      "Private responses",
      num(r.responses),
      num(r.reactions) + " quick reactions",
      "responses",
    ],
    ["Verified members", num(r.members), "Current accounts", "members"],
    [
      "Guest identities",
      num(r.guests),
      "Browsers with unclaimed letters",
      "guests",
    ],
    [
      "Purchased balance",
      num(r.outstanding),
      "Points available now",
      "payments",
    ],
    [
      "Promotional balance",
      num(r.promoBalance),
      "Unspent and unexpired now",
      "members",
    ],
  ];
  return (
    <>
      <div className={s.cards}>
        {metrics.map(([label, value, detail, target]) => (
          <button key={label} onClick={() => go(target)}>
            <span>
              {label}
              <ArrowUpRight size={15} />
            </span>
            <strong>{value}</strong>
            <small>{detail}</small>
          </button>
        ))}
      </div>
      <div className={s.columns}>
        <section className={s.panel}>
          <h3>Publishing & sales</h3>
          <p>Last {r.daily.length} days · Lagos time</p>
          <div className={s.legend}>
            <span>Letters</span>
            <span>Paid orders</span>
          </div>
          <div className={s.chart}>
            {r.daily.map((d, i) => (
              <div
                key={d.day}
                title={
                  d.day +
                  " · " +
                  d.letters +
                  " letters, " +
                  d.purchases +
                  " paid orders"
                }
              >
                <div>
                  <i style={{ height: (d.letters * 100) / max + "%" }} />
                  <i style={{ height: (d.purchases * 100) / max + "%" }} />
                </div>
                <small>
                  {i % 2 === 0 || r.daily.length === 7 ? d.day.slice(-2) : ""}
                </small>
              </div>
            ))}
          </div>
          <details>
            <summary>Daily figures</summary>
            {r.daily.map((d) => (
              <p key={d.day}>
                {d.day} · {d.letters} letters · {d.purchases} orders
              </p>
            ))}
          </details>
        </section>
        <section className={s.panel}>
          <h3>What needs attention</h3>
          <button className={s.line} onClick={() => go("payments", "pending")}>
            Pending payments <b>{r.pending} ›</b>
          </button>
          <button className={s.line} onClick={() => go("payments")}>
            Failed or abandoned <b>{r.failed} ›</b>
          </button>
          <button className={s.line} onClick={() => go("payments")}>
            Refunds, reversals or disputes <b>{r.refunded} ›</b>
          </button>
          <button className={s.line} onClick={() => go("review")}>
            Open reports now <b>{r.openReports + r.reported} ›</b>
          </button>
          <p>
            {top
              ? name(top.plan) +
                " leads paid packs with " +
                top.purchases +
                " purchases."
              : "No paid pack has completed checkout in this period."}
          </p>
        </section>
      </div>
      <section className={s.panel}>
        <h3>How letters are funded</h3>
        <div className={s.flow}>
          <div>
            <b>Free allowance</b>
            <span>Guest or member</span>
            <strong>{r.free} free letters</strong>
          </div>
          <div>
            <b>{r.packs} paid packs</b>
            <span>↓ {r.points} points purchased</span>
            <strong>{r.paidLetters} letters from points</strong>
          </div>
          <div>
            <b>{r.bonus} bonus points</b>
            <span>↓ Expiring awards</span>
            <strong>{r.promoLetters} promotional letters</strong>
          </div>
          <div>
            <b>Direct payment</b>
            <span>↓ Premium reveal</span>
            <strong>{r.premium} premium letters</strong>
          </div>
        </div>
        <p>
          After allowances, a letter costs 10 credits. An eligible extension
          costs one credit. {r.spent} points spent, including {r.extended}{" "}
          extensions. Points may be bought and spent in different periods.
        </p>
        <p>
          New guest links last 3 days. Purchased member letters have no
          automatic expiry. The design and the funding source are tracked
          separately.
        </p>
      </section>
      <section className={s.panel}>
        <h3>Most purchased plans</h3>
        {!r.sales.length ? (
          <p>No completed purchases. Pending orders are excluded.</p>
        ) : (
          <div className={s.scroll}>
            <table>
              <thead>
                <tr>
                  {[
                    "Plan",
                    "Orders",
                    "Buyers",
                    "Points sold",
                    "Paid revenue",
                  ].map((k) => (
                    <th key={k}>{k}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {r.sales.map((x) => (
                  <tr key={x.plan + x.currency}>
                    <td>
                      <button
                        className="link-button"
                        onClick={() => go("payments", x.plan)}
                      >
                        {name(x.plan)}
                      </button>
                    </td>
                    <td>{x.purchases}</td>
                    <td>{x.buyers}</td>
                    <td>{x.points}</td>
                    <td>{money(x.amount, x.currency)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p>
          Ranked by paid orders. Revenue excludes refunded, reversed and
          disputed orders and is shown before processor fees.
        </p>
      </section>
      <div className={s.columns}>
        <BreakdownList title="Letter designs" items={r.types} />
        <BreakdownList title="How recipients reacted" items={r.sentiment} />
      </div>
      <div className={s.columns}>
        <BreakdownList title="Response alerts" items={r.alerts} />
        <BreakdownList title="Email outbox" items={r.mail} />
        {r.mailImages && (
          <section className={s.panel}>
            <h3>Email image loads</h3>
            <strong>
              {r.mailImages.loaded} of {r.mailImages.accepted} opted-in emails
            </strong>
            <p>
              Counts one load per accepted email for up to 30 days. Automatic
              fetching and blocked images can affect this count.
            </p>
          </section>
        )}
      </div>
    </>
  );
}
const notes: Partial<Record<Section, string>> = {
  guests:
    "Guest IDs represent browsers with unclaimed letters. One person may use several browsers. No guest tokens are exposed.",
  members:
    "All accounts, including unverified registrations. Points include active promotional awards.",
  responses:
    "Only creators can read their responses. Reported messages appear under Moderation. Open My letters for your own inbox.",
  audit:
    "Recorded actions, newest first. System or creator actions may have no administrator ID.",
  letters:
    "Search by design key, status, member email, guest ID, letter or purchase ID. Message content stays private.",
  payments:
    "Orders by creation date. Search by reference, plan code, email or status. Use Verify payment below to reconcile recent orders.",
};
function order(k: string) {
  const i = [
    "time",
    "email",
    "guest",
    "action",
    "actor",
    "entity",
    "plan",
    "design",
    "funding",
    "status",
    "amount",
    "currency",
    "points",
    "letters",
    "published",
    "purchases",
    "buyer",
    "creator",
    "responses",
    "verified",
    "first_seen",
    "last_activity",
    "id",
    "letter",
    "purchase",
    "reference",
    "target",
  ].indexOf(k);
  return i < 0 ? 100 : i;
}
function cell(k: string, v: Row[string], row: Row) {
  if (v == null) return "—";
  if (k === "amount") return money(Number(v), String(row.currency));
  if (["first_seen", "time", "verified", "last_activity"].includes(k))
    return new Date(String(v)).toLocaleString("en-GB", {
      timeZone: "Africa/Lagos",
      dateStyle: "medium",
      timeStyle: "short",
    });
  if (["plan", "design", "action", "entity"].includes(k))
    return name(String(v));
  return String(v);
}
export function Operations({
  token,
  section,
  select,
  children,
  refresh,
}: {
  token: string;
  section: Section;
  select: (s: Section) => void;
  children: ReactNode;
  refresh: () => Promise<void>;
}) {
  const [days, period] = useState("30"),
    [query, search] = useState(""),
    [page, turn] = useState(0),
    [tick, reload] = useState(0),
    [error, fail] = useState(""),
    [result, set] = useState<{ key: string; report?: Report; rows?: Row[] }>();
  const directory = section === "members" || section === "guests",
    tools = section === "plans" || section === "review";
  const params = new URLSearchParams({
    section,
    days: directory ? "0" : days,
    q: query,
    page: String(page),
  }).toString();
  const key = params + ":" + tick;
  useEffect(() => {
    if (tools) return;
    const controller = new AbortController();
    const timer = setTimeout(
      async () => {
        try {
          const response = await fetch("/api/admin?" + params, {
            headers: { Authorization: "Bearer " + token },
            cache: "no-store",
            signal: controller.signal,
          });
          if (!response.ok) throw Error();
          const data = await response.json();
          if (!controller.signal.aborted) {
            fail("");
            set(
              section === "overview"
                ? { key, report: data }
                : { key, rows: data.rows },
            );
          }
        } catch {
          if (!controller.signal.aborted)
            fail("Unable to load this report. Refresh or sign in again.");
        }
      },
      query ? 230 : 0,
    );
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [token, params, key, section, tools, query]);
  function go(v: Section, q = "") {
    search(q);
    turn(0);
    fail("");
    select(v);
  }
  const current = result?.key === key ? result : undefined;
  const rows = current?.rows;
  const columns = Object.keys(rows?.[0] ?? {}).sort(
    (a, b) => order(a) - order(b),
  );
  return (
    <div className={s.shell}>
      <nav className={s.nav} aria-label="Admin sections">
        {tabs.map(([id, label, Icon]) => (
          <button
            key={id}
            aria-current={id === section ? "page" : undefined}
            onClick={() => go(id)}
          >
            <Icon size={17} />
            {label}
          </button>
        ))}
      </nav>
      <div className={s.content}>
        <div className={s.toolbar}>
          <h2>{tabs.find((t) => t[0] === section)?.[1]}</h2>
          {!directory && !tools && (
            <select
              aria-label="Reporting period"
              value={days}
              onChange={(e) => {
                period(e.target.value);
                turn(0);
              }}
            >
              <option value="7">Last 7 days</option>
              <option value="30">Last 30 days</option>
              <option value="90">Last 90 days</option>
              <option value="0">All time</option>
            </select>
          )}
          <button
            className="btn btn-secondary btn-small"
            onClick={() => {
              fail("");
              reload((n) => n + 1);
              void refresh().catch(() => fail("Sign in again to refresh."));
            }}
          >
            <RotateCw size={14} /> Refresh
          </button>
        </div>
        {notes[section] && <p>{notes[section]}</p>}
        {section === "responses" && (
          <a className="link-button" href="/dashboard#responses">
            My private inbox →
          </a>
        )}
        {!tools && section !== "overview" && (
          <label className={s.search}>
            <Search size={17} />
            <input
              type="search"
              aria-label="Search records"
              maxLength={100}
              placeholder="Search records"
              value={query}
              onChange={(e) => {
                search(e.target.value);
                turn(0);
              }}
            />
          </label>
        )}
        {error ? (
          <p role="alert">{error}</p>
        ) : !tools && !current ? (
          <p role="status">Loading report…</p>
        ) : null}
        {current?.report && <Overview r={current.report} go={go} />}
        {rows && (
          <section className={s.panel}>
            {rows.length ? (
              <div className={s.scroll}>
                <table>
                  <thead>
                    <tr>
                      {columns.map((k) => (
                        <th key={k}>{name(k)}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {rows.slice(0, 25).map((row, i) => (
                      <tr key={i}>
                        {columns.map((k) => (
                          <td key={k}>{cell(k, row[k], row)}</td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p>No matching records.</p>
            )}
            <div className={s.pages}>
              <button disabled={!page} onClick={() => turn(page - 1)}>
                <ChevronLeft size={16} /> Previous
              </button>
              Page {page + 1}
              <button
                disabled={rows.length <= 25}
                onClick={() => turn(page + 1)}
              >
                Next <ChevronRight size={16} />
              </button>
            </div>
          </section>
        )}
        {children}
      </div>
    </div>
  );
}
