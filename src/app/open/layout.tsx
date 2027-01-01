import { SampleBanner } from "@/components/sample-banner";
import Link from "next/link";
import { Brand } from "@/components/brand";

// All bearer-link recipient routes, including the text-only and unavailable
// states, use this server-rendered shell. No creator controls here.
export default function RecipientLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="recipient-shell">
      <a className="skip-link" href="#main-content">
        Skip to letter
      </a>
      <header className="recipient-brand">
        <Brand linked={false} />
        <a
          className="btn btn-primary reader-write"
          href="/create?new=1&source=recipient"
          target="_blank"
          rel="noopener noreferrer"
        >
          Write a letter <span aria-hidden="true">&#8599;</span>
        </a>
      </header>
      <div id="main-content">{children}</div>
      <SampleBanner />
      <footer className="recipient-footer">
        <Link href="/help">Help &amp; support</Link>
        <Link href="/legal/privacy">Privacy</Link>
      </footer>
    </div>
  );
}
