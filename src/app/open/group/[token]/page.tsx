import { RecipientHeader } from "@/components/recipient-header";
import { Membership, MembersOnly } from "@/components/account-entry";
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
  const letter = (
    <GroupOpenClient
      key={token + String(query.mode)}
      token={token}
      invite={query.mode === "invite"}
    />
  );
  const content =
    query.mode === "invite" ? (
      <Membership>
        <MembersOnly action="add your message">{letter}</MembersOnly>
      </Membership>
    ) : (
      letter
    );
  return (
    <>
      <RecipientHeader write={query.mode !== "invite"} />
      <div id="main-content">{content}</div>
    </>
  );
}
