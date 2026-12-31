import type { Metadata } from "next";
import AccountConfirm from "@/components/account-confirm";

export const metadata: Metadata = {
  title: "Confirm your sign-in | Dearly",
  robots: { index: false, follow: false },
};

export default function ConfirmPage() {
  return <AccountConfirm />;
}
