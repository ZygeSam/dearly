"use client";
import Link from "next/link";
import { templateInfo, type CatalogueItem } from "@/lib/contracts";
export type CatalogueResponse = {
  live?: boolean;
  extensionDays?: number;
  walletEnabled?: boolean;
  sampleCheckout?: boolean;
  offers?: CatalogueItem[];
  items: CatalogueItem[];
  checkoutEnabled: boolean;
  processors: string[];
};
export function price(item: CatalogueItem) {
  if (item.currency === "USD")
    return (
      "US$" + (item.amountMinor / 100).toFixed(item.amountMinor % 100 ? 2 : 0)
    );
  const formatter = new Intl.NumberFormat("en-NG", {
    style: "currency",
    currency: item.currency,
  });
  return formatter.format(
    item.amountMinor /
      10 ** (formatter.resolvedOptions().maximumFractionDigits ?? 2),
  );
}
export function planName(item: CatalogueItem) {
  return item.credits
    ? item.credits + " app credits"
    : templateInfo[item.template].official;
}
export function checkoutHref(item: CatalogueItem, scope?: string) {
  return (
    "/checkout?price=" +
    encodeURIComponent(item.priceVersionId) +
    (scope ? "&draft=" + encodeURIComponent(scope) : "")
  );
}
export function PlanMenu({
  items,
  enabled,
  guest,
  choose,
}: {
  items: CatalogueItem[];
  enabled: boolean;
  guest: boolean;
  choose?: (item: CatalogueItem) => void;
}) {
  return (
    <div className="plan-menu">
      {items.map((item) => (
        <article className="plan-option" key={item.priceVersionId}>
          <div>
            <strong>{planName(item)}</strong>
            {!!item.credits && (
              <small>
                {Math.floor(item.credits / 10)}{" "}
                {Math.floor(item.credits / 10) === 1 ? "letter" : "letters"}{" "}
                before extras
              </small>
            )}
            <small>
              {item.memberPaidNoExpiry && !guest
                ? "No automatic expiry for paid member letters"
                : item.durationDays
                  ? (guest ? 3 : item.durationDays) +
                    " days of access per letter"
                  : "No automatic expiry"}
            </small>
          </div>
          <strong>{price(item)}</strong>
          {!enabled ? (
            <small>Checkout unavailable</small>
          ) : guest && (item.credits ?? 0) > 10 ? (
            <Link className="link-button" href="/account?intent=signin">
              Sign in for bundles
            </Link>
          ) : choose ? (
            <button
              type="button"
              className="btn btn-secondary btn-small"
              onClick={() => choose(item)}
            >
              Review order
            </button>
          ) : (
            <Link
              href={
                "/create?new=1&price=" + encodeURIComponent(item.priceVersionId)
              }
              className="btn btn-secondary btn-small"
            >
              Write a letter
            </Link>
          )}
        </article>
      ))}
    </div>
  );
}
