import { test, expect } from "@playwright/test";
const paths = [
  [
    "A Thousand Roses",
    "Unlock the garden",
    "A quiet evening",
    "Press this rose",
    "Lift the rosebound letter",
  ],
  [
    "North Pole Express",
    "Punch my ticket",
    "Pull the stop cord",
    "Collect the parcel",
  ],
  [
    "The Museum of Kindness",
    "The warm cup",
    "The photograph",
    "The note",
    "Continue (3/3)",
    "Unveil the last exhibit",
  ],
];
for (const [index, [name, ...steps]] of paths.entries()) {
  test(name + " through a private link", async ({ page }) => {
    test.skip(
      process.env.DEARLY_REVIEW_WORLDS !== "1",
      "Requires the isolated no-charge catalogue fixture",
    );
    test.setTimeout(170000);
    await page.setViewportSize(
      index === 1 ? { width: 1280, height: 840 } : { width: 390, height: 844 },
    );
    if (index === 2) await page.emulateMedia({ reducedMotion: "reduce" });
    const message =
      "Thank you for being here. I remember that morning, every single detail.\n\n".repeat(
        [1, 12, 35][index],
      ) + "Always.";
    await page.goto("/create?new=1");
    await page.getByRole("searchbox").fill(name);
    await page.getByRole("button", { name: new RegExp(name) }).click();
    const click = (name: string) =>
      page.getByRole("button", { name, exact: true }).click({ timeout: 24000 });
    await click("Continue");
    await page.getByLabel("Your name").fill("Ada");
    await page.getByLabel("Their name").fill("Ben");
    await page.getByLabel("Your message").fill(message);
    await page.getByLabel("Sign-off").fill("With love");
    await click("Preview letter");

    await click("Create private link");
    const field = page.getByLabel("Private share link");
    await expect(field).toHaveValue(/\/open\//);
    await page.goto(await field.inputValue());
    await expect(
      page.getByRole("heading", { name, exact: true }),
    ).toBeVisible();
    for (const label of steps) await click(label);
    const c = page.getByRole("button", { name: "Open letter", exact: true });
    await c.waitFor();
    if (index === 0) {
      const r = (await c.boundingBox())!;
      for (const dx of [16, 120]) {
        await page.mouse.move(r.x + r.width * 0.75, r.y + 92);
        await page.mouse.down();
        await page.mouse.move(r.x + r.width * 0.75 - dx, r.y + 92, {
          steps: 5,
        });
        await page.mouse.up();
        if (dx === 16) await expect(c).toBeVisible();
      }
    } else if (index === 1) await c.press("Enter");
    else await click("Open my letter");
    await click("Read full letter");
    const paper = page.getByRole("region", { name: "Letter text" });
    await expect(paper).toBeVisible();
    if (index) {
      await click("Scroll");
      expect(await paper.locator(".letter-message").textContent()).toBe(message);
      await paper.evaluate((e) => (e.scrollTop = e.scrollHeight));
      await expect(paper.locator(".letter-signoff")).toBeInViewport();
      await click("Pages");
      await expect(page.getByText(/Page 1 of [0-9]+/)).toBeVisible();
      let assembled = "";
      for (let i = 0; i < 12; i++) {
        assembled += await paper.locator(".letter-message").textContent();
        if (
          await page
            .getByRole("button", { name: "Next", exact: true })
            .isDisabled()
        )
          break;
        await click("Next");
      }
      expect(assembled).toBe(message);
      await expect(paper.locator(".letter-signoff")).toContainText("Ada");
      await click("Previous");
      await click("Scroll");
    }
    await click("Replay reveal");
    await expect(
      page.getByRole("button", { name: steps[0], exact: true }),
    ).toBeVisible();
    await page.getByRole("button", { name: /Read now/ }).click();
    await expect(paper).toBeVisible();
  });
}
