"use client";
import { useEffect, useState } from "react";
import s from "./support.module.css";
type Row = {
  id: string;
  email: string | null;
  created_at: string;
  category: string;
  message: string;
  status: string;
  revision: number;
  reply: string;
};
type Data = {
  fresh: number;
  total: number;
  rows: Row[];
  analytics: boolean;
  creator: number[];
  reader: number[];
  conversions: number;
  accounts: number;
  published: number;
  sales: number;
};
const states = ["new", "reviewing", "answered", "resolved"];
async function call(token: string, payload: object, signal?: AbortSignal) {
  const r = await fetch("/api/admin/support", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: "Bearer " + token,
    },
    body: JSON.stringify(payload),
    signal,
    cache: "no-store",
  });
  if (!r.ok)
    throw Error("Unable to access support. Check your administrator session.");
  return r.json();
}
function Entry({
  row,
  token,
  reload,
}: {
  row: Row;
  token: string;
  reload: () => void;
}) {
  const [reply, write] = useState(row.reply),
    [status, change] = useState(row.status),
    [busy, wait] = useState(false),
    [error, fail] = useState("");
  return (
    <article>
      <div className={s.top}>
        <strong>
          {row.category.toUpperCase()} / {row.status}
        </strong>
        <time dateTime={row.created_at}>
          {new Date(row.created_at).toLocaleString()}
        </time>
      </div>
      <small>
        {row.email ? row.email + " (unverified)" : "No email supplied"}
      </small>
      <p>{row.message}</p>
      <details>
        <summary>Manage request and reply</summary>
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            wait(true);
            fail("");
            try {
              const data = await call(token, {
                action: "save",
                id: row.id,
                status,
                revision: row.revision,
                reply,
              });
              if (data.conflict) {
                fail(
                  "Someone else updated this request. Copy your draft and refresh before saving.",
                );
                return;
              }
              reload();
            } catch {
              fail("Could not save. Check your session and try again.");
            } finally {
              wait(false);
            }
          }}
        >
          <label>
            Status
            <select value={status} onChange={(e) => change(e.target.value)}>
              {states.map((v) => (
                <option key={v}>{v}</option>
              ))}
            </select>
          </label>
          <label>
            Reply visible to the person with the private code
            <textarea
              rows={4}
              value={reply}
              maxLength={3000}
              onChange={(e) => {
                write(e.target.value);
                if (status === "new" || status === "reviewing")
                  change("answered");
              }}
            />
          </label>
          <button
            className={s.primary}
            disabled={busy || (status === "answered" && !reply.trim())}
          >
            {busy ? "Saving..." : "Save status and reply"}
          </button>
          {error && <p role="alert">{error}</p>}
        </form>
      </details>
    </article>
  );
}
function Stages({
  title,
  names,
  counts,
}: {
  title: string;
  names: string[];
  counts: number[];
}) {
  return (
    <div>
      <h3>{title}</h3>
      {names.map((name, i) => (
        <div key={name}>
          <div className={s.top}>
            <span>{name}</span>
            <strong>
              {counts[i]}{" "}
              {i > 0 && counts[i - 1] > 0
                ? " / " + Math.round((100 * counts[i]) / counts[i - 1]) + "%"
                : ""}
            </strong>
          </div>
          <progress aria-label={name} value={counts[i]} max={counts[0] || 1} />
        </div>
      ))}
    </div>
  );
}
export function SupportAdmin({
  token,
  funnel,
}: {
  token: string;
  funnel: boolean;
}) {
  const [data, set] = useState<Data>(),
    [error, fail] = useState(""),
    [input, type] = useState(""),
    [query, search] = useState(""),
    [status, filter] = useState(""),
    [offset, move] = useState(0),
    [version, reload] = useState(0),
    [days, period] = useState(30),
    [saved, note] = useState(false);
  useEffect(() => {
    const c = new AbortController();
    void call(
      token,
      funnel
        ? { action: "funnel", days }
        : { action: "list", status, query, offset },
      c.signal,
    )
      .then((result) => {
        if (!c.signal.aborted) {
          set(result);
          fail("");
        }
      })
      .catch(() => {
        if (!c.signal.aborted)
          fail("Could not load this section. Refresh or sign in again.");
      });
    return () => c.abort();
  }, [days, token, funnel, offset, query, status, version]);
  return (
    <section className={s.panel}>
      <div className={s.top}>
        <h2>{funnel ? "Customer journeys" : "Support & feedback"}</h2>
        <button
          onClick={() => {
            reload(version + 1);
            note(false);
          }}
        >
          Refresh
        </button>
      </div>
      {error && <p role="alert">{error}</p>}
      {!data && !error && <p role="status">Loading...</p>}
      {data && funnel && (
        <>
          <label>
            Reporting window
            <select
              value={days}
              onChange={(e) => period(Number(e.target.value))}
            >
              {[7, 30, 90].map((n) => (
                <option value={n} key={n}>
                  Last {n} days
                </option>
              ))}
            </select>
          </label>
          {!data.analytics && (
            <p role="alert">
              Journey tracking is disabled. Only historical events and database
              totals are available.
            </p>
          )}
          <p>
            Each stage counts browser tabs that reached the preceding steps in
            order. Percentages compare with the previous step. A share records a
            copy or share action, not confirmed delivery.
          </p>
          <div className={s.grid}>
            <Stages
              title="From home to sharing"
              names={[
                "Homepage",
                "Write a letter",
                "Opening chosen",
                "Preview",
                "Link created",
                "Shared or copied",
              ]}
              counts={data.creator}
            />
            <div>
              <Stages
                title="From recipient to reader"
                names={[
                  "Recipient visits",
                  "Letter opened",
                  "Appreciation sent",
                ]}
                counts={data.reader}
              />
              <p>
                {data.conversions} recipient visits led to starting a new
                letter.
              </p>
            </div>
          </div>
          <h3>Platform totals</h3>
          <p>
            {data.published} letters published / {data.accounts} email
            confirmations / {data.sales} paid purchases
          </p>
          <p>
            These totals include all entry points. They are independent of
            browser activity.
          </p>
        </>
      )}
      {data && !funnel && (
        <>
          <p>
            {data.fresh} new across the inbox / {data.total} matching requests
          </p>
          <form
            className={s.row}
            onSubmit={(e) => {
              e.preventDefault();
              move(0);
              search(input);
              note(false);
            }}
          >
            <label>
              Search
              <input
                type="search"
                maxLength={120}
                placeholder="Email, category or text"
                value={input}
                onChange={(e) => type(e.target.value)}
              />
            </label>
            <label>
              Filter by status
              <select
                value={status}
                onChange={(e) => {
                  move(0);
                  filter(e.target.value);
                  note(false);
                }}
              >
                <option value="">All statuses</option>
                {states.map((v) => (
                  <option key={v}>{v}</option>
                ))}
              </select>
            </label>
            <button>Search inbox</button>
          </form>
          {saved && <p role="status">Changes saved.</p>}
          {!data.rows.length && <p>No requests here.</p>}
          {data.rows.map((row) => (
            <Entry
              key={row.id + row.revision}
              token={token}
              row={row}
              reload={() => {
                note(true);
                reload(version + 1);
              }}
            />
          ))}
          <div className={s.row}>
            <button disabled={!offset} onClick={() => move(offset - 20)}>
              Previous
            </button>
            <button
              disabled={offset + 20 >= data.total}
              onClick={() => move(offset + 20)}
            >
              Next
            </button>
          </div>
        </>
      )}
    </section>
  );
}
