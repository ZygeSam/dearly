"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { getAccountStatus } from "@/lib/client";

export function AccountEntry() {
  const [signedIn, setSignedIn] = useState(false);
  useEffect(() => {
    let live = true;
    function refresh() {
      void getAccountStatus()
        .then((account) => {
          if (live) setSignedIn(account.signedIn);
        })
        .catch(() => {
          if (live) setSignedIn(false);
        });
    }
    refresh();
    window.addEventListener("focus", refresh);
    return () => {
      live = false;
      window.removeEventListener("focus", refresh);
    };
  }, []);
  return (
    <Link className="header-account" href="/account">
      {signedIn ? "Your account" : "Sign in / Create account"}
    </Link>
  );
}
