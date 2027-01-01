import { notFound } from "next/navigation";
import Link from "next/link";
export default async function Legal({
  params,
}: {
  params: Promise<{ kind: string }>;
}) {
  const { kind } = await params;
  const title = {
    privacy: "Privacy",
    terms: "Terms of use",
    refunds: "Refunds",
  }[kind];
  if (!title) notFound();
  return (
    <main className="container narrow legal">
      <span className="eyebrow">DEARLY · PRE-RELEASE</span>
      <h1>{title}</h1>
      <div className="notice">
        This is a development build. The final {title.toLowerCase()} policy must
        be supplied and approved by the product owner before public launch.
      </div>
      {kind === "privacy" && (
        <>
<p>Where available, we keep the latest IP address for a guest session for up to 30 days from its last activity to investigate fraud and abuse. Access is restricted to authorised administrators.</p>
          <h2>Email privacy</h2>
 <p>Optional email image measurement is off by default. If enabled in My letters, a one-pixel image with a random identifier records whether images loaded for each new account email. We count each email once for up to 30 days. Mail software can load or block images automatically. You can turn this off and clear these records without losing email delivery.</p>
 <h2>Feedback and usage</h2><p>Support receives the message and optional email you submit. Keep your reply code private. We count visits and actions using a random browser tab identifier to understand where people have trouble. These events exclude letter text and private links.</p><h2>How this prototype handles your letter</h2>
          <p>
            Your draft is saved in this browser. Previewing, publishing or
            starting a purchase stores the letter on the configured server.
            Published letters are private by link, not end-to-end encrypted:
            anyone with the link may read them. Your creator session is stored
            in an HttpOnly cookie.
          </p>
          <p>
            Free letters expire after the access period shown before publication
            and stay in your private archive. No automatic deletion is
            configured. Delete a letter using your verified owning account to
            revoke its link and remove the displayed message. Clearing browser
            storage removes the ability to claim unlinked guest letters. Email
            verification provides access to server-saved account letters. Moving
            guest letters requires confirmation. Do not enter real private
            messages into an unconfigured development instance.
          </p>
        </>
      )}
      {kind === "refunds" && (
        <p>
          Premium purchases require verified payment. Prices, refund rules and
          support procedures have not yet been approved; live checkout must
          remain disabled until these are confirmed.
        </p>
      )}
      {kind === "terms" && (
        <p>
          Use the prototype only for evaluation and testing. Do not use it to
          harass, impersonate, or send unwanted content. Recipients can report a
          letter for moderation.
        </p>
      )}
      <Link href="/help" className="btn btn-secondary">
        Help & support
      </Link>
    </main>
  );
}
