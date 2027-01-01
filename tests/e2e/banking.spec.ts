import { test, expect } from "@playwright/test";
test("ambassador confirms a resolved account before requesting a withdrawal", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  let saved = false,
    reserved = false;
  await page.route("**/api/referrals**", (route) => {
    const r = route.request(),
      path = new URL(r.url()).pathname;
    if (path.endsWith("/bank")) {
      if (r.method() === "POST") {
        const v = r.postDataJSON();
        expect(v.account).toBe("1000000001");
        if (v.holder === "Example Holder") saved = true;
        return route.fulfill({ json: { holder: "Example Holder" } });
      }
      return route.fulfill({
        json: {
          mode: "test",
          payouts: true,
          banks: [{ name: "Example Bank", code: "057" }],
          account: saved
            ? {
                holder: "Example Holder",
                bank: "Example Bank",
                last4: "0001",
                mode: "test",
                changedAt: "2027-01-01T00:00:00Z",
              }
            : {},
        },
      });
    }
    if (r.method() === "POST") {
      expect(r.postDataJSON()).toEqual({
        action: "request_payout",
        amountMinor: 500000,
        changedAt: "2027-01-01T00:00:00Z",
        currency: "NGN",
      });
      reserved = true;
      return route.fulfill({ json: { ok: true } });
    }
    return route.fulfill({
      json: {
        enrolled: true,
        status: "active",
        acceptedTerms: true,
        subscriptionState: "active",
        eligibleBuyers: 2,
        rateBps: 1000,
        settings: { minPayoutMinor: 500000 },
        history: [],
        packs: [],
        milestones: [],
        balances: [
          {
            currency: "NGN",
            available_minor: reserved ? 0 : 500000,
            eligible_sales_minor: 5000000,
            pending_minor: 0,
            paid_minor: 0,
            reversed_minor: 0,
          },
        ],
      },
    });
  });
  await page.goto("/referrals");
  await page.getByText("Add bank account", { exact: true }).click();
  await page.getByRole("combobox").selectOption("057");
  await page.getByLabel("10-digit account number").fill("1000000001");
  await page.getByText("Verify account name").click();
  await expect(page.getByText("Example Holder")).toBeVisible();
  expect(saved).toBe(false);
  await page.getByText("Confirm and save account").click();
  await page.getByRole("button", { name: /Request payout/ }).click();
  expect(saved).toBe(true);
  expect(reserved).toBe(false);
  await page.getByText("Confirm withdrawal").click();
  await expect(page.getByText(/Payout requested/)).toBeVisible();
  expect(reserved).toBe(true);
});
