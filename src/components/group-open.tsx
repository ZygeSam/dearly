"use client";
import {
  UsersRound,
  Send,
  Feather,
  ArrowUpRight,
  MailOpen,
  Heart,
  X,
  CheckCircle2,
} from "lucide-react";
import { GroupReveal } from "./group-reveal";
import { Preloader } from "./preloader";
import { Flourish } from "./flourish";
import s from "./group-open.module.css";
import { gsap } from "gsap";
import { ChevronDown, ArrowRight } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { errorMessage, request } from "@/lib/client";

type InviteInfo = {
  id: string;
  title: string;
  recipientName: string;
  occasion: string;
  spotsRemaining: number;
};

type PublicGroup = {
  title: string;
  recipientName: string;
  occasion: string;
  template: string;
  publishedAt: string;
  contributions: Array<{
    displayName: string;
    message: string;
    createdAt: string;
  }>;
};

export function GroupOpenClient({
  token,
  invite,
}: {
  token: string;
  invite: boolean;
}) {
  const [inviteInfo, setInviteInfo] = useState<InviteInfo | null>(null);
  const [group, setGroup] = useState<PublicGroup | null>(null);
  const [displayName, setDisplayName] = useState("");
  const [message, setMessage] = useState("");
  const [opened, read] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState("");
  const [dismissed, dismiss] = useState(false);
  const [attempt, retry] = useState(0);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    const url =
      `/api/public/groups/${encodeURIComponent(token)}` +
      (invite ? "?mode=invite" : "");
    request<{ invite?: InviteInfo; group?: PublicGroup }>(url, "GET")
      .then((res) => {
        if (!active) return;
        if (res.invite) setInviteInfo(res.invite);
        if (res.group) setGroup(res.group);
      })
      .catch((e) => {
        if (active) setError(errorMessage(e));
      });
    return () => {
      active = false;
    };
  }, [token, invite, attempt]);

  const info = invite ? inviteInfo : group;
  if (!info) {
    return error ? (
      <main className={s.page}>
        <section className={s.card}>
          <h1>We couldn’t open this letter</h1>
          <p role="alert">{error}</p>
          <button
            className={s.send}
            onClick={() => {
              setError("");
              retry((n) => n + 1);
            }}
          >
            Try again
          </button>
        </section>
      </main>
    ) : (
      <Preloader label="Opening your group letter" />
    );
  }
  if (!invite && group && group.contributions.length && !opened)
    return (
      <GroupReveal
        group={group}
        onRead={() => {
          read(true);
          requestAnimationFrame(() =>
            document
              .getElementById("group-heading")
              ?.focus({ preventScroll: true }),
          );
        }}
      />
    );
  const draft = !!(message.trim() || displayName.trim()) && !submitted;
  const full = inviteInfo && inviteInfo.spotsRemaining <= 0;
  const create = (
    <a
      className={s.create}
      href="/create?new=1&amp;source=group"
      target={draft ? "_blank" : undefined}
      rel="noreferrer"
    >
      <Feather size={17} />
      Write your own letter
      <ArrowUpRight size={16} />
    </a>
  );
  return (
    <main className={s.page}>
      <section className={s.card}>
        <header className={s.banner}>
          <div className={s.decoration} aria-hidden>
            <MailOpen size={48} strokeWidth={1.15} />
            <Heart size={19} fill="currentColor" />
            <Flourish
              theme={
                submitted
                  ? "confetti"
                  : info.occasion === "christmas"
                    ? "snow"
                    : "stars"
              }
            />
          </div>
          <div className={s.eyebrow}>
            <UsersRound size={16} />
            Group letter
          </div>
          <h1 id="group-heading" tabIndex={-1}>
            {info.title}
          </h1>
          <p>
            For <strong>{info.recipientName}</strong>
          </p>
        </header>
        {inviteInfo ? (
          <div className={s.content}>
            {submitted ? (
              <div className={s.success} role="status">
                <Flourish theme="flowers" />
                <CheckCircle2 size={36} />
                <h2>Your note is in.</h2>
                <p>
                  Thank you, {displayName.trim()}. The organiser will review
                  your note before sharing the group letter with{" "}
                  {info.recipientName}.
                </p>
                {inviteInfo.spotsRemaining > 1 && (
                  <button
                    type="button"
                    className={s.send}
                    onClick={() => {
                      setMessage("");
                      setDisplayName("");
                      setError("");
                      setSubmitted(false);
                      setInviteInfo(null);
                      retry((n) => n + 1);
                    }}
                  >
                    Add another note for {info.recipientName}
                  </button>
                )}
                {create}
              </div>
            ) : full ? (
              <div className={s.success}>
                <h2>This letter is full</h2>
                <p>There are no more spaces for notes.</p>
              </div>
            ) : (
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (busy || !message.trim() || !displayName.trim()) return;
                  setBusy(true);
                  setError("");
                  try {
                    await request(
                      "/api/public/groups/" + encodeURIComponent(token),
                      "POST",
                      {
                        displayName: displayName.trim(),
                        message: message.trim(),
                      },
                    );
                    setSubmitted(true);
                  } catch (err) {
                    setError(errorMessage(err));
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                <div className={s.top}>
                  <h2>Add your note</h2>
                  <small>
                    {inviteInfo.spotsRemaining}{" "}
                    {inviteInfo.spotsRemaining === 1 ? "spot" : "spots"} left
                  </small>
                </div>
                <p>
                  What’s one moment with {info.recipientName} you still smile
                  about?
                </p>
                <label>
                  Your name
                  <input
                    autoComplete="name"
                    required
                    maxLength={80}
                    disabled={busy}
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="How should we sign your note?"
                  />
                </label>
                <label>
                  Your message
                  <textarea
                    required
                    rows={5}
                    maxLength={3000}
                    disabled={busy}
                    value={message}
                    onChange={(e) => setMessage(e.target.value)}
                    placeholder="I still remember when…"
                  />
                </label>
                <div className={s.meta}>
                  <small>The organiser reviews notes before sharing.</small>
                  <small>
                    {message.length.toLocaleString("en-US")} / 3,000
                  </small>
                </div>
                {error && <p role="alert">{error}</p>}
                <button
                  className={s.send}
                  type="submit"
                  disabled={busy || !displayName.trim() || !message.trim()}
                >
                  {busy ? "Sending your note…" : "Submit contribution"}
                  <Send size={17} />
                </button>
              </form>
            )}
          </div>
        ) : (
          group && (
            <>
              <Notes group={group} />
              {group.contributions.length > 0 && (
                <button
                  className={s.replay}
                  onClick={() => {
                    read(false);
                    window.scrollTo(0, 0);
                  }}
                >
                  Replay reveal
                </button>
              )}
            </>
          )
        )}
      </section>
      {inviteInfo && !full && !submitted && !dismissed && (
        <aside className={s.ad} aria-label="Dearly advertisement">
          <button
            type="button"
            onClick={() => dismiss(true)}
            aria-label="Dismiss advertisement"
          >
            <X size={17} />
          </button>
          <div className={s.art} aria-hidden />
          <div>
            <small>Advertisement · Dearly</small>
            <h2>One letter, just from you.</h2>
            <p>Choose a cover and give someone their own surprise.</p>
            {create}
          </div>
        </aside>
      )}
    </main>
  );
}

