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
