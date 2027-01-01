"use client";
import { LogoutButton } from "./account-entry";
import Link from "next/link";
import { useState, useRef, useSyncExternalStore } from "react";
import {
  Mail,
  MessagesSquare,
  Settings2,
  ReceiptText,
  WalletCards,
  Users,
  Building2,
  Award,
  HeartHandshake,
  Menu,
  X,
  PanelsTopLeft,
} from "lucide-react";
import s from "./desk.module.css";

const titles = {
  letters: "My letters",
  responses: "Private responses",
  orders: "Orders & receipts",
  wallet: "Plan & credits",
  settings: "Settings & preferences",
};
type Panel = keyof typeof titles;
function subscribe(update: () => void) {
  window.addEventListener("hashchange", update);
  return () => window.removeEventListener("hashchange", update);
}
function current(): Panel {
  const key = location.hash.slice(1);
  return Object.hasOwn(titles, key) ? (key as Panel) : "letters";
}
export function useDesk() {
  const panel = useSyncExternalStore(
    subscribe,
    current,
    () => "letters" as const,
  );
  return { panel, title: titles[panel] };
}
export function DeskMenu({
  panel,
  responses,
  referrals,
  ambassador,
}: {
  panel: Panel;
  responses: boolean;
  referrals: boolean;
  ambassador: boolean;
}) {
  const [expanded, toggle] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  function entry(id: Panel, Icon: typeof Mail) {
    return (
      <a href={"#" + id} aria-current={panel === id ? "page" : undefined}>
        <Icon size={18} />
        {titles[id]}
      </a>
    );
  }
  return (
    <aside
      className={s.side}
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          toggle(false);
          trigger.current?.focus();
        }
      }}
    >
      <div className={s.mobile}>
        <button
          ref={trigger}
          type="button"
          aria-expanded={expanded}
          aria-controls="letter-menu"
          onClick={() => toggle(!expanded)}
        >
          {expanded ? <X size={18} /> : <Menu size={18} />} Letter menu
        </button>
        <a href="#settings" onClick={() => toggle(false)}>
          <Settings2 size={18} />
          Settings
        </a>
      </div>
      <nav
        id="letter-menu"
        aria-label="Letter management"
        className={s.menu}
        data-open={expanded}
        onClick={(e) => {
          if ((e.target as Element).closest("a")) toggle(false);
        }}
      >
        <small>My desk</small>
        {entry("letters", Mail)}
        {responses && entry("responses", MessagesSquare)}
        {entry("settings", Settings2)}
        <small>Account</small>
        {entry("wallet", WalletCards)}
        {entry("orders", ReceiptText)}
        {referrals && (
          <Link href="/referrals">
            <HeartHandshake size={18} />
            {ambassador ? "Ambassador programme" : "Referrals"}
          </Link>
        )}
        <LogoutButton />
        <small>Explore</small>
        <Link href="/reveals">
          <PanelsTopLeft size={18} />
          Experiences
        </Link>
        <Link href="/groups">
          <Users size={18} />
          Group letters
        </Link>
        <Link href="/enterprise">
          <Building2 size={18} />
          Enterprise
        </Link>
        <Link href="/achievements">
          <Award size={18} />
          Achievements
        </Link>
      </nav>
    </aside>
  );
}
