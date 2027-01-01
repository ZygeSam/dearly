"use client";
import { usePathname } from "next/navigation";
import {
  createContext,
  useContext,
  type ReactNode,
  useEffect,
  useState,
} from "react";
import Link from "next/link";
import { getAccountStatus } from "@/lib/client";

const Member = createContext<boolean | null>(null);
export const useMember = () => useContext(Member);
export function Membership({ children }: { children: ReactNode }) {
  const path = usePathname();
  const [signedIn, setSignedIn] = useState<boolean | null>(null);
  useEffect(() => {
    let live = true;
    let current = 0;
    function refresh() {
      const id = ++current;
      void getAccountStatus()
        .then((account) => {
          if (live && current === id) setSignedIn(account.signedIn);
        })
        .catch(() => {
          if (live && current === id) setSignedIn(false);
        });
    }
    refresh();
    window.addEventListener("focus", refresh);
    return () => {
      live = false;
      window.removeEventListener("focus", refresh);
    };
  }, [path]);
  return <Member.Provider value={signedIn}>{children}</Member.Provider>;
}
export function AccountEntry() {
  const signedIn = useMember();
  return (
    <Link className="header-account" href="/account">
      {signedIn ? "Your account" : "Sign in / Create account"}
    </Link>
  );
}

export function MembersOnly({
  children,
  action,
}: {
  children: ReactNode;
  action: string;
}) {
  const member = useMember();
  if (member === null)
    return (
      <main className="container legal" role="status">
        Checking your account...
      </main>
    );
  if (member) return children;
  return (
    <main className="container legal">
      <h1>Sign in to {action}</h1>
      <p>
        Use your Dearly account or create a free one. Return to this tab after
        signing in to continue.
      </p>
      <div className="form-stack">
        <a
          className="btn btn-primary"
          href="/account?intent=signin"
          target="_blank"
          rel="noopener noreferrer"
        >
          Sign in
        </a>
        <a
          className="btn btn-secondary"
          href="/account?intent=signup"
          target="_blank"
          rel="noopener noreferrer"
        >
          Create a free account
        </a>
      </div>
    </main>
  );
}
