import { test, expect } from "@playwright/test";
test("a guest submits a suggestion, checks its status and cannot access the inbox", async ({
  page,
}) => {
  test.setTimeout(140000);
  await page.goto("/help#contact");
  const form = page.getByRole("region", { name: "Contact Dearly" });
  await form.getByRole("button", { name: "Suggest an idea" }).click();
  await form
    .getByRole("textbox", { name: /What would/ })
    .fill("Please make a garden of handwritten notes.");
  await form.getByRole("button", { name: "Send message" }).click();
  const code = form.locator("code");
  await expect(code).toHaveText(/^[0-9a-f]{40}$/);
  await form.getByRole("button", { name: "Check a reply" }).click();
  await form.getByRole("button", { name: "View reply" }).click();
  await expect(form.getByText(/No reply yet/)).toBeVisible();
  const admin = await page.request.post("/api/admin/support", {
    headers: { Origin: new URL(page.url()).origin },
    data: { action: "list", query: "", status: "", offset: 0 },
  });
  expect([401, 403, 503]).toContain(admin.status());
});
test("the book has an illustrated fallback when a cover image cannot be loaded", async ({
  page,
}) => {
  test.setTimeout(125000);
  await page.route("**/covers/**", (route) => route.abort());
  await page.goto("/examples?template=wax-seal");
  await page
    .getByRole("button", { name: "Break the seal", exact: true })
    .last()
    .click();
  await page.getByRole("button", { name: "Continue to cover" }).click();
  const cover = page.getByRole("button", { name: "Open letter", exact: true });
  await expect(cover.locator("svg").first()).toBeVisible();
  await expect(cover.locator("img")).toHaveCount(0);
  await cover.click();
  await page.getByRole("button", { name: "Read full letter" }).click();
  await expect(
    page.getByRole("heading", { name: "Dear Jordan," }),
  ).toBeVisible();
});
