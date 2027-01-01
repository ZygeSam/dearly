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
import { LogOut } from "lucide-react";
import {
  getAccountStatus,
  request,
  clearAccountDrafts,
  type DraftNamespace,
  type AccountStatus,
} from "@/lib/client";

type Session = Pick<AccountStatus, "signedIn" | "namespace">;
const Member = createContext<Session | null>(null);
export const useMember = () => useContext(Member)?.signedIn ?? null;
export function Membership({ children }: { children: ReactNode }) {
  const path = usePathname();
  const [status, setStatus] = useState<Session | null>(null);
  useEffect(() => {
    let live = true;
    let current = 0;
    function refresh() {
      const id = ++current;
      void getAccountStatus()
        .then((account) => {
          if (live && current === id) setStatus(account);
        })
        .catch(() => {
          if (live && current === id)
            setStatus({ signedIn: false, namespace: null });
        });
    }
    refresh();
    window.addEventListener("focus", refresh);
    return () => {
      live = false;
      window.removeEventListener("focus", refresh);
    };
  }, [path]);
  return <Member.Provider value={status}>{children}</Member.Provider>;
}
export function AccountEntry() {
  const signedIn = useMember();
  return (
    <>
      <Link className="header-account" href="/account">
        {signedIn ? "Your account" : "Sign in / Create account"}
      </Link>
      <LogoutButton className="header-logout" />
    </>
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

export async function logoutAccount(
  namespace?: DraftNamespace | null,
  confirmLogout = true,
) {
  if (
    confirmLogout &&
    !window.confirm(
      "Log out of Dearly? Unsaved edits on this device will be cleared. Your saved letters will stay in your account.",
    )
  )
    return;
  await request(
    "/api/account/logout",
    "POST",
    undefined,
    namespace ?? undefined,
  );
  try {
    if (namespace) clearAccountDrafts(namespace);
  } finally {
    window.location.replace("/account?intent=signin");
  }
}
export function LogoutButton({ className = "" }: { className?: string }) {
  const account = useContext(Member);
  const [busy, setBusy] = useState(false);
  if (!account?.signedIn) return null;
  return (
    <button
      type="button"
      className={"member-logout " + className}
      disabled={busy}
      onClick={async () => {
        setBusy(true);
        try {
          await logoutAccount(account.namespace);
        } catch {
          window.alert(
            "We could not confirm logout. Check your connection and try again.",
          );
        } finally {
          setBusy(false);
        }
      }}
    >
      <LogOut size={17} aria-hidden />
      {busy ? "Logging out..." : "Log out"}
    </button>
  );
}
