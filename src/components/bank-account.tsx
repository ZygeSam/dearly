"use client";
import { useEffect, useState } from "react";
import { request, errorMessage } from "@/lib/client";
import s from "./membership.module.css";
type Bank = { code: string; name: string };
type Profile = {
  payouts: boolean;
  mode: "live" | "test" | null;
  account: {
    bank?: string;
    holder?: string;
    last4?: string;
    mode?: string;
    changedAt?: string;
  };
  banks: Bank[];
};
export function BankAccount({
  available,
  refresh,
}: {
  available: number;
  refresh: () => void;
}) {
  const [profile, set] = useState<Profile>(),
    [editing, edit] = useState(false),
    [bank, pick] = useState(""),
    [account, number] = useState(""),
    [name, resolve] = useState(""),
    [busy, wait] = useState(false),
    [notice, say] = useState(""),
    [confirm, review] = useState(false);
  const url = "/api/referrals/bank";
  useEffect(() => {
    let live = true;
    void request<Profile>(url, "GET")
      .then((p) => {
        if (live) set(p);
      })
      .catch(() => {
        if (live) say("Bank details unavailable. Refresh to retry.");
      });
    return () => {
      live = false;
    };
  }, []);
  const saved = profile?.account;
  const ready = profile?.mode && saved?.last4 && saved.mode === profile.mode;
  const amount = new Intl.NumberFormat("en-NG", {
    style: "currency",
    currency: "NGN",
  }).format(available / 100);
  function reset() {
    edit(false);
    review(false);
    resolve("");
    number("");
    pick("");
  }
  async function act(run: () => Promise<void>) {
    if (busy) return;
    wait(true);
    say("");
    try {
      await run();
    } catch (e) {
      say(
        errorMessage(e) +
          " Check your account details and any pending withdrawals before retrying.",
      );
    } finally {
      wait(false);
    }
  }
  async function reload() {
    reset();
    set(await request<Profile>(url, "GET"));
  }
  return (
    <section className={s.bank}>
      <h2>Withdrawal account</h2>
      {profile?.mode === "test" && (
        <strong>Test mode. Use sandbox bank details only.</strong>
      )}
      {saved?.last4 && (
        <p>
          {saved.holder}
          <br />
          {saved.bank} &middot; &bull;&bull;&bull;&bull; {saved.last4}
        </p>
      )}
      {profile && !profile.mode && (
        <p>
          Bank verification and payouts are currently unavailable. Your balance
          is unchanged.
        </p>
      )}
      {!editing && profile?.mode && (
        <button
          disabled={busy}
          type="button"
          className="btn btn-secondary"
          onClick={() =>
            act(async () => {
              const p = await request<Profile>(url + "?list=1", "GET");
              set(p);
              edit(true);
              review(false);
            })
          }
        >
          {saved?.last4 ? "Change bank account" : "Add bank account"}
        </button>
      )}
      {!editing && saved?.last4 && (
        <button
          disabled={busy}
          className="link-button"
          onClick={() => {
            if (window.confirm("Remove your withdrawal account from Dearly?"))
              void act(async () => {
                await request(url, "POST", { remove: true });
                await reload();
                say("Account removed.");
              });
          }}
        >
          Remove account
        </button>
      )}
      {editing && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void act(async () => {
              const result = await request<{ holder?: string }>(url, "POST", {
                bank,
                account,
                ...(name ? { holder: name } : {}),
              });
              if (name) {
                await reload();
                say("Withdrawal account saved.");
              } else resolve(result.holder || "");
            });
          }}
        >
          <label>
            Nigerian bank
            <select
              required
              value={bank}
              onChange={(e) => {
                pick(e.target.value);
                resolve("");
              }}
            >
              <option value="">Choose your bank</option>
              {profile?.banks?.map((b) => (
                <option key={b.code} value={b.code}>
                  {b.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            10-digit account number
            <input
              required
              autoComplete="off"
              inputMode="numeric"
              pattern="[0-9]{10}"
              maxLength={10}
              value={account}
              onChange={(e) => {
                number(e.target.value.replace(/\D/g, ""));
                resolve("");
              }}
            />
          </label>
          {name && (
            <p>
              Paystack returned <strong>{name}</strong>. Confirm this is your
              own account before saving.
            </p>
          )}
          <button disabled={busy} className="btn btn-primary">
            {name ? "Confirm and save account" : "Verify account name"}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={reset}
            className="link-button"
          >
            Cancel
          </button>
        </form>
      )}
      {profile?.mode && !profile.payouts && (
        <p>Bank accounts can be verified. Transfers are currently disabled.</p>
      )}
      {!editing && profile?.payouts && ready && available >= 500000 && (
        <div>
          {confirm && (
            <p>
              Withdraw {amount} to {saved.bank} ending in {saved.last4}? Funds
              are reserved while an admin reviews your request.
            </p>
          )}
          <button
            className="btn btn-primary"
            disabled={busy}
            onClick={() => {
              if (!confirm) return review(true);
              void act(async () => {
                await request("/api/referrals", "POST", {
                  action: "request_payout",
                  currency: "NGN",
                  amountMinor: available,
                  changedAt: saved.changedAt,
                });
                review(false);
                say(
                  "Payout requested. Check your withdrawal history for updates.",
                );
                refresh();
              });
            }}
          >
            {confirm ? "Confirm withdrawal" : "Request payout (" + amount + ")"}
          </button>
          {confirm && (
            <button
              disabled={busy}
              className="link-button"
              onClick={() => review(false)}
            >
              Cancel
            </button>
          )}
        </div>
      )}
      <p role="status">{busy ? "Please wait..." : notice}</p>
    </section>
  );
}
