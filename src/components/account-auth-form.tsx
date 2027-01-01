"use client";
import { showEmailAuth } from "@/lib/auth-options";
import { taggedGmail } from "@/lib/form-input";
import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Eye,
  EyeOff,
  Mail,
  ShieldCheck,
} from "lucide-react";
import { request, accountErrorMessage, ClientError } from "@/lib/client";

type Mode = "signin" | "signup" | "verify" | "forgot" | "reset";
export default function AccountAuthForm({
  intent,
  googleEnabled,
  authError,
  reference,
}: {
  intent?: "signup" | "signin";
  googleEnabled?: boolean;
  authError?: string;
  reference?: string;
}) {
  const emailVisible = showEmailAuth(googleEnabled);
  const [mode, setMode] = useState<Mode>(
    intent === "signup" ? "signup" : "signin",
  );
  const [referralId, refer] = useState("");
  const referral = () =>
    mode === "signup" ? referralId.trim().toLowerCase() : "";
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState<ClientError | null>(
    authError
      ? new ClientError(
          authError === "google" ? "google_signin_failed" : authError,
          reference,
        )
      : null,
  );
  const [cooldown, setCooldown] = useState(0);
  const codeField = useRef<HTMLInputElement>(null);
  const isNewPassword = mode === "signup" || mode === "reset";
  const usesPassword = isNewPassword || mode === "signin";
  const usesCode = mode === "verify" || mode === "reset";
  const entry = mode === "signup" || mode === "signin";
  useEffect(() => {
    if (usesCode) codeField.current?.focus();
  }, [usesCode]);
  useEffect(() => {
    if (!cooldown) return;
    const timer = setTimeout(
      () => setCooldown((n) => Math.max(0, n - 1)),
      1000,
    );
    return () => clearTimeout(timer);
  }, [cooldown]);

  const changeMode = (next: Mode) => {
    setMode(next);
    setPassword("");
    setShowPassword(false);
    setCode("");
    setError(null);
    setNotice("");
  };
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
  const passwordRequest = (action: string, more: Record<string, string> = {}) =>
    request("/api/account/password", "POST", {
      action,
      email: email.trim(),
      ...more,
    });
  function submit(e: FormEvent) {
    e.preventDefault();
    void perform(async () => {
      switch (mode) {
        case "signup":
          if (taggedGmail(email)) throw new ClientError("gmail_alias");
          await passwordRequest("register", {
            password,
            ...(referral() ? { referralId: referral() } : {}),
          });
          changeMode("verify");
          setCooldown(60);
          break;
        case "verify":
          window.location.replace(
            ((await passwordRequest("verify", { code })) as { fresh?: boolean })
              .fresh
              ? "/dashboard?welcome=1&cashback=1"
              : "/dashboard?welcome=1",
          );
          break;
        case "signin":
          await passwordRequest("login", { password });
          window.location.replace("/dashboard?welcome=1");
          break;
        case "forgot":
          await passwordRequest("request-reset");
          changeMode("reset");
          setCooldown(60);
          break;
        case "reset":
          await passwordRequest("reset", { code, password });
          changeMode("signin");
          setNotice("Password updated. Sign in with your new password.");
          break;
      }
    });
  }

  const titles = {
    signin: "Welcome back.",
    signup: "Make it yours.",
    verify: "Check your inbox.",
    forgot: "Reset your password.",
    reset: "Set a new password.",
  };
  const buttons = {
    signin: "Sign in",
    signup: "Create account",
    verify: "Verify email",
    forgot: "Send reset code",
    reset: "Update password",
  };
  const descriptions = {
    signin: "Sign in to pick up where you left off.",
    signup:
      "Create your account and keep your heartfelt letters in one private place.",
    verify:
      "Enter the latest code from your email. If it expires, request a new one below. You will not need to register again.",
    forgot: "We’ll send a reset code to your registered email address.",
    reset: "Enter the code from your email and choose a new password.",
  };
  return (
    <section className="account-auth-form">
      {entry ? (
        <div className="auth-switch" aria-label="Account options">
          <button
            type="button"
            aria-label="Switch to sign in"
            aria-pressed={mode === "signin"}
            onClick={() => changeMode("signin")}
            disabled={busy}
          >
            Sign in
          </button>
          <button
            type="button"
            aria-label="Switch to create account"
            aria-pressed={mode === "signup"}
            onClick={() => changeMode("signup")}
            disabled={busy}
          >
            Create account
          </button>
        </div>
      ) : (
        <button
          type="button"
          className="auth-back"
          onClick={() =>
            changeMode(
              mode === "verify"
                ? "signup"
                : mode === "reset"
                  ? "forgot"
                  : "signin",
            )
          }
          disabled={busy}
        >
          <ArrowLeft size={16} /> Back
        </button>
      )}
      <div className="auth-title">
        {usesCode && (
          <span className="auth-step-icon">
            <Mail size={22} />
          </span>
        )}
        <h1>{titles[mode]}</h1>
        <p>{descriptions[mode]}</p>
      </div>
      {mode === "signup" && (
        <div className="auth-fields">
          <label>
            Referral ID (optional)
            <input
              autoComplete="off"
              maxLength={24}
              placeholder="Enter an ambassador code"
              value={referralId}
              onChange={(e) => refer(e.target.value)}
            />
          </label>
        </div>
      )}
      {entry && googleEnabled && (
        <>
          <button
            className="btn auth-google full"
            type="button"
            disabled={busy}
            onClick={() =>
              void perform(async () => {
                const { url } = await request<{ url: string }>(
                  "/api/account/google" +
                    (referral()
                      ? "?referralId=" + encodeURIComponent(referral())
                      : ""),
                  "POST",
                );
                window.location.assign(url);
              })
            }
          >
            <span className="google-mark" aria-hidden="true">
              G
            </span>{" "}
            Continue with Google
          </button>
          {emailVisible && (
            <div className="auth-divider">
              <span>or use email</span>
            </div>
          )}
        </>
      )}
      {usesCode && (
        <div className="auth-email-chip">
          <Mail size={16} />
          <span>{email.trim()}</span>
          <button
            className="link-button"
            type="button"
            disabled={busy}
            onClick={() => changeMode(mode === "verify" ? "signup" : "forgot")}
          >
            Change
          </button>
        </div>
      )}
      {notice && (
        <div className="auth-feedback notice" role="status">
          {notice}
        </div>
      )}
      {error && (
        <div className="auth-feedback error" role="alert">
          {accountErrorMessage(error)}
        </div>
      )}
      {emailVisible && (
        <form className="auth-fields" onSubmit={submit}>
          {mode === "forgot" && (
            <button
              type="button"
              disabled={busy || !email.trim()}
              onClick={() => changeMode("reset")}
            >
              I already have a reset code
            </button>
          )}
          {!usesCode && (
            <label htmlFor="account-email">
              Email address
              <input
                id="account-email"
                type="email"
                autoComplete="email"
                placeholder="you@example.com"
                required
                maxLength={254}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                disabled={busy}
              />
            </label>
          )}
          {usesCode && (
            <label htmlFor="account-code">
              {mode === "reset" ? "Password reset code" : "Verification code"}
              <input
                ref={codeField}
                className="auth-code-input"
                id="account-code"
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                placeholder="Enter code"
                required
                pattern="[0-9]{6,10}"
                maxLength={10}
                value={code}
                onChange={(e) =>
                  setCode(e.target.value.replace(/\D/g, "").slice(0, 10))
                }
                disabled={busy}
              />
            </label>
          )}
          {usesPassword && (
            <div>
              <div className="auth-password-label">
                <label htmlFor="account-password">
                  {mode === "reset" ? "New password" : "Password"}
                </label>
                {mode === "signin" && (
                  <button
                    type="button"
                    className="link-button"
                    onClick={() => changeMode("forgot")}
                    disabled={busy}
                  >
                    Forgot password?
                  </button>
                )}
              </div>
              <div className="auth-password-input">
                <input
                  id="account-password"
                  type={showPassword ? "text" : "password"}
                  autoComplete={
                    isNewPassword ? "new-password" : "current-password"
                  }
                  required
                  minLength={isNewPassword ? 12 : 1}
                  maxLength={128}
                  placeholder={
                    isNewPassword
                      ? "Choose a strong password"
                      : "Enter your password"
                  }
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  disabled={busy}
                  aria-describedby={isNewPassword ? "password-hint" : undefined}
                />
                <button
                  type="button"
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  aria-pressed={showPassword}
                  className="auth-password-toggle"
                  onClick={() => setShowPassword(!showPassword)}
                  disabled={busy}
                >
                  {showPassword ? <EyeOff size={19} /> : <Eye size={19} />}
                </button>
              </div>
              {isNewPassword && (
                <small id="password-hint" className="auth-hint">
                  At least 12 characters. You can show your password to check
                  it.
                </small>
              )}
            </div>
          )}
          <button
            type="submit"
            className="btn btn-primary full auth-submit"
            disabled={busy}
          >
            {busy ? "Please wait…" : buttons[mode]}{" "}
            {!busy && <ArrowRight size={18} />}
          </button>
        </form>
      )}
      {usesCode && (
        <div className="auth-resend">
          <span>Didn’t get the code?</span>
          <button
            type="button"
            className="link-button"
            disabled={busy || cooldown > 0}
            onClick={() =>
              void perform(async () => {
                await passwordRequest(
                  mode === "verify" ? "resend" : "request-reset",
                );
                setCode("");
                codeField.current?.focus();
                setCooldown(60);
                setNotice(
                  "If eligible, a fresh code is on its way. Check spam too.",
                );
              })
            }
          >
            {cooldown > 0 ? `Resend in ${cooldown}s` : "Resend code"}
          </button>
        </div>
      )}
      {emailVisible && mode === "signin" && (
        <div className="auth-resend">
          <span>Haven’t verified your email?</span>
          <button
            type="button"
            className="link-button"
            disabled={busy}
            onClick={() => {
              if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
                setError(new ClientError("enter_email"));
                document.getElementById("account-email")?.focus();
                return;
              }
              void perform(async () => {
                await passwordRequest("resend");
                changeMode("verify");
                setCooldown(60);
                setNotice(
                  "If verification is needed, a new code is on its way.",
                );
              });
            }}
          >
            Send a new verification code
          </button>
        </div>
      )}
      {mode === "signup" && (
        <p className="auth-terms">
          By creating an account, you agree to Dearly’s{" "}
          <a href="/legal/terms" target="_blank" rel="noreferrer">
            Terms
          </a>{" "}
          and{" "}
          <a href="/legal/privacy" target="_blank" rel="noreferrer">
            Privacy policy
          </a>
          .
        </p>
      )}
      <div className="auth-secure">
        <ShieldCheck size={14} /> Your private letters stay yours.
      </div>
    </section>
  );
}
