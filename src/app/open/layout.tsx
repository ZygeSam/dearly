import { SampleBanner } from "@/components/sample-banner";
import Link from "next/link";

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
      {children}
      <SampleBanner />
      <footer className="recipient-footer">
        <Link href="/help">Help &amp; support</Link>
        <Link href="/legal/privacy">Privacy</Link>
      </footer>
    </div>
  );
}
