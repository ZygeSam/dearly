import { test, expect } from "@playwright/test";

test("member buys points without a letter draft on mobile", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const version = "1b3c4516-75fc-4409-8ae6-dc00a6cbe024";
  await page.route("**/api/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    const fixtures: Record<string, unknown> = {
      "/api/account/profile": { name: "Amara" },
      "/api/account": {
        enabled: true,
        signedIn: true,
        namespace: "account:synthetic",
        sessionExpired: false,
        claimAvailable: false,
      },
      "/api/account/orders": {
        items: [
          {
            id: "order01",
            credits: 2,
            amount_minor: 150000,
            currency: "NGN",
            product_code: "wax-two",
            status: "paid",
            created_at: "2026-01-01",
            paid_at: "2026-01-01",
          },
        ],
        more: false,
      },
      "/api/letters": {
        items: ["Ada", "Joseph"].map((recipient_name, i) => ({
          id: String(i),
          recipient_name,
          template_key: "wax-seal",
          status: i ? "draft" : "published",
          created_at: "2026-01-01",
          expires_at: null,
        })),
        nextCursor: null,
      },
      "/api/trials": { limit: 1, used: 0, remaining: 1, credits: 30 },
      "/api/catalogue": {
        walletEnabled: true,
        checkoutEnabled: true,
        processors: ["paystack"],
        items: [
          {
            priceVersionId: version,
            template: "wax-seal",
            code: "wax-five",
            currency: "NGN",
            amountMinor: 300000,
            credits: 50,
            durationDays: 30,
            memberPaidNoExpiry: true,
          },
        ],
      },
      "/api/wallet": {
        points: 30,
        bonus: 10,
        history: [{ kind: "purchase", date: "2026-12-24T12:00:00Z", delta: 2 }],
        pending: null,
      },
      "/api/payments/initialize": { checkoutUrl: "/pricing" },
    };
    await route.fulfill({ json: fixtures[path] ?? { ok: true } });
  });
  await page.goto("/dashboard");
  await expect(
    page.getByRole("heading", { name: "My letters", exact: true }),
  ).toBeVisible();
  if (
    await page
      .getByRole("main")
      .getByRole("button", { name: "Letter menu", exact: true })
      .isVisible()
  )
    await page
      .getByRole("main")
      .getByRole("button", { name: "Letter menu", exact: true })
      .click();
  await page.getByRole("link", { name: "Orders & receipts" }).click();
  await expect(page.getByText("Download test receipt")).toBeVisible();
  await expect(page.getByLabel("Dearly house ad")).toHaveCount(0);
  await page.getByText("Back to letters").click();
  await page.getByRole("button", { name: /Drafts/ }).click();
  await expect(page.getByRole("heading", { name: "Ada" })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Joseph" })).toBeVisible();
  await page.getByLabel("Search loaded letters").fill("Ada");
  await page.getByText("Clear search and filters").click();
  await expect(page.getByRole("heading", { name: "Ada" })).toBeVisible();
  await expect(page.getByText("Welcome, Amara.")).toBeVisible();
  await page
    .getByRole("main")
    .getByRole("link", { name: "Settings", exact: true })
    .click();
  await page.getByLabel("Hide names in the letter collection").check();
  await page.getByRole("button", { name: "Save preferences" }).click();
  await page.getByText("Preferences saved.").waitFor();
  await page.getByText("Back to letters").click();
  await expect(
    page.getByRole("heading", { name: "Private letter" }),
  ).toHaveCount(2);
  await expect(page.getByRole("heading", { name: "Ada" })).toHaveCount(0);
  await page
    .getByRole("main")
    .getByRole("button", { name: "Letter menu", exact: true })
    .click();
  await page.getByText("Plan & credits", { exact: true }).click();
  const wallet = page.getByRole("region", { name: "Letter credits" });
  await expect(
    wallet.getByText("Enough for 3 Wax-Sealed Letters"),
  ).toBeVisible();
  await expect(wallet.getByText("20 purchased · 10 promotional")).toBeVisible();
  await wallet.getByText("Recent activity").click();
  await expect(wallet.getByText("Credits added")).toBeVisible();
  await wallet.getByText("Buy credits", { exact: true }).click();
  await expect(wallet.getByText(/5 letters/)).toBeVisible();
  await wallet.getByRole("button", { name: /Choose 50 credits/ }).click();
  await wallet.getByLabel("Checkout email").fill("fixture@example.org");
  expect(
    await wallet.evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
  ).toBe(true);
  const sent = page.waitForRequest("**/api/payments/initialize");
  await wallet.getByRole("button", { name: /Test checkout/ }).click();
  const req = await sent;
  expect(req.postDataJSON()).toMatchObject({
    letterId: "wallet",
    product: "wax-five",
    processor: "paystack",
    priceVersionId: version,
  });
  expect(req.postDataJSON()).not.toHaveProperty("amount");
  expect(req.headers()["x-dearly-draft-context"]).toBe("account:synthetic");
});

