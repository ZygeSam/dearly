import { test, expect } from "@playwright/test";
test("gallery survives a catalogue outage and recovers without reloading", async ({
  page,
}) => {
  let loads = 0,
    blocked = true;
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("load", () => loads++);
  await page.route("**/api/reveals", (route) =>
    blocked
      ? route.fulfill({ status: 503, json: { error: "service_unavailable" } })
      : route.continue(),
  );
  const response = await page.goto("/reveals");
  expect(response?.status()).toBe(200);
  await expect(
    page.getByRole("button", { name: "Retry catalogue" }),
  ).toBeVisible();
  await page.getByRole("searchbox").fill("bottle");
  await page
    .getByRole("button", { name: /Preview Message in a Bottle/ })
    .click();
  const dialog = page.getByRole("dialog");
  await dialog
    .getByRole("button", { name: "Uncork the bottle", exact: true })
    .click();
  await dialog.getByRole("button",{name:"Continue to cover"}).click();
  await dialog
    .getByRole("button", { name: "Open letter", exact: true })
    .click();
  await dialog.getByRole("button", { name: "Read full letter" }).click();
  await expect(
    dialog.getByRole("heading", { name: "Dear Ada," }),
  ).toBeVisible();
  await expect(
    dialog.getByRole("button", { name: "Use in a letter" }),
  ).toHaveCount(0);
  blocked = false;
  await dialog.getByRole("button", { name: "Retry catalogue" }).click();
  await expect(
    dialog.getByRole("button", { name: "Use in a letter" }),
  ).toBeVisible();
  await expect(
    dialog.getByRole("heading", { name: "Dear Ada," }),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("searchbox")).toHaveValue("bottle");
  if (process.env.DEARLY_OBSERVE_RELOAD) await page.waitForTimeout(18000);
  expect(loads).toBe(1);
  expect(errors).toEqual([]);
});
