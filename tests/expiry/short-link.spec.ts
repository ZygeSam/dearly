import { test, expect } from "@playwright/test";
test("operator-configured seconds appear in preview and expire an anonymous recipient link", async ({
  page,
  browser,
}) => {
  await page.request.get("/api/public/letters/" + "x".repeat(43));
  await page.request.get("/open/" + "x".repeat(43));
  await page.goto("/create");
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByLabel("Your name").fill("Synthetic sender");
  await page.getByLabel("Their name").fill("Synthetic recipient");
  await page.getByLabel("Your message").fill("Short-lived hello.");
  await page.getByRole("button", { name: "Preview letter" }).click();
  await expect(
    page.getByText(/Free letters expire after 15 seconds/),
  ).toBeVisible();
  await page.getByRole("button", { name: "Publish free letter" }).click();
  const share = page.getByRole("textbox", { name: "Private share link" });
  await expect(share).toHaveValue(/\/open\//);
  const url = await share.inputValue();
  const other = await browser.newContext();
  try {
    const recipient = await other.newPage();
    await recipient.goto(url);
    await expect(
      recipient.getByRole("heading", {
        name: /Something for Synthetic recipient/,
      }),
    ).toBeVisible();
    await recipient
      .getByRole("button", { name: "Read now — skip the reveal" })
      .click();
    await expect(
      recipient.getByText("Short-lived hello.", { exact: true }),
    ).toBeVisible();
    await expect
      .poll(
        async () =>
          (
            await other.request.get(
              url.replace("/open/", "/api/public/letters/"),
            )
          ).status(),
        { timeout: 30000, intervals: [1000] },
      )
      .toBe(404);
    await recipient.reload();
    await expect(
      recipient.getByRole("heading", { name: "This letter is unavailable." }),
    ).toBeVisible();
    await page.goto("/dashboard");
    await expect(
      page.getByRole("heading", { name: "Your letters are private." }),
    ).toBeVisible();
  } finally {
    await other.close();
  }
});
