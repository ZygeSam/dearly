import { test, expect } from "@playwright/test";
test("member reviews a pack, chooses a processor and returns to the original preview", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const letterId = "31ec16e8-1679-4d7a-9c35-2cc243bbb823",
    priceVersionId = "31ec16e8-1679-4d7a-9c35-2cc243bbb824";
  page.on("dialog",d=>d.accept());
  let paid = false;
  const item = {
    code: "wax-five",
    template: "wax-seal",
    credits: 50,
    currency: "NGN",
    amountMinor: 300000,
    durationDays: 30,
    memberPaidNoExpiry: true,
    priceVersionId,
  };
  const letter = {
    id: letterId,
    template_key: "wax-seal",
    status: "draft",
    recipient_name: "Tomi",
  };
  await page.route("**/api/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/api/payments/initialize") {
      const data = route.request().postDataJSON();
      expect(data).toMatchObject({
        letterId,
        priceVersionId,
        processor: "flutterwave",
        product: "wax-five",
      });
      expect(data).not.toHaveProperty("amount");
      return route.fulfill({
        json: { checkoutUrl: "/purchase/return?tx_ref=fake" },
      });
    }
    if (path === "/api/payments/verify") paid = true;
    const fixtures: Record<string, unknown> = {
      "/api/account": {
        enabled: true,
        signedIn: true,
        namespace: "account:synthetic",
        sessionExpired: false,
        claimAvailable: false,
      },
      "/api/letters": { letter },
      ["/api/letters/" + letterId]: { letter },
      "/api/catalogue": {
        items: [item],
        checkoutEnabled: true,
        processors: ["paystack", "flutterwave"],
      },
      "/api/policy": { maxChars: 3000, freeDurationSeconds: 604800 },
      "/api/payments/verify": { status: "paid", letterId, credits: 50 },
      "/api/trials": {
        limit: 1,
        used: 1,
        remaining: 0,
        credits: paid ? 50 : 0,
        purchasedPoints: paid ? 50 : undefined,
      },
    };
    await route.fulfill({ json: fixtures[path] ?? { ok: true } });
  });
  await page.goto("/pricing");
  await page
    .locator("main")
    .getByRole("link", { name: "Write a letter" })
    .click();
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  const scope = new URL(page.url()).searchParams.get("draft");
  expect(scope).toBeTruthy();
  await page.getByLabel("Your name").fill("Ada");
  await page.getByLabel("Their name").fill("Tomi");
  await page.getByLabel("Your message").fill("A private message");
  await page.getByRole("button", { name: "Review order" }).first().click();
  await expect(page.locator(".order-summary")).toContainText("3,000");
  await expect(page.locator(".order-summary")).toContainText("Tomi");
  await page.getByLabel("Checkout email").fill("member@example.test");
  await page.getByLabel("Payment processor").selectOption("flutterwave");
  await page.getByRole("button", { name: "Continue to payment" }).click();
  await expect(
    page.getByRole("heading", { name: "Payment verified." }),
  ).toBeVisible();
  await page.getByRole("link", { name: "Return to preview" }).click();
  await expect(
    page.getByRole("button", {
      name: /Use 10 purchased credits.*No automatic expiry/,
    }),
  ).toBeEnabled();
  expect(new URL(page.url()).searchParams.get("draft")).toBe(scope);
  const publish = page.waitForRequest((r) =>
    r.url().includes("/publish?acceptCredits=10&funding=purchased"),
  );
  await page.getByRole("button", { name: /Use 10 purchased credits/ }).click();
  expect((await publish).method()).toBe("POST");
});

test("a failed payment never unlocks a letter and verification can be retried", async ({
  page,
}) => {
  let retry = false;
  await page.route("**/api/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/api/account")
      return route.fulfill({
        json: { enabled: true, namespace: "guest", signedIn: false },
      });
    if (path === "/api/payments/verify") {
      if (!retry)
        return route.fulfill({
          status: 503,
          json: { error: "service_unavailable" },
        });
      return route.fulfill({ json: { status: "failed", letterId: "test" } });
    }
    return route.fulfill({ json: {} });
  });
  await page.goto("/purchase/return?reference=demo&status=successful");
  await expect(page.getByRole("heading",{name:"Payment not confirmed."})).toBeVisible();
  retry=true;
  await page.getByRole("button", { name: "Check again" }).click();
  await expect(
    page.getByRole("heading", { name: "Payment failed." }),
  ).toBeVisible();
  await expect(page.getByText("Payment verified.")).toHaveCount(0);
});
