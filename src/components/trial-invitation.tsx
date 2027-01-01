"use client";
import { useEffect, useRef } from "react";
import Link from "next/link";
import { MailOpen, X } from "lucide-react";
export function TrialInvitation() {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    try {
      if (sessionStorage.getItem("dearly:trial-invitation")) return;
    } catch {}
    d.showModal();
    return () => d.close();
  }, []);
  function dismiss() {
    try {
      sessionStorage.setItem("dearly:trial-invitation", "seen");
    } catch {}
    ref.current?.close();
  }
  return (
    <dialog
      className="trial-invitation"
      ref={ref}
      aria-labelledby="trial-heading"
      onCancel={dismiss}
    >
      <button
        className="trial-close"
        onClick={dismiss}
        aria-label="Close invitation"
      >
        <X />
      </button>
      <MailOpen size={52} aria-hidden />
      <h2 id="trial-heading">One more letter, on us.</h2>
      <p>
        You have used your guest letters. Create a free account for one more send
        with any experience. No payment needed.
      </p>
      <Link className="btn btn-primary full" href="/account?intent=signup">
        Register for one free letter
      </Link>
      <button className="link-button" onClick={dismiss}>
        Keep writing
      </button>
    </dialog>
  );
}
