import { test, expect } from "@playwright/test";
test("quarterly is upfront, monthly nudge replaces the order and annual displays full price", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const offers = ["month", "quarter", "year"].map((term, i) => ({
    code: "plan-standard-" + term,
    priceVersionId: "p" + i,
    amountMinor: [700000, 1890000, 6720000][i],
    currency: "NGN",
    credits: 1,
    template: "wax-seal",
  }));
  await page.route("**/api/**", (route) => {
    const path = new URL(route.request().url()).pathname;
    return route.fulfill({
      json:
        path === "/api/account"
          ? { enabled: true, signedIn: true, namespace: "account:synthetic" }
          : path === "/api/catalogue"
            ? {
                items: [],
                offers,
                checkoutEnabled: true,
                processors: ["paystack"],
              }
            : { used: 0, limit: 1, remaining: 1 },
    });
  });
  await page.goto("/pricing");
  const choose = page.getByRole("button", { name: "Choose Standard" });
  await expect(choose).toBeVisible();
  const cycle = page.getByRole("group", { name: "Billing cycle" });
  await expect(
    cycle.getByRole("button", { name: /Quarterly/ }),
  ).toHaveAttribute("aria-pressed", "true");
  await choose.click();
  const review = page.locator("#order-review");
  await expect(review).toContainText("18,900");
  await cycle.getByText("Pay monthly").click();
  await choose.click();
  await expect(review).toContainText("2,100");
  await review.getByRole("button", { name: /Switch to quarterly/ }).click();
  await expect(review).toContainText("18,900");
  await cycle.getByRole("button", { name: /Annual/ }).click();
  await choose.click();
  await expect(review).toContainText("67,200");
  await expect(review).toContainText("16,800");
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
});
