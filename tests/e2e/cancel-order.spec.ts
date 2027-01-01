import { test, expect } from "@playwright/test";
test("a free member can find, keep and cancel an unpaid checkout without a charge", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const order = {
    id: "57cdbea1-2405-42cd-8108-72b68da61c33",
    product_code: "plan-standard-quarter",
    currency: "NGN",
    amount_minor: 1890000,
    created_at: "2026-11-11",
    gateway: "Paystack",
    status: "pending",
    resume: true,
  };
  const posts: unknown[] = [];
  await page.route("**/api/**", (route) => {
    const req = route.request(),
      path = new URL(req.url()).pathname;
    if (req.method() === "POST") {
      posts.push(req.postDataJSON());
      if (path === "/api/account/orders/pending") order.status = "abandoned";
      return route.fulfill({ json: { status: order.status } });
    }
    const data: Record<string, unknown> = {
      "/api/account": {
        enabled: true,
        signedIn: true,
        namespace: "account:synthetic",
      },
      "/api/trials": {
        limit: 3,
        remaining: 3,
        used: 0,
        access: { plan: null, purchased: false },
      },
      "/api/account/orders/pending": {
        items: order.status === "pending" ? [order] : [],
      },
      "/api/account/orders": { items: [order], more: false },
    };
    return route.fulfill({ json: data[path] ?? { items: [] } });
  });
  await page.goto("/pricing");
  await expect(
    page.getByRole("button", { name: "Resume checkout" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Cancel order", exact: true }).click();
  await page.getByRole("button", { name: "Keep order" }).click();
  expect(posts).toHaveLength(0);
  await page.goto("/dashboard#orders");
  await page.getByRole("button", { name: "Cancel order", exact: true }).click();
  await page
    .getByRole("button", { name: "I haven't paid. Cancel order" })
    .click();
  await expect(page.getByText(/Cancelled/)).toBeVisible();
  expect(posts).toEqual([{ id: order.id, unpaid: true, action: "cancel" }]);
});
