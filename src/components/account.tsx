"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import AccountAuthForm from "./account-auth-form";
import { TemplateArt } from "./art";
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Check,
  Heart,
  LockKeyhole,
  LogOut,
  RefreshCw,
} from "lucide-react";
import {
  request,
  getAccountStatus,
  accountErrorMessage,
  ClientError,
  clearAccountDrafts,
  clearClaimedGuestDrafts,
  type AccountStatus,
} from "@/lib/client";

export default function Account({
  intent,
  authError,
  reference,
  welcome,
}: {
  intent?: "signup" | "signin";
  authError?: string;
  reference?: string;
  welcome?: boolean;
}) {
  const [account, setAccount] = useState<AccountStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState<ClientError | null>(null);
  const [confirmClaim, setConfirmClaim] = useState(false);
  const generation = useRef(0);
  const refresh = useCallback(async () => {
    const current = ++generation.current;
    setLoading(true);
    setError(null);
    try {
      // A single bounded retry handles short network or database interruptions
      // immediately after returning from identity verification.
      const status = await getAccountStatus().catch(
        async (failure: unknown) => {
          if (
            failure instanceof ClientError &&
            failure.code !== "service_unavailable" &&
            failure.code !== "network"
          )
            throw failure;
          await new Promise((resolve) => setTimeout(resolve, 650));
          if (current !== generation.current) throw failure;
          return getAccountStatus();
        },
      );
      if (current !== generation.current) return;
      setAccount(status);
      if (welcome && status.signedIn)
        window.location.replace("/dashboard?welcome=1");
    } catch (e) {
      if (current !== generation.current) return;
      setAccount(null);
      setError(e instanceof ClientError ? e : new ClientError("network"));
    } finally {
      if (current === generation.current) setLoading(false);
    }
  }, [welcome]);
  const cancelRefresh = useCallback(() => {
    generation.current++;
  }, []);
  useEffect(() => {
    void refresh();
    return cancelRefresh;
  }, [refresh, cancelRefresh]);

  async function perform(action: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setError(null);
    setNotice("");
    try {
      await action();
    } catch (e) {
      setError(e instanceof ClientError ? e : new ClientError("network"));
    } finally {
      setBusy(false);
    }
  }
  function claim() {
    if (!account?.namespace || !confirmClaim) return;
    const namespace = account.namespace;
    void perform(async () => {
      const result = await request<{ claimed: number }>(
        "/api/account/claim",
        "POST",
        undefined,
        namespace,
      );
      clearClaimedGuestDrafts();
      setConfirmClaim(false);
      if (welcome) {
        window.location.replace("/dashboard?welcome=1");
        return;
      }
      setAccount(await getAccountStatus());
      setNotice(
        result.claimed
          ? `${result.claimed} letter(s) saved. Their private links are unchanged.`
          : "Your guest archive is linked.",
      );
    });
  }
  function logout() {
    if (
      account?.signedIn &&
      !confirm(
        "Sign out? Unsaved account edits on this browser will be cleared. Server-saved letters stay in your account.",
      )
    )
      return;
    void perform(async () => {
      await request(
        "/api/account/logout",
        "POST",
        undefined,
        account?.namespace ?? undefined,
      );
      if (account?.namespace) clearAccountDrafts(account.namespace);
      window.location.replace("/account");
    });
  }
  const memberLimit = account?.registeredTrialLimit;
  const redirecting = welcome && account?.signedIn;

  return (
    <main className="container account-page">
      <Link href="/" className="account-home-link">
        <ArrowLeft size={16} /> Back to Dearly
      </Link>
      <div className="account-shell">
        <aside className="account-benefits">
          <div>
            <span className="account-benefits-mark">
              <Heart size={24} strokeWidth={1.8} />
            </span>
            <h2>
              Keep the words that <em>matter.</em>
            </h2>
            <p>A little space for all the love you’ve shared.</p>
          </div>
          <TemplateArt template="wax-seal" />
          <ul>
            {memberLimit !== undefined && memberLimit > 0 && (
              <li>
                <Check size={17} />
                <span>
                  <strong>
                    {memberLimit} complimentary{" "}
                    {memberLimit === 1 ? "letter" : "letters"} for new members
                  </strong>
                  <small>Separate from your guest allowance.</small>
                </span>
              </li>
            )}
            <li>
              <BookOpen size={17} />
              <span>
                <strong>Your personal letter archive</strong>
                <small>Find your saved words on any device.</small>
              </span>
            </li>
            <li>
              <LockKeyhole size={17} />
              <span>
                <strong>Private links, under your control</strong>
                <small>Recipients never need an account.</small>
              </span>
            </li>
          </ul>
        </aside>
        <div className="account-card" aria-busy={loading || busy}>
          {loading && !account ? (
            <div className="auth-loading" role="status">
              <span className="auth-spinner" />
              <h1>One moment…</h1>
              <p>Checking your private space.</p>
            </div>
          ) : !account ? (
            <div className="auth-title account-recovery">
              <span className="auth-step-icon">
                <LockKeyhole size={23} />
              </span>
              <h1>We couldn’t connect.</h1>
              <p>
                We couldn’t verify your account. Your letters stay private until
                we can check your session.
              </p>
              {error && (
                <div className="error auth-feedback" role="alert">
                  {accountErrorMessage(error)}
                  {error.requestId && (
                    <small>Reference: {error.requestId}</small>
                  )}
                </div>
              )}
              <button
                className="btn btn-primary full"
                type="button"
                onClick={() => void refresh()}
                disabled={loading}
              >
                <RefreshCw size={17} /> Try again
              </button>
              <Link className="link-button" href="/help">
                Get support
              </Link>
            </div>
          ) : redirecting ? (
            <div className="auth-loading" role="status">
              <span className="auth-step-icon">
                <Check size={26} />
              </span>
              <h1>You’re signed in.</h1>
              <p>Taking you to your letters…</p>
              <Link className="btn btn-primary full" href="/dashboard">
                My letters <ArrowRight size={18} />
              </Link>
            </div>
          ) : account.signedIn ? (
            <div className="account-member">
              <span className="auth-step-icon">
                <Check size={25} />
              </span>
              <div className="auth-title">
                <h1>{welcome ? "You're in!" : "Your account."}</h1>
                <p>Your letters are saved securely in your private archive.</p>
              </div>
              {account.claimAvailable && (
                <section className="account-claim-card">
                  <h2>Bring your guest letters.</h2>
                  <p>
                    Save the letters from this browser in your account. Your
                    member allowance and existing recipient links won’t change.
                  </p>
                  {confirmClaim ? (
                    <>
                      <p className="auth-hint">
                        Server-saved drafts and letters move to this account.
                        Save any unsaved edits first. Local-only drafts stay on
                        this browser.
                      </p>
                      <button
                        className="btn btn-primary full"
                        type="button"
                        disabled={busy}
                        onClick={claim}
                      >
                        Confirm & move letters <ArrowRight size={17} />
                      </button>
                      <button
                        className="link-button"
                        type="button"
                        disabled={busy}
                        onClick={() => setConfirmClaim(false)}
                      >
                        Cancel
                      </button>
                    </>
                  ) : (
                    <button
                      className="btn btn-primary full"
                      type="button"
                      disabled={busy}
                      onClick={() => setConfirmClaim(true)}
                    >
                      Move guest letters <ArrowRight size={17} />
                    </button>
                  )}
                </section>
              )}
              {account.claimUnavailable && (
                <div className="auth-feedback notice" role="status">
                  <strong>You’re signed in.</strong>
                  <p>
                    We couldn’t check for guest letters right now. Your account
                    is available.
                  </p>
                  <button
                    type="button"
                    className="link-button"
                    disabled={loading}
                    onClick={() => void refresh()}
                  >
                    Check guest letters again
                  </button>
                </div>
              )}
              {notice && (
                <div className="notice auth-feedback" role="status">
                  {notice}
                </div>
              )}
              {error && (
                <div className="error auth-feedback" role="alert">
                  {accountErrorMessage(error)}
                  {error.requestId && (
                    <small>Reference: {error.requestId}</small>
                  )}
                </div>
              )}
              <Link
                className={
                  "btn full " +
                  (account.claimAvailable ? "btn-secondary" : "btn-primary")
                }
                href="/dashboard"
              >
                My letters <ArrowRight size={17} />
              </Link>
              <Link className="btn btn-secondary full" href="/create">
                Write a letter
              </Link>
              <Link href="/referrals" className="auth-guest-link">
                Ambassador preferences
              </Link>
              <button
                className="auth-signout link-button"
                type="button"
                disabled={busy}
                onClick={logout}
              >
                <LogOut size={16} /> Sign out
              </button>
            </div>
          ) : account.enabled ? (
            <>
              {account.sessionExpired && (
                <div className="auth-feedback notice">
                  <p>
                    Your previous account session has expired. Sign in again or
                    clear it to continue as a guest.
                  </p>
                  <button
                    type="button"
                    className="link-button"
                    disabled={busy}
                    onClick={logout}
                  >
                    Clear expired session
                  </button>
                </div>
              )}
              <AccountAuthForm
                intent={intent}
                googleEnabled={account.googleEnabled}
                authError={authError}
                reference={reference}
              />
              {!account.sessionExpired && (
                <Link href="/create" className="auth-guest-link">
                  Continue without an account <ArrowRight size={15} />
                </Link>
              )}
              {error && (
                <div className="error auth-feedback" role="alert">
                  {accountErrorMessage(error)}
                </div>
              )}
            </>
          ) : (
            <div className="auth-title">
              <h1>Write from the heart.</h1>
              <p>
                Account sign-in is not enabled yet. You can still create letters
                as a guest within your free allowance.
              </p>
              {account.sessionExpired ? (
                <>
                  <p className="notice">
                    Your previous account session has expired. Clear it to
                    continue as a guest.
                  </p>
                  <button
                    type="button"
                    className="btn btn-secondary full"
                    disabled={busy}
                    onClick={logout}
                  >
                    Clear expired session
                  </button>
                </>
              ) : (
                <Link className="btn btn-primary full" href="/create">
                  Continue without an account <ArrowRight size={17} />
                </Link>
              )}
              {error && (
                <div className="error auth-feedback" role="alert">
                  {accountErrorMessage(error)}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </main>
  );
}
