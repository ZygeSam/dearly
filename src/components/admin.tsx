"use client";
import { showEmailAuth } from "@/lib/auth-options";
import { AdminGrid } from "./admin-grid";

import { useState, useEffect, useCallback } from "react";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { Eye, EyeOff, ShieldCheck, AlertCircle } from "lucide-react";
import { Operations, type Section } from "./operations";
import { SupportAdmin } from "./support-admin";
import { Infrastructure } from "./infrastructure";
import { AdminEmail } from "./admin-email";
import { Flourish } from "./flourish";
import { Management } from "./management";
import { Finance } from "./finance";
import { AdminGrowthPanels } from "./admin-growth-panels";
type Row = Record<string, string | number | null>;
type Dashboard = {
  operations?: boolean;
  canAward?: boolean;
  products?: string[];
  prices?: {
    market: string;
    currency: string;
    product: string;
    amount: number;
    days: number | null;
    enabled: boolean;
    effective: string;
  }[];
  responses?: { id: string; body: string }[];
  reports: Row[];
  letters: Row[];
  purchases: Row[];
};
export default function Admin({
  googleEnabled = false,
}: {
  googleEnabled?: boolean;
}) {
  const [client] = useState<SupabaseClient | null>(() =>
    process.env.NEXT_PUBLIC_SUPABASE_URL &&
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
      ? createClient(
          process.env.NEXT_PUBLIC_SUPABASE_URL,
          process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
          {
            auth: {
              persistSession: false,
              autoRefreshToken: false,
              detectSessionInUrl: false,
            },
          },
        )
      : null,
  );
  const emailVisible = showEmailAuth(googleEnabled);
  const [showPassword, show] = useState(false);
  const [email, setEmail] = useState(""),
    [password, setPassword] = useState(""),
    [code, setCode] = useState(""),
    [factor, setFactor] = useState(""),
    [access, setAccess] = useState(""),
    [data, setData] = useState<Dashboard | null>(null),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const [section, setSection] = useState<Section>("overview");
  const [qr, setQr] = useState("");
  const [newPack, createPack] = useState(false);
  const [revision, bump] = useState(0);
  const [notice, setNotice] = useState("");
  async function load(token: string) {
    const res = await fetch("/api/admin", {
      headers: { Authorization: "Bearer " + token },
      cache: "no-store",
    });
    if (!res.ok)
      throw new Error("Admin access refused. Confirm allowlist and MFA.");
    const dashboard: Dashboard = await res.json();
    if (!data && !dashboard.operations) setSection("review");
    setData(dashboard);
    setAccess(token);
  }
  const beginMfa = useCallback(
    async (token: string) => {
      if (!client) return;
      const factors = await client.auth.mfa.listFactors();
      const f = factors.data?.totp.find((f) => f.status === "verified");
      if (factors.error)
        throw new Error("Unable to check authenticator setup.");
      if (f) {
        setFactor(f.id);
        return;
      }
      const permission = await fetch("/api/admin", {
        headers: { Authorization: "Bearer " + token },
        cache: "no-store",
      });
      if ((await permission.json()).error !== "mfa_required")
        throw new Error("Admin access unavailable. Check the allowlist.");
      const enrollment = await client.auth.mfa.enroll({
        factorType: "totp",
        issuer: "Dearly",
        friendlyName: "Dearly admin " + new Date().toISOString(),
      });
      if (enrollment.error)
        throw new Error(
          "Could not start authenticator setup. Check that TOTP is enabled in Supabase.",
        );
      setQr(enrollment.data.totp.qr_code);
      setFactor(enrollment.data.id);
    },
    [client],
  );
  async function googleLogin() {
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/account/google?intent=admin", {
        method: "POST",
        cache: "no-store",
      });
      const value = await res.json();
      if (!res.ok || !value.url) throw Error();
      location.assign(value.url);
    } catch {
      setError("Could not start Google sign-in. Please try again.");
      setBusy(false);
    }
  }
  useEffect(() => {
    if (!client || !googleEnabled) return;
    const params = new URLSearchParams(location.search);
    if (!params.has("authError") && params.get("google") !== "continue") return;
    window.history.replaceState(window.history.state, "", "/admin");
    async function complete() {
      if (!client) return;
      setBusy(true);
      try {
        if (params.has("authError"))
          throw Error("Google sign-in was cancelled or expired. Try again.");
        const res = await fetch("/api/admin/google", {
          method: "POST",
          cache: "no-store",
        });
        const value = await res.json();
        if (!res.ok)
          throw Error(
            value.error === "admin_required"
              ? "That Google account does not have admin access. Choose your authorised Google account."
              : "Google sign-in expired or failed. Please try again.",
          );
        const { data, error } = await client.auth.setSession(value);
        if (error || !data.session)
          throw Error("Google sign-in failed. Please try again.");
        await beginMfa(data.session.access_token);
      } catch (e) {
        setError(e instanceof Error ? e.message : "Google sign-in failed.");
      } finally {
        setBusy(false);
      }
    }
    void complete();
  }, [client, beginMfa, googleEnabled]);
  async function login(e: React.FormEvent) {
    e.preventDefault();
    if (!client) return;
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/admin/password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      setPassword("");
      show(false);
      const body = await res.json();
      if (!res.ok)
        throw new Error(
          body.error === "account_locked"
            ? "Password sign-in is temporarily locked. Try later or reset your password."
            : "Sign-in failed. Please check your credentials or try later.",
        );
      const { data, error } = await client.auth.setSession(body);
      if (error || !data.session) throw new Error("Sign-in failed.");
      await beginMfa(data.session.access_token);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Sign-in failed.");
    } finally {
      setBusy(false);
    }
  }
  async function mfa(e: React.FormEvent) {
    e.preventDefault();
    if (!client) return;
    setBusy(true);
    setError("");
    try {
      const { data, error } = await client.auth.mfa.challengeAndVerify({
        factorId: factor,
        code,
      });
      if (error || !data) throw new Error("MFA verification failed.");
      setQr("");
      setCode("");
      await load(data.access_token);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Authentication failed.");
    } finally {
      setBusy(false);
    }
  }
  async function action(
    action: string,
    id: string,
    reference?: string,
    flutterwaveRefundId?: number,
    cryptoPaymentId?: string,
  ) {
    setBusy(true);
    setNotice(action === "reconcile" ? "Verifying payment..." : "");
    setError("");
    try {
      const res = await fetch("/api/admin", {
        method: "POST",
        headers: {
          Authorization: "Bearer " + access,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          action,
          id,
          ...(reference ? { reference } : {}),
          flutterwaveRefundId,
          cryptoPaymentId,
        }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => null);
        throw Error(String(err?.error ?? "Action failed").replaceAll("_", " "));
      }
      if (flutterwaveRefundId) {
        const result = await res.json();
        setNotice(
          result.status === "refunded"
            ? "Full refund verified."
            : "Refund not confirmed. Check the processor before retrying.",
        );
      } else if (action === "reconcile") {
        const result = await res.json();
        setNotice(
          "Payment verification: " +
            (result.status ?? "unconfirmed") +
            (result.cryptoState ? " (" + result.cryptoState + ")" : ""),
        );
      }
      bump((v) => v + 1);
      await load(access);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Action failed.");
    } finally {
      setBusy(false);
    }
  }
  const tools = data && (
    <>
      {" "}
      {section === "plans" && (
        <>
          {" "}
          {data.canAward && (
            <details>
              <summary>Award promotional points</summary>
              <form
                className="form-stack"
                onSubmit={async (e) => {
                  e.preventDefault();
                  const form = e.currentTarget;
                  const f = new FormData(form);
                  const expiry = new Date(String(f.get("expiry")));
                  if (expiry.getTime() <= Date.now()) {
                    setError("Choose a future expiry.");
                    return;
                  }
                  if (
                    !confirm(
                      "Award " +
                        f.get("points") +
                        " points to " +
                        f.get("user") +
                        " until " +
                        expiry.toLocaleString() +
                        "? Confirm that the recipient knows the expiry.",
                    )
                  )
                    return;
                  setBusy(true);
                  setError("");
                  setNotice("");
                  try {
                    const res = await fetch("/api/admin", {
                      method: "POST",
                      headers: {
                        Authorization: "Bearer " + access,
                        "Content-Type": "application/json",
                      },
                      body: JSON.stringify({
                        action: "award",
                        id: (form.dataset.request ??= crypto.randomUUID()),
                        user: f.get("user"),
                        points: Number(f.get("points")),
                        reason: f.get("reason"),
                        expiry: expiry.toISOString(),
                      }),
                    });
                    if (!res.ok) throw Error();
                    delete form.dataset.request;
                    form.reset();
                    setNotice("Promotional points awarded.");
                  } catch {
                    setError(
                      "Could not confirm this award. Check the audit log before issuing another.",
                    );
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                <label>
                  Member UUID
                  <input name="user" required />
                </label>
                <label>
                  Points
                  <input
                    name="points"
                    required
                    type="number"
                    min={1}
                    max={1000}
                  />
                </label>
                <label>
                  Expiry (local time)
                  <input name="expiry" required type="datetime-local" />
                </label>
                <label>
                  Reason
                  <input name="reason" minLength={3} maxLength={120} required />
                </label>
                <button className="btn btn-primary" disabled={busy}>
                  Award points
                </button>
              </form>
            </details>
          )}
          {data.products && (
            <details>
              <summary>Regional pricing</summary>
              <form
                className="form-stack"
                onSubmit={async (e) => {
                  e.preventDefault();
                  const f = new FormData(e.currentTarget);
                  const effective = String(f.get("effective") || "");
                  const payload = {
                    action: "price",
                    newPoints: newPack ? Number(f.get("points")) : undefined,
                    product: f.get("product"),
                    market: f.get("market"),
                    currency: f.get("currency"),
                    amount: Number(f.get("amount")),
                    days: Number(f.get("days")),
                    enabled: f.has("enabled"),
                    effective: effective
                      ? new Date(effective).toISOString()
                      : undefined,
                  };
                  if (
                    !confirm(
                      "Save a new " +
                        payload.market +
                        " price for " +
                        payload.product +
                        " at " +
                        payload.amount +
                        " minor units (" +
                        payload.currency +
                        ") for " +
                        payload.days +
                        " days? " +
                        (payload.enabled ? "Enabled" : "Disabled"),
                    )
                  )
                    return;
                  setBusy(true);
                  setError("");
                  setNotice("");
                  try {
                    const res = await fetch("/api/admin", {
                      method: "POST",
                      headers: {
                        Authorization: "Bearer " + access,
                        "Content-Type": "application/json",
                      },
                      body: JSON.stringify(payload),
                    });
                    if (!res.ok) throw Error();
                    await load(access);
                    bump((v) => v + 1);
                    setNotice("Price version saved.");
                  } catch {
                    setError(
                      "Could not confirm the change. Check price history before retrying.",
                    );
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                <label>
                  <input
                    type="checkbox"
                    checked={newPack}
                    onChange={(e) => createPack(e.target.checked)}
                  />{" "}
                  Create a new point pack
                </label>
                {newPack ? (
                  <>
                    <label>
                      New product code
                      <input
                        name="product"
                        pattern="[a-z0-9\-]{1,60}"
                        required
                      />
                    </label>
                    <label>
                      Credits per pack (10 credits per letter)
                      <input
                        type="number"
                        name="points"
                        required
                        min={1}
                        max={1000}
                      />
                    </label>
                  </>
                ) : (
                  <label>
                    Product
                    <select required name="product">
                      {data.products.map((p) => (
                        <option key={p}>{p}</option>
                      ))}
                    </select>
                  </label>
                )}
                <label>
                  Market
                  <input
                    required
                    name="market"
                    pattern="[A-Z]{2}"
                    placeholder="NG"
                  />
                </label>
                <label>
                  Currency
                  <input
                    required
                    name="currency"
                    pattern="[A-Z]{3}"
                    placeholder="NGN"
                  />
                </label>
                <label>
                  Price in minor units (kobo for NGN)
                  <input
                    required
                    name="amount"
                    type="number"
                    min={1}
                    max={1000000000}
                  />
                </label>
                <label>
                  Guest access days (paid member letters have no automatic
                  expiry)
                  <input
                    required
                    name="days"
                    type="number"
                    min={1}
                    max={3650}
                  />
                </label>
                <label>
                  Effective time (local, blank for now)
                  <input name="effective" type="datetime-local" />
                </label>
                <label>
                  <input name="enabled" type="checkbox" defaultChecked />{" "}
                  Available for sale
                </label>
                <button disabled={busy} className="btn btn-primary">
                  Save price version
                </button>
              </form>
              <h3>Recent price versions</h3>
              <div>
                <AdminGrid label="prices" rows={data.prices ?? []}>
                  {(p, i) => (
                    <p key={i}>
                      {p.market} · {p.product} · {p.amount} minor units (
                      {p.currency}) · {p.days ? p.days + " days" : "No expiry"}{" "}
                      · {p.enabled ? "Enabled" : "Disabled"} ·{" "}
                      {new Date(p.effective).toLocaleString()}
                    </p>
                  )}
                </AdminGrid>
              </div>
            </details>
          )}
        </>
      )}
      {section === "review" && (
        <>
          {" "}
          {!!data.responses?.length && (
            <>
              <h2>Reported responses</h2>
              <div>
                <AdminGrid label="responses" rows={data.responses}>
                  {(r) => (
                    <article className="admin-row" key={r.id}>
                      <p>{r.body}</p>
                      <button
                        className="btn btn-secondary"
                        onClick={() => action("resolve_response", r.id)}
                      >
                        Mark reviewed
                      </button>
                    </article>
                  )}
                </AdminGrid>
              </div>
            </>
          )}
          <h2>Abuse reports</h2>
          {!data.reports.length ? (
            <p>No reports.</p>
          ) : (
            <div>
              <AdminGrid label="reports" rows={data.reports}>
                {(r) => (
                  <article className="admin-row" key={r.id}>
                    <div>
                      <strong>
                        {r.reason} · {r.status}
                      </strong>
                      <p>{r.details || "No details"}</p>
                      <small>{r.letter_id}</small>
                    </div>
                    <div className="share-row">
                      <button
                        className="btn btn-small btn-secondary"
                        onClick={() => action("disable", String(r.letter_id))}
                      >
                        Disable letter
                      </button>
                      <button
                        className="btn btn-small btn-primary"
                        onClick={() => action("resolved", String(r.id))}
                      >
                        Resolve
                      </button>
                      <button
                        className="btn btn-small btn-secondary"
                        onClick={() => action("dismissed", String(r.id))}
                      >
                        Dismiss
                      </button>
                    </div>
                  </article>
                )}
              </AdminGrid>
            </div>
          )}
        </>
      )}
      {section === "letters" && (
        <>
          {" "}
          <h2>Recent letter controls</h2>
          <div>
            <AdminGrid label="letters" rows={data.letters}>
              {(r) => (
                <article className="admin-row" key={r.id}>
                  <div>
                    <strong>
                      {r.template_key} · {r.status}
                    </strong>
                    <small>
                      {r.member_email} {r.id}
                    </small>
                  </div>
                  {r.status === "published" && (
                    <button
                      className="btn btn-small btn-secondary"
                      onClick={() => action("disable", String(r.id))}
                    >
                      Disable
                    </button>
                  )}
                </article>
              )}
            </AdminGrid>
          </div>
        </>
      )}
      {section === "payments" && (
        <>
          {" "}
          <h2>Recent payment controls</h2>
          {(notice || error) && (
            <p
              aria-live="polite"
              style={{
                color:
                  error || /failed|abandoned|refunded/i.test(notice)
                    ? "#b22335"
                    : undefined,
              }}
            >
              {error || notice}
            </p>
          )}
          {!data.purchases.length ? (
            <p>No purchases.</p>
          ) : (
            <div>
              <AdminGrid label="purchases" rows={data.purchases}>
                {(r) => (
                  <article className="admin-row" key={r.id}>
                    <div>
                      <strong>
                        {r.product_code} · {r.status}
                      </strong>
                      <small>
                        {r.member_email} {r.currency} {r.amount_minor} minor
                        units · {r.paystack_reference}
                      </small>
                    </div>
                    {String(r.paystack_reference).startsWith(
                      "dearly-nowpayments-",
                    ) && (
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          void action(
                            "reconcile",
                            String(r.id),
                            String(r.paystack_reference),
                            undefined,
                            String(
                              new FormData(e.currentTarget).get("paymentId"),
                            ),
                          );
                        }}
                      >
                        <label>
                          NOWPayments payment ID
                          <input
                            required
                            name="paymentId"
                            inputMode="numeric"
                            pattern="[0-9]{1,32}"
                          />
                        </label>
                        <button className="btn btn-secondary" disabled={busy}>
                          Check crypto payment
                        </button>
                      </form>
                    )}
                    {r.status === "paid" &&
                      String(r.paystack_reference).startsWith(
                        "dearly-flutterwave-",
                      ) && (
                        <form
                          onSubmit={(e) => {
                            e.preventDefault();
                            const id = Number(
                              new FormData(e.currentTarget).get("refundId"),
                            );
                            if (Number.isSafeInteger(id) && id > 0)
                              void action(
                                "reconcile",
                                String(r.id),
                                String(r.paystack_reference),
                                id,
                              );
                          }}
                        >
                          <label>
                            Flutterwave refund ID
                            <input
                              name="refundId"
                              required
                              inputMode="numeric"
                              pattern="[1-9][0-9]{0,14}"
                            />
                          </label>
                          <button className="btn btn-small btn-secondary">
                            Verify existing refund
                          </button>
                        </form>
                      )}
                    {r.status === "pending" && (
                      <button
                        disabled={busy}
                        className="btn btn-small btn-secondary"
                        onClick={() =>
                          action(
                            "reconcile",
                            String(r.id),
                            String(r.paystack_reference),
                          )
                        }
                      >
                        Verify payment
                      </button>
                    )}
                  </article>
                )}
              </AdminGrid>
            </div>
          )}
        </>
      )}
    </>
  );
  if (!client)
    return (
      <main className="container narrow state-box">
        <AlertCircle size={42} />
        <h1>Admin is not configured.</h1>
        <p>
          Configure Supabase Auth, a verified MFA factor, and the server admin
          allowlist.
        </p>
      </main>
    );
  return (
    <main
      className="container legal admin"
      data-console={data ? "active" : "login"}
    >
      <div className="section-head">
        <div>
          <span className="eyebrow">
            <ShieldCheck size={16} /> Dearly administration
          </span>
          <h1>{data ? "Workspace" : "Admin sign-in"}</h1>
        </div>
        {data && (
          <button
            className="btn btn-secondary"
            onClick={() => {
              void client.auth.signOut({ scope: "local" });
              setData(null);
              setSection("overview");
              setAccess("");
              setFactor("");
            }}
          >
            Sign out
          </button>
        )}
      </div>
      {notice && (
        <p role="status" className="notice">
          {notice}
        </p>
      )}
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {!data ? (
        <form
          onSubmit={
            factor ? mfa : emailVisible ? login : (e) => e.preventDefault()
          }
          className="form-stack narrow"
        >
          <div className="admin-glow">
            <Flourish theme="stars" />
          </div>
          {googleEnabled && !factor && (
            <>
              <button
                className="btn btn-secondary"
                type="button"
                disabled={busy}
                onClick={googleLogin}
              >
                Continue with Google
              </button>
              <p className="muted">
                Use your authorised Google account, then verify with your
                authenticator.
              </p>
            </>
          )}
          {qr && (
            <div>
              <h2>Set up your authenticator</h2>
              <p>
                Scan this code in your authenticator app, then enter the
                six-digit code below. Keep the QR code private.
              </p>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={qr}
                width={224}
                height={224}
                alt="Private authenticator setup QR code"
              />
            </div>
          )}
          {factor ? (
            <label>
              Authenticator code
              <input
                value={code}
                onChange={(e) => setCode(e.target.value)}
                required
                pattern="[0-9]{6}"
                maxLength={6}
                inputMode="numeric"
                autoComplete="one-time-code"
              />
            </label>
          ) : (
            emailVisible && (
              <>
                <label>
                  Admin email
                  <input
                    type="email"
                    maxLength={254}
                    autoComplete="username"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                  />
                </label>
                <div>
                  <label htmlFor="admin-password">Password</label>
                  <div className="auth-password-input">
                    <input
                      id="admin-password"
                      autoComplete="current-password"
                      type={showPassword ? "text" : "password"}
                      required
                      maxLength={128}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                    />
                    <button
                      type="button"
                      aria-label={
                        showPassword ? "Hide password" : "Show password"
                      }
                      aria-pressed={showPassword}
                      className="auth-password-toggle"
                      onClick={() => show(!showPassword)}
                    >
                      {showPassword ? <EyeOff size={19} /> : <Eye size={19} />}
                    </button>
                  </div>
                </div>
              </>
            )
          )}
          {(factor || emailVisible) && (
            <button className="btn btn-primary" disabled={busy}>
              {busy ? "Checking…" : factor ? "Verify MFA" : "Sign in"}
            </button>
          )}
          {factor && (
            <button
              type="button"
              className="link-button"
              disabled={busy}
              onClick={async () => {
                if (qr) await client.auth.mfa.unenroll({ factorId: factor });
                await client.auth.signOut({ scope: "local" });
                setQr("");
                setCode("");
                setFactor("");
                setError("");
              }}
            >
              Cancel sign-in
            </button>
          )}
        </form>
      ) : (
        <Operations
          canAward={!!data.canAward}
          revision={revision}
          token={access}
          section={section}
          select={setSection}
          full={!!data.operations}
          refresh={() => load(access)}
        >
          {section === "support" || section === "journeys" ? (
            <SupportAdmin
              key={section}
              token={access}
              funnel={section === "journeys"}
            />
          ) : section === "infrastructure" ? (
            <Infrastructure token={access} />
          ) : section === "management" ? (
            <Management token={access} />
          ) : section === "finance" ? (
            <Finance token={access} />
          ) : section === "email" ? (
            <AdminEmail token={access} />
          ) : section === "groups" ||
            section === "risk" ||
            section === "media" ||
            section === "reveals" ||
            section === "referrals" ? (
            <AdminGrowthPanels key={section} token={access} tab={section} />
          ) : (
            tools
          )}
        </Operations>
      )}
    </main>
  );
}
