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
  const go = page.getByRole("button", { name: "Continue to cover" });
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
  await go.click();
  await page.getByRole("button", { name: "Open my letter" }).click();
  const book = page.locator("[data-spread=true]");
  const read = page.getByRole("button", { name: "Read full letter" });
  await expect(read).toBeVisible();
  await expect.poll(async()=>{const rect=await book.boundingBox();return rect!.x-rect!.width;}).toBeGreaterThanOrEqual(0);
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
    const go = page.getByRole("button", { name: "Continue to cover" });
    for (let i = 0; i < n; i++) {
      await expect(go).toHaveCount(0);
      await page.getByRole("button", { name: action, exact: true }).click();
    }
    await page.waitForTimeout(1400);
    await go.click();
    await page.getByRole("button", { name: "Open my letter" }).click();
    await expect(
      page.getByRole("button", { name: "Read full letter" }),
    ).toBeVisible();
  });
}
