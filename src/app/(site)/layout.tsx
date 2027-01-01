import { Membership } from "@/components/account-entry";
import { SampleBanner } from "@/components/sample-banner";
import { Header, Footer } from "@/components/brand";
import { PwaControls } from "@/components/pwa";

export default function SiteLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <Membership>
      <a className="skip-link" href="#main-content">
        Skip to content
      </a>
      <Header />
      <div id="main-content">{children}</div>
      <SampleBanner />
      <Footer />
      <PwaControls />
    </Membership>
  );
}