test("free dashboard ad is dismissible and the guide explains all four paths", async ({
  page,
}) => {
  await page.route("**/api/**", (route) => {
    const fixtures: Record<string, unknown> = {
      "/api/account": {
        signedIn: true,
        enabled: true,
        namespace: "account:free",
      },
      "/api/account/orders": { items: [], more: false },
      "/api/letters": { items: [], nextCursor: null },
      "/api/trials": { remaining: 1, used: 0, limit: 1 },
      "/api/catalogue": { items: [], processors: [] },
    };
    return route.fulfill({
      json: fixtures[new URL(route.request().url()).pathname] ?? {},
    });
  });
  await page.goto("/dashboard");
  await expect(
    page.getByRole("heading", { name: "My letters", exact: true }),
  ).toBeVisible();
  const menu = page
    .getByRole("main")
    .getByRole("button", { name: "Letter menu", exact: true });
  if (await menu.isVisible()) await menu.click();
  await page.getByRole("link", { name: "Orders & receipts" }).click();
  const ad = page.getByLabel("Dearly house ad");
  await expect(ad).toBeVisible();
  await ad.getByText("Dismiss").click();
  await expect(ad).toHaveCount(0);
  await page.goto("/dashboard");
  await expect(page.getByText("Nothing here just yet.")).toBeVisible();
  await expect(ad).toHaveCount(0);
  if (await menu.isVisible()) await menu.click();
  await page.getByText("Plan & credits", { exact: true }).click();
  await page.getByText("How points work").click();
  for (const [label, title] of [
    ["Free letter", "One free send"],
    ["Letter credits", "10 credits per letter"],
    ["Premium reveal", "One draft unlocked"],
    ["Add time", "Same private link"],
  ]) {
    await page.locator("label").filter({ hasText: label }).click();
    await expect(page.getByRole("heading", { name: title })).toBeVisible();
  }
});

