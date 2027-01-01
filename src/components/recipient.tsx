import { RecipientHeader } from "@/components/recipient-header";
import { ArrowRight, MailX } from "lucide-react";
import type { PublicLetter } from "@/lib/contracts";
import { responsesEnabled } from "@/shared/infrastructure/responses";
import { Reveal } from "./reveal";
import { ReadingView } from "./reading-view";
export default function Recipient({
  token,
  letter,
  status,
}: {
  token: string;
  letter?: PublicLetter;
  status?: "missing" | "error";
}) {
  return (
    <>
      <RecipientHeader write={!!letter} />
      <main id="main-content" className="recipient-page">
        <div className="container recipient-container">
          {letter ? (
            <>
              <div className="recipient-enhanced">
                <Reveal
                  responses={responsesEnabled()}
                  letter={letter}
                  token={token}
                />
                <p className="privacy-line">
                  <a href={"/open/" + encodeURIComponent(token) + "/text"}>
                    Read the text-only version
                  </a>
                </p>
              </div>
              <div className="recipient-text recipient-fallback">
                <ReadingView letter={letter} />
                <a className="recipient-next" href="/create?source=recipient">
                  Write your own letter <ArrowRight size={15} />
                </a>
              </div>
            </>
          ) : (
            <div className="state-box narrow">
              <MailX size={42} />
              <h1>
                {status === "missing"
                  ? "This letter is unavailable."
                  : "We couldn’t open your letter."}
              </h1>
              <p>
                {status === "missing"
                  ? "The link may be invalid, expired or removed."
                  : "Check your connection and try again."}
              </p>
              {status === "error" && (
                <a
                  className="btn btn-secondary"
                  href={"/open/" + encodeURIComponent(token)}
                >
                  Try again
                </a>
              )}
            </div>
          )}
        </div>
      </main>
    </>
  );
}
