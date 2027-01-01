import { test, expect } from "@playwright/test";

const url = "/open/group/demoletterpreview1234";
const invite = {
  id: "demo",
  title: "Thank you",
  recipientName: "Cinderella",
  occasion: "gratitude",
  spotsRemaining: 50,
};

test("mobile contribution retains a failed draft and offers a separate letter", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  let posts = 0;
  let release!: () => void;
  const ready = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route("**/api/public/groups/**", async (route) => {
    if (route.request().method() === "POST") {
      return ++posts === 1
        ? route.fulfill({ status: 503, json: { error: "service_unavailable" } })
        : route.fulfill({ json: { ok: true } });
    }
    await ready;
    await route.fulfill({ json: { invite } });
  });
  await signedIn(page);
  await page.goto(url + "?mode=invite", { waitUntil: "domcontentloaded" });
  try {
    await expect(
      page.locator('[data-motion="post"] svg path').first(),
    ).toBeAttached();
  } finally {
    release();
  }
  await page.getByLabel("Your name").fill("Hilary");
  const note = page.getByLabel("Your message");
  await note.fill("Thank you for making me feel at home.");
  const link = page.getByRole("link", { name: "Write your own letter" });
  await expect(link).toHaveAttribute("target", "_blank");
  await expect(link).toHaveAttribute("href", "/create?new=1&source=group");
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  const send = page.getByRole("button", { name: "Submit contribution" });
  await send.click();
  await expect(page.locator("form [role=alert]")).toBeVisible();
  await expect(note).toHaveValue("Thank you for making me feel at home.");
  await send.click();
  await expect(page.getByText("Your note is in.")).toBeVisible();
  await expect(
    page.locator('[data-motion="confetti"] svg path').first(),
  ).toBeAttached();
  await expect(page.getByLabel("Banner advertisement")).toBeVisible();
  await expect(page.getByLabel("Dearly advertisement")).toHaveCount(0);
  await expect(link).toBeVisible();
  await page.getByRole("button", { name: /Add another note/ }).click();
  await expect(note).toHaveValue("");
  await expect(page.getByLabel("Your name")).toHaveValue("");
  await page.getByLabel("Your name").fill("Hilary");
  await note.fill("I also loved your graduation speech.");
  await send.click();
  await expect(page.getByText("Your note is in.")).toBeVisible();
  expect(posts).toBe(3);
});
test("published letters show only the banner with reduced motion", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.route("**/api/public/groups/**", (route) =>
    route.fulfill({
      json: {
        group: {
          ...invite,
          contributions: [
            { displayName: "Hilary", message: "A beautiful memory" },
          ],
        },
      },
    }),
  );
  await page.goto(url);
  await expect(page.getByText("A beautiful memory")).toHaveCount(0);
  await page.getByRole("button", { name: "Open group letter" }).click();
  await expect(page.getByText("A beautiful memory")).toBeVisible();
  await expect(page.getByLabel("Dearly advertisement")).toHaveCount(0);
  await expect(page.getByLabel("Banner advertisement")).toBeVisible();
  await expect(page.locator("[data-motion] svg")).toHaveCount(0);
});

test("conversion ad sits above the persistent banner only on active invites", async ({
  page,
}) => {
  const banner = page.getByLabel("Banner advertisement");
  await page.route("**/api/public/groups/**", (route) =>
    route.fulfill({ json: { invite } }),
  );
  await signedIn(page);
  await page.goto(url + "?mode=invite");
  const promo = page.getByLabel("Dearly advertisement");
  await expect(promo).toBeVisible();
  await expect(banner).toBeVisible();
  expect((await promo.boundingBox())!.y).toBeLessThan(
    (await banner.boundingBox())!.y,
  );
  const upper = page.getByLabel("Sponsored placement");
  await expect(upper).toBeVisible();
  expect((await promo.boundingBox())!.y).toBeLessThan(
    (await upper.boundingBox())!.y,
  );
  expect((await upper.boundingBox())!.y).toBeLessThan(
    (await banner.boundingBox())!.y,
  );
  await page.getByLabel("Dismiss advertisement").click();
  await expect(promo).toHaveCount(0);
  await expect(banner).toBeVisible();
  await page.goto("/legal/privacy");
  await expect(banner).toBeVisible();
  await expect(promo).toHaveCount(0);
});