test("a member can recheck an existing order without a new charge and sees no paid extension offers", async ({
  page,
}) => {
  const order = "c95d10c7-cae3-44d2-8b4e-a860f3348d63";
  let checks = 0,
    charges = 0;
  await page.route("**/api/**", async (route) => {
    const u = new URL(route.request().url());
    if (u.pathname === "/api/payments/initialize") charges++;
    if (u.pathname === "/api/payments/verify") {
      expect(u.searchParams.get("order")).toBe(order);
      expect(route.request().headers()["x-dearly-draft-context"]).toBe(
        "account:member",
      );
      checks++;
    }
    const fixtures: Record<string, unknown> = {
      "/api/account": {
        enabled: true,
        signedIn: true,
        namespace: "account:member",
      },
      "/api/account/orders": {
        items: [
          {
            id: order,
            credits: 1,
            amount_minor: 75000,
            currency: "NGN",
            status: "pending",
            created_at: "2026-01-01",
          },
        ],
        more: false,
      },
      "/api/letters": {
        items: ["available", "used"].map((extension, i) => ({
          id: String(i),
          recipient_name: "Name " + i,
          status: "published",
          template_key: "wax-seal",
          created_at: "2026-01-01",
          expires_at: "2098-01-01",
          extension,
        })),
        nextCursor: null,
      },
      "/api/trials": { limit: 1, used: 0, remaining: 1, credits: 1 },
      "/api/catalogue": {
        items: [],
        walletEnabled: true,
        extensionDays: 7,
        processors: ["paystack"],
      },
      "/api/wallet": { points: 1, history: [], pending: null },
      "/api/payments/verify": {
        status: "paid",
        letterId: "wallet",
        credits: 1,
      },
    };
    await route.fulfill({ json: fixtures[u.pathname] ?? {} });
  });
  await page.goto("/dashboard");
  await expect(page.getByText("One-time extension used")).toHaveCount(1);
  await expect(page.getByRole("button", { name: /Extend 7 days/ })).toHaveCount(
    0,
  );
  if (
    await page
      .getByRole("main")
      .getByRole("button", { name: "Letter menu", exact: true })
      .isVisible()
  )
    await page
      .getByRole("main")
      .getByRole("button", { name: "Letter menu", exact: true })
      .click();
  await page.getByRole("link", { name: "Orders & receipts" }).click();
  await expect(page.getByText("Download test receipt")).toHaveCount(0);
  await page.getByRole("link", { name: "Check payment status" }).click();
  await expect(
    page.getByRole("heading", { name: "Payment verified." }),
  ).toBeVisible();
  expect(checks).toBeGreaterThan(0);
  expect(charges).toBe(0);
});

test("ambassadors opt in before seeing earnings and confirm a credit purchase", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  let enrolled = false,
    spent = false;
  const priceVersionId = "1b3c4516-75fc-4409-8ae6-dc00a6cbe024";
  await page.route("**/api/referrals", async (route) => {
    const req = route.request();
    if (req.method() === "POST") {
      const body = req.postDataJSON();
      if (body.action === "enroll") {
        expect(body.accepted).toBe(true);
        enrolled = true;
      } else {
        expect(body).toMatchObject({
          action: "exchange",
          price: priceVersionId,
          currency: "NGN",
        });
        expect(body.key).toBeTruthy();
        spent = true;
      }
      return route.fulfill({ json: { credits: 12 } });
    }
    return route.fulfill({
      json: {
        enrolled,
        subscriptionState: "active",
        rateBps: 1000,
        eligibleBuyers: 0,
        acceptedTerms: enrolled,
        code: "amb-test",
        status: "active",
        settings: {
          directBps: 1000,
          holdDays: 14,
          attributionDays: 90,
          minPayoutMinor: 500000,
        },
        history: [],
        milestones: [],
        balances: [
          {
            currency: "NGN",
            eligible_sales_minor: 1000000,
            available_minor: spent ? 25000 : 100000,
            pending_minor: 0,
            paid_minor: 0,
            reversed_minor: 0,
          },
        ],
        packs: [
          {
            code: "wax-single",
            priceVersionId,
            currency: "NGN",
            amountMinor: 75000,
            credits: 10,
          },
        ],
      },
    });
  });
  await page.goto("/referrals");
  const join = page.getByRole("button", { name: "Create my referral link" });
  await expect(join).toBeDisabled();
  await expect(page.getByText("Earnings wallet")).toHaveCount(0);
  await page.getByRole("checkbox").check();
  await join.click();
  await expect(page.getByText("Earnings wallet")).toBeVisible();
  const buy = page.getByRole("button", { name: /Buy 12 letter credits/ });
  await buy.click();
  expect(spent).toBe(false);
  await page.getByRole("button", { name: "Confirm exchange" }).click();
  await expect(buy).toBeDisabled();
  expect(spent).toBe(true);
});
