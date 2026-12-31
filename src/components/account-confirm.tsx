"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowRight, LockKeyhole } from "lucide-react";
import { errorMessage, request } from "@/lib/client";

export default function AccountConfirm() {
  const token = useRef<string | null>(null);
  const initialized = useRef(false);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (initialized.current) return;
    initialized.current = true;
    // Preferred links carry the hash in the fragment (not sent in HTTP URLs).
    // Also accept the conventional Supabase token_hash query format.
    const fragment = new URLSearchParams(window.location.hash.slice(1));
    const query = new URLSearchParams(window.location.search);
    const hash = fragment.get("token_hash") ?? query.get("token_hash");
    window.history.replaceState(
      window.history.state,
      "",
      window.location.pathname,
    );
    if (hash && /^[A-Za-z0-9_-]{32,256}$/.test(hash)) {
      token.current = hash;
      setReady(true);
    } else {
      setError(
        "This link is incomplete or expired. Request a new sign-in email from Dearly.",
      );
    }
  }, []);

  async function confirm() {
    if (!token.current || busy) return;
    setBusy(true);
    setError("");
    try {
      await request("/api/account/link", "POST", { tokenHash: token.current });
      token.current = null;
      // Full navigation refreshes the creator header and account claim status.
      window.location.replace("/dashboard?welcome=1");
    } catch (e) {
      token.current = null;
      setReady(false);
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="container narrow state-box">
      <LockKeyhole size={36} aria-hidden="true" />
      <h1>Welcome to your private space.</h1>
      <p>
        Confirm your sign-in to Dearly. Once you’re signed in, you can save your
        letters and manage their private links.
      </p>
      {ready && (
        <button
          className="btn btn-primary"
          disabled={busy}
          onClick={() => void confirm()}
        >
          {busy ? "Signing in…" : "Continue securely"} <ArrowRight size={18} />
        </button>
      )}
      {!ready && !error && <p role="status">Preparing your sign-in…</p>}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <Link className="link-button" href="/account?intent=signin">
        Request a new sign-in email
      </Link>
    </main>
  );
}
