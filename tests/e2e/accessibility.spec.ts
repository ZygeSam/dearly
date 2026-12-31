import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
test("desktop/mobile visual and automated accessibility smoke", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 1024 });
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: /Some things/ }),
  ).toBeVisible();
  await page.screenshot({
    path: "test-results/visual/landing-desktop.png",
    fullPage: true,
  });
  const landing = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
    .analyze();
  expect(
    landing.violations.map((v) => ({
      id: v.id,
      nodes: v.nodes.map((n) => n.target),
    })),
  ).toEqual([]);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({
    path: "test-results/visual/landing-mobile.png",
    fullPage: true,
  });
  await page.goto("/create");
  await expect(
    page.getByRole("heading", { name: /Set the mood/ }),
  ).toBeVisible();
  await page.screenshot({
    path: "test-results/visual/editor-mobile.png",
    fullPage: true,
  });
  const editor = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
    .analyze();
  expect(
    editor.violations.map((v) => ({
      id: v.id,
      nodes: v.nodes.map((n) => n.target),
    })),
  ).toEqual([]);
  await page.goto("/examples?template=christmas-tree");
  await page
    .getByRole("button", { name: "Read now — skip the reveal" })
    .click();
  await expect(
    page.getByRole("heading", { name: "Dear Jordan," }),
  ).toBeVisible();
  await page.evaluate(async () => {
    await document.fonts.ready;
    await Promise.allSettled(
      document
        .getAnimations()
        .filter((a) => Number.isFinite(a.effect?.getComputedTiming().endTime))
        .map((a) => a.finished),
    );
  });
  await page.screenshot({
    path: "test-results/visual/reader-mobile.png",
    fullPage: true,
  });
  const reader = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
    .analyze();
  expect(
    reader.violations.map((v) => ({
      id: v.id,
      nodes: v.nodes.map((n) => n.target),
    })),
  ).toEqual([]);
});
