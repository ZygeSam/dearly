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
  async function action(operation: "rotate" | "revoke" | "delete") {
    const prompts = {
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
      const result = await request<{ url?: string }>(
        "/api/letters/" + id + "/" + operation,
        "POST",
        undefined,
        namespace,
      );
      if (operation === "rotate") {
        setLink(result.url || "");
        setNotice(
          "New link created. Copy it now; the old link no longer works.",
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
              <strong>Access expires:</strong>{" "}
              {new Date(letter.expires_at).toLocaleString()} (
              {Intl.DateTimeFormat().resolvedOptions().timeZone})
            </p>
          )}
          {status === "published" ? (
            <>
              <p>
                The original recipient link cannot be retrieved for privacy.
                Create a replacement only if you need a new link.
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
                    Replace private link
                  </button>
                )}
                <button
                  className="link-button danger"
                  disabled={busy}
                  onClick={() => void action("revoke")}
                >
                  Revoke link
                </button>
              </div>
            </>
          ) : status === "expired" ? (
            <p>
              Recipient access has expired. The letter remains in your archive
              until you delete it.
            </p>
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
