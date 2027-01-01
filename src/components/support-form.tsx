"use client";
import { useState, useSyncExternalStore } from "react";
import { MessageCircle, Lightbulb, Heart, Copy } from "lucide-react";
import { request, copyText } from "@/lib/client";
import s from "./support.module.css";
const kinds = [
  ["support", "Get help", MessageCircle],
  ["feedback", "Feedback", Heart],
  ["suggestion", "Suggest an idea", Lightbulb],
] as const;
type Ticket = {
  status: string;
  category: string;
  reply: string;
  created: string;
};
const subscribe = () => () => {};
export function SupportForm() {
  const ready = useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
  const [kind, choose] = useState("support"),
    [message, write] = useState(""),
    [email, contact] = useState(""),
    [busy, wait] = useState(false),
    [error, fail] = useState(""),
    [code, setCode] = useState(""),
    [ticket, read] = useState<Ticket>(),
    [checking, check] = useState(false),
    [sent, done] = useState(false),
    [copied, mark] = useState(false);
  function reset(lookup: boolean) {
    check(lookup);
    fail("");
    read(undefined);
    done(false);
    mark(false);
  }
  return (
    <section
      inert={!ready}
      aria-busy={!ready || busy}
      id="contact"
      className={s.panel}
      aria-label="Contact Dearly"
    >
      <div className={s.top}>
        <h2>
          {sent
            ? "We received your message"
            : checking
              ? "Check a reply"
              : "Talk to Dearly"}
        </h2>
        <button type="button" disabled={busy} onClick={() => reset(!checking)}>
          {checking ? "New message" : "Check a reply"}
        </button>
      </div>
      {sent ? (
        <div role="status">
          <p>
            Save this private code. Come back to Help &amp; support and choose
            Check a reply. Anyone with the code can see the response.
          </p>
          <code className={s.code}>{code}</code>
          <button
            onClick={() =>
              copyText(code)
                .then(() => mark(true))
                .catch(() => fail("Select and copy your code manually."))
            }
          >
            <Copy size={16} /> {copied ? "Copied" : "Copy private code"}
          </button>
          <button onClick={() => reset(false)}>Send another message</button>
        </div>
      ) : (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (busy) return;
            wait(true);
            fail("");
            read(undefined);
            try {
              if (checking)
                read(
                  await request<Ticket>("/api/support", "POST", {
                    action: "lookup",
                    code: code.trim(),
                  }),
                );
              else {
                const result = await request<{ code: string }>(
                  "/api/support",
                  "POST",
                  {
                    action: "submit",
                    category: kind,
                    message: message.trim(),
                    email: email.trim(),
                  },
                );
                setCode(result.code);
                done(true);
                write("");
                contact("");
              }
            } catch {
              fail(
                checking
                  ? "We could not find a reply. Check the code or try again later."
                  : "We couldn't send your message. Check your details and try again shortly.",
              );
            } finally {
              wait(false);
            }
          }}
        >
          {checking ? (
            <label>
              Private code
              <input
                required
                maxLength={40}
                pattern="[0-9a-f]{40}"
                autoComplete="off"
                value={code}
                onChange={(e) => {
                  setCode(e.target.value.trim());
                  read(undefined);
                }}
              />
            </label>
          ) : (
            <>
              <div className={s.row}>
                {kinds.map(([id, name, Icon]) => (
                  <button
                    key={id}
                    type="button"
                    aria-pressed={id === kind}
                    onClick={() => choose(id)}
                  >
                    <Icon size={16} />
                    {name}
                  </button>
                ))}
              </div>
              <label>
                {kind === "support"
                  ? "What went wrong?"
                  : kind === "feedback"
                    ? "How did Dearly feel to use?"
                    : "What would you like us to add?"}
                <textarea
                  value={message}
                  onChange={(e) => write(e.target.value)}
                  minLength={5}
                  maxLength={3000}
                  rows={5}
                  required
                  aria-describedby="support-privacy"
                />
              </label>
              <p id="support-privacy">
                Only the Dearly support team can review your message. Leave out
                passwords, payment details and private letter links.
              </p>
              <label>
                Email (optional)
                <input
                  type="email"
                  maxLength={254}
                  value={email}
                  onChange={(e) => contact(e.target.value)}
                  autoComplete="email"
                />
              </label>
              <p>
                Replies appear here using your private code. An email helps us
                identify your account.
              </p>
            </>
          )}
          <button
            className={s.primary}
            disabled={busy || (!checking && message.trim().length < 5)}
          >
            {busy ? "Please wait..." : checking ? "View reply" : "Send message"}
          </button>
        </form>
      )}
      {error && <p role="alert">{error}</p>}
      {ticket && (
        <article role="status">
          <strong>
            {ticket.category} / {ticket.status}
          </strong>
          <p>
            {ticket.reply ||
              "No reply yet. You can check again with this code."}
          </p>
        </article>
      )}
    </section>
  );
}
