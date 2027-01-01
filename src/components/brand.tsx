import { ExperienceNav } from "./experience-nav";
import Link from "next/link";
import { AccountEntry } from "./account-entry";
import { Heart, Feather } from "lucide-react";
export function Brand({ linked = true }: { linked?: boolean } = {}) {
  const mark = (
    <>
      <span className="brand-mark" aria-hidden="true">
        <Heart size={19} strokeWidth={1.9} />
        <span />
      </span>
      <span>
        dearly<span className="brand-dot">.</span>
      </span>
    </>
  );
  return linked ? (
    <Link className="brand" href="/" aria-label="Dearly home">
      {mark}
    </Link>
  ) : (
    <span className="brand">{mark}</span>
  );
}
export function Header({ simple = false }: { simple?: boolean }) {
  return (
    <header className="header">
      <div className="container header-inner">
        <Brand />
        {!simple && <ExperienceNav />}
        <div className="header-actions">
          {!simple && <AccountEntry />}
          <Link className="btn btn-small btn-primary write-cta" href="/create">
            Write a letter{" "}
          </Link>
        </div>
      </div>
    </header>
  );
}
export function Footer() {
  return (
    <footer className="footer">
      <div className="container footer-inner">
        <div>
          <Brand />
          <p>Small words. Lasting warmth.</p>
        </div>
        <div className="footer-links">
          <Link href="/pricing">Pricing</Link>

          <Link href="/legal/privacy">Privacy</Link>
          <Link href="/legal/terms">Terms</Link>
          <Link href="/help">Help & support</Link><Link className="btn btn-secondary" href="/help#contact">Send feedback</Link>
          <Link href="/dashboard">My letters</Link>
          <Link href="/legal/refunds">Refunds</Link>
        </div>
        <span className="muted">
          <Feather size={14} /> Made for meaningful moments.
        </span>
      </div>
    </footer>
  );
}
