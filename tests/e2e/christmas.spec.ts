import { test, expect } from "@playwright/test";
import themes from "../../src/components/christmas.json";
test("Christmas cards open on mobile with reduced motion", async ({ page }) => {
  test.setTimeout(120000);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/reveals?collection=christmas", {
    waitUntil: "domcontentloaded",
    timeout: 60000,
  });
  await expect(page.getByRole("button", { name: /^Preview / })).toHaveCount(20);
  const d = page.getByRole("dialog");
  for (const t of themes) {
    await page
      .getByRole("button", { name: "Preview " + t.name, exact: true })
      .click();
    const scene = d.locator('[data-christmas="' + t.key + '"]');
    await scene.waitFor();
    if (await d.evaluate((el) => el.scrollWidth > el.clientWidth + 1))
      throw Error(t.name + " overflow");
    if (t.mode === "slide") await scene.getByRole("slider").press("End");
    else if (t.mode === "rub") {
      const canvas = scene.locator("canvas");
      await canvas.scrollIntoViewIfNeeded();
      const r = await canvas.boundingBox();
      if (!r) throw new Error("Frost canvas is hidden");
      await page.mouse.move(r.x + 15, r.y + 18);
      await page.mouse.down();
      await page.mouse.move(r.x + r.width - 15, r.y + r.height - 18, {
        steps: 32,
      });
      await page.mouse.up();
      await expect(scene.getByText("Continue to cover")).toHaveCount(0);
      for (let i = 0; i < 3; i++)
        await scene
          .getByRole("button", { name: "Clear the frost" })
          .first()
          .click();
    } else
      for (const c of t.mode === "choose" ? t.choices.slice(0, 1) : t.choices)
        await scene.getByRole("button", { name: c, exact: true }).click();
    await scene.getByText("Continue to cover").click();
    await d.getByRole("button", { name: "Open letter", exact: true }).click();
    await page.getByRole("button", { name: "Read full letter" }).click();
    await d.getByRole("heading", { name: "Dear Ada," }).waitFor();
    await page.keyboard.press("Escape");
    await d.waitFor({ state: "hidden" });
  }
});
