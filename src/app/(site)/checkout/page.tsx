import Checkout from "@/components/checkout";
import { parseDraftScope } from "@/lib/draft-store";
export const metadata = {
  title: "Review your order | Dearly",
  robots: { index: false, follow: false },
};
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const q = await searchParams;
  const scope = parseDraftScope(q.draft),
    price = parseDraftScope(q.price);
  return (
    <Checkout
      key={[scope, price].join("-")}
      scope={scope}
      priceId={price}
      invalidScope={q.draft !== undefined && !scope}
    />
  );
}