test("reader switches between notes and the full letter", async ({ page }) => {
  await page.route("**/api/public/groups/**", (route) =>
    route.fulfill({
      json: {
        group: {
          ...invite,
          contributions: [
            { displayName: "Alex", message: "First memory" },
            { displayName: "Tess", message: "Second memory" },
          ],
        },
      },
    }),
  );
  await page.goto(url);
  await expect(page.getByText("First memory")).toHaveCount(0);
  await page.getByRole("button", { name: "Open group letter" }).click();
  await page.getByRole("button", { name: "Next note" }).click();
  await expect(page.getByText("Second memory")).toBeVisible();
  await expect(page.getByText("First memory")).toHaveCount(0);
  await page.getByRole("button", { name: "Read all" }).click();
  await expect(page.getByText("First memory")).toBeVisible();
  await expect(page.locator('[data-motion="hearts"] svg')).toBeAttached();
  await page.getByText("Replay reveal").click();
  await page.getByText("Skip reveal").click();
  await expect(page.getByText("First memory")).toBeVisible();
});
test("organiser controls follow group status across reloads", async ({
  page,
  context,
}) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  const group = {
    ...invite,
    status: "collecting",
    approved: 1,
    pending: 0,
    inviteExpiresAt: "2030-01-01",
  };
  page.on("dialog", (d) => d.accept());
  await page.route("**/api/groups*", (route) => {
    const r = route.request();
    if (r.method() === "POST") {
      group.status = (
        {
          publish: "published",
          unpublish: "collecting",
          revoke: "revoked",
        } as Record<string, string>
      )[r.postDataJSON().action];
      return route.fulfill({ json: { ok: true } });
    }
    return route.fulfill({
      json: r.url().includes("?id=")
        ? {
            group,
            link: "https://example.test/" + group.status,
            contributions: [
              {
                id: "test",
                displayName: "Tess",
                visibility: "approved",
                message: "A memory",
              },
            ],
          }
        : { items: [group] },
    });
  });
  const click = (name: string) =>
    page.getByRole("button", { name, exact: true }).click();
  await signedIn(page);
  await page.goto("/groups");
  await click("Manage");
  await click("Copy invite link");
  await expect(page.getByText("Link copied.")).toBeVisible();
  await click("Publish letter");
  await expect(page.getByText("Copy reading link")).toBeVisible();
  await page.reload();
  await click("Manage");
  await click("Copy reading link");
  await expect
    .poll(() => page.evaluate(() => navigator.clipboard.readText()))
    .toBe("https://example.test/published");
  await click("Unpublish");
  await expect(page.getByText("Copy invite link")).toBeVisible();
  await click("Revoke");
  await expect(page.getByText(/Revoked permanently/)).toBeVisible();
  await expect(page.getByLabel("Group link")).toHaveCount(0);
});

test("the banner alone can be framed by Dearly", async ({ request }) => {
  const banner = await request.get("/sponsor-frame?unit=mobile");
  expect(banner.headers()["x-frame-options"]).toBe("SAMEORIGIN");
  expect(banner.headers()["content-security-policy"]).toContain(
    "frame-ancestors 'self'",
  );
  const page = await request.get("/pricing");
  expect(page.headers()["x-frame-options"]).toBe("DENY");
  expect(page.headers()["content-security-policy"]).toContain(
    "frame-ancestors 'none'",
  );
});

async function signedIn(page: import("@playwright/test").Page) {
  await page.route("**/api/account", (route) =>
    route.fulfill({
      json: { signedIn: true, enabled: true, namespace: "account:member" },
    }),
  );
}
test("guests cannot manage groups or enterprise or submit notes", async ({
  page,
  request,
  baseURL,
}) => {
  for (const path of ["/groups", "/enterprise", url + "?mode=invite"]) {
    await page.goto(path);
    await expect(
      page.getByRole("heading", { name: /Sign in to/ }),
    ).toBeVisible();
    await expect(
      page.locator(
        'main form,main textarea,nav a[href="/groups"],nav a[href="/enterprise"]',
      ),
    ).toHaveCount(0);
  }
  for (const path of [
    "/api/groups",
    "/api/enterprise",
    "/api/public/groups/demoletterpreview1234?mode=invite",
  ]) {
    expect((await request.get(path)).status()).toBe(401);
    expect(
      (
        await request.post(path.split("?")[0], {
          headers: { Origin: baseURL! },
          data: { displayName: "Guest", message: "Test note" },
        })
      ).status(),
    ).toBe(401);
  }
});
