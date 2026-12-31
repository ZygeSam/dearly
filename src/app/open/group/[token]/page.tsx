import { GroupOpenClient } from "@/components/group-open";

export const metadata = {
  title: "Group letter",
  robots: { index: false, follow: false },
};

export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ token: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { token } = await params;
  const query = await searchParams;
  return <GroupOpenClient key={token+String(query.mode)} token={token} invite={query.mode === "invite"} />;
}
