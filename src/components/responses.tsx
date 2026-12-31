"use client";
import { useState, useEffect } from "react";
import {
  request,
  getAccountStatus,
  errorMessage,
  type DraftNamespace,
} from "@/lib/client";
import { ResponseAlerts } from "./response-alerts";
import styles from "./responses.module.css";
const endpoint = "/api/responses";
export function PrivateResponse({ token }: { token: string }) {
  const [available, show] = useState<boolean | null>(null),
    [body, setBody] = useState(""),
    [notice, tell] = useState(""),
    [busy, wait] = useState(false),
    [review, setReview] = useState<DraftNamespace>(),
    [signIn, prompt] = useState(false),
    [done, finish] = useState(false);
  useEffect(() => {
    let active = true;
    request<{ available: boolean }>(endpoint, "POST", {
      action: "available",
      token,
    })
      .then((result) => {
        if (active) show(result.available);
      })
      .catch(() => {
        if (active)
          tell("Private responses could not be loaded. Refresh to retry.");
      });
    return () => {
      active = false;
    };
  }, [token]);
  const writing = body.length > 0;
  useEffect(() => {
    if (!writing) return;
    const timer = setTimeout(() => {
      setBody("");
      setReview(undefined);
      tell("Your draft was cleared for privacy.");
    }, 15 * 60000);
    return () => clearTimeout(timer);
  }, [writing]);
  if (!available) return notice ? <p role="status">{notice}</p> : null;
  async function submit() {
    if (busy || !body.trim()) return;
    wait(true);
    tell("");
    try {
      if (!review) {
        const account = await getAccountStatus();
        if (!account.signedIn || !account.namespace) {
          prompt(true);
          return;
        }
        prompt(false);
        setReview(account.namespace);
        return;
      }
      const result = await request<{ alreadySent?: boolean }>(
        endpoint,
        "POST",
        { action: "send", token, body: body.trim() },
        review,
      );
      finish(true);
      setBody("");
      tell(
        result.alreadySent
          ? "You already responded to this letter."
          : "Your private response was sent.",
      );
    } catch (e) {
      setReview(undefined);
      tell(errorMessage(e));
    } finally {
      wait(false);
    }
  }
  return (
    <details open className={styles.panel}>
      <summary>Write a private response</summary>
      {!done && (
        <>
          <p>
            Sign in to send one response to the creator. Only the creator can
            read it unless reported for review. It stays with the letter until
            deletion.
          </p>
          {review ? (
            <blockquote>{body.trim()}</blockquote>
          ) : (
            <label>
              Your response
              <textarea
                rows={4}
                maxLength={1000}
                value={body}
                disabled={busy}
                onChange={(e) => setBody(e.target.value)}
              />
            </label>
          )}
          <small>
            Keep this tab open. Drafts clear after 15 minutes or when you leave.
          </small>
          {signIn && (
            <p>
              <a
                className="link-button"
                href="/account?intent=signin"
                target="_blank"
                rel="noreferrer noopener"
              >
                Sign in or register in another tab
              </a>
              , then return here to review.
            </p>
          )}
          <div>
            {review && (
              <button
                className="link-button"
                disabled={busy}
                onClick={() => setReview(undefined)}
              >
                Edit
              </button>
            )}
            <button
              className="btn btn-primary btn-small"
              disabled={!body.trim() || busy}
              onClick={submit}
            >
              {review ? "Send privately" : "Review response"}
            </button>
          </div>
        </>
      )}
      <p role="status">{notice}</p>
    </details>
  );
}
type Inbox = {
  enabled: boolean;
  email: boolean;
  items: { id: string; recipient: string; body: string; createdAt: string }[];
};
export function ResponseInbox({ namespace }: { namespace: DraftNamespace }) {
  const [data, setData] = useState<Inbox>(),
    [error, tell] = useState(""),
    [busy, wait] = useState(false),
    [refresh, reload] = useState(0);
  useEffect(() => {
    let active = true;
    request<Inbox>(endpoint, "POST", { action: "list" }, namespace)
      .then((result) => {
        if (active) {
          setData(result);
          tell("");
        }
      })
      .catch((e) => {
        if (active) tell(errorMessage(e));
      })
      .finally(() => {
        if (active) wait(false);
      });
    return () => {
      active = false;
    };
  }, [namespace, refresh]);
  useEffect(() => {
    const sync = () => {
      if (!document.hidden) reload((n) => n + 1);
    };
    const timer = setInterval(sync, 60000);
    window.addEventListener("focus", sync);
    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", sync);
    };
  }, []);
  const inboxReady = !!data;
  useEffect(() => {
    if (inboxReady && location.hash === "#responses")
      document.getElementById("responses")?.scrollIntoView({ block: "start" });
  }, [inboxReady]);
  async function update(input: object) {
    wait(true);
    tell("");
    try {
      await request(endpoint, "POST", input, namespace);
      reload((n) => n + 1);
    } catch (e) {
      tell(errorMessage(e));
      wait(false);
    }
  }
  return (
    <section id="responses" className={styles.panel}>
      <h2>
        Private responses{" "}
        {data &&
          "(" + data.items.length + (data.items.length === 50 ? "+" : "") + ")"}
      </h2>
      {error && <p role="alert">{error}</p>}
      <button
        className="link-button"
        disabled={busy}
        onClick={() => reload((n) => n + 1)}
      >
        Refresh
      </button>
      {data && (
        <>
          <label>
            <input
              type="checkbox"
              checked={data.enabled}
              disabled={busy}
              onChange={(e) =>
                update({
                  action: "settings",
                  enabled: e.target.checked,
                  email: data.email,
                })
              }
            />{" "}
            Allow written responses
          </label>
          <ResponseAlerts
            namespace={namespace}
            email={data.email}
            disabled={busy}
            change={(email) =>
              update({ action: "settings", enabled: data.enabled, email })
            }
          />{" "}
          <p>
            Anyone with a valid link and an account can respond. Their identity
            is unverified.
          </p>
          {data.items.length === 0 ? (
            <p>No responses yet.</p>
          ) : (
            data.items.map((r) => (
              <article key={r.id}>
                <strong>On your letter to {r.recipient}</strong> ·{" "}
                {new Date(r.createdAt).toLocaleDateString()}
                <blockquote>{r.body}</blockquote>
                <div>
                  {["Hide", "Report", "Block"].map((action) => (
                    <button
                      className="link-button"
                      key={action}
                      disabled={busy}
                      onClick={() => {
                        if (
                          confirm(
                            action === "Block"
                              ? "Hide this person’s responses and block future responses?"
                              : action === "Report"
                                ? "Hide this response and share it with moderators?"
                                : "Hide this response permanently?",
                          )
                        )
                          void update({
                            action: action.toLowerCase(),
                            id: r.id,
                          });
                      }}
                    >
                      {action}
                    </button>
                  ))}
                </div>
              </article>
            ))
          )}
        </>
      )}
    </section>
  );
}
