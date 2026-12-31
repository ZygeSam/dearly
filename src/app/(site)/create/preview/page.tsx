import Preview from "@/components/preview";
import { parseDraftScope } from "@/lib/draft-store";
export const metadata = {
  title: "Preview your letter",
  robots: { index: false, follow: false },
};
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const scope = parseDraftScope((await searchParams).draft);
  return <Preview key={scope ?? "default"} scope={scope} />;
}
