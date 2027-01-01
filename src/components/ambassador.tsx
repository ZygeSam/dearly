"use client";
import { useEffect, useRef } from "react";
import s from "./membership.module.css";
import Link from "next/link";
const levels = [
  ["Starter", 0, 10],
  ["Rising Ambassador", 5, 11],
  ["Bronze", 15, 12],
  ["Silver", 30, 13],
  ["Gold", 60, 15],
  ["Diamond", 100, 17],
  ["Elite Partner", 250, 20],
] as const;
export function Progress({ buyers }: { buyers: number }) {
  const level = levels.filter(([, min]) => buyers >= min).length - 1;
  const [name, min, rate] = levels[level],
    next = levels[level + 1];
  return (
    <section className={s.ladder}>
      <small>YOUR AMBASSADOR LEVEL</small>
      <h2>
        {name} &middot; {rate}%
      </h2>
      <p>
        {buyers} paying referrals.{" "}
        {next ? (
          <>
            Just {next[1] - buyers} more to reach {next[0]} and earn {next[2]}%.
          </>
        ) : (
          "You have reached the highest level."
        )}
      </p>
      {next && (
        <progress
          aria-label={"Progress to " + next[0]}
          value={buyers - min}
          max={next[1] - min}
        />
      )}
      <ol>
        {levels.map(([title, start, pct], i) => (
          <li key={title} aria-current={level === i ? "step" : undefined}>
            <strong>{title}</strong>
            <small>{start}+ buyers</small>
            <b>{pct}%</b>
          </li>
        ))}
      </ol>
      <p>
        Rates apply to Standard and Premium. Basic stays at 10% at every level.
        Only distinct paying referrals count.
      </p>
    </section>
  );
}
export function Cashback() {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const u = new URL(location.href);
    if (u.searchParams.get("cashback") !== "1") return;
    u.searchParams.delete("cashback");
    history.replaceState(history.state, "", u);
    dialog.current?.showModal();
  }, []);
  return (
    <dialog ref={dialog} className={s.pop} aria-label="Ambassador programme">
      <h2>Get Cashback for your act of kindness</h2>
      <p>
        Join on any paid plan. Invite new members and earn 10% to 20% on their
        first three subscription months. Basic referrals earn 10%.
      </p>
      <Link href="/referrals" className="btn btn-primary">
        See how it works
      </Link>
      <button className="link-button" onClick={() => dialog.current?.close()}>
        Maybe later
      </button>
    </dialog>
  );
}
export function Terms() {
  return (
    <details>
      <summary>Ambassador terms and conditions</summary>
      <ul>
        <li>
          Join with an active paid plan. Share only with people who want an
          invitation. Disclose your commission when sharing. No self-referrals
          or duplicate accounts.
        </li>
        <li>
          Only new registrations qualify. The first paid subscription must start
          during the attribution period. Commission covers up to three months
          from the first payment. Monthly purchases earn on up to three
          payments, quarterly on the first term, annual on 25% of the price.
        </li>
        <li>
          Basic pays 10%. Standard and Premium earn the rate shown for your
          paying referral count at purchase. Refunds and disputes can reverse
          rewards.
        </li>
        <li>
          Withdraw at least &#8358;5,000 in cleared earnings while your plan is
          active. Withdrawals pause at expiry. Referrals continue for 14 days,
          then pause until renewal.
        </li>
        <li>
          Use cleared naira for a monthly renewal or exchange it for credits
          with a 20% bonus. After 90 days of expiry the daily job converts
          unreserved cleared naira to non-expiring credits at the largest
          affordable pack&apos;s unit price, including the bonus. Below the minimum
          pack the smallest pack rate applies. Fractional credits round up on
          automatic conversion.
        </li>
        <li>
          One promotional point equals one app credit. Points cannot be cashed
          out.
        </li>
      </ul>
    </details>
  );
}