function Notes({ group }: { group: PublicGroup }) {
  const [current, choose] = useState(0);
  const [all, expand] = useState(false);
  const list = useRef<HTMLDivElement>(null);
  const notes = group.contributions;
  useEffect(() => {
    const el = list.current;
    if (!el || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const animation = gsap.fromTo(
      el.querySelectorAll("[data-note]"),
      { opacity: 0.25, y: 9 },
      {
        opacity: 1,
        y: 0,
        duration: 0.56,
        ease: "power2.out",
        stagger: all ? { amount: 0.48 } : 0,
        clearProps: "opacity,transform",
      },
    );
    return () => {
      animation.kill();
    };
  }, [current, all]);
  function open(i: number) {
    expand(false);
    choose(i);
    requestAnimationFrame(() => {
      const button =
        list.current?.querySelectorAll<HTMLButtonElement>("article button")[i];
      button?.focus({ preventScroll: true });
      button?.scrollIntoView({ block: "nearest" });
    });
  }
  return (
    <div className={s.content} ref={list}>
      <div className={s.readerTop}>
        <h2>
          {notes.length} {notes.length === 1 ? "note" : "notes"} for you,{" "}
          {group.recipientName}
        </h2>
        {notes.length > 1 && (
          <button onClick={() => expand(!all)}>
            {all ? "One at a time" : "Read all"}
          </button>
        )}
      </div>
      {notes.map((note, i) => {
        const shown = all || i === current;
        return (
          <article className={s.note} key={i}>
            <button
              aria-expanded={shown}
              aria-controls={"note-" + i}
              onClick={() => open(current === i && !all ? -1 : i)}
            >
              <span>{Array.from(note.displayName)[0]}</span>
              {note.displayName}
              <ChevronDown size={18} />
            </button>
            <div id={"note-" + i} hidden={!shown}>
              {shown && (
                <div data-note>
                  <p>{note.message}</p>
                  {!all && i < notes.length - 1 && (
                    <button onClick={() => open(i + 1)}>
                      Next note <ArrowRight size={16} />
                    </button>
                  )}
                  {i === notes.length - 1 && (
                    <div className={s.ending}>
                      <Flourish theme="hearts" />
                      With appreciation, from{" "}
                      {notes.length === 1 ? note.displayName : "all of us"}
                    </div>
                  )}
                </div>
              )}
            </div>
          </article>
        );
      })}
    </div>
  );
}
