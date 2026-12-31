"use client";
import { useState, type ReactNode } from "react";
import s from "./admin-grid.module.css";
const title = (k: string) =>
  k.replaceAll("_", " ").replace(/([a-z])([A-Z])/g, "$1 $2");
const value = (r: object, k: string) =>
  String((r as Record<string, unknown>)[k] ?? "");
function quote(v: string) {
  return (
    '"' +
    (/^[\s\uFEFF]*[=+@-]|^[\t\r\n]/.test(v) ? "'" : "") +
    v.replaceAll('"', '""') +
    '"'
  );
}
export function AdminGrid<T extends object>({
  rows,
  label = "Records",
  columns,
  format,
  action,
  initial = "",
  children,
  bulk,
}: {
  rows: T[];
  label?: string;
  columns?: string[];
  format?: (key: string, r: T) => ReactNode;
  action?: (r: T) => ReactNode;
  initial?: string;
  children?: (r: T, i: number) => ReactNode;
  bulk?: (matches: T[]) => ReactNode;
}) {
  const [query, search] = useState(initial),
    [filters, filter] = useState<Record<string, string>>({}),
    [skip, omit] = useState<string[]>([]),
    [page, turn] = useState(0);
  const keys =
    columns ?? Array.from(new Set(rows.flatMap((r) => Object.keys(r))));
  const chosen = keys.filter((k) => !skip.includes(k));
  const term = query.trim().toLowerCase();
  const matches = rows.filter(
    (r) =>
      (!term || keys.some((k) => value(r, k).toLowerCase().includes(term))) &&
      keys.every(
        (k) =>
          !filters[k] ||
          value(r, k).toLowerCase().includes(filters[k].trim().toLowerCase()),
      ),
  );
  const size = children ? 5 : 10,
    last = Math.max(0, Math.ceil(matches.length / size) - 1),
    at = Math.min(page, last),
    visible = matches.slice(at * size, (at + 1) * size);
  function save() {
    const csv = [
      chosen.map((k) => (k === "amount" ? "amount_minor" : k)),
      ...matches.map((r) => chosen.map((k) => value(r, k))),
    ]
      .map((line) => line.map(quote).join(","))
      .join("\r\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(
      new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" }),
    );
    a.download = "dearly-" + label.replace(/[^a-z0-9]+/gi, "-") + ".csv";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  }
  return (
    <div className={s.grid}>
      <div className={s.bar}>
        <input
          type="search"
          aria-label={"Search " + label}
          placeholder={"Search " + label}
          value={query}
          onChange={(e) => {
            search(e.target.value);
            turn(0);
          }}
        />
        <strong>
          {matches.length} of {rows.length}
        </strong>
        <button
          type="button"
          onClick={() => {
            filter({});
            search("");
            turn(0);
          }}
        >
          Reset
        </button>
      </div>
      {label === "members" && (
        <div className={s.bar} aria-label="Account status">
          {["All", "Blocked", "Locked", "Unverified"].map((status) => {
            const selected =
              status === "Locked"
                ? filters.login_status === "Locked"
                : status === "All"
                  ? !filters.status && !filters.login_status
                  : filters.status === status;
            return (
              <button
                type="button"
                key={status}
                aria-pressed={selected}
                onClick={() => {
                  filter({
                    ...filters,
                    status:
                      status === "Locked" || status === "All" ? "" : status,
                    login_status: status === "Locked" ? "Locked" : "",
                  });
                  turn(0);
                }}
              >
                {status} (
                {
                  rows.filter(
                    (r) =>
                      status === "All" ||
                      value(
                        r,
                        status === "Locked" ? "login_status" : "status",
                      ) === status,
                  ).length
                }
                )
              </button>
            );
          })}
        </div>
      )}
      <details>
        <summary>
          Column filters ({Object.values(filters).filter(Boolean).length})
        </summary>
        <div className={s.fields}>
          {keys.map((k) => (
            <label key={k}>
              {title(k)}
              <input
                value={filters[k] ?? ""}
                onChange={(e) => {
                  filter({ ...filters, [k]: e.target.value });
                  turn(0);
                }}
              />
            </label>
          ))}
        </div>
      </details>
      <details>
        <summary>Export CSV &middot; {chosen.length} columns</summary>
        <div className={s.fields}>
          {keys.map((k) => (
            <label key={k}>
              <input
                type="checkbox"
                checked={chosen.includes(k)}
                onChange={() =>
                  omit(
                    chosen.includes(k)
                      ? [...skip, k]
                      : skip.filter((x) => x !== k),
                  )
                }
              />
              {title(k)}
            </label>
          ))}
        </div>
        <div className={s.bar}>
          <button type="button" onClick={() => omit([])}>
            All
          </button>
          <button type="button" onClick={() => omit(keys)}>
            None
          </button>
          <button
            type="button"
            disabled={!chosen.length || !matches.length}
            onClick={save}
          >
            Download {matches.length} rows
          </button>
          <small>Amounts export in minor units.</small>
        </div>
      </details>
      {bulk?.(matches)}
      {!matches.length ? (
        <p>No matching records.</p>
      ) : children ? (
        visible.map(children)
      ) : (
        <div
          className={s.viewport}
          tabIndex={0}
          role="region"
          aria-label={label}
        >
          <table aria-label={label}>
            <thead>
              <tr>
                {action && <th>Actions</th>}
                {keys.map((k) => (
                  <th key={k}>{title(k)}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {visible.map((r, i) => (
                <tr key={value(r, "id") || i}>
                  {action && <td>{action(r)}</td>}
                  {keys.map((k) => {
                    const v = value(r, k);
                    return (
                      <td
                        key={k}
                        data-loss={
                          Number(v) < 0 ||
                          /^(failed|failure|declined|abandoned|refunded|blocked|disabled|locked|critical|high)$/i.test(
                            v,
                          ) ||
                          (/fail|loss|decline|refund|abandon/i.test(k) &&
                            Number(v) > 0)
                        }
                      >
                        {format?.(k, r) ?? (v || "Unavailable")}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {last > 0 && (
        <div className={s.bar}>
          <button type="button" disabled={!at} onClick={() => turn(at - 1)}>
            Previous
          </button>
          Page {at + 1} of {last + 1}
          <button
            type="button"
            disabled={at === last}
            onClick={() => turn(at + 1)}
          >
            Next
          </button>
        </div>
      )}
    </div>
  );
}
