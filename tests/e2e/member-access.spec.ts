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
  await p.goto("/referrals");
  await expect(p.getByText("Join as an ambassador")).toBeVisible({
    timeout: 15000,
  });
  await expect(p.getByText("Earnings wallet")).toHaveCount(0);
  enrolled = true;
  await p.reload();
  await expect(p.getByText("Earnings wallet")).toBeVisible({ timeout: 15000 });
  await p.goto("/dashboard");
  await expect(p.getByText("Ambassador programme")).toBeVisible({
    timeout: 15000,
  });
});
