import { test, expect } from "@playwright/test";
test("mobile pricing and experience selection, sharing and offline keepsake", async ({
  page,
}) => {
  test.setTimeout(180000);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/pricing");
  const totals = page.locator("[data-billing] strong");
  await expect(totals).toHaveText([/4,000$/, /18,900$/, /35,100$/]);
  await expect(page.locator("[data-billing]")).toHaveText(
    Array(3).fill(/Upfront for 3 months.*No automatic renewal/),
  );
  await page.getByRole("button", { name: "Pay monthly" }).click();
  await expect(
    page.locator("article").filter({ hasText: "Basic" }).first(),
  ).toContainText("1,500");
  await page
    .getByRole("group", { name: "Billing cycle" })
    .getByRole("button", { name: /Annual/ })
    .click();
  await expect(totals).toHaveText([/14,400$/, /67,200$/, /124,800$/]);
  await page.getByLabel("Currency").selectOption("USD");
  await expect(totals).toHaveText(["US$9.60", "US$48", "US$96"]);
  await page.getByRole("button", { name: /^3 Months/ }).click();
  await expect(totals).toHaveText(["US$2.70", "US$13.50", "US$27"]);
  await page.goto("/create?new=1");
  await expect(page.getByRole("searchbox")).toBeVisible();
  await expect(page.getByText(/Find an experience \(66\)/)).toBeVisible({
    timeout: 45000,
  });
  await page.getByRole("searchbox").fill("basic");
  const selected = page
    .locator("button[aria-pressed]")
    .filter({ has: page.locator("small") })
    .first();
  await selected.click();
  await expect(selected).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await page.getByLabel("Your name").fill("Ada");
  await page.getByLabel("Their name").fill("Ben");
  await page
    .getByLabel("Your message")
    .fill("Thank you for always turning up.");
  await page.getByLabel("Sign-off").fill("With love");
  await page.getByRole("button", { name: "Preview letter" }).click();
  await page.getByText("Personalise the cover").click();
  await page.getByLabel("Cover greeting").fill("Something for you");

  await page.getByRole("button", { name: "Create private link" }).click();
  const field = page.getByLabel("Private share link");
  await expect(field).toHaveValue(/\/open\//);
  await expect(
    page.getByRole("button", { name: "Share", exact: true }),
  ).toBeVisible();
  await page.goto(await field.inputValue());
  await expect(
    page.getByText("Something for you", { exact: true }).first(),
  ).toBeVisible();
  await page.getByRole("button", { name: /Read now/ }).click();
  for (const [name, file] of [
    ["Save as text", "Dearly-letter.txt"],
    ["Save interactive card", "Dearly-experience.html"],
  ]) {
    const download = page.waitForEvent("download");
    await page.getByRole("button", { name }).click();
    const saved = await download;
    expect(saved.suggestedFilename()).toBe(file);
    if (file.endsWith(".html")) {
      const path = (await saved.path()) + ".html";
      await saved.saveAs(path);
      const copy = await page.context().newPage();
      await copy.goto((await import("node:url")).pathToFileURL(path).href);
      await copy.locator("summary").click();
      await expect(copy.locator("article")).toContainText("Dear Ben,");
      await copy.locator("summary").click();
      await expect(copy.locator("article")).toBeHidden();
      await copy.close();
    }
  }
  await expect(
    page.getByRole("button", { name: "Share letter", exact: true }),
  ).toBeVisible();
  await page.getByText("Make a shareable GIF").click();
  await page
    .getByLabel("Caption", { exact: true })
    .fill("When the weekend arrives");
  await page.getByRole("button", { name: "Create GIF" }).click();
  const link = page.getByRole("link", { name: "Save GIF" });
  await expect(link).toBeVisible({ timeout: 30000 });
  const gif = page.waitForEvent("download");
  await link.click();
  const bytes = await (
    await import("node:fs/promises")
  ).readFile(await (await gif).path());
  expect(bytes.subarray(0, 6).toString()).toBe("GIF89a");
  expect(bytes.at(-1)).toBe(59);
});
