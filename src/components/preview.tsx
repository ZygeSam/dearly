"use client";
import { TrialInvitation } from "./trial-invitation";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useTrialAllowance } from "./use-trial-allowance";
import { useOpening } from "./opening-choice";
import { PreviewLock } from "./preview-lock";
import { checkoutHref } from "./plan-menu";
import { TrialPlans } from "./trial-plans";
import { TrialNotice } from "./trial-notice";
import { AccountPrompt } from "./account-prompt";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Copy,
  Share2,
  LockKeyhole,
  Trash2,
  Heart,
  ExternalLink,
} from "lucide-react";
import {
  type Draft,
  type DraftNamespace,
  getDraftNamespace,
  ClientError,
  loadDraft,
  draftHref,
  saveDraft,
  clearDraftsForLetter,
  request,
  persistDraft,
  errorMessage,
  copyText,
  track,
} from "@/lib/client";
import {
  type CatalogueItem,
  type CreatorLetter,
  type LetterPolicy,
  emptyLetter,
  sampleLetter,
  letterSchema,
  templateInfo,
} from "@/lib/contracts";
import { formatLinkDuration } from "@/lib/contracts";
import { coverImage } from "./keepsake-file";
import { LetterAddons } from "./letter-addons";
import { useCreatorGuard } from "./creator-guard";
import { Reveal } from "./reveal";
import { Stepper } from "./editor";
export default function Preview({ scope }: { scope?: string }) {
  const [sampleCheckout, setSampleCheckout] = useState(false);
  const [invite, inviteWith] = useState("");
  const [include, includeId] = useState(false);
  const [namespace, setNamespace] = useState<DraftNamespace>("guest");
  const guard = useCreatorGuard();
  const [title, rename] = useState(""),
    [accent, paint] = useState("#783346"),
    [paper, style] = useState("ivory");
  const cover = {
    greeting: title.trim(),
    accentColor: accent,
    paperStyle: paper,
  };
  const [draft, setDraft] = useState<Draft | null>(null),
    [privateUrl, setUrl] = useState(""),
    url =
      include && invite && privateUrl
        ? privateUrl + (privateUrl.includes("?") ? "&" : "?") + "ref=" + invite
        : privateUrl,
    [unavailable, setUnavailable] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [catalogue, setCatalogue] = useState<CatalogueItem[]>([]),
    [checkout, setCheckout] = useState(false),
    [deleted, setDeleted] = useState(false),
    [policy, setPolicy] = useState<LetterPolicy | null>(null),
    [expiresAt, setExpiresAt] = useState<string | null>(null);
  const {
    trials,
    error: trialError,
    status: trialStatus,
    exhausted,
    canSend,
    blurPreview,
    checkTrials: refreshTrials,
    markExhausted,
  } = useTrialAllowance();
  const { choice, confirmed, update, checking } = useOpening(scope, draft?.id);
  useEffect(() => {
    if (!draft?.published || namespace !== "guest") return;
    const timer = setTimeout(() => {
      setDraft(null);
      setUnavailable(true);
      setUrl("");
    }, 7 * 86400000);
    return () => clearTimeout(timer);
  }, [draft?.published, namespace]);
  const [requiresAccount, setRequiresAccount] = useState(false);
  useEffect(() => {
    let live = true;
    void getDraftNamespace()
      .then((ns) => {
        if (!live) return;
        setNamespace(ns);
        const d = loadDraft(scope, ns);
        void refreshTrials(ns);
        if (ns === "guest" && d.published) {
          setRequiresAccount(true);
          setUnavailable(true);
          return;
        }
        // Local storage is a cache, not evidence of creator ownership.
        if (d.id) {
          void request<{ letter: CreatorLetter }>(
            "/api/letters/" + d.id,
            "GET",
            undefined,
            ns,
          )
            .then(({ letter }) => {
              if (!live) return;
              if (letter.status !== "draft" && letter.status !== "published") {
                setUnavailable(true);
                return;
              }
              const confirmed = {
                ...d,
                published: letter.status === "published",
              };
              setDraft(confirmed);
              saveDraft(confirmed, scope, ns);
              setExpiresAt(letter.expires_at);
            })
            .catch((e) => {
              if (!live) return;
              if (
                e instanceof ClientError &&
                ["sign_in_required", "session_expired"].includes(e.code)
              )
                setRequiresAccount(true);
              setError(errorMessage(e));
              setUnavailable(true);
            });
        } else if (d.published) {
          setUnavailable(true);
        } else {
          setDraft(d);
        }
      })
      .catch((e) => {
        if (live) {
          setError(errorMessage(e));
          setUnavailable(true);
        }
      });
    void request<{
      items: CatalogueItem[];
      checkoutEnabled: boolean;
      sampleCheckout?: boolean;
    }>("/api/catalogue")
      .then((c) => {
        setCatalogue(c.items);
        setCheckout(c.checkoutEnabled);
        setSampleCheckout(!!c.sampleCheckout);
      })
      .catch(() => {});
    void request<LetterPolicy>("/api/policy")
      .then(setPolicy)
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [scope, refreshTrials]);
  useEffect(() => {
    if (!draft) return;
    const refresh = () => {
      void refreshTrials(namespace);
    };
    window.addEventListener("focus", refresh);
    return () => window.removeEventListener("focus", refresh);
  }, [draft, namespace, refreshTrials]);
  useEffect(() => {
    if (!privateUrl || namespace === "guest") return;
    let live = true;
    void request<{ code?: string; status: string; subscriptionState: string }>(
      "/api/referrals",
      "GET",
      undefined,
      namespace,
    )
      .then((r) => {
        if (
          live &&
          r.code &&
          r.status === "active" &&
          ["active", "grace"].includes(r.subscriptionState)
        )
          inviteWith(r.code);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [privateUrl, namespace]);
  if (unavailable)
    return (
      <main className="container narrow state-box">
        <h1>This draft is unavailable.</h1>
        {requiresAccount ? (
          <AccountPrompt
            title="Save and manage your letters."
            description="Sign in, then move your guest letters into your account to recover the archive. Existing recipient links stay unchanged."
          />
        ) : (
          <p>{error || "This letter is no longer available in the editor."}</p>
        )}
        <a href="/create?new=1" className="btn btn-primary">
          Write a new letter <ArrowRight size={18} />
        </a>
      </main>
    );
  if (!draft)
    return (
      <main className="container state-box" aria-busy="true">
        <p>Preparing your preview…</p>
      </main>
    );
  if (deleted)
    return (
      <main className="container narrow state-box">
        <Check size={36} />
        <h1>Letter removed.</h1>
        <p>The private link no longer works.</p>
        <a href="/create?new=1" className="btn btn-primary">
          Write another letter <ArrowRight size={18} />
        </a>
      </main>
    );
  if (!letterSchema.safeParse(draft.letter).success)
    return (
      <main className="container narrow state-box">
        <h1>Let’s write your letter first.</h1>
        <Link href={draftHref("/create", scope)} className="btn btn-primary">
          Return to editor
        </Link>
      </main>
    );
  const info = templateInfo[draft.letter.template];
  const item = catalogue.find((x) => x.template === draft.letter.template);
  const hasPlanLetter = !!trials?.access?.letters;
  const premiumAccess = info.premium && exhausted;
  const cost = trials?.letterCost ?? 10;
  const creditNeeded = !hasPlanLetter && (info.premium || !trials?.remaining);
  const unlockCost =
    choice?.item?.tier === "signature" && hasPlanLetter
      ? 0
      : (choice?.item?.creditCost ?? 0);
  const needsChoice =
    !!choice &&
    (!choice.item || unlockCost > 0) &&
    !confirmed &&
    !draft.published;
  const previewLocked =
    checking || needsChoice || (!draft.published && !canSend && !premiumAccess);
  const revealBlurred = !draft.published && blurPreview && !premiumAccess;
  const purchasedAvailable =
    namespace !== "guest" &&
    !info.premium &&
    (trials?.purchasedPoints ?? 0) >= cost &&
    !hasPlanLetter;
  const nextPurchased =
    purchasedAvailable &&
    !trials?.remaining &&
    trials?.credits === trials?.purchasedPoints;
  async function publish(paidOnly = false) {
    if (!draft || previewLocked) return;
    const accepts =
      paidOnly || (creditNeeded && (trials?.credits ?? 0) >= cost);
    if (
      accepts &&
      !confirm(
        "Use " + cost + " app credits if this letter is not already covered?",
      )
    )
      return;
    setBusy(true);
    setError("");
    try {
      const updated = draft.published
        ? draft
        : await persistDraft(draft, scope, namespace);
      setDraft(updated);
      if (
        !draft.published &&
        (choice?.item ||
          title.trim() ||
          accent !== "#783346" ||
          paper !== "ivory")
      ) {
        await request(
          "/api/reveals",
          "POST",
          {
            letterId: updated.id,
            revealKey: choice?.item?.key ?? "cover-only",
            revealConfig: cover,
          },
          namespace,
        );
      }
      const data = await request<{ url: string; expiresAt: string | null }>(
        "/api/letters/" +
          updated.id +
          "/publish" +
          (accepts
            ? "?acceptCredits=10" + (paidOnly ? "&funding=purchased" : "")
            : ""),
        "POST",
        undefined,
        namespace,
      );
      const complete = { ...updated, published: true };
      setDraft(complete);
      saveDraft(
        namespace === "guest"
          ? { ...complete, letter: { ...emptyLetter } }
          : complete,
        scope,
        namespace,
      );
      void refreshTrials(namespace);
      setUrl(data.url);
      setExpiresAt(data.expiresAt);
      track("letter_published", {
        template: complete.letter.template,
        occasion: complete.letter.occasion,
        plan: info.premium
          ? "premium"
          : paidOnly || (trials?.credits && !trials.remaining)
            ? "credit"
            : "free",
      });
    } catch (e) {
      if (e instanceof ClientError && e.code === "trial_limit_reached") {
        markExhausted();
        void refreshTrials(namespace);
      }
      setError(errorMessage(e));
      if (draft.id) {
        void request<{ letter: { status: string; expires_at: string | null } }>(
          "/api/letters/" + draft.id,
          "GET",
          undefined,
          namespace,
        )
          .then(({ letter }) => {
            if (letter.status === "published") {
              const recovered = { ...draft, published: true };
              setDraft(recovered);
              saveDraft(
                namespace === "guest"
                  ? { ...recovered, letter: { ...emptyLetter } }
                  : recovered,
                scope,
                namespace,
              );
              setExpiresAt(letter.expires_at);
            }
          })
          .catch((readError) => {
            if (
              namespace === "guest" &&
              readError instanceof ClientError &&
              readError.code === "sign_in_required"
            ) {
              setRequiresAccount(true);
              setUnavailable(true);
            }
          });
      }
    } finally {
      setBusy(false);
    }
  }
  async function review(plan: CatalogueItem) {
    if (!draft || busy) return;
    setBusy(true);
    try {
      await persistDraft(draft, scope, namespace);
      location.assign(checkoutHref(plan, scope));
    } catch (e) {
      setError(errorMessage(e));
      setBusy(false);
    }
  }

  async function share() {
    if (!draft || !url) return;
    try {
      const file = await coverImage({
        ...draft.letter,
        revealKey: choice?.key,
        revealConfig: cover,
      });
      const data = {
        files: [file],
        text: "I wrote you a letter. Open it here: " + url,
      };
      if (navigator.canShare?.(data)) {
        await navigator.share(data);
        track("share_action", { method: "cover", source: "creator" });
        setNotice(
          "Check that your app included the private link with the cover.",
        );
        return;
      }
      const a = document.createElement("a");
      a.download = file.name;
      a.href = URL.createObjectURL(file);
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 30000);
      await copyText(url);
      track("share_action", { method: "copy", source: "creator" });
      setNotice("Cover saved. Attach Dearly.png and paste the copied link.");
    } catch {
      setNotice(
        "Share cancelled or unavailable. Use Copy link to share manually.",
      );
    }
  }
  async function copy() {
    try {
      await copyText(url);
      setNotice("Link copied!");
      track("share_action", { method: "copy", source: "creator" });
    } catch {
      setNotice("Select and copy the link manually.");
    }
  }
  async function remove() {
    if (
      !draft?.id ||
      !confirm(
        "Delete this letter? Anyone with the link will no longer be able to open it.",
      )
    )
      return;
    setBusy(true);
    try {
      await request(
        "/api/letters/" + draft.id + "/delete",
        "POST",
        undefined,
        namespace,
      );
      clearDraftsForLetter(draft.id, namespace);
      setDeleted(true);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className={"container preview-page " + guard}>
      {exhausted && namespace === "guest" && !draft.published && (
        <TrialInvitation />
      )}
      <div className="flow-top">
        {draft.published ? (
          <a className="back-link" href="/create?new=1">
            <ArrowLeft size={18} /> Write another letter
          </a>
        ) : (
          <Link className="back-link" href={draftHref("/create", scope)}>
            <ArrowLeft size={18} /> Back to editor
          </Link>
        )}
        <span className="draft-saved">
          <span /> {draft.published ? "Link created" : "Only you can see this"}
        </span>
      </div>
      <Stepper step={3} />
      <div
        className="preview-grid"
        data-published={draft.published ? "yes" : "no"}
      >
        <section className="preview-stage">
          <div className="preview-top">
            <span>WHAT THEY WILL SEE</span>
            <span>Try the opening</span>
          </div>
          <PreviewLock
            locked={revealBlurred}
            loading={trialStatus === "checking"}
            unavailable={trialStatus === "unavailable"}
          >
            <Reveal
              key={draft.letter.template + (choice?.key ?? "")}
              letter={
                revealBlurred
                  ? {
                      ...sampleLetter,
                      template: draft.letter.template,
                      occasion: draft.letter.occasion,
                    }
                  : {
                      ...draft.letter,
                      revealKey: choice?.item?.key,
                      revealConfig: cover,
                    }
              }
              preview
            />
          </PreviewLock>
        </section>
        <aside className="publish-panel">
          <span className="eyebrow">
            {draft.published ? "PRIVATE LINK CREATED" : "PREVIEW & SHARE"}
          </span>
          <h1>
            {draft.published ? (
              <>
                Ready to <em>share.</em>
              </>
            ) : (
              <>
                Make their <em>day.</em>
              </>
            )}
          </h1>
          <p>
            {draft.published
              ? "Your letter has not been sent yet. Share the cover and link, or copy the link into a message."
              : "Preview the opening if you like. Publishing creates a private link for you to share."}
          </p>
          {!draft.published && (
            <details>
              <summary>Personalise the cover</summary>
              <label className="field-label">
                Cover greeting
                <input
                  maxLength={100}
                  value={title}
                  placeholder="For someone special"
                  onChange={(e) => rename(e.target.value)}
                />
              </label>
              <label>
                Accent{" "}
                <input
                  type="color"
                  value={accent}
                  onChange={(e) => paint(e.target.value)}
                />
              </label>
              <label className="field-label">
                Letter paper
                <select value={paper} onChange={(e) => style(e.target.value)}>
                  {["ivory", "parchment", "midnight", "blush"].map((v) => (
                    <option key={v}>{v}</option>
                  ))}
                </select>
              </label>
            </details>
          )}
          {!checking &&
            !needsChoice &&
            !draft.published &&
            namespace !== "guest" &&
            draft.id &&
            trials?.access?.purchased && (
              <details>
                <summary>Make it extra special (optional)</summary>
                <LetterAddons letterId={draft.id} namespace={namespace} />
              </details>
            )}
          {checking && <p role="status">Checking your opening...</p>}
          {choice && needsChoice && (
            <section className="rounded-xl border border-stone-300 bg-white/60 p-4 my-4 space-y-3">
              <strong>{choice.item?.name ?? "Reveal unavailable"}</strong>
              {confirmed ? (
                <p role="status">Reveal applied to this letter.</p>
              ) : (
                needsChoice && (
                  <>
                    <p>
                      {unlockCost
                        ? "This unlock is separate from publishing. Credits are spent when you confirm."
                        : "Keep this opening or use the original stationery reveal."}
                    </p>
                    {unlockCost && namespace === "guest" ? (
                      <p>
                        Paid reveals require a member account.{" "}
                        <Link
                          className="link-button"
                          href="/account?intent=signin"
                        >
                          Sign in
                        </Link>{" "}
                        or keep the original opening.
                      </p>
                    ) : (
                      choice.item && (
                        <button
                          className="btn btn-primary full"
                          disabled={busy || !draft.id}
                          onClick={async () => {
                            if (!choice.item || !draft.id) return;
                            setBusy(true);
                            setError("");
                            try {
                              await request(
                                "/api/reveals",
                                "POST",
                                {
                                  letterId: draft.id,
                                  revealKey: choice.item.key,
                                  revealConfig: cover,
                                },
                                namespace,
                              );
                              update(draft.id);
                              void refreshTrials(namespace);
                            } catch (e) {
                              setError(
                                e instanceof ClientError &&
                                  e.code === "trial_limit_reached"
                                  ? "You need more credits for this opening. You can still use the original opening."
                                  : errorMessage(e),
                              );
                            } finally {
                              setBusy(false);
                            }
                          }}
                        >
                          {unlockCost
                            ? "Unlock for " +
                              unlockCost +
                              (unlockCost === 1 ? " credit" : " credits")
                            : "Apply included experience"}
                        </button>
                      )
                    )}
                    <button
                      className="link-button"
                      disabled={busy}
                      onClick={() => update()}
                    >
                      Use the original opening
                    </button>
                  </>
                )
              )}
            </section>
          )}
          <div className="publish-summary">
            <Heart size={22} />
            <div>
              <strong>{choice?.item?.name ?? info.official}</strong>
              <span>
                {choice
                  ? "Experience on " + info.official
                  : info.premium
                    ? "Premium letter"
                    : "Basic letter"}
              </span>
            </div>
          </div>
          {draft.published ? (
            <>
              <div className="share-panel">
                {invite && (
                  <label>
                    <input
                      type="checkbox"
                      checked={include}
                      onChange={(e) => includeId(e.target.checked)}
                    />{" "}
                    Include my referral ID ({invite}) in this link
                  </label>
                )}
                {url && !expiresAt && <p>No automatic expiry.</p>}
                {expiresAt && (
                  <p>
                    Access expires {new Date(expiresAt).toLocaleString()} (
                    {Intl.DateTimeFormat().resolvedOptions().timeZone}).
                  </p>
                )}
                {url ? (
                  <p className="muted">
                    Keep a copy before leaving. Only people with this link can
                    read the letter.
                  </p>
                ) : (
                  <p className="muted">
                    The link was shown when published. Replace it from your
                    signed-in account if needed; the previous link will stop
                    working.
                  </p>
                )}
                <label>
                  Private share link
                  <input
                    aria-label="Private share link"
                    readOnly
                    value={url}
                    onFocus={(e) => e.target.select()}
                  />
                </label>
                <div className="share-row">
                  <button
                    disabled={!url}
                    onClick={copy}
                    className="btn btn-secondary"
                  >
                    <Copy size={17} /> Copy link
                  </button>
                  <button
                    disabled={!url}
                    onClick={share}
                    className="btn btn-primary"
                  >
                    <Share2 size={17} /> Share
                  </button>
                </div>
                <p role="status">{notice}</p>
                {url && (
                  <a
                    className="link-button"
                    href={url}
                    target="_blank"
                    rel="noreferrer"
                  >
                    Open recipient link <ExternalLink size={15} />
                  </a>
                )}
              </div>
              {namespace === "guest" && exhausted ? (
                <section
                  className="bonus-letter"
                  aria-label="Free member trial"
                >
                  <h2>One more letter, on us.</h2>
                  <p>
                    Register for one free send with any experience. Save your
                    private link first.
                  </p>
                  <Link
                    className="btn btn-primary"
                    href="/account?intent=signup"
                  >
                    Register for one free letter
                  </Link>
                </section>
              ) : namespace === "guest" ? (
                <AccountPrompt
                  title="Save your letters securely."
                  description="Create a free account to unlock your separate member allowance, save your letters and manage their private links."
                />
              ) : (
                <>
                  <button
                    className="link-button danger"
                    onClick={remove}
                    disabled={busy}
                  >
                    <Trash2 size={16} /> Delete letter
                  </button>
                  <Link
                    href={"/create/manage/" + draft.id}
                    className="link-button"
                  >
                    Bookmark management page
                  </Link>
                </>
              )}
              {exhausted && namespace !== "guest" && (
                <TrialPlans
                  paystack={sampleCheckout}
                  namespace={namespace}
                  catalogue={catalogue}
                  checkout={checkout}
                  href="/create?new=1"
                  published
                />
              )}

              <a href="/create?new=1" className="link-button">
                Write another letter
              </a>
            </>
          ) : (
            <>
              {exhausted && (
                <Link className="btn btn-primary" href="/pricing">
                  Keep writing / See plans and credits
                </Link>
              )}
              <TrialNotice
                trials={trials}
                error={trialError}
                checking={trialStatus === "checking"}
                onRetry={() => void refreshTrials(namespace)}
                showRemaining={!info.premium}
              />
              {exhausted && !info.premium && (
                <TrialPlans
                  paystack={sampleCheckout}
                  namespace={namespace}
                  choose={review}
                  catalogue={catalogue.filter(
                    (i) => i.template === draft.letter.template,
                  )}
                  checkout={checkout}
                  href={draftHref("/create", scope)}
                />
              )}
              {exhausted && namespace === "guest" && (
                <AccountPrompt
                  title="Unlock your member allowance."
                  description="Create a free account for a separate free-letter allowance and save your words securely."
                />
              )}
              {info.premium &&
                !hasPlanLetter &&
                (trials?.credits ?? 0) < 10 &&
                !previewLocked && (
                  <div className="premium-panel">
                    <h3>Unlock this reveal</h3>
                    {item && checkout ? (
                      <>
                        <p className="price">
                          {new Intl.NumberFormat(undefined, {
                            style: "currency",
                            currency: item.currency,
                          }).format(item.amountMinor / 100)}
                        </p>
                        <button
                          type="button"
                          className="btn btn-primary"
                          disabled={busy}
                          onClick={() => void review(item)}
                        >
                          Review order
                        </button>
                      </>
                    ) : (
                      <p>
                        This premium letter needs a plan or 10 credits.{" "}
                        <Link href="/pricing">Explore plans and credits</Link>
                      </p>
                    )}
                    <Link
                      href={draftHref("/create", scope)}
                      className="link-button"
                    >
                      Change experience
                    </Link>
                  </div>
                )}
              {purchasedAvailable && !nextPurchased && (
                <button
                  className="btn btn-secondary full"
                  disabled={busy || previewLocked}
                  onClick={() => publish(true)}
                >
                  Use 10 purchased credits / No automatic expiry
                </button>
              )}
              <button
                className={
                  "btn " +
                  (info.premium ? "btn-secondary" : "btn-primary") +
                  " full"
                }
                onClick={() => publish(nextPurchased)}
                disabled={busy || previewLocked}
              >
                {busy
                  ? "Working…"
                  : hasPlanLetter && (info.premium || !trials?.remaining)
                    ? "Publish with my plan"
                    : exhausted && !info.premium
                      ? "Choose a plan to send more"
                      : !canSend && !premiumAccess
                        ? "Sending access pending"
                        : info.premium
                          ? (trials?.credits ?? 0) >= 10
                            ? "Use 10 credits to publish"
                            : "Publish after verified purchase"
                          : trials?.credits && !trials.remaining
                            ? nextPurchased
                              ? "Use 10 purchased credits / No automatic expiry"
                              : "Use 10 credits to publish"
                            : "Create private link"}
                <ArrowRight size={18} />
              </button>
            </>
          )}
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          <p className="privacy-line">
            <LockKeyhole size={17} /> Anyone with your link can read the letter.
            {draft.published
              ? " Downloaded copies remain with recipients after expiry. "
              : info.premium
                ? " Premium access follows the verified purchase terms. "
                : trials?.credits && !trials.remaining
                  ? nextPurchased
                    ? " Purchased points give signed-in members links without automatic expiry. "
                    : " Your letter uses the access period included with the next point. "
                  : policy?.freeDurationSeconds
                    ? " Free letters expire after " +
                      formatLinkDuration(policy.freeDurationSeconds) +
                      ". "
                    : " Access duration depends on the configured publication policy. "}
            {namespace === "guest"
              ? "Guest links last three days. Register for one extra trial."
              : "Letter management requires an active plan."}
          </p>
        </aside>
      </div>
    </main>
  );
}
