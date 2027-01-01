import { test, expect } from "@playwright/test";
for (const member of [false, true]) {
  test(
    (member ? "Member" : "Guest") +
      " can choose, save and change a sample plan only after exhaustion",
    async ({ page }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      let remaining = 1;
      const payments: string[] = [];
      await page.route("**/api/**", async (route) => {
        const path = new URL(route.request().url()).pathname;
        if (path.startsWith("/api/payments")) payments.push(path);
        const fixtures: Record<string, unknown> = {
          "/api/account": {
            enabled: true,
            signedIn: member,
            namespace: member ? "account:synthetic" : "guest",
            sessionExpired: false,
            claimAvailable: false,
          },
          "/api/letters": { items: [], nextCursor: null },
          "/api/catalogue": { items: [], checkoutEnabled: false },
          "/api/policy": { maxChars: 3000 },
          "/api/trials": { limit: 1, used: 1 - remaining, remaining },
        };
        await route.fulfill({ json: fixtures[path] ?? { ok: true } });
      });
      const path = member ? "/dashboard#wallet" : "/create?new=1";
      await page.goto(path);
      if (!member)
        await page
          .getByRole("button", { name: "Continue", exact: true })
          .click();
      await expect(
        page.getByText(/1 of 1 (free|member) letter remaining/),
      ).toBeVisible();
      const plans = page.getByRole("region", { name: "Pricing plans" });
      await expect(plans).toHaveCount(0);
      remaining = 0;
      await page.reload();
      if (!member) {
        const popup = page.getByRole("dialog");
        await expect(
          popup.getByRole("link", { name: "Register for one free letter" }),
        ).toHaveAttribute("href", "/account?intent=signup");
        await popup.getByRole("button", { name: "Keep writing" }).click();
      }
      await expect(plans.getByRole("radio")).toHaveCount(3);
      await plans.getByRole("radio", { name: /^5 letters/ }).check();
      await expect(plans.getByText(/Total for 5 letters/)).toContainText(
        "3,000",
      );
      await plans.getByRole("button", { name: "Save plan choice" }).click();
      await expect(plans.getByRole("status")).toContainText(
        "Saved for this tab",
      );
      await page.reload();
      await expect(
        plans.getByRole("radio", { name: /^5 letters/ }),
      ).toBeChecked();
      await plans.getByRole("radio", { name: /^15 letters/ }).check();
      await expect(plans.getByText(/Total for 15 letters/)).toContainText(
        "7,500",
      );
      expect(payments).toEqual([]);
      expect(
        await plans.evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
      ).toBe(true);
    },
  );
}

test("editor offers one pack selector instead of repeated pricing cards", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.route("**/api/**", async (route) => {
    const fixtures: Record<string, unknown> = {
      "/api/account": {
        enabled: true,
        signedIn: true,
        namespace: "account:synthetic",
        sessionExpired: false,
        claimAvailable: false,
      },
      "/api/reveals": { items: [] },
      "/api/policy": { maxChars: 3000 },
      "/api/trials": { limit: 1, used: 1, remaining: 0, credits: 0 },
      "/api/catalogue": {
        checkoutEnabled: true,
        items: [10, 50, 150].map((credits, i) => ({
          credits,
          template: "wax-seal",
          currency: "NGN",
          amountMinor: [75000, 300000, 750000][i],
          priceVersionId: "31ec16e8-1679-4d7a-9c35-2cc243bbb82" + i,
        })),
      },
    };
    await route.fulfill({
      json: fixtures[new URL(route.request().url()).pathname] ?? { ok: true },
    });
  });
  await page.goto("/create?new=1");
  const pack = page.getByLabel("Credit pack", { exact: true });
  await expect(pack).toBeVisible();
  await expect(pack.locator("option")).toHaveCount(3);
  await pack.selectOption({ index: 1 });
  await expect(page.getByRole("button", { name: "Review order" })).toHaveCount(
    1,
  );
  await expect(
    page.getByText(/letters before extras|More love to share/),
  ).toHaveCount(0);
  await page.getByRole("button", { name: "Review order" }).click();
  await expect(page).toHaveURL(/price=31ec16e8-1679-4d7a-9c35-2cc243bbb821/);
});
