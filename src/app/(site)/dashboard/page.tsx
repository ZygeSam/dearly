import { imagesEnabled } from "@/composition/mail-images";
import { responsesEnabled } from "@/shared/infrastructure/responses";
import Dashboard from "@/components/dashboard";
export const metadata = {
  title: "My letters",
  robots: { index: false, follow: false },
};
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const query = await searchParams;
  return (
    <Dashboard referrals={process.env.REFERRALS_ENABLED==="true"}
      mailImages={imagesEnabled()}
      responses={responsesEnabled()}
      welcome={query.welcome === "1"}
    />
  );
}
