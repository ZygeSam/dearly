import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
test("mobile gallery offers the included fallback to a guest choosing a paid experience", async ({
  page,
}) => {
  test.setTimeout(150000);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/reveals");
  await expect(page.getByRole("button", { name: /^Preview / })).toHaveCount(63);
  await page.getByRole("searchbox").fill("bottle");
  await page
    .getByRole("button", { name: /Preview Message in a Bottle/ })
    .click();
  const modal = page.getByRole("dialog");
  await modal
    .getByRole("button", { name: "Uncork the bottle", exact: true })
    .click();
  await modal.getByRole("button",{name:"Continue to cover"}).click();
  await modal.getByRole("button", { name: "Open my letter" }).click();
  await page.getByRole("button", { name: "Read full letter" }).click();
  await expect(modal.getByRole("heading", { name: "Dear Ada," })).toBeVisible();
  await modal.getByRole("button", { name: "Replay reveal" }).click();
  await page.keyboard.press("Escape");
  await expect(modal).toBeHidden();
  await page.getByRole("searchbox").fill("seal");
  await page.getByLabel("Basic only").check();
  await page.getByRole("button", { name: "Preview Break the Seal" }).click();
  await modal.getByRole("button", { name: "Use in a letter" }).click();
  await expect(
    page.getByText(/Opening selected: Break the Seal/),
  ).toBeVisible();
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByLabel("Your name").fill("Ada");
  await page.getByLabel("Their name").fill("Sam");
  await page.getByLabel("Your message").fill("A letter to test the opening.");
  await page.getByRole("button", { name: "Preview letter" }).click();
  await expect(
    page.getByText(/Paid reveals require a member account/),
  ).toBeVisible();
  await page.getByRole("button", { name: "Use the original opening" }).click();
  await page.getByRole("button", { name: "Publish free letter" }).click();
  const link = page.getByRole("textbox", { name: "Private share link" });
  await expect(link).toHaveValue(/\/open\//);
  await page.goto(await link.inputValue());
  await expect(page.locator(".reveal-art-button .envelope")).toBeVisible();
  await page
    .getByRole("button", { name: "Break the seal", exact: true })
    .click();
  await page.getByRole("button",{name:"Continue to cover"}).click();
  await page.getByRole("button", { name: "Open my letter" }).click();
  await page.getByRole("button", { name: "Read full letter" }).click();
  await expect(page.getByRole("heading", { name: "Dear Sam," })).toBeVisible();
});
test("gallery fits narrow screens, respects reduced motion and restores keyboard focus", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setViewportSize({ width: 320, height: 720 });
  await page.goto("/reveals");
  const trigger = page.getByRole("button", {
    name: /Preview The Royal Dispatch/,
  });
  await trigger.click();
  await page
    .getByRole("button", { name: "Receive the dispatch", exact: true })
    .click();
  await page.getByRole("button",{name:"Continue to cover"}).click();
  await page.getByRole("button", { name: "Open my letter" }).click();
  await page.getByRole("button", { name: "Read full letter" }).click();
  await expect(page.getByRole("heading", { name: "Dear Ada," })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(trigger).toBeFocused();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  const scan = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
    .analyze();
  expect(scan.violations.map((v) => v.id)).toEqual([]);
});

test("sample stationery selection follows the writer into a fresh draft", async ({
  page,
}) => {
  await page.goto("/examples?template=frosted-window");
  await page.getByRole("link", { name: "Write your own letter" }).click();
  await expect(
    page.getByRole("button", { name: /Frosted Window/ }),
  ).toHaveAttribute("aria-pressed", "true");
});
