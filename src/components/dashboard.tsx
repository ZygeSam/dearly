"use client";
import { Cashback } from "./ambassador";
import { DeskMenu, useDesk } from "./desk-menu";
import { expiryCalendar } from "./expiry-calendar";
import { useCallback, useEffect, useRef, useState } from "react";
import { MailImageSetting } from "./mail-image-setting";
import { MemberOrders } from "./member-orders";
import {
  deviceSettings,
  DeskPreferences,
  type DeskSettings,
} from "./desk-preferences";
import styles from "./desk.module.css";
import Link from "next/link";
import { useTrialAllowance } from "./use-trial-allowance";
import type { CatalogueResponse } from "./plan-menu";
import { ResponseInbox } from "./responses";
import { Extension, Wallet } from "./wallet";
import { TrialPlans } from "./trial-plans";
import { TrialNotice } from "./trial-notice";
import { AccountPrompt } from "./account-prompt";
import { ArrowRight, Mail, FilePenLine } from "lucide-react";
import {
  type LetterPage,
  type LetterSummary,
  templateInfo,
} from "@/lib/contracts";
import {
  request,
  errorMessage,
  clearClaimedGuestDrafts,
  getAccountStatus,
  type AccountStatus,
} from "@/lib/client";
export default function Dashboard({
  referrals = false,
  mailImages = false,
  welcome = false,
  responses = false,
}: {
  referrals?: boolean;
  mailImages?: boolean;
  welcome?: boolean;
  responses?: boolean;
}) {
  const lastNamespace = useRef<string | null>(null);
  const { panel: requested, title: requestedTitle } = useDesk();
  const panel = requested === "responses" && !responses ? "letters" : requested;
  const generation = useRef(0);
  const [account, setAccount] = useState<AccountStatus | null>(null);
  const [items, setItems] = useState<LetterSummary[]>([]),
    [cursor, setCursor] = useState<string | null>(null),
    [loading, setLoading] = useState(true),
    [error, setError] = useState("");
  const [confirmMove, setConfirmMove] = useState<string | null>(null);
  const [moving, setMoving] = useState(false);
  const [moveError, setMoveError] = useState("");
  const [movedTo, setMovedTo] = useState<string | null>(null);
  const [preferences, configure] = useState<DeskSettings>();
  const settings =
    preferences?.namespace === account?.namespace ? preferences : undefined;
  const [query, search] = useState("");
  const [filter, filterBy] = useState("all");
  const [sort, sortBy] = useState("new");
  const [now, setNow] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 60000);
    return () => clearInterval(id);
  }, []);
  const soon = (l: LetterSummary) =>
    l.status === "published" &&
    l.expires_at &&
    Date.parse(l.expires_at) > now &&
    Date.parse(l.expires_at) <= now + 7 * 86400000;
  const buckets = [
    ["all", "All"],
    ["draft", "Drafts"],
    ["published", "Active"],
    ["soon", "Ending soon"],
    ["expired", "Expired"],
    ["closed", "Closed"],
  ];
  const matches = (l: LetterSummary, k: string) =>
    k === "all" ||
    (k === "soon"
      ? !!soon(l)
      : k === "closed"
        ? ["disabled", "revoked", "deleted"].includes(l.status)
        : k === l.status);
  const visible = items
    .filter(
      (l) =>
        matches(l, filter) &&
        [l.recipient_name, templateInfo[l.template_key].official]
          .join(" ")
          .toLowerCase()
          .includes((settings?.privateMode ? "" : query).trim().toLowerCase()),
    )
    .sort((a, b) =>
      sort === "name"
        ? a.recipient_name.localeCompare(b.recipient_name)
        : sort === "expiry"
          ? (a.expires_at ?? "z").localeCompare(b.expires_at ?? "z")
          : b.created_at.localeCompare(a.created_at),
    );
  const [enrolledAs, enroll] = useState<string>();
  const allowance = useTrialAllowance();
  const [catalogue, setCatalogue] = useState<CatalogueResponse>();
  useEffect(() => {
    if (!account?.namespace) return;
    let live = true;
    void request<CatalogueResponse>("/api/catalogue")
      .then((c) => {
        if (live) setCatalogue(c);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [account?.namespace]);
  const checkTrials = allowance.checkTrials;
  const load = useCallback(
    async (next?: string) => {
      const current = ++generation.current;
      setLoading(true);
      setError("");
      if (!next) {
        setAccount(null);
        setItems([]);
        setCursor(null);
      }
      let verifiedIdentity = false;
      try {
        const identity = await getAccountStatus();
        if (current !== generation.current) return;
        if (identity.namespace) configure(deviceSettings(identity.namespace));
        setAccount(identity);
        if (next && lastNamespace.current !== identity.namespace) {
          next = undefined;
          setItems([]);
          setCursor(null);
        }
        if (lastNamespace.current !== identity.namespace) {
          search("");
          filterBy("all");
          sortBy("new");
          setCatalogue(undefined);
        }
        lastNamespace.current = identity.namespace;
        if (!identity.signedIn || !identity.namespace) {
          setItems([]);
          setCursor(null);
          return;
        }
        verifiedIdentity = true;
        if (!next) {
          void checkTrials(identity.namespace);
          if (referrals)
            void request<{ enrolled: boolean }>(
              "/api/referrals",
              "GET",
              undefined,
              identity.namespace,
            )
              .then((v) => {
                if (current === generation.current)
                  enroll(v.enrolled ? identity.namespace! : undefined);
              })
              .catch(() => enroll(undefined));
        }
        const page = await request<LetterPage>(
          "/api/letters" + (next ? "?cursor=" + encodeURIComponent(next) : ""),
          "GET",
          undefined,
          identity.namespace,
        );
        if (current !== generation.current) return;
        setItems((old) => (next ? [...old, ...page.items] : page.items));
        setNow(Date.now());
        setCursor(page.nextCursor);
      } catch (e) {
        if (current !== generation.current) return;
        if (!next || !verifiedIdentity) {
          setItems([]);
          setCursor(null);
        }
        if (!verifiedIdentity) setAccount(null);
        setError(
          verifiedIdentity
            ? "Your account is signed in, but we couldn’t load your letters. Try again shortly."
            : errorMessage(e),
        );
      } finally {
        if (current === generation.current) setLoading(false);
      }
    },
    [checkTrials, referrals],
  );
  useEffect(() => {
    void load();
    const refresh = () => {
      if (location.hash === "#settings" && lastNamespace.current) {
        void getAccountStatus()
          .then((a) => {
            if (!a.signedIn || a.namespace !== lastNamespace.current)
              void load();
          })
          .catch(() => void load());
        return;
      }
      void load();
    };
    window.addEventListener("focus", refresh);
    return () => {
      window.removeEventListener("focus", refresh);
    };
  }, [load]);
  if (
    account?.signedIn &&
    allowance.trials?.access &&
    !allowance.trials.access.plan &&
    enrolledAs !== account.namespace &&
    !items.length &&
    !loading &&
    !error &&
    !account.claimAvailable &&
    !account.claimUnavailable
  ) {
    const a = allowance.trials.access;
    return (
      <main className="container narrow legal">
        {referrals && welcome && <Cashback />}
        <span className="eyebrow">MY ACCOUNT</span>
        <h1>
          {a.purchased ? "Your credits" : "Your next letter starts here."}
        </h1>
        <p>
          {allowance.trials.remaining ? "Your registered trial is ready. " : ""}
          Choose a plan for monthly letters, premium experiences and private
          link replacement.
        </p>
        <a className="btn btn-primary" href="/pricing">
          Explore plans and buy credits
        </a>
        {!!allowance.trials.remaining && (
          <a href="/create?new=1" className="btn btn-secondary">
            Write my trial letter
          </a>
        )}
        {a.purchased && catalogue && account.namespace && (
          <Wallet namespace={account.namespace} catalogue={catalogue} />
        )}
      </main>
    );
  }
  if (
    account?.signedIn &&
    !allowance.trials &&
    !allowance.error &&
    !items.length &&
    !error &&
    !account.claimAvailable
  )
    return (
      <main className="container narrow legal">
        {allowance.error ? (
          <a href="/pricing">View plans and credits</a>
        ) : (
          "Checking your plan..."
        )}
      </main>
    );
  if (account?.signedIn && loading && !items.length)
    return (
      <main className="container narrow legal" role="status">
        Loading your letters...
      </main>
    );
  if (!account?.signedIn) {
    return (
      <main className="container narrow legal">
        <h1>My letters.</h1>
        {loading ? (
          <p role="status">Checking your account…</p>
        ) : (
          <>
            {error && (
              <p className="error" role="alert">
                {error}{" "}
                <button className="link-button" onClick={() => void load()}>
                  Retry
                </button>
              </p>
            )}
            {account?.sessionExpired && (
              <p className="notice" role="alert">
                Your account session expired. Sign in again to access your
                letters.
              </p>
            )}
            <AccountPrompt
              title="Your letters are private."
              description="Create an account or sign in to view your saved letters and manage their links. If you wrote letters as a guest, you can move them into your account after verifying your email."
            />
            <p>
              <Link href="/create" className="link-button">
                Write a letter as a guest
              </Link>
            </p>
          </>
        )}
      </main>
    );
  }
  async function moveLetters() {
    if (!confirmMove || account?.namespace !== confirmMove || moving) return;
    setMoving(true);
    setMoveError("");
    try {
      await request("/api/account/claim", "POST", undefined, confirmMove);
      clearClaimedGuestDrafts();
      setMovedTo(confirmMove);
      setConfirmMove(null);
      await load();
    } catch (e) {
      setMoveError(errorMessage(e));
    } finally {
      setMoving(false);
    }
  }
  const date = (value: string | null) =>
    value
      ? new Date(value).toLocaleDateString(settings?.locale || undefined, {
          dateStyle: "medium",
          timeZone: settings?.zone || undefined,
        })
      : "No automatic expiry";
  return (
    <main className={"container " + styles.desk}>
      {referrals && welcome && <Cashback />}
      <DeskMenu
        panel={panel}
        responses={responses}
        ambassador={Boolean(
          referrals && account.namespace && enrolledAs === account.namespace,
        )}
      />
      <div className={styles.workspace}>
        <header className={styles.heading}>
          <div>
            <h1>{panel === "letters" ? "My letters" : requestedTitle}</h1>
            {panel === "letters" && settings?.name && !settings.privateMode && (
              <small>Welcome, {settings.name}.</small>
            )}
          </div>
          {panel !== "letters" && <a href="#letters">Back to letters</a>}
        </header>
        <div hidden={panel !== "settings"} className={styles.preferences}>
          {referrals && account.namespace && (
            <section>
              <h2>Monetization</h2>
              <p>Earn from eligible new members who subscribe.</p>
              <a href="/referrals" className="btn btn-primary">
                {enrolledAs === account.namespace
                  ? "Manage monetization"
                  : "Turn on monetization"}
              </a>
            </section>
          )}
          {account.namespace && (
            <DeskPreferences
              key={"pref:" + account.namespace}
              namespace={account.namespace}
              update={configure}
            />
          )}
          {mailImages && account.namespace && (
            <MailImageSetting
              key={"images:" + account.namespace}
              namespace={account.namespace}
            />
          )}
          <div className={styles.links}>
            <Link href="/account">Account settings</Link>
            <Link href="/help#privacy">Data &amp; privacy</Link>
          </div>
        </div>
        {panel === "orders" && (
          <>
            {" "}
            {account.namespace && (
              <MemberOrders
                key={"orders:" + account.namespace}
                namespace={account.namespace}
                free={
                  !!allowance.trials &&
                  allowance.status !== "checking" &&
                  (allowance.trials.credits ?? 0) === 0
                }
              />
            )}
          </>
        )}
        {panel === "responses" && (
          <>
            {" "}
            {responses && account.namespace && (
              <ResponseInbox
                key={"responses:" + account.namespace}
                namespace={account.namespace}
              />
            )}
          </>
        )}
        {panel === "wallet" && (
          <>
            {" "}
            {allowance.trials && allowance.status === "available" && (
              <div className="member-allowance">
                {allowance.trials.access?.plan && (
                  <p>
                    {allowance.trials.access.plan} /{" "}
                    {allowance.trials.access.letters} letters and{" "}
                    {allowance.trials.access.extras} add-ons remaining this
                    month
                  </p>
                )}
                <div>
                  <strong>
                    {allowance.trials.remaining} of {allowance.trials.limit}{" "}
                    member {allowance.trials.limit === 1 ? "letter" : "letters"}{" "}
                    remaining
                  </strong>
                  <p>Your guest allowance is separate.</p>
                  {!catalogue?.walletEnabled && !!allowance.trials.credits && (
                    <p>App credits remaining: {allowance.trials.credits}</p>
                  )}
                </div>
                <Link href="/create" className="btn btn-primary btn-small">
                  Write a letter <ArrowRight size={16} />
                </Link>
              </div>
            )}
            {(allowance.trials?.access?.purchased ??
              Boolean(allowance.trials?.credits)) &&
              catalogue?.walletEnabled &&
              account.namespace && (
                <Wallet
                  key={"wallet:" + account.namespace}
                  namespace={account.namespace}
                  catalogue={catalogue}
                />
              )}
            {allowance.exhausted &&
              !catalogue?.walletEnabled &&
              account.namespace && (
                <TrialPlans
                  namespace={account.namespace}
                  catalogue={catalogue?.items}
                  paystack={catalogue?.sampleCheckout}
                  checkout={catalogue?.checkoutEnabled}
                />
              )}
            {allowance.error && account.namespace && (
              <TrialNotice
                trials={null}
                error={allowance.error}
                checking={false}
                onRetry={() => void checkTrials(account.namespace!)}
              />
            )}
            <div className={styles.links}>
              <Link href="/pricing">Plans &amp; credit packs</Link>
              <a href="/letter-guide.html">How points work</a>
            </div>
          </>
        )}
        {panel === "letters" && (
          <>
            {" "}
            {welcome && (
              <p className="notice" role="status">
                You’re signed in! Welcome to your private letter archive.
              </p>
            )}
            {settings?.reminders !== false && items.some(soon) && (
              <div className={styles.reminder}>
                {" "}
                <a
                  href="#letters"
                  onClick={() => {
                    search("");
                    filterBy("soon");
                    sortBy("expiry");
                  }}
                >
                  Review {items.filter(soon).length}{" "}
                  {items.filter(soon).length === 1 ? "link" : "links"} expiring
                  in the next seven days
                </a>
                <button
                  type="button"
                  onClick={() => {
                    const expiry = items
                      .filter(soon)
                      .map((l) => Date.parse(l.expires_at!))
                      .sort((a, b) => a - b)[0];
                    const data = expiryCalendar(
                      new Date(expiry).toISOString(),
                      Date.now(),
                    );
                    if (!data) {
                      setNow(Date.now());
                      return;
                    }
                    const link = document.createElement("a");
                    link.download = "dearly-expiry.ics";
                    link.href =
                      "data:text/calendar;charset=utf-8," +
                      encodeURIComponent(data);
                    link.click();
                  }}
                >
                  Save next expiry to calendar
                </button>
              </div>
            )}{" "}
            {account.claimUnavailable && (
              <p className="notice">
                Guest letter lookup is temporarily unavailable.{" "}
                <button className="link-button" onClick={() => void load()}>
                  Try again
                </button>
              </p>
            )}
            {movedTo && movedTo === account.namespace && (
              <p role="status" className="notice">
                Guest letters moved. Your private links are unchanged.
              </p>
            )}
            {account.claimAvailable && account.namespace && (
              <section className="account-prompt">
                <h2>Bring your guest letters.</h2>
                {confirmMove === account.namespace ? (
                  <>
                    <p>
                      Save any unsaved edits first. Server-saved drafts and
                      letters will move to this account. Local-only drafts stay
                      on this browser.
                    </p>
                    <button
                      className="btn btn-primary"
                      disabled={moving}
                      onClick={moveLetters}
                    >
                      {moving ? "Moving..." : "Confirm & move letters"}
                    </button>
                    <button
                      className="link-button"
                      disabled={moving}
                      onClick={() => {
                        setConfirmMove(null);
                        setMoveError("");
                      }}
                    >
                      Cancel
                    </button>
                    {moveError && (
                      <p role="alert" className="error">
                        {moveError}
                      </p>
                    )}
                  </>
                ) : (
                  <>
                    <p>
                      Save letters from this browser to your account. Your
                      member allowance and existing links won?t change.
                    </p>
                    <button
                      className="btn btn-secondary"
                      onClick={() => setConfirmMove(account.namespace)}
                    >
                      Move guest letters
                    </button>
                  </>
                )}
              </section>
            )}
            {error && (
              <div className="error" role="alert">
                {error}{" "}
                <button onClick={() => void load()} className="link-button">
                  Retry
                </button>
              </div>
            )}
            {!items.length && !loading && !error && (
              <section className="state-box">
                <h2>Nothing here just yet.</h2>
                <p>Write your first letter and make someone’s day.</p>
                <Link className="btn btn-primary" href="/create">
                  Write a letter <ArrowRight size={16} />
                </Link>
              </section>
            )}
            <section aria-label="Letter collection" className={styles.archive}>
              {!!items.length && (
                <>
                  <div className={styles.tools}>
                    <input
                      type="search"
                      aria-label="Search loaded letters"
                      placeholder={
                        settings?.privateMode
                          ? "Names hidden"
                          : "Search letters"
                      }
                      disabled={settings?.privateMode}
                      value={settings?.privateMode ? "" : query}
                      onChange={(e) => search(e.target.value)}
                    />
                    <select
                      aria-label="Sort letters"
                      value={sort}
                      onChange={(e) => sortBy(e.target.value)}
                    >
                      <option value="new">Newest first</option>
                      <option value="name">Recipient A-Z</option>
                      <option value="expiry">Expiry date</option>
                    </select>
                  </div>
                  <div className={styles.filters}>
                    {buckets.map(([key, title]) => (
                      <button
                        type="button"
                        key={key}
                        aria-pressed={filter === key}
                        onClick={() => filterBy(key)}
                      >
                        {title} &middot;{" "}
                        {items.filter((l) => matches(l, key)).length}
                      </button>
                    ))}
                  </div>
                  <p role="status">
                    {visible.length} of {items.length} loaded
                    {cursor
                      ? " - Load more below to search older letters."
                      : ""}
                  </p>
                  {!visible.length && (
                    <button
                      className="link-button"
                      onClick={() => {
                        filterBy("all");
                        search("");
                      }}
                    >
                      Clear search and filters
                    </button>
                  )}
                </>
              )}
            </section>
            <div className={styles.rows}>
              {visible.map((l) => (
                <article className={styles.row} key={l.id}>
                  <span className={styles.icon} aria-hidden>
                    {l.status === "draft" ? (
                      <FilePenLine size={20} />
                    ) : (
                      <Mail size={20} />
                    )}
                  </span>
                  <div>
                    <h2>
                      {settings?.privateMode
                        ? "Private letter"
                        : l.recipient_name}
                    </h2>
                    <p>
                      {templateInfo[l.template_key].official} · Created{" "}
                      {date(l.created_at)}
                    </p>
                    <p>
                      {l.status === "draft"
                        ? "Not published"
                        : l.expires_at
                          ? (l.status === "expired"
                              ? "Access expired "
                              : "Access until ") +
                            new Date(l.expires_at).toLocaleString(
                              settings?.locale || undefined,
                              {
                                timeZone: settings?.zone || undefined,
                                dateStyle: "medium",
                                timeStyle: "medium",
                              },
                            )
                          : "No automatic expiry"}
                    </p>
                    {l.extension === "used" && (
                      <small>One-time extension used</small>
                    )}
                    {l.extension === "unknown" && (
                      <small>
                        Extension status unavailable. Refresh to check again.
                      </small>
                    )}
                    {l.extension === "available" &&
                      !allowance.trials?.credits &&
                      allowance.trials && (
                        <a href="#wallet">Add credits to extend this link</a>
                      )}
                    {l.extension === "available" &&
                      !!catalogue?.extensionDays &&
                      account.namespace &&
                      l.status === "published" &&
                      l.template_key === "wax-seal" &&
                      l.expires_at &&
                      !!allowance.trials?.credits && (
                        <Extension
                          id={l.id}
                          days={catalogue.extensionDays}
                          namespace={account.namespace}
                        />
                      )}
                  </div>
                  <span className={"letter-status " + l.status}>
                    {l.status}
                  </span>
                  <Link
                    className={styles.manage}
                    href={"/create/manage/" + l.id}
                  >
                    {l.status === "draft" ? "Review draft" : "Manage letter"}{" "}
                    <ArrowRight size={16} />
                  </Link>
                </article>
              ))}
            </div>
            {loading && <p role="status">Loading letters…</p>}
            {cursor && (
              <button
                className="btn btn-secondary"
                disabled={loading}
                onClick={() => void load(cursor)}
              >
                Load more
              </button>
            )}
          </>
        )}
      </div>
    </main>
  );
}
