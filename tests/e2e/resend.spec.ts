import { test, expect } from "@playwright/test";
test("an expired letter can be restored and shared without publishing a new draft", async ({
  page,
}) => {
  const id = "d8ad494d-b6bf-47c2-b633-0c08892f25aa",
    calls: string[] = [];
  await page.route("**/api/**", (route) => {
    const url = new URL(route.request().url());
    if (
      route.request().method() === "POST" &&
      url.pathname.startsWith("/api/letters")
    )
      calls.push(url.pathname + url.search);
    if (url.pathname === "/api/account")
      return route.fulfill({
        json: { signedIn: true, enabled: true, namespace: "account:example" },
      });
    if (url.pathname === "/api/addons")
      return route.fulfill({ json: { catalogue: [], attached: [] } });
    if (url.pathname.endsWith("/rotate"))
      return route.fulfill({
        json: {
          expiresAt: null,
          url: url.search ? undefined : "https://example.org/open/new",
        },
      });
    if (url.pathname.endsWith(id))
      return route.fulfill({
        json: {
          canRotate: true,
          letter: {
            id,
            status: "expired",
            template_key: "wax-seal",
            occasion: "gratitude",
            message_text: "Thanks for everything.",
            signoff: "Warmly",
            recipient_name: "Pat",
            sender_name: "Sam",
            expires_at: "2026-01-01T00:00:00Z",
          },
        },
      });
    return route.fulfill({ json: { items: [] } });
  });
  page.on("dialog", (d) => d.accept());
  await page.goto("/create/manage/" + id);
  await page.getByRole("button", { name: "Remove expiry for free" }).click();
  await expect(page.getByText(/Expiry removed/)).toBeVisible();
  await page
    .getByRole("button", { name: "Resend free with a new link" })
    .click();
  await expect(page.getByLabel("New private recipient link")).toHaveValue(
    "https://example.org/open/new",
  );
  expect(calls).toEqual([
    "/api/letters/" + id + "/rotate?mode=permanent",
    "/api/letters/" + id + "/rotate",
  ]);
});
