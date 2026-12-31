import type { Metadata } from "next";
import Account from "@/components/account";
export const metadata: Metadata = {
  title: "Your account | Dearly",
  robots: { index: false, follow: false },
};
export default async function AccountPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const query = await searchParams;
  const intent =
    query.intent === "signup" || query.intent === "signin"
      ? query.intent
      : undefined;
  const allowed = [
    "google",
    "database_upgrade_required",
    "database_access_configuration",
    "not_configured",
    "auth_provider_unavailable",
    "service_unavailable",
    "rate_limited",
  ];
  const authError =
    typeof query.authError === "string" && allowed.includes(query.authError)
      ? query.authError
      : undefined;
  const reference =
    typeof query.ref === "string" && /^[a-f0-9-]{36}$/.test(query.ref)
      ? query.ref
      : undefined;
  return (
    <Account
      intent={intent}
      authError={authError}
      reference={reference}
      welcome={query.welcome === "1"}
    />
  );
}
