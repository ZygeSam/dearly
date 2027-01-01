"use client";
import {
  CollaborationAllowance,
  type Allowance,
} from "./collaboration-allowance";
import ui from "./member-space.module.css";
import { Check, Copy, Users } from "lucide-react";
import { useEffect, useState } from "react";
import Link from "next/link";
import { errorMessage, request } from "@/lib/client";
import type {
  GroupContribution,
  GroupExperienceSummary,
} from "@/modules/group-enterprise/public";

export function GroupsPanel({ enabled }: { enabled: boolean }) {
  const [items, setItems] = useState<GroupExperienceSummary[]>([]);
  const [selected, setSelected] = useState<{
    link?: string | null;
    group: GroupExperienceSummary;
    contributions: GroupContribution[];
  } | null>(null);
  const [template, setTemplate] = useState("wax-seal");
  const [title, setTitle] = useState("");
  const [recipientName, setRecipientName] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [allowance, setAllowance] = useState<Allowance>();
  const [tick, setTick] = useState(0);

  useEffect(() => {
    if (!enabled) return;
    let active = true;
    request<{ allowance?: Allowance; items: GroupExperienceSummary[] }>(
      "/api/groups",
      "GET",
    )
      .then((res) => {
        if (active) {
          setAllowance(res.allowance);
          setItems(res.items);
          setError("");
        }
      })
      .catch((e) => {
        if (active) setError(errorMessage(e));
      });
    return () => {
      active = false;
    };
  }, [enabled, tick]);

  useEffect(() => {
    if (notice !== "Link copied.") return;
    const timer = setTimeout(() => setNotice(""), 2200);
    return () => clearTimeout(timer);
  }, [notice]);
  if (!enabled) {
    return (
      <main className="mx-auto max-w-2xl px-6 py-16">
        <h1 className="text-2xl font-semibold">Group appreciation</h1>
        <p className="mt-3 text-sm opacity-80">
          Group experiences are currently disabled in this environment.
        </p>
        <Link href="/dashboard" className="mt-6 inline-block underline">
          Back to My letters
        </Link>
      </main>
    );
  }

  async function copy(url: string) {
    try {
      setError("");
      await navigator.clipboard.writeText(url);
      setNotice("Link copied.");
    } catch {
      setError("Select the link and copy it manually.");
    }
  }
  async function loadDetail(id: string, scroll = true) {
    setError("");
    try {
      const res = await request<{
        group: GroupExperienceSummary;
        contributions: GroupContribution[];
      }>(`/api/groups?id=${encodeURIComponent(id)}`, "GET");
      setSelected(res);
      if (scroll)
        requestAnimationFrame(() =>
          document
            .getElementById("group-tools")
            ?.scrollIntoView({ block: "start" }),
        );
    } catch (e) {
      setError(errorMessage(e));
    }
  }

  async function run(fn: () => Promise<void>) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await fn();
      setTick((t) => t + 1);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  const g = selected?.group;
  const published = g?.status === "published";
  const revoked = g?.status === "revoked";
  const approved =
    selected?.contributions.filter((c) => c.visibility === "approved").length ??
    0;
  function change(action: string, warning?: string) {
    if (!g || (warning && !window.confirm(warning))) return;
    run(async () => {
      await request("/api/groups", "POST", { action, groupId: g.id });
      setSelected(null);
      await loadDetail(g.id);
      setNotice(
        action === "publish"
          ? "Published. Share the reading link with " + g.recipientName + "."
          : action === "unpublish"
            ? "Unpublished. A new invitation is ready."
            : action === "revoke"
              ? "All links revoked."
              : "Link replaced.",
      );
    });
  }
  return (
    <main className={ui.desk} data-space="groups">
      <header>
        <Users aria-hidden />
        <Link href="/dashboard">My letters</Link>
        <h1>Group letters</h1>
        <p>
          Bring everyone&rsquo;s words together in one letter. Invite writers,
          choose the notes and share it when you&rsquo;re ready.
        </p>
        <CollaborationAllowance value={allowance} kind="group" />
      </header>
      <section>
        <h2>Start a group letter</h2>
        <form
          className={ui.composer}
          onSubmit={(e) => {
            e.preventDefault();
            run(async () => {
              const res = await request<{ id: string }>("/api/groups", "POST", {
                action: "create",
                template,
                title,
                recipientName,
              });
              setTitle("");
              setRecipientName("");
              await loadDetail(res.id);
            });
          }}
        >
          <label>
            Letter title
            <input
              required
              maxLength={120}
              placeholder="Thank you, Coach"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
          </label>
          <label>
            Who is it for?
            <input
              required
              maxLength={80}
              placeholder="Recipient's name"
              value={recipientName}
              onChange={(e) => setRecipientName(e.target.value)}
            />
          </label>
          <label>
            Opening theme
            <select
              value={template}
              onChange={(e) => setTemplate(e.target.value)}
            >
              <option value="wax-seal">Wax seal</option>
              <option value="frosted-window">Frosted window</option>
              <option value="christmas-tree">Christmas tree</option>
            </select>
          </label>
          <button
            disabled={busy || title.trim().length < 2 || !recipientName.trim()}
          >
            Create letter
          </button>
        </form>
      </section>
      <section>
        <h2>Your group letters</h2>
        {!items.length && !error && <p>Your letters will appear here.</p>}
        {items.map((item) => (
          <div
            key={item.id}
            className={ui.groupRow}
            data-active={item.id === g?.id}
          >
            <div>
              <strong>{item.title}</strong>{" "}
              <span>for {item.recipientName}</span>
              <div className={ui.detailLine}>
                <b data-status={item.status}>{item.status}</b> {item.approved}{" "}
                approved {"\u00b7"} {item.pending} pending
              </div>
            </div>
            <button
              disabled={busy}
              onClick={() => run(() => loadDetail(item.id))}
            >
              {item.id === g?.id ? "Refresh" : "Manage"}
            </button>
          </div>
        ))}
      </section>
      {error && <p role="alert">{error}</p>}
      {selected && g && (
        <section id="group-tools" aria-label="Manage letter">
          <div className={ui.detailLine}>
            For {g.recipientName} {"\u00b7"} {g.status}
          </div>
          <h2>{g.title}</h2>
          {notice && <div role="status">{notice}</div>}
          {revoked ? (
            <p>
              Revoked permanently. Invitations and reading links are closed.
            </p>
          ) : (
            <>
              <div className={ui.linkBox}>
                <strong>
                  {published
                    ? "Recipient reading link"
                    : "Contributor invitation"}
                </strong>
                {selected.link ? (
                  <>
                    <div className={ui.controls}>
                      <input
                        aria-label="Group link"
                        readOnly
                        onFocus={(e) => e.target.select()}
                        value={selected.link}
                      />
                      <button
                        disabled={busy}
                        className={ui.copy}
                        data-copied={notice === "Link copied."}
                        onClick={() => copy(selected.link!)}
                      >
                        <span aria-hidden>
                          <Copy size={16} />
                          <Check size={16} />
                        </span>
                        {published ? "Copy reading link" : "Copy invite link"}
                      </button>
                    </div>
                    <small>
                      {published
                        ? "Only approved notes are visible."
                        : "Accepting notes until " +
                          new Date(g.inviteExpiresAt).toLocaleDateString() +
                          "."}
                    </small>
                  </>
                ) : (
                  <>
                    <p>
                      This link is older or expired. Replacing it will disable
                      the previous link.
                    </p>
                    <button
                      disabled={busy}
                      onClick={() =>
                        change(
                          published ? "replace_public" : "replace_invite",
                          "Replace the old link? Anyone using it will need the new one.",
                        )
                      }
                    >
                      Replace {published ? "reading" : "invite"} link
                    </button>
                  </>
                )}
              </div>
              <div className={ui.controls}>
                {published ? (
                  <button
                    disabled={busy}
                    onClick={() =>
                      change(
                        "unpublish",
                        "Disable the reading link and reopen contributions for 14 days? Your notes will be kept.",
                      )
                    }
                  >
                    Unpublish
                  </button>
                ) : (
                  <button
                    disabled={busy || !approved}
                    onClick={() =>
                      change(
                        "publish",
                        "Close invitations and publish the approved notes?",
                      )
                    }
                  >
                    Publish letter
                  </button>
                )}
                <button
                  className={ui.danger}
                  disabled={busy}
                  onClick={() =>
                    change(
                      "revoke",
                      "Permanently revoke this group? Both links will stop working and this cannot be undone.",
                    )
                  }
                >
                  Revoke
                </button>
                {!published && !approved && (
                  <small>Approve a note to publish.</small>
                )}
              </div>
            </>
          )}
          <h3>
            Messages {"\u00b7"} {selected.contributions.length}
          </h3>
          {!selected.contributions.length && <p>No notes yet.</p>}
          {selected.contributions.map((c) => (
            <article className={ui.review} key={c.id}>
              <strong>{c.displayName}</strong> {"\u00b7"} {c.visibility}
              <p>{c.message}</p>
              {!revoked && (
                <div className={ui.controls}>
                  {(["approved", "hidden", "removed"] as const).map(
                    (visibility, i) => (
                      <button
                        key={visibility}
                        disabled={busy || c.visibility === visibility}
                        onClick={() => {
                          if (
                            visibility === "removed" &&
                            !confirm("Permanently remove this note?")
                          )
                            return;
                          run(async () => {
                            await request("/api/groups", "POST", {
                              action: "moderate",
                              contributionId: c.id,
                              visibility,
                            });
                            await loadDetail(g.id, false);
                          });
                        }}
                      >
                        {["Approve", "Hide", "Remove"][i]}
                      </button>
                    ),
                  )}
                </div>
              )}
            </article>
          ))}
        </section>
      )}
    </main>
  );
}
