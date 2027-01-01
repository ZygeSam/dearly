"use client";
import { TrialInvitation } from "./trial-invitation";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  LockKeyhole,
  Eye,
  ChevronRight,
  Sparkles,
  Trash2,
} from "lucide-react";
import {
  type Letter,
  type CatalogueItem,
  occasions,
  occasionNames,
  templates,
  templateInfo,
  letterSchema,
  emptyLetter,
  sampleLetter,
} from "@/lib/contracts";
import {
  type Draft,
  type DraftNamespace,
  getDraftNamespace,
  loadWritingDraft,
  draftHref,
  saveDraft,
  clearDraft,
  track,
  request,
  errorMessage,
  persistDraft,
} from "@/lib/client";
import { RevealArt } from "./reveal-art";
import { TemplateArt } from "./art";
import { ReadingView } from "./reading-view";
import { checkoutHref, planName, price } from "./plan-menu";
import { TrialPlans } from "./trial-plans";
import { TrialNotice } from "./trial-notice";
import { useTrialAllowance } from "./use-trial-allowance";
import { ExperienceSelect } from "./experience-select";
import { useCreatorGuard } from "./creator-guard";
import { useOpening } from "./opening-choice";
import { PreviewLock } from "./preview-lock";
import { AccountPrompt } from "./account-prompt";
export function Stepper({ step }: { step: number }) {
  return (
    <div className="stepper" aria-label={"Step " + step + " of 3"}>
      {["Choose", "Write", "Preview & share"].map((s, i) => (
        <div key={s} className={"step " + (step >= i + 1 ? "current" : "")}>
          <span>{step > i + 1 ? <Check size={15} /> : i + 1}</span>
          <b>{s}</b>
          {i < 2 && <ChevronRight className="step-chevron" size={16} />}
        </div>
      ))}
    </div>
  );
}
export default function Editor({
  scope,
  priceId,
  initialTemplate,
}: {
  scope?: string;
  priceId?: string;
  initialTemplate?: (typeof templates)[number];
}) {
  const router = useRouter();
  const [maxChars, setMaxChars] = useState(3000);
  const {
    trials,
    error: trialError,
    status: trialStatus,
    exhausted,
    canSend,
    blurPreview,
    checkTrials,
  } = useTrialAllowance();
  const [plans, setPlans] = useState<CatalogueItem[]>([]);
  const [sampleCheckout, setSampleCheckout] = useState(false);
  const [checkout, setCheckout] = useState(false);
  const [notice, setNotice] = useState("");
  const selected = checkout
    ? plans.find((item) => item.priceVersionId === priceId)
    : undefined;
  const { choice, select } = useOpening(scope);
  const guard = useCreatorGuard();
  const previewLocked = !canSend;
  useEffect(() => {
    if (!exhausted || priceId) return;
    let live = true;
    void request<{
      items: CatalogueItem[];
      checkoutEnabled: boolean;
      sampleCheckout?: boolean;
    }>("/api/catalogue")
      .then((result) => {
        if (live) {
          setPlans(result.items);
          setCheckout(result.checkoutEnabled);
          setSampleCheckout(!!result.sampleCheckout);
        }
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [exhausted, priceId]);
  useEffect(() => {
    void fetch("/api/policy", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((p) => {
        if (p && Number.isInteger(p.maxChars)) setMaxChars(p.maxChars);
      })
      .catch(() => {});
  }, []);
  const [draft, setDraft] = useState<Draft>({ letter: { ...emptyLetter } });
  const [namespace, setNamespace] = useState<DraftNamespace>("guest");
  const [ready, setReady] = useState(false),
    [step, setStep] = useState(1),
    [error, setError] = useState(""),
    [saving, setSaving] = useState(false);
  useEffect(() => {
    let live = true;
    void getDraftNamespace()
      .then(async (ns) => {
        if (!live) return;
        setNamespace(ns);
        void checkTrials(ns);
        const d = loadWritingDraft(scope, ns);
        if (initialTemplate && !d.id && !d.letter.message)
          d.letter.template = initialTemplate;
        if (priceId) {
          const data = await request<{
            items: CatalogueItem[];
            checkoutEnabled: boolean;
            sampleCheckout?: boolean;
          }>("/api/catalogue").catch(() => null);
          if (!live) return;
          const plan = data?.items.find((i) => i.priceVersionId === priceId);
          if (data) {
            setPlans(data.items);
            setCheckout(data.checkoutEnabled);
            setSampleCheckout(!!data.sampleCheckout);
          }
          if (plan && !d.id) d.letter.template = plan.template;
          if (!plan || !data?.checkoutEnabled)
            setNotice(
              "This price is unavailable. You can still write and save a draft.",
            );
        }
        setDraft(d);
        setReady(true);
        const src = new URLSearchParams(location.search).get("source");
        track("create_started", {
          occasion: d.letter.occasion,
          source:
            src === "recipient"
              ? "recipient"
              : src === "landing"
                ? "landing"
                : "direct",
        });
        if (src === "recipient") track("create_from_recipient", {});
      })
      .catch((e) => {
        if (live) setError(errorMessage(e));
      });
    return () => {
      live = false;
    };
  }, [scope, checkTrials, priceId, initialTemplate]);
  useEffect(() => {
    if (!ready) return;
    const refresh = () => {
      void checkTrials(namespace);
    };
    window.addEventListener("focus", refresh);
    return () => window.removeEventListener("focus", refresh);
  }, [ready, namespace, checkTrials]);
  useEffect(() => {
    if (ready) saveDraft(draft, scope, namespace);
  }, [draft, ready, scope, namespace]);
  function update<K extends keyof Letter>(k: K, v: Letter[K]) {
    setDraft((d) => ({
      ...d,
      ...(k === "template" && d.letter.template !== v
        ? { idempotencyKey: undefined }
        : {}),
      letter: { ...d.letter, [k]: v },
    }));
    setError("");
  }
  async function next(preview = true, order?: CatalogueItem) {
    if (order && order.template !== draft.letter.template) {
      setError("Select the matching experience before checkout.");
      return;
    }
    if (step === 1) {
      track("opening_chosen", {});
      setStep(2);
      window.scrollTo({ top: 0 });
      return;
    }
    if (preview && previewLocked && !order) return;
    if (draft.letter.message.length > maxChars) {
      setError("Your message exceeds the current character limit.");
      return;
    }
    const parsed = letterSchema.safeParse(draft.letter);
    if (!parsed.success) {
      setError("Enter your name, their name, and a message to continue.");
      return;
    }
    const nextDraft = { ...draft, letter: parsed.data };
    saveDraft(nextDraft, scope, namespace);
    setSaving(true);
    setNotice("");
    try {
      const saved = await persistDraft(nextDraft, scope, namespace);
      setDraft(saved);
      if (order) {
        router.push(checkoutHref(order, scope));
        return;
      }
      if (!preview) {
        setNotice("Draft saved. You can continue writing.");
        return;
      }
      const allowance = await checkTrials(namespace);
      if (
        allowance &&
        (allowance.remaining > 0 ||
          allowance.credits ||
          allowance.access?.letters)
      ) {
        track("preview_started", {});
        router.push(draftHref("/create/preview", scope));
      } else
        setNotice(
          allowance?.remaining === 0
            ? "Draft saved. Explore paid plans to send more letters."
            : "Draft saved. Sending access is not yet verified.",
        );
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setSaving(false);
    }
  }
  const order =
    selected?.template === draft.letter.template &&
    (namespace !== "guest" || (selected.credits ?? 0) <= 1)
      ? selected
      : undefined;
  async function reset() {
    if (draft.id && !draft.published) {
      try {
        await request(
          "/api/letters/" + draft.id + "/delete",
          "POST",
          undefined,
          namespace,
        );
      } catch (e) {
        setError(errorMessage(e));
        return;
      }
    }
    clearDraft(scope, namespace);
    setDraft({ letter: { ...emptyLetter } });
    setStep(1);
    setError("");
  }
  if (!ready)
    return (
      <main className="container narrow state-box" aria-busy="true">
        {error ? (
          <>
            <p role="alert">{error}</p>
            <Link href="/account">Account</Link>
          </>
        ) : (
          <p>Opening your editor…</p>
        )}
      </main>
    );
  const l = draft.letter;
  return (
    <main className={"container editor " + guard}>
      {exhausted && namespace === "guest" && !order && <TrialInvitation />}
      <div className="flow-top">
        <Link href="/" className="back-link">
          <ArrowLeft size={17} /> Home
        </Link>
        <span className="draft-saved">
          <span /> Draft saved on this device
        </span>
      </div>
      <Stepper step={step} />
      {choice && (
        <p className="publish-summary">
          Opening selected: {choice.item?.name ?? choice.key}. Review it before
          publishing.
        </p>
      )}
      <div className="editor-grid">
        <section className="editor-panel">
          {step === 1 ? (
            <>
              <div className="editor-heading">
                <span className="eyebrow">MAKE IT PERSONAL</span>
                <h1>
                  Set the <em>mood.</em>
                </h1>
                <p>
                  Choose an occasion and an opening. Continue to write your
                  message.
                </p>
              </div>
              <label className="field-label">
                What’s the occasion?
                <select
                  value={l.occasion}
                  onChange={(e) =>
                    update("occasion", e.target.value as Letter["occasion"])
                  }
                >
                  {occasions.map((o) => (
                    <option key={o} value={o}>
                      {occasionNames[o]}
                    </option>
                  ))}
                </select>
              </label>
              <ExperienceSelect
                template={l.template}
                chooseTemplate={(t) => {
                  try {
                    select();
                    update("template", t);
                    track("template_selected", { template: t });
                  } catch {
                    setError(
                      "Allow browser storage to change your experience.",
                    );
                  }
                }}
                value={choice?.key}
                select={(item) => {
                  try {
                    select(item);
                    if (item && !order && l.template !== "wax-seal")
                      update("template", "wax-seal");
                  } catch {
                    setError("Allow browser storage to save your experience.");
                  }
                }}
              />{" "}
            </>
          ) : (
            <>
              <div className="editor-heading">
                <span className="eyebrow">FROM THE HEART</span>
                <h1>
                  Find your <em>words.</em>
                </h1>
                <p>It doesn’t need to be perfect. It just needs to be you.</p>
              </div>
              <form
                id="letter-form"
                className="form-stack"
                onSubmit={(e) => {
                  e.preventDefault();
                  next();
                }}
              >
                <div className="two-fields">
                  <label>
                    Your name <span>*</span>
                    <input
                      required
                      maxLength={60}
                      value={l.senderDisplayName}
                      onChange={(e) =>
                        update("senderDisplayName", e.target.value)
                      }
                      placeholder="e.g. Alex"
                      autoComplete="given-name"
                    />
                  </label>
                  <label>
                    Their name <span>*</span>
                    <input
                      required
                      maxLength={60}
                      value={l.recipientDisplayName}
                      onChange={(e) =>
                        update("recipientDisplayName", e.target.value)
                      }
                      placeholder="e.g. Jordan"
                    />
                  </label>
                </div>
                <label>
                  Your message <span>*</span>
                  <textarea
                    required
                    maxLength={maxChars}
                    rows={8}
                    value={l.message}
                    onChange={(e) => update("message", e.target.value)}
                    placeholder="Tell them what they mean to you…"
                  />
                  <span className="character-counter">
                    {l.message.length.toLocaleString()} /{" "}
                    {maxChars.toLocaleString()}
                  </span>
                </label>
                <label>
                  Sign-off <span>(optional)</span>
                  <input
                    value={l.signoff}
                    maxLength={120}
                    placeholder="With love, always"
                    onChange={(e) => update("signoff", e.target.value)}
                  />
                </label>
              </form>
            </>
          )}
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          <div className="editor-actions">
            {step === 2 ? (
              <button className="btn btn-secondary" onClick={() => setStep(1)}>
                <ArrowLeft size={16} /> Back
              </button>
            ) : (
              <button
                className="link-button muted"
                onClick={() => {
                  if (confirm("Clear this local draft?")) reset();
                }}
              >
                <Trash2 size={14} /> Clear draft
              </button>
            )}
            <button
              className="btn btn-primary"
              disabled={saving || (step === 2 && previewLocked && !order)}
              onClick={() => void next(true, order)}
            >
              {saving
                ? "Saving…"
                : step === 1
                  ? "Continue"
                  : order
                    ? "Review order"
                    : "Preview letter"}
              <ArrowRight size={19} />
            </button>
          </div>
          {step === 2 && !canSend && (
            <button
              className="btn btn-secondary"
              disabled={saving}
              onClick={() => void next(false)}
            >
              Save draft
            </button>
          )}
          {notice && (
            <p role="status" className="notice">
              {notice}
            </p>
          )}
          <TrialNotice
            trials={trials}
            error={trialError}
            checking={trialStatus === "checking"}
            onRetry={() => void checkTrials(namespace)}
            showRemaining={step === 2}
          />
          {order && (
            <p className="notice">
              Selected plan / {planName(order)} / {price(order)}
            </p>
          )}
          {exhausted && !order && (
            <TrialPlans
              compact
              paystack={sampleCheckout}
              namespace={namespace}
              catalogue={plans.filter(
                (i) => i.template === draft.letter.template,
              )}
              choose={(plan) => {
                if (step === 1) {
                  router.replace(
                    draftHref("/create", scope) +
                      (scope ? "&" : "?") +
                      "price=" +
                      plan.priceVersionId,
                  );
                  setStep(2);
                } else if (!saving) void next(true, plan);
              }}
              checkout={checkout}
            />
          )}
          {exhausted && !order && namespace === "guest" && (
            <AccountPrompt
              title="Unlock your member allowance."
              description="Register for one extra letter. Choose a plan when you want a private archive."
            />
          )}
          <p className="privacy-line">
            <LockKeyhole size={15} /> Your draft stays on this browser while
            writing and is saved privately when you preview or save the draft.
            Avoid shared devices.
          </p>
        </section>
        <aside className="editor-preview">
          <div className="preview-top">
            <span>
              <Eye size={16} /> LIVE PREVIEW
            </span>
            <span>Private draft</span>
          </div>
          <PreviewLock
            locked={blurPreview}
            loading={trialStatus === "checking"}
            unavailable={trialStatus === "unavailable"}
          >
            {step === 1 ? (
              <>
                {choice ? (
                  <RevealArt revealKey={choice.key} />
                ) : (
                  <TemplateArt
                    template={l.template}
                    lit={l.template === "christmas-tree" ? 3 : 0}
                  />
                )}
                <div className="preview-caption">
                  <Sparkles size={17} />
                  <span>
                    {choice?.item?.name ?? templateInfo[l.template].description}
                  </span>
                </div>
              </>
            ) : (
              <ReadingView
                letter={
                  blurPreview
                    ? {
                        ...sampleLetter,
                        revealKey: choice?.key,
                        template: l.template,
                        occasion: l.occasion,
                      }
                    : {
                        ...l,
                        revealKey: choice?.key,
                        recipientDisplayName:
                          l.recipientDisplayName ||
                          sampleLetter.recipientDisplayName,
                        senderDisplayName:
                          l.senderDisplayName || sampleLetter.senderDisplayName,
                        message:
                          l.message ||
                          "Your words will appear here, just as they'll see them.",
                      }
                }
              />
            )}
          </PreviewLock>
        </aside>
      </div>
    </main>
  );
}
