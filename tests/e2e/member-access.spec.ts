import { test, expect } from "@playwright/test";
test("signed-in archive survives plan expiry and ambassador navigation respects consent", async ({
  page: p,
}) => {
  test.setTimeout(90000);
  let enrolled = false;
  await p.route("**/api/**", (route) => {
    const url = new URL(route.request().url()).pathname.split("/").pop();
    const data: Record<string, unknown> = {
      account: {
        enabled: true,
        signedIn: true,
        namespace: "account:synthetic",
        sessionExpired: false,
        claimAvailable: false,
      },
      trials: {
        limit: 1,
        used: 1,
        remaining: 0,
        access: { plan: null, purchased: false },
      },
      letters: {
        items: [
          {
            id: "123",
            recipient_name: "Saved example",
            template_key: "wax-seal",
            created_at: "2026-11-24",
            status: "published",
          },
        ],
        nextCursor: null,
      },
      referrals: {
        enrolled,
        subscriptionState: enrolled ? "paused" : "free",
        rateBps: 1000,
        eligibleBuyers: 0,
        referredUsers: enrolled ? 4 : 0,
        lastReferralAt: enrolled ? "2026-11-15T12:00:00Z" : null,
        acceptedTerms: enrolled,
        settings: { directBps: 500, holdDays: 7, attributionDays: 30 },
        balances: [],
        history: [],
        milestones: [],
        packs: [],
        code: "demo123",
        status: "active",
      },
      progression: {
        tracks: ["appreciation", "kindness", "community"].map((track) => ({
          track,
          totalXp: 15,
          level: 1,
          currentLevelXp: 0,
          nextLevelXp: 30,
        })),
        streaks: [],
        badges: [
          {
            code: "first_words",
            name: "First Words",
            description: "Published your first appreciation letter.",
            track: "appreciation",
          },
        ],
        challenges: [
          {
            name: "7 Days of Appreciation",
            code: "seven",
            track: "appreciation",
            progress: 2,
            goalDays: 7,
            xpReward: 50,
          },
        ],
      },
    };
    const json = data[url ?? ""] || { items: [] };
    return route.fulfill({ json });
  });

  await p.goto("/dashboard");
  await expect(p.getByText("Saved example")).toBeVisible({ timeout: 25000 });
  await expect(p.getByText("Ambassador programme")).toHaveCount(0);
  await p
    .getByRole("navigation", { name: "Main navigation" })
    .getByRole("link", { name: "Referrals" })
    .click();
  await expect(p.getByText("None yet", { exact: true })).toBeVisible();
  await expect(p.getByText("Total withdrawn")).toHaveCount(0);
  await expect(
    p.getByText("Monetization is available with every paid plan"),
  ).toBeVisible({
    timeout: 15000,
  });
  await expect(p.getByText("Earnings wallet")).toHaveCount(0);
  await expect(
    p.getByRole("button", { name: "Create my referral link" }),
  ).toHaveCount(0);
  enrolled = true;
  await p.reload();
  await expect(p.getByText("Earnings wallet")).toBeVisible({ timeout: 15000 });
  await expect(p.getByText("Total withdrawn")).toBeVisible();
  await expect(p.getByText("Current balance", { exact: true })).toBeVisible();
  await expect(p.getByText("Cash withdrawals are paused")).toBeVisible();
  await p.goto("/dashboard");
  await expect(p.getByText("Ambassador programme")).toBeVisible({
    timeout: 15000,
  });
});
