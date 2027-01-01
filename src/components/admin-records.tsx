"use client";
import { useState, useEffect, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { quote } from "@/shared/domain/credit-quote";
import { AdminGrid } from "./admin-grid";
import { Brand } from "./brand";
import { Flourish } from "./flourish";
import s from "./admin-grid.module.css";
type Row = Record<string, string | number | null>;
async function post(
  token: string,
  payload: object,
  signal?: AbortSignal,
  path = "/api/admin/console",
) {
  const res = await fetch(path, {
    method: "POST",
    headers: {
      Authorization: "Bearer " + token,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
    signal,
  });
  if (!res.ok) {
    const detail = await res.json().catch(() => null);
    throw Error(String(detail?.error ?? "request_failed"));
  }
  return res.json();
}
export function Transition() {
  const [show, set] = useState(false);
  useEffect(() => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const id = requestAnimationFrame(() => set(true)),
      timer = setTimeout(() => set(false), 1400);
    return () => {
      cancelAnimationFrame(id);
      clearTimeout(timer);
    };
  }, []);
  return show
    ? createPortal(
        <div className={s.glaze} aria-hidden>
          <div>
            <Flourish theme="stars" />
            <Brand linked={false} />
          </div>
        </div>,
        document.body,
      )
    : null;
}
export function Alerts({ token, open }: { token: string; open: () => void }) {
  const [count, set] = useState<{ open: number; urgent: number } | null>();
  useEffect(() => {
    const c = new AbortController();
    const check = () =>
      post(token, { action: "alerts" }, c.signal)
        .then(set)
        .catch(() => {
          if (!c.signal.aborted) set(null);
        });
    void check();
    const id = setInterval(check, 60000);
    return () => {
      clearInterval(id);
      c.abort();
    };
  }, [token]);
  return count === null ? (
    <small role="status">Risk monitoring unavailable</small>
  ) : count?.open ? (
    <button
      className="btn btn-secondary"
      style={{ color: "#af2134" }}
      aria-live="polite"
      onClick={open}
    >
      {count.open} potential fraud alerts &middot; {count.urgent} high priority
      &middot; Review
    </button>
  ) : null;
}
export function Records({
  section,
  days,
  token,
  initial,
  cell,
  order,
  canAward,
  refresh,
}: {
  section: string;
  days: number;
  token: string;
  initial: string;
  cell: (k: string, v: Row[string], r: Row) => ReactNode;
  order: (k: string) => number;
  canAward: boolean;
  refresh: () => Promise<void>;
}) {
  const [rows, set] = useState<Row[]>(),
    [error, fail] = useState(""),
    [note, say] = useState(""),
    [busy, wait] = useState(false),
    [selected, pick] = useState<string[]>([]),
    [now, time] = useState(0);
  const retry = useRef<{ key: string; awards: object[] } | null>(null);
  const [tick, reload] = useState(0);
  const dialog = useRef<HTMLDialogElement>(null);
  const [editing, edit] = useState<Row>(),
    [amount, price] = useState(""),
    [qty, quantity] = useState(25);
  const grant = useRef<HTMLDialogElement>(null);
  const [recipient, target] = useState<Row>();
  const [units, setUnits] = useState(10);
  const members = section === "members";
  useEffect(() => {
    const c = new AbortController();
    let pending = false;
    async function read() {
      if (pending) return;
      pending = true;
      try {
        const all: Row[] = [];
        for (let page = 0; ; page++) {
          const data = await post(
            token,
            { action: "rows", section, days, page },
            c.signal,
          );
          all.push(...data.rows);
          if (data.rows.length < 250 || section === "catalogue") break;
        }
        if (!c.signal.aborted) {
          set(all);
          time(Date.now());
          fail("");
        }
      } catch {
        if (!c.signal.aborted) fail("Report unavailable. Refresh to retry.");
      } finally {
        pending = false;
      }
    }
    void read();
    const timer = members ? setInterval(read, 30000) : undefined,
      clock = members ? setInterval(() => time(Date.now()), 1000) : undefined;
    return () => {
      clearInterval(timer);
      clearInterval(clock);
      c.abort();
    };
  }, [members, section, days, token, tick]);
  async function submit(
    payload: { action: string } & Record<string, unknown>,
    message: string,
  ) {
    wait(true);
    say("Working...");
    fail("");
    try {
      const result = await post(
        token,
        payload,
        undefined,
        ["reconcile", "price"].includes(payload.action)
          ? "/api/admin"
          : undefined,
      );
      say(
        payload.action === "reconcile"
          ? "Provider result: " + String(result.status ?? "unconfirmed")
          : message,
      );
      if (payload.action === "batch") {
        retry.current = null;
        pick([]);
      }
      reload((n) => n + 1);
      await refresh().catch(() => fail("Refresh to view the latest records."));
    } catch (e) {
      say("");
      fail(
        "Could not confirm " +
          payload.action +
          ". " +
          (e instanceof Error ? e.message.replaceAll("_", " ") : "") +
          " - refresh before retrying.",
      );
    } finally {
      wait(false);
    }
  }
  if (!rows) return <p role="status">{error || "Loading records..."}</p>;
  const list = members
    ? rows.map((r): Row =>
        r.locked_until && Date.parse(String(r.locked_until)) <= now
          ? {
              ...r,
              locked_until: null,
              login_status: r.status === "Blocked" ? "Disabled" : "Available",
            }
          : r,
      )
    : rows;
  const minor = Math.round(Number(amount) * 100);
  const tiers = editing
    ? list
        .filter(
          (r) =>
            r.market === editing.market &&
            r.currency === editing.currency &&
            r.enabled &&
            Number(r.credits) >= 10 &&
            !r.plan,
        )
        .map((r) => ({
          credits: Number(r.credits),
          amountMinor: r.product === editing.product ? minor : Number(r.amount),
        }))
        .sort((a, b) => a.credits - b.credits || a.amountMinor - b.amountMinor)
        .filter((r, i, all) => !i || all[i - 1].credits !== r.credits)
    : [];
  const preview = quote(tiers, qty);
  const declining =
    Number(editing?.credits) >= 10 &&
    !!editing?.enabled &&
    tiers.some((t, i) => i > 0 && t.amountMinor < tiers[i - 1].amountMinor);
  const eligible = (r: Row) => r.status === "Verified";
  function action(r: Row) {
    const id = String(r.id),
      block = r.status !== "Blocked";
    if (members)
      return (
        <>
          {canAward && eligible(r) && (
            <button
              type="button"
              className="btn btn-primary"
              disabled={busy}
              onClick={() => {
                target(r);
                setUnits(10);
                grant.current?.showModal();
              }}
            >
              Add credits
            </button>
          )}
          <button
            disabled={busy}
            onClick={() => {
              const reason = prompt(
                (block
                  ? "Block all sign-ins for "
                  : "Restore account access for ") +
                  r.email +
                  "? Enter audit reason (3-120 characters).",
              )?.trim();
              if (
                reason !== undefined &&
                (reason.length < 3 || reason.length > 120)
              ) {
                fail("Please give an audit reason of 3 to 120 characters.");
                return;
              }
              if (reason)
                void submit(
                  { action: "access", user: id, block, reason },
                  "Account access updated.",
                );
            }}
          >
            {block ? "Block" : "Unblock"}
          </button>
          {canAward && eligible(r) && (
            <label>
              <input
                type="checkbox"
                disabled={
                  busy || (!selected.includes(id) && selected.length >= 100)
                }
                checked={selected.includes(id)}
                onChange={(e) =>
                  pick(
                    e.target.checked
                      ? [...selected, id]
                      : selected.filter((x) => x !== id),
                  )
                }
              />
              Award
            </label>
          )}
        </>
      );
    if (section === "payments")
      return r.status === "pending" ? (
        <button
          disabled={busy}
          onClick={() =>
            submit(
              { action: "reconcile", id: r.purchase, reference: r.reference },
              "",
            )
          }
        >
          Verify payment
        </button>
      ) : null;
    return (
      <button
        disabled={busy}
        onClick={() => {
          edit(r);
          price(String(Number(r.amount) / 100));
          dialog.current?.showModal();
        }}
      >
        Edit price
      </button>
    );
  }
  return (
    <>
      <dialog
        ref={grant}
        className={s.editor}
        aria-label="Add letter credits"
        onClose={() => target(undefined)}
      >
        {recipient && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              const reason = String(f.get("reason")).trim();
              const date = String(f.get("expiry"));
              const expiry = date
                ? new Date(date + "T23:59:59").toISOString()
                : "infinity";
              if (
                reason.length < 3 ||
                (date && Date.parse(expiry) <= Date.now())
              ) {
                alert(
                  "Give an audit reason and choose a future expiry or leave it blank.",
                );
                return;
              }
              if (
                !confirm(
                  "Add " + units + " credits to " + recipient.email + "?",
                )
              )
                return;
              const key = JSON.stringify({
                user: recipient.id,
                units,
                reason,
                expiry,
              });
              if (retry.current?.key !== key)
                retry.current = {
                  key,
                  awards: [
                    {
                      id: crypto.randomUUID(),
                      user: recipient.id,
                      points: units,
                      reason,
                      expiry,
                    },
                  ],
                };
              grant.current?.close();
              void submit(
                { action: "batch", awards: retry.current.awards },
                units + " credits added to " + recipient.email + ".",
              );
            }}
          >
            <h3>Add letter credits</h3>
            <p>
              {recipient.email} &middot; {recipient.plan}
            </p>
            <label>
              Credits to add
              <input
                required
                type="number"
                min={1}
                max={1000}
                step={1}
                value={units || ""}
                onChange={(e) => setUnits(Number(e.target.value))}
              />
            </label>
            <p>
              {recipient.points} current + {units} new ={" "}
              {Number(recipient.points) + units} credits. Enough for{" "}
              {Math.floor((Number(recipient.points) + units) / 10)} letters
              before extras.
            </p>
            <label>
              Expiry date (optional, local time)
              <input type="date" name="expiry" />
            </label>
            <small>
              Leave blank for no expiry. Credits cannot be withdrawn as cash.
            </small>
            <label>
              Audit reason
              <input name="reason" required minLength={3} maxLength={120} />
            </label>
            <button disabled={busy} className="btn btn-primary">
              Confirm credits
            </button>
            <button type="button" onClick={() => grant.current?.close()}>
              Cancel
            </button>
          </form>
        )}
      </dialog>
      <dialog ref={dialog} className={s.editor} aria-label="Regional price">
        {editing && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!minor || declining) return;
              dialog.current?.close();
              void submit(
                {
                  action: "price",
                  product: editing.product,
                  market: editing.market,
                  currency: editing.currency,
                  amount: minor,
                  days: Number(new FormData(e.currentTarget).get("days")),
                  enabled: editing.enabled,
                },
                "New price published for " + editing.product + ".",
              );
            }}
            key={String(editing.product) + editing.market + editing.currency}
          >
            <h3>{editing.plan || editing.product}</h3>
            <p>
              {editing.market} / {editing.currency} &middot;{" "}
              {editing.enabled ? "Enabled" : "Disabled"} &middot; Current price{" "}
              {(Number(editing.amount) / 100).toFixed(2)}
            </p>
            <label>
              New price ({editing.currency})
              <input
                type="number"
                min="0.01"
                max="10000000"
                step="0.01"
                required
                value={amount}
                onChange={(e) => price(e.target.value)}
              />
            </label>
            <label>
              Guest access days
              <input
                name="days"
                type="number"
                min="1"
                max="3650"
                required
                defaultValue={Number(editing.days) || 3}
              />
            </label>
            {Number(editing.credits) >= 10 && editing.enabled && (
              <>
                <label>
                  Preview pay-as-you-go credits
                  <input
                    type="number"
                    min="10"
                    max="1000"
                    value={qty}
                    onChange={(e) => quantity(Number(e.target.value))}
                  />
                </label>
                <p aria-live="polite">
                  Estimated checkout &middot;{" "}
                  {preview
                    ? editing.currency +
                      " " +
                      (preview.amountMinor / 100).toFixed(2)
                    : "Outside range"}
                </p>
              </>
            )}
            {declining && (
              <p role="alert">
                A larger credit pack would cost less than a smaller one. Adjust
                the price.
              </p>
            )}
            <p>Publishing updates new orders immediately.</p>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => dialog.current?.close()}
            >
              Cancel
            </button>{" "}
            <button
              className="btn btn-primary"
              disabled={
                busy || declining || !minor || minor === Number(editing.amount)
              }
            >
              Publish price
            </button>
          </form>
        )}
      </dialog>
      {members && (
        <p>
          Points are available app credits. 10 credits cover one letter. Letters
          left counts plan letters separately from trials and credits. Account
          status refreshes every 30 seconds. Lock timers count down every
          second.
        </p>
      )}
      <div
        role="status"
        style={{
          color: /failed|abandoned|refunded|reversed/i.test(note)
            ? "#b22335"
            : undefined,
        }}
      >
        {note}
      </div>
      {error && <p role="alert">{error}</p>}
      {section === "catalogue" && (
        <>
          <h3>Plans &amp; credit packs</h3>
          <p>
            Filter by market or currency. Edit credit pack prices to adjust
            pay-as-you-go quotes between pack sizes.
          </p>
        </>
      )}
      <AdminGrid
        rows={list}
        columns={Object.keys(list[0] ?? {}).sort((a, b) => order(a) - order(b))}
        label={section}
        initial={initial}
        action={
          ["payments", "members", "catalogue"].includes(section)
            ? action
            : undefined
        }
        format={(k, r) => {
          if (k === "locked_until" && r[k]) {
            const sec = Math.ceil((Date.parse(String(r[k])) - now) / 1000);
            return (
              new Date(String(r[k])).toLocaleString() +
              " (" +
              Math.floor(sec / 60) +
              "m " +
              (sec % 60) +
              "s)"
            );
          }
          return r[k] == null ? undefined : cell(k, r[k], r);
        }}
        bulk={
          !members || !canAward
            ? undefined
            : (matches) => (
                <details>
                  <summary>
                    Promotional points &middot; {selected.length} selected
                  </summary>
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      const f = new FormData(e.currentTarget),
                        points = Number(f.get("points")),
                        days = Number(f.get("expiry")),
                        reason = String(f.get("reason")).trim();
                      const ids = list
                        .filter(
                          (r) => eligible(r) && selected.includes(String(r.id)),
                        )
                        .map((r) => String(r.id))
                        .sort();
                      if (
                        ids.length !== selected.length ||
                        !ids.length ||
                        reason.length < 3
                      ) {
                        fail("Check recipients and reason.");
                        return;
                      }
                      if (
                        !confirm(
                          "Award " +
                            points +
                            " points each to " +
                            ids.length +
                            " accounts (" +
                            points * ids.length +
                            " total)?",
                        )
                      )
                        return;
                      const key = JSON.stringify({ ids, points, days, reason });
                      if (key !== retry.current?.key)
                        retry.current = {
                          key,
                          awards: ids.map((user) => ({
                            id: crypto.randomUUID(),
                            user,
                            points,
                            expiry: new Date(
                              Date.now() + days * 86400000,
                            ).toISOString(),
                            reason,
                          })),
                        };
                      void submit(
                        { action: "batch", awards: retry.current.awards },
                        "Promotional points awarded.",
                      );
                    }}
                  >
                    <div className={s.bar}>
                      <button
                        type="button"
                        onClick={() =>
                          pick(
                            matches
                              .filter(eligible)
                              .slice(0, 100)
                              .map((r) => String(r.id)),
                          )
                        }
                      >
                        Select first 100 verified matches
                      </button>
                      <button type="button" onClick={() => pick([])}>
                        Clear selection
                      </button>
                    </div>
                    <p>
                      {list
                        .filter((r) => selected.includes(String(r.id)))
                        .map((r) => r.email)
                        .join(", ")}
                    </p>
                    <div className={s.fields}>
                      <label>
                        Points per person
                        <input
                          name="points"
                          type="number"
                          required
                          min="1"
                          max="1000"
                        />
                      </label>
                      <label>
                        Expires in days
                        <input
                          name="expiry"
                          type="number"
                          required
                          defaultValue="30"
                          min="1"
                          max="365"
                        />
                      </label>
                      <label>
                        Reason
                        <input
                          name="reason"
                          minLength={3}
                          maxLength={120}
                          required
                        />
                      </label>
                    </div>
                    <button disabled={!selected.length || busy}>
                      Review award
                    </button>
                  </form>
                </details>
              )
        }
      />
    </>
  );
}
