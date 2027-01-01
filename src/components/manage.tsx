"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { AccountPrompt } from "./account-prompt";
import { useRouter } from "next/navigation";
import { Copy, Trash2, LockKeyhole, ExternalLink } from "lucide-react";
import {
  request,
  type DraftNamespace,
  getAccountStatus,
  ClientError,
  errorMessage,
  copyText,
  loadDraft,
  findDraftForLetter,
  draftHref,
  clearDraftsForLetter,
  saveDraft,
} from "@/lib/client";
import { ReadingView } from "./reading-view";
import { LetterAddons } from "./letter-addons";
import { useCreatorGuard } from "./creator-guard";
import { RevealPicker } from "./reveal-picker";
import type { CreatorLetter } from "@/lib/contracts";
export default function Manage({ id }: { id: string }) {
  const guard = useCreatorGuard();
  const router = useRouter();
  const [canRotate, allowRotation] = useState(false);
  const [namespace, setNamespace] = useState<DraftNamespace>("guest");
  const [letter, setLetter] = useState<CreatorLetter | null>(null),
    [link, setLink] = useState(""),
    [status, setStatus] = useState("loading"),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [busy, setBusy] = useState(false);
  useEffect(() => {
    let live = true;
    void getAccountStatus()
      .then((account) => {
        if (!account.signedIn || !account.namespace)
          throw new ClientError("sign_in_required");
        const ns = account.namespace;
        if (live) setNamespace(ns);
        return request<{ letter: CreatorLetter; canRotate: boolean }>(
          "/api/letters/" + id,
          "GET",
          undefined,
          ns,
        );
      })
      .then((response) => {
        if (live) {
          allowRotation(response.canRotate);
          setLetter(response.letter);
          setStatus(response.letter.status);
        }
      })
      .catch((e) => {
        if (live) {
          setError(errorMessage(e));
          setStatus(
            e instanceof ClientError &&
              [
                "sign_in_required",
                "session_expired",
                "identity_changed",
              ].includes(e.code)
              ? "sign-in"
              : "error",
          );
        }
      });
    return () => {
      live = false;
    };
  }, [id]);
  async function action(
    operation: "permanent" | "rotate" | "revoke" | "delete",
  ) {
    const prompts = {
      permanent:
        "Remove expiry for free? Everyone with the current link will have access until you revoke it, even if it expired.",
      rotate:
        "Replace the private link? Anyone with the previous link will lose access.",
      revoke: "Revoke this link now? The letter will remain in your archive.",
      delete:
        "Delete the letter content and revoke its link? This cannot be undone.",
    };
    if (!confirm(prompts[operation])) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const result = await request<{ url?: string; expiresAt?: string | null }>(
        "/api/letters/" +
          id +
          "/" +
          (operation === "permanent" ? "rotate?mode=permanent" : operation),
        "POST",
        undefined,
        namespace,
      );
      if (operation === "rotate" || operation === "permanent") {
        setStatus("published");
        setLetter((old) =>
          old
            ? {
                ...old,
                status: "published",
                expires_at: result.expiresAt ?? null,
              }
            : old,
        );
      }
      if (operation === "permanent") {
        setNotice(
          "Expiry removed. The existing link works with no automatic expiry. No credits or letters used.",
        );
      } else if (operation === "rotate") {
        setLink(result.url || "");
        setNotice(
          "New link created for free. Copy it now. The previous link no longer works.",
        );
      } else {
        setLink("");
        setStatus(operation === "delete" ? "deleted" : "revoked");
        clearDraftsForLetter(id, namespace);
      }
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  if (status === "sign-in")
    return (
      <main className={"container narrow legal " + guard}>
        <AccountPrompt
          title="Sign in to manage this letter."
          description="Letter management is available only to the verified account that owns the letter. Guest letters can be moved after sign-in."
        />
      </main>
    );
  return (
    <main className={"container narrow legal " + guard}>
      <span className="eyebrow">
        <LockKeyhole size={14} /> CREATOR MANAGEMENT
      </span>
      <h1>
        {status === "deleted" ? "Letter removed." : "Manage your letter."}
      </h1>
      {status === "loading" ? (
        <p>Checking your creator session…</p>
      ) : letter && status !== "deleted" ? (
        <>
          <p>
            <span className={"letter-status " + status}>{status}</span>
          </p>
          <p>
            <strong>Recipient:</strong> {letter.recipient_name}
          </p>
          {letter.expires_at && (
            <p>
              <strong>
                {status === "expired" ? "Access expired:" : "Access expires:"}
              </strong>{" "}
              {new Date(letter.expires_at).toLocaleString()} (
              {Intl.DateTimeFormat().resolvedOptions().timeZone})
            </p>
          )}
          {status === "published" || status === "expired" ? (
            <>
              <h2>Send this letter again</h2>
              {!letter.expires_at && <p>No automatic expiry</p>}
              <p>
                {canRotate
                  ? "Same words, design and opening. Resend without using a trial, letter or credits."
                  : "Free replacement requires an active pass, an unused personal trial or at least 10 credits."}
              </p>
              <p>
                Dearly cannot retrieve your original link. Replacing it disables
                the previous link.
                {letter.expires_at && canRotate
                  ? " A replacement lasts 3 days. Remove expiry to keep the current link instead."
                  : ""}
              </p>
              {link && (
                <>
                  <label>
                    New private recipient link
                    <input
                      readOnly
                      value={link}
                      onFocus={(e) => e.target.select()}
                    />
                  </label>
                  <div className="share-row">
                    <button
                      className="btn btn-primary"
                      onClick={async () => {
                        try {
                          await copyText(link);
                          setNotice("Link copied!");
                        } catch {
                          setNotice("Select and copy the link manually.");
                        }
                      }}
                    >
                      <Copy size={16} /> Copy recipient link
                    </button>
                    {typeof navigator.share === "function" && (
                      <button
                        className="btn btn-primary"
                        onClick={async () => {
                          try {
                            await navigator.share({
                              url: link,
                              title: "A letter for " + letter.recipient_name,
                            });
                          } catch (e) {
                            if ((e as Error).name !== "AbortError")
                              setNotice("Copy the link to share it.");
                          }
                        }}
                      >
                        Share letter
                      </button>
                    )}
                    <a
                      className="btn btn-secondary"
                      href={link}
                      target="_blank"
                      rel="noreferrer"
                    >
                      Open letter <ExternalLink size={16} />
                    </a>
                  </div>
                </>
              )}
              <div className="share-row">
                {canRotate && (
                  <button
                    className="btn btn-secondary"
                    disabled={busy}
                    onClick={() => void action("rotate")}
                  >
                    Resend free with a new link
                  </button>
                )}
                {canRotate && letter.expires_at && (
                  <button
                    className="btn btn-primary"
                    disabled={busy}
                    onClick={() => void action("permanent")}
                  >
                    Remove expiry for free
                  </button>
                )}
                {status === "published" && (
                  <button
                    className="link-button danger"
                    disabled={busy}
                    onClick={() => void action("revoke")}
                  >
                    Revoke link
                  </button>
                )}
              </div>
              <p>
                Changing the wording, template or reveal creates a new letter.
                Publishing it uses a trial, a plan letter or 10 credits.
              </p>
              <button
                type="button"
                disabled={busy}
                className="btn btn-secondary"
                onClick={() => {
                  const scope = crypto.randomUUID();
                  try {
                    if (letter.reveal_key)
                      sessionStorage.setItem(
                        "dearly:opening:" + scope,
                        letter.reveal_key,
                      );
                    saveDraft(
                      {
                        letter: {
                          occasion: letter.occasion,
                          template: letter.template_key,
                          senderDisplayName: letter.sender_name,
                          recipientDisplayName: letter.recipient_name,
                          message: letter.message_text,
                          signoff: letter.signoff,
                        },
                      },
                      scope,
                      namespace,
                    );
                    if (!loadDraft(scope, namespace).letter.message)
                      throw Error();
                    router.push(draftHref("/create", scope));
                  } catch {
                    setError(
                      "Could not save a copy on this device. Your original letter is unchanged.",
                    );
                  }
                }}
              >
                Edit a copy as a new letter
              </button>
            </>
          ) : status === "revoked" ? (
            <p>
              Recipient access has been revoked. Your letter remains in your
              archive.
            </p>
          ) : status === "disabled" ? (
            <p>This letter is unavailable to recipients.</p>
          ) : (
            <p>This letter is a draft, not published.</p>
          )}
          {status === "draft" && (
            <button
              className="btn btn-primary"
              onClick={() => {
                const existing = findDraftForLetter(id, namespace);
                const current = loadDraft(undefined, namespace);
                if (
                  !existing &&
                  current.id !== id &&
                  current.letter.message &&
                  !current.published &&
                  !confirm(
                    "Replace the draft currently on this device? Server-saved drafts remain in My letters.",
                  )
                )
                  return;
                saveDraft(
                  {
                    id,
                    letter: {
                      occasion: letter.occasion,
                      template: letter.template_key,
                      senderDisplayName: letter.sender_name,
                      recipientDisplayName: letter.recipient_name,
                      message: letter.message_text,
                      signoff: letter.signoff,
                    },
                  },
                  existing?.scope,
                  namespace,
                );
                router.push(draftHref("/create", existing?.scope));
              }}
            >
              Continue writing
            </button>
          )}
          {status === "draft" && (
            <RevealPicker
              letter={{
                recipientDisplayName: letter.recipient_name,
                senderDisplayName: letter.sender_name,
                template: letter.template_key,
                signoff: letter.signoff,
                occasion: letter.occasion,
                message: letter.message_text,
              }}
              letterId={id}
              namespace={namespace}
            />
          )}
          <p>Photos, audio and video are coming soon.</p>
          <LetterAddons letterId={id} namespace={namespace} />
          <ReadingView
            letter={{
              occasion: letter.occasion,
              template: letter.template_key,
              senderDisplayName: letter.sender_name,
              recipientDisplayName: letter.recipient_name,
              message: letter.message_text,
              signoff: letter.signoff,
            }}
          />
          <button
            className="link-button danger"
            disabled={busy}
            onClick={() => void action("delete")}
          >
            <Trash2 size={16} /> Delete letter
          </button>
        </>
      ) : status === "deleted" ? (
        <p>The recipient link no longer works.</p>
      ) : null}
      {notice && <p role="status">{notice}</p>}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <div className="share-row">
        <Link className="btn btn-secondary" href="/dashboard">
          My letters
        </Link>
        <a className="btn btn-primary" href="/create?new=1">
          Write another letter
        </a>
      </div>
    </main>
  );
}
