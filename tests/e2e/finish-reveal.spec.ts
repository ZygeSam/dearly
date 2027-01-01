import { test, expect } from "@playwright/test";
test("wiping waits for full coverage and release, then the reader chooses when to turn the cover", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/examples?template=frosted-window");
  const canvas = page.locator(".reveal-art-button canvas");
  await canvas.scrollIntoViewIfNeeded();
  await page.waitForTimeout(1000);
  const r = await canvas.boundingBox();
  if (!r) throw Error("No glass");
  const go = page.getByRole("button", { name: "Open letter", exact: true });
  const point = (x: number, y: number) =>
    page.mouse.move(r.x + x * r.width, r.y + y * r.height, { steps: 6 });
  await point(0.01, 0.05);
  await page.mouse.down();
  for (let i = 0; i < 3; i++) await point(i % 2 ? 0.01 : 0.99, i * 0.16 + 0.05);
  await page.mouse.up();
  await expect(go).toHaveCount(0);
  await point(0.01, 0.05);
  await page.mouse.down();
  for (let i = 0; i < 8; i++) {
    await point(i % 2 ? 0.99 : 0.01, 0.05 + i * 0.13);
    await point(i % 2 ? 0.01 : 0.99, 0.05 + i * 0.13);
  }
  await expect(go).toHaveCount(0);
  await page.mouse.up();
  await expect(go).toBeVisible();
  await page.waitForTimeout(1400);
  await expect(go).toBeVisible();
  await page.getByRole("button", { name: "Open my letter" }).click();
  const book = page.locator("[data-spread=true]");
  const read = page.getByRole("button", { name: "Read full letter" });
  await expect(read).toBeVisible();
  await expect
    .poll(async () => {
      const rect = await book.boundingBox();
      return rect!.x - rect!.width;
    })
    .toBeGreaterThanOrEqual(0);
  await book
    .locator("..")
    .screenshot({ path: test.info().outputPath("book.png") });
  await read.click();
  await expect(
    page.getByRole("heading", { name: "Dear Jordan," }),
  ).toBeVisible();
});
for (const [template, action, n] of [
  ["wax-seal", "Break the seal", 1],
  ["christmas-tree", "Light the tree", 3],
] as const) {
  test(template + " waits for the reader", async ({ page }) => {
    await page.goto("/examples?template=" + template);
    const go = page.getByRole("button", { name: "Open letter", exact: true });
    for (let i = 0; i < n; i++) {
      await expect(go).toHaveCount(0);
      await page.getByRole("button", { name: action, exact: true }).click();
    }
    await page.waitForTimeout(1400);
    await expect(go).toBeVisible();
    await page.getByRole("button", { name: "Open my letter" }).click();
    await expect(
      page.getByRole("button", { name: "Read full letter" }),
    ).toBeVisible();
  });
}

test("royal scenes keep distinct artwork through the transition into their books", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/reveals");
  const dialog = page.getByRole("dialog", { name: "Reveal preview" });
  const paths = new Set<string>();
  for (const [title, key, action] of [
    ["Palace Gates", "palace-gates", "Open the gates"],
    ["Crown Ceremony", "crown-ceremony", "Lift the crown"],
    ["Royal Dispatch", "royal-dispatch", "Receive the dispatch"],
  ]) {
    await page.getByRole("searchbox").fill(title);
    const preview = page.getByRole("button", { name: /^Preview / });
    await expect(preview).toHaveCount(1);
    await preview.click();
    const art = dialog.locator(".reveal-art-button");
    const scene = art.locator("[data-art='" + key + "']");
    await expect(scene).toBeVisible();
    paths.add(
      await scene.evaluate((el) =>
        Array.from(el.querySelectorAll("path"), (p) =>
          p.getAttribute("d"),
        ).join(" "),
      ),
    );
    await dialog.getByRole("button", { name: action, exact: true }).click();
    const book = dialog.getByRole("button", {
      name: "Open letter",
      exact: true,
    });
    await page.waitForTimeout(800);
    if (await art.count())
      expect(
        await art.evaluateAll((els) =>
          els.every((el) => Number(getComputedStyle(el).opacity) > 0.9),
        ),
      ).toBe(true);
    await expect(book.locator("[data-art='" + key + "']")).toBeVisible();
    await expect(dialog.getByText("Continue to cover")).toHaveCount(0);
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
  }
  expect(paths.size).toBe(3);
});
