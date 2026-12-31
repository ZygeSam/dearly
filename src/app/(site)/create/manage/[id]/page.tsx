import Manage from "@/components/manage";
export const metadata = {
  title: "Manage your letter",
  robots: { index: false, follow: false },
};
export default async function Page({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return <Manage id={(await params).id} />;
}
