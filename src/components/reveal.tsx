"use client";
import { useRef, useState, useEffect, useSyncExternalStore } from "react";
import { ArrowRight, Heart, Flag, X, Share2, LockKeyhole } from "lucide-react";
import { ChristmasStory } from "./christmas";
import christmas from "./christmas.json";
import { Journey } from "./worlds";
import { worlds } from "./landscape";
import { PrivateResponse } from "./responses";
import { Flourish, cardMotion } from "./flourish";
import { WinterScene, useRevealMotion } from "./reveal-motion";
import { FrostPane, type FrostControl } from "./frost-pane";
import effects from "./opening-effects.module.css";
import { TemplateArt } from "./art";
import styles from "./unfold.module.css";
import { openingAction, RevealStage } from "./reveal-stages";
import type { PublicLetter } from "@/lib/contracts";
import { CardGif } from "./card-gif";
import { downloadLetter, coverStyle, coverImage } from "./keepsake-file";
import { BookCover, LetterBook } from "./letter-book";
import { reactionChoices, type Reaction } from "@/modules/recipient/public";
import { request, track, errorMessage, copyText } from "@/lib/client";
export function Reveal({
  letter,
  responses = false,
  preview = false,
  token,
}: {
  letter: PublicLetter;
  responses?: boolean;
  preview?: boolean;
  token?: string;
}) {
  const [stage, setStage] = useState(0);
  const [memento, keep] = useState("");
  const [cover, showCover] = useState(false);
  function present() {
    animate(false);
    showCover(true);
  }
  const [opened, setOpened] = useState(false);
  const [report, setReport] = useState(false);
  const [shared, setShared] = useState("");
  const ready = useSyncExternalStore(
    () => () => {},
    () => true,
    () => false,
  );
  const [reduce, setReduce] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const frost = useRef<FrostControl>(null);
  const [cleared, setCleared] = useState(0);
  const trigger = useRef<HTMLButtonElement>(null);
  const [opening, animate] = useState(false);
  const motion = useRevealMotion(
    opened ? "read" : cover ? "cover" : opening ? "opening" : "intro",
    reduce,
  );

  const effect =
    letter.revealKey === "wipe-to-discover"
      ? "frosted-window"
      : letter.revealKey === "break-the-seal"
        ? "wax-seal"
        : letter.revealKey
          ? undefined
          : letter.template;
  const winter =
    effect === "christmas-tree" || letter.revealKey === "snow-globe";
  const max =
    effect === "christmas-tree" || effect === "frosted-window" ? 3 : 1;
  useEffect(() => {
    const pref = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReduce(pref.matches);
    update();
    pref.addEventListener("change", update);
    if (!preview) track("recipient_opened", { template: letter.template });
    return () => pref.removeEventListener("change", update);
  }, [letter.template, preview]);
  useEffect(() => {
    if (opened) {
      heading.current?.focus({ preventScroll: true });
      heading.current?.nextElementSibling?.scrollIntoView({
        block: "start",
        behavior: "instant",
      });
    }
  }, [opened]);
  function open() {
    animate(false);
    setOpened(true);
    if (!preview) track("reveal_completed", { template: letter.template });
  }
  function advance() {
    if (opening) return;
    if (effect === "frosted-window") {
      frost.current?.clearStrip();
      return;
    }
    if (stage + 1 < max) {
      setStage(stage + 1);
      return;
    }
    setStage(max);
    animate(true);
  }
  function progress(n: number) {
    setCleared(n);
    setStage(Math.floor((n * 3) / 100));
    if (n === 100) animate(true);
  }
  const instruction = letter.revealKey
    ? openingAction(letter.revealKey)
    : letter.template === "wax-seal"
      ? "Break the seal"
      : letter.template === "frosted-window"
        ? "Clear the frost"
        : "Light the tree";
  const description = opening
    ? "Your letter is ready when you are."
    : effect === "frosted-window"
      ? "Wipe the glass with your finger or mouse, or use the button below."
      : effect === "christmas-tree"
        ? [
            "Light the first strand.",
            "One more strand to go.",
            "Now light the star.",
          ][stage]
        : effect === "wax-seal"
          ? "Press the seal to unfold the envelope."
          : "";
  function replay() {
    keep("");
    showCover(false);
    setOpened(false);
    setStage(0);
    setCleared(0);
    requestAnimationFrame(() => {
      if (document.activeElement === document.body) trigger.current?.focus();
    });
  }
  async function share() {
    if (
      !token ||
      !confirm(
        "Anyone with this link can read the full letter. Share the cover and private link?",
      )
    )
      return;
    const url = location.origin + location.pathname;
    try {
      const file = await coverImage(letter);
      const data = { files: [file], text: "Open this letter: " + url };
      if (navigator.canShare?.(data)) {
        await navigator.share(data);
        setShared("Check that the private link was included with the cover.");
      } else {
        const link = document.createElement("a");
        link.download = file.name;
        link.href = URL.createObjectURL(file);
        link.click();
        setTimeout(() => URL.revokeObjectURL(link.href), 30000);
        await copyText(url);
        setShared(
          "Cover saved and private link copied. Attach the image and paste the link.",
        );
      }
      track("share_action", { method: "cover", source: "recipient" });
    } catch (e) {
      setShared(
        e instanceof Error && e.name === "AbortError"
          ? "Sharing cancelled."
          : "Could not share automatically. Copy the private link instead.",
      );
    }
  }
  return (
    <div
      ref={motion}
      style={{ position: "relative" }}
      className={
        styles.opening + " reveal-experience " + (opened ? "revealed" : "")
      }
    >
      {cover && !opened && !reduce && <Flourish theme={cardMotion(letter)} />}
      {opened ? (
        <>
          <h2 ref={heading} tabIndex={-1} className="sr-only">
            Your letter is open
          </h2>
          <LetterBook letter={letter} />
          {preview ? (
            <button className="btn btn-secondary" onClick={replay}>
              Replay reveal
            </button>
          ) : (
            <div className="recipient-actions">
              {token && <ReactionPanel token={token} />}
              {token && responses && (
                <PrivateResponse token={token} key={token} />
              )}

              {token && (
                <div className="text-actions">
                  <button onClick={() => downloadLetter(letter, false)}>
                    Save as text
                  </button>
                  <button onClick={() => downloadLetter(letter, true)}>
                    Save interactive card
                  </button>
                </div>
              )}
              {token && <CardGif letter={letter} />}
              <div className="text-actions">
                <button onClick={replay}>Replay reveal</button>
                {token && (
                  <>
                    <button onClick={share}>
                      <Share2 size={16} /> Share letter
                    </button>
                    <button
                      onClick={async () => {
                        try {
                          await copyText(location.origin + location.pathname);
                          setShared(
                            "Private link copied. Anyone with this link can read the letter.",
                          );
                        } catch {
                          setShared("Copy the address from your browser.");
                        }
                      }}
                    >
                      Copy link
                    </button>
                  </>
                )}
                <button onClick={() => setReport(true)}>
                  <Flag size={16} /> Report letter
                </button>
              </div>
              <p role="status">{shared}</p>
              <a href="/create?source=recipient" className="recipient-next">
                Write your own letter <ArrowRight size={15} />
              </a>
              <a className="link-button" href="/help#contact" rel="noreferrer">
                Help &amp; feedback
              </a>
            </div>
          )}
        </>
      ) : cover ? (
        <BookCover
          memento={memento}
          letter={letter}
          reduce={reduce}
          open={open}
        />
      ) : christmas.some((t) => t.key === letter.revealKey) ? (
        <ChristmasStory
          id={letter.revealKey!}
          recipient={letter.recipientDisplayName}
          finish={(v) => {
            keep(v);
            present();
          }}
          skip={open}
        />
      ) : worlds.includes(letter.revealKey ?? "") ? (
        <Journey
          letter={letter}
          finish={(value) => {
            keep(value);
            present();
          }}
          skip={open}
        />
      ) : (
        <>
          <div className="reveal-intro">
            <span className="eyebrow">
              <Heart size={14} /> JUST FOR YOU
            </span>
            <h1>
              Something for{" "}
              <em>
                {letter.revealConfig?.recipientTitle
                  ? letter.revealConfig.recipientTitle + " "
                  : ""}
                {letter.recipientDisplayName}
              </em>
            </h1>
            <p>
              {letter.revealConfig?.greeting ||
                "A letter from " + letter.senderDisplayName}
            </p>
          </div>
          <button
            disabled={!ready}
            className={"reveal-art-button " + effects.scene}
            style={{ borderBottom: "3px solid " + coverStyle(letter).color }}
            onClick={(e) => {
              if (opening) present();
              else if (effect !== "frosted-window" || e.detail === 0) advance();
            }}
            onPointerMove={(e) => {
              if (!opening) return;
              const r = e.currentTarget.getBoundingClientRect();
              e.currentTarget.style.setProperty(
                "--glow",
                ((e.clientX - r.left) / r.width) * 100 + "%",
              );
            }}
            data-opening={opening}
            aria-label={
              opening ? "Open the illustrated cover" : "Artwork: " + instruction
            }
          >
            {effect === "frosted-window" ? (
              <FrostPane
                image={coverStyle(letter).image}
                control={frost}
                percent={cleared}
                onProgress={progress}
              />
            ) : letter.revealKey && !effect ? (
              <RevealStage
                revealKey={letter.revealKey}
                stage={stage}
                accent={letter.revealConfig?.accentColor}
              />
            ) : (
              <TemplateArt
                template={effect ?? letter.template}
                lit={stage}
                opened={opening}
              />
            )}
            {opening && (
              <span
                aria-hidden
                className={effects.arrival}
                style={{
                  backgroundColor: coverStyle(letter).color,
                  backgroundImage:
                    "linear-gradient(180deg, rgba(7,29,29,0.28) 0%, rgba(7,29,29,0.88) 100%), url(" +
                    coverStyle(letter).image +
                    ")",
                }}
              >
                <span>For {letter.recipientDisplayName}</span>
                <b>Tap to open &rarr;</b>
              </span>
            )}
            {winter && !reduce && (
              <WinterScene
                globe={letter.revealKey === "snow-globe"}
                stage={stage}
              />
            )}
          </button>
          <div className="reveal-bottom">
            <p role="status">{description}</p>
            {max > 1 && effect !== "frosted-window" && (
              <div
                role="group"
                className="reveal-progress"
                aria-label={stage + " of " + max + " steps"}
              >
                {Array.from({ length: max }, (_, i) => (
                  <span key={i} className={i < stage ? "done" : ""} />
                ))}
              </div>
            )}
            <button
              disabled={!ready}
              ref={trigger}
              className="btn btn-primary"
              onClick={opening ? present : advance}
            >
              {opening ? "Continue to cover" : instruction}{" "}
              <ArrowRight size={18} />
            </button>
            <button
              disabled={!ready}
              className="link-button"
              onClick={() => {
                open();
              }}
            >
              Read now — skip the reveal
            </button>
          </div>
        </>
      )}
      {!preview && (
        <p className="privacy-line">
          <LockKeyhole size={14} /> Private by link. Sender names are not
          verified.
        </p>
      )}
      {report && token && (
        <Report token={token} close={() => setReport(false)} />
      )}
    </div>
  );
}
function ReactionPanel({ token }: { token: string }) {
  const [selected, setSelected] = useState<Reaction | null>(null),
    [busy, setBusy] = useState(false),
    [notice, setNotice] = useState(""),
    [failed, setFailed] = useState(false);
  async function react(reaction: Reaction) {
    setBusy(true);
    setFailed(false);
    setNotice("");
    try {
      await request("/api/reactions", "POST", { token, reaction });
      track("appreciated", {});
      setSelected(reaction);
      setNotice("Your acknowledgement was saved.");
    } catch (e) {
      setFailed(true);
      setNotice(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="reaction-panel">
      <h3>How did this make you feel?</h3>
      <p className="muted">A little acknowledgement, no account needed.</p>
      <div className="reaction-options">
        {(Object.keys(reactionChoices) as Reaction[]).map((r) => (
          <button
            type="button"
            key={r}
            disabled={busy}
            aria-pressed={selected === r}
            onClick={() => void react(r)}
          >
            {reactionChoices[r]}
          </button>
        ))}
      </div>
      {notice && <p role={failed ? "alert" : "status"}>{notice}</p>}
    </section>
  );
}
function Report({ token, close }: { token: string; close: () => void }) {
  const [reason, setReason] = useState("harassment"),
    [details, setDetails] = useState(""),
    [error, setError] = useState(""),
    [sent, setSent] = useState(false),
    [busy, setBusy] = useState(false);
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await request("/api/reports", "POST", { token, reason, details });
      setSent(true);
      track("letter_reported", { reason });
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <dialog ref={ref} className="dialog" onCancel={close}>
      <div className="dialog-head">
        <h2>Report letter</h2>
        <button className="icon-btn" aria-label="Close" onClick={close}>
          <X />
        </button>
      </div>
      {sent ? (
        <>
          <p role="status">Your report has been submitted for review.</p>
          <button className="btn btn-primary" onClick={close}>
            Done
          </button>
        </>
      ) : (
        <form onSubmit={submit} className="form-stack">
          <label>
            Reason
            <select value={reason} onChange={(e) => setReason(e.target.value)}>
              {["harassment", "spam", "impersonation", "unsafe", "other"].map(
                (r) => (
                  <option key={r}>{r}</option>
                ),
              )}
            </select>
          </label>
          <label>
            Additional detail (optional)
            <textarea
              rows={3}
              maxLength={500}
              value={details}
              onChange={(e) => setDetails(e.target.value)}
            />
          </label>
          {error && (
            <p role="alert" className="error">
              {error}
            </p>
          )}
          <button disabled={busy} className="btn btn-primary">
            {busy ? "Submitting…" : "Submit report"}
          </button>
        </form>
      )}
    </dialog>
  );
}
