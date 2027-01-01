import { RecipientHeader } from "@/components/recipient-header";
import { headers } from "next/headers";
import { NextRequest } from "next/server";
import { resolvePublicLetter } from "@/lib/public-letter";
import { ReadingView } from "@/components/reading-view";
import { ArrowRight } from "lucide-react";
import type { PublicLetter } from "@/lib/contracts";
export const dynamic = "force-dynamic";
export const metadata = {
  title: "Read your letter",
  robots: { index: false, follow: false },
};
export default async function TextPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  let letter: PublicLetter | null = null;
  try {
    letter = await resolvePublicLetter(
      new NextRequest("https://dearly.invalid", {
        headers: new Headers(await headers()),
      }),
      token,
    );
  } catch {}
  return (
    <>
      <RecipientHeader write={!!letter} />
      <main id="main-content" className="recipient-page">
        <div className="container recipient-container recipient-text">
          {letter ? (
            <>
              <ReadingView letter={letter} />
              <a
                className="btn btn-secondary"
                href={"/open/" + encodeURIComponent(token)}
              >
                Return to the reveal
              </a>
              <a className="recipient-next" href="/create?source=recipient">
                Write your own letter <ArrowRight size={15} />
              </a>
            </>
          ) : (
            <>
              <h1>This letter is unavailable.</h1>
              <p>
                The link may have expired or been removed, or the service may be
                temporarily unavailable.
              </p>
            </>
          )}
        </div>
      </main>
    </>
  );
}
