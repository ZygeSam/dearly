import {SupportForm} from "@/components/support-form";
import Link from "next/link";
export default function Help() {
  const contact = process.env.SUPPORT_CONTACT;
  return (
    <main className="container narrow legal">
      <span className="eyebrow">WE’RE HERE TO HELP</span>
      <h1>Help & support.</h1><SupportForm/>
      <h2>Opening a letter</h2>
      <p>
        Open the link in your browser. You can skip the reveal and read the
        message directly. If the link expired, was replaced, or was revoked,
        deleted or disabled, it will no longer work.
      </p>
      <h2>Managing your own letter</h2>
      <p>
        Sign in to the owning account and open My letters. Guest letters can be
        moved after verifying your email. You can resume a saved draft, replace
        or revoke a link, read an archived letter, or delete it.
      </p>
      <h2>Installing Dearly</h2>
      <p>
        On iOS Safari, tap Share, then Add to Home Screen. On supported Chromium
        browsers, select Install Dearly from the browser menu. Installing is
        entirely optional.
      </p>
      <h2 id="privacy">Your data and account</h2>
      <p>
        To request an export or deletion, contact support from your account
        email. We will need to verify ownership. Never include a password,
        payment details or private link.
      </p>
      <p>
        Before deletion, save any letters and receipts you need. Closing an
        account may end access to letters, private responses and balances.
        Payment and dispute records may need to be retained. Ask support about
        open refunds or rewards before confirming.
      </p>
      {contact && (
        <p>
          <a
            href={
              "mailto:" + contact + "?subject=Dearly%20data%20export%20request"
            }
          >
            Request my data
          </a>{" "}
          /{" "}
          <a
            href={
              "mailto:" +
              contact +
              "?subject=Dearly%20account%20deletion%20request"
            }
          >
            Request account deletion
          </a>
        </p>
      )}
      <h2>Payments and points</h2>
      <a href="/letter-guide.html">See how purchases, points and links work</a>
      <h2>Contact</h2>
      <p>
        {contact ? (
          <a href={"mailto:" + contact}>{contact}</a>
        ) : (
          <a href="#contact">Send feedback or ask for help</a>
        )}
      </p>
      <Link className="btn btn-primary" href="/create">
        Write a letter
      </Link>
    </main>
  );
}
