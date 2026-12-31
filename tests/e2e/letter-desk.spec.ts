import { test, expect } from "@playwright/test";
test("letter desk keeps filters across settings and separates account tools", async ({
  page,
}) => {
  test.setTimeout(120000);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.route("**/api/**", (route) => {
    const data: Record<string, unknown> = {
      "/api/account": {
        enabled: true,
        signedIn: true,
        namespace: "account:synthetic",
        sessionExpired: false,
        claimAvailable: false,
      },
      "/api/account/profile": { name: "Ada" },
      "/api/account/orders": { items: [], more: false },
      "/api/catalogue": { items: [] },
      "/api/trials": { limit: 1, used: 0, remaining: 1 },
      "/api/letters": {
        items: ["Maya", "David", "Helen"].map((recipient_name, i) => ({
          id: String(i),
          status: i === 1 ? "draft" : "published",
          recipient_name,
          template_key: "wax-seal",
          created_at: "2026-12-04",
          expires_at: null,
        })),
        nextCursor: null,
      },
    };
    return route.fulfill({
      json: data[new URL(route.request().url()).pathname] ?? {},
    });
  });
  await page.goto("/dashboard");
  const main = page.getByRole("main");
  await expect(main.getByRole("heading", { name: "Maya" })).toBeVisible();
  await expect(main.getByText("Order history & receipts")).toHaveCount(0);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await main.getByRole("button", { name: /Drafts/ }).click();
  await expect(main.getByText("David")).toBeVisible();
  await main.getByRole("link", { name: "Settings", exact: true }).click();
  await page.getByLabel("Hide names in the letter collection").check();
  await page.getByRole("button", { name: "Save preferences" }).click();
  await expect(page.getByText("Preferences saved.")).toBeVisible();
  await main.getByRole("link", { name: "Back to letters" }).click();
  await expect(
    main.getByRole("heading", { name: "Private letter" }),
  ).toHaveCount(1);
  await main.getByRole("button", { name: "Letter menu", exact: true }).click();
  await main.getByRole("link", { name: "Orders & receipts" }).click();
  await expect(main.getByText("Order history & receipts")).toBeVisible();
  await page.setViewportSize({ width: 1280, height: 840 });
  await page
    .getByRole("navigation", { name: "Letter management" })
    .getByText("My letters")
    .click();
  await expect(main.getByText("Review draft")).toBeVisible();
  await main.getByRole("button", { name: /All / }).click();
  await expect(
    main.getByRole("heading", { name: "Private letter" }),
  ).toHaveCount(3);
});
