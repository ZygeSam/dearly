import { expect, it } from "vitest";
import { serialize, reconcile } from "@/components/statement";
it("reports missing, mismatched and repeated settlements", () => {
  const orders = ["a", "b", "c"].map((reference) => ({
    reference,
    status: "paid",
    currency: "NGN",
    transaction_id: reference,
    amount_minor: 10000,
  }));
  const rows = reconcile(
    orders,
    "reference,transaction_id,currency,gross_minor,fees_minor,net_minor\na,a,NGN,10000,100,9900\na,a,NGN,10000,100,9900\nb,b,NGN,10000,100,9800",
  );
  expect(rows.map((r) => r.result)).toEqual([
    "Matched",
    "Duplicate",
    "Net mismatch",
    "Missing from statement",
  ]);
  expect(serialize({ items: [{ note: "=123" }] }, false)).toContain("'=123");
  expect(serialize({ items: [{ note: "a<&" }] }, true)).toContain("a&lt;&amp;");
});
