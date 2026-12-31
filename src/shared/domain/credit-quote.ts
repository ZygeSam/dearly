import type { CatalogueItem } from "@/modules/catalogue/public";
export const maxCredits = 1000;
export function creditPacks(items: CatalogueItem[], currency: string) {
  return items
    .filter(
      (i) =>
        i.currency === currency &&
        i.template === "wax-seal" &&
        !i.code.startsWith("plan-") &&
        !!i.credits &&
        i.credits >= 10 &&
        i.memberPaidNoExpiry !== false,
    )
    .sort((a, b) => a.credits! - b.credits! || a.amountMinor - b.amountMinor)
    .filter((p, i, a) => !i || a[i - 1].credits !== p.credits);
}
export function quote<T extends Pick<CatalogueItem, "credits" | "amountMinor">>(
  packs: T[],
  qty: number,
) {
  if (!Number.isInteger(qty) || qty < 10 || qty > maxCredits || !packs.length)
    return;
  let low = packs[0],
    high: T | undefined;
  for (const p of packs) {
    if (p.credits! <= qty) low = p;
    else {
      high = p;
      break;
    }
  }
  if (low.credits! > qty) return;
  const amountMinor = high
    ? low.amountMinor +
      Math.ceil(
        ((qty - low.credits!) * (high.amountMinor - low.amountMinor)) /
          (high.credits! - low.credits!),
      )
    : Math.ceil((qty * low.amountMinor) / low.credits!);
  if (amountMinor < 1 || amountMinor > 1e9) return;
  return { ...low, credits: qty, amountMinor };
}
export function affordable(packs: CatalogueItem[], limit: number) {
  if (!Number.isSafeInteger(limit) || limit < 1) return;
  for (let n = maxCredits; n >= 10; n--) {
    const item = quote(packs, n);
    if (item && item.amountMinor <= limit) return item;
  }
}
export function budgetMinor(text: string) {
  if (!/^\d{1,8}(?:\.\d{1,2})?$/.test(text)) return 0;
  const [whole, cents = ""] = text.split(".");
  return Number(whole) * 100 + Number(cents.padEnd(2, "0"));
}
