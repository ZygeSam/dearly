"use client";
import Link from "next/link";
import { useEffect, useRef } from "react";
import s from "./navigation.module.css";

import { LogoutButton, useMember } from "./account-entry";
const entries = [
  ["/#experiences", "Experiences"],
  ["/dashboard", "My letters"],
  ["/pricing", "Plans & credits"],
  ["/referrals", "Referrals"],
  ["/groups", "Groups"],
  ["/enterprise", "Enterprise"],
  ["/achievements", "Achievements"],
  ["/#how", "How it works"],
  ["/help#contact", "Help & feedback"],
];

export function ExperienceNav() {
  const member = useMember();
  const links = entries.filter(
    ([href]) =>
      member || !["/referrals", "/groups", "/enterprise"].includes(href),
  );
  const ref = useRef<HTMLDialogElement>(null);
  const extra = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const desktop = matchMedia("(min-width: 1080px)");
    function reset() {
      ref.current?.close();
      if (extra.current) extra.current.open = false;
    }
    function outside(e: Event) {
      if (extra.current && !extra.current.contains(e.target as Node))
        extra.current.open = false;
    }
    desktop.addEventListener("change", reset);
    document.addEventListener("pointerdown", outside);
    document.addEventListener("focusin", outside);
    return () => {
      desktop.removeEventListener("change", reset);
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("focusin", outside);
    };
  }, []);
  return (
    <nav className={s.nav} aria-label="Main navigation">
      <div className={s.desktop}>
        {links.slice(0, member ? 4 : 3).map(([href, label]) => (
          <Link key={href} href={href}>
            {label}
          </Link>
        ))}
        <details
          ref={extra}
          onKeyDown={(e) => {
            if (e.key === "Escape") {
              e.currentTarget.open = false;
              e.currentTarget.querySelector("summary")?.focus();
            }
          }}
        >
          <summary>More</summary>
          <div>
            {links.slice(member ? 4 : 3).map(([href, label]) => (
              <Link
                key={href}
                href={href}
                onClick={() => {
                  if (extra.current) extra.current.open = false;
                }}
              >
                {label}
              </Link>
            ))}
          </div>
        </details>
      </div>
      <button
        className={s.toggle}
        aria-haspopup="dialog"
        onClick={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          const el = ref.current!;
          el.style.setProperty(
            "--offset",
            Math.max(12, document.documentElement.clientWidth - rect.right) +
              "px",
          );
          el.style.setProperty("--top", Math.max(12, rect.top) + "px");
          el.showModal();
        }}
      >
        Menu
      </button>
      <dialog
        ref={ref}
        className={s.panel}
        aria-label="Site menu"
        onClick={(e) => {
          const box = e.currentTarget.getBoundingClientRect();
          if (
            e.clientX < box.left ||
            e.clientX > box.right ||
            e.clientY < box.top ||
            e.clientY > box.bottom
          )
            ref.current?.close();
        }}
      >
        <div className={s.inner}>
          <div style={{ display: "flex", alignItems: "center" }}>
            <LogoutButton />
            <button className={s.close} onClick={() => ref.current?.close()}>
              Close
            </button>
          </div>
          <div className={s.links}>
            {links.map(([href, label], i) => (
              <Link
                key={href}
                href={href}
                style={{ animationDelay: 190 + i * 58 + "ms" }}
                onClick={() => ref.current?.close()}
              >
                {label}
              </Link>
            ))}
          </div>
        </div>
      </dialog>
    </nav>
  );
}
