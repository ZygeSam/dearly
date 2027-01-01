import { test, expect } from "@playwright/test";
for (const width of [375, 1080, 1440]) {
  test("menu keyboard and link navigation at " + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 780 });
    await page.route("**/api/**", (route) =>
      route.fulfill({ json: { items: [], signedIn: true } }),
    );
    await page.goto("/");
    const menu = page.getByRole("button", { name: "Menu", exact: true });
    if (width >= 1080) {
      await expect(menu).toBeHidden();
      const nav = page.getByRole("navigation", { name: "Main navigation" });
      await expect(nav.getByRole("link", { name: "My letters" })).toBeVisible();
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBe(true);
      const more = nav.getByText("More", { exact: true });
      await more.click();
      const groups = nav.getByRole("link", { name: "Groups" });
      await expect(groups).toBeVisible();
      await groups.focus();
      await page.keyboard.press("Escape");
      await expect(more).toBeFocused();
      await expect(groups).toBeHidden();
      await nav.getByRole("link", { name: "Experiences" }).click();
      await expect(page).toHaveURL(/#experiences$/);
      return;
    }
    await menu.click();
    const dialog = page.getByRole("dialog", { name: "Site menu" });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole("link")).toHaveCount(9);
    await expect(dialog.getByRole("link", { name: "Referrals" })).toBeVisible();
    await expect(
      dialog.getByRole("link", { name: "Help & feedback" }),
    ).toBeVisible();
    await expect(dialog).toHaveCSS("height", width === 375 ? "525px" : "565px");
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(menu).toBeFocused();
    await page.emulateMedia({ reducedMotion: "reduce" });
    await menu.click();
    await dialog.getByRole("link", { name: "Experiences" }).click();
    await expect(page).toHaveURL(/#experiences$/);
    await expect(dialog).toBeHidden();
  });
}

for (const width of [390, 1080]) {
  test("member can cancel or confirm logout at " + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    let signedIn = true,
      posts = 0;
    await page.route("**/api/account", (route) =>
      route.fulfill({
        json: {
          enabled: true,
          signedIn,
          namespace: signedIn ? "account:synthetic" : "guest",
        },
      }),
    );
    await page.route("**/api/account/logout", (route) => {
      expect(route.request().method()).toBe("POST");
      expect(route.request().headers()["x-dearly-draft-context"]).toBe(
        "account:synthetic",
      );
      posts++;
      signedIn = false;
      return route.fulfill({ json: { ok: true } });
    });
    await page.goto("/pricing");
    await expect(page.locator(".header-account")).toHaveText("Your account");
    if (width < 1080)
      await page.getByRole("button", { name: "Menu", exact: true }).click();
    const logout = page.getByRole("button", { name: "Log out", exact: true });
    page.once("dialog", (dialog) => dialog.dismiss());
    await logout.click();
    await expect(logout).toBeEnabled();
    expect(posts).toBe(0);
    page.once("dialog", (dialog) => dialog.accept());
    await logout.click();
    await expect(page).toHaveURL(/account\?intent=signin$/);
    await expect(page.locator(".header-account")).toHaveText(
      "Sign in / Create account",
    );
    await expect(page.locator(".member-logout")).toHaveCount(0);
    expect(posts).toBe(1);
  });
}
