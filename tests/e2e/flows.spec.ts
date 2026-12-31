import { test, expect, type Page } from "@playwright/test";
async function expectRecipientOnly(page: Page) {
  await expect(page.locator(".recipient-shell main")).toBeVisible();
  await expect(
    page.getByRole("navigation", { name: "Main navigation" }),
  ).toHaveCount(0);
  await expect(page.locator('a[href="/dashboard"]')).toHaveCount(0);
  await expect(page.locator('a[href^="/account"]')).toHaveCount(0);
  await expect(
    page.getByRole("link", { name: "Create a letter", exact: true }),
  ).toHaveCount(0);
}
test("guest mobile letter lifecycle, ownership, report, plain text and account-gated management", async ({
  browser,
  page,
}) => {
  test.setTimeout(180000);
  // Next dev broadcasts a new webpack sync hash to existing tabs when
  // another route compiles. A full reload would intentionally erase the link.
  await page.context().routeWebSocket(/\/_next\/hmr(?:\?|$)/, (ws) => {
    let initial = false;
    const server = ws.connectToServer();
    server.onMessage((raw) => {
      if (
        typeof raw === "string" &&
        raw.startsWith("{") &&
        JSON.parse(raw).type === "sync"
      ) {
        if (initial) return;
        initial = true;
      }
      ws.send(raw);
    });
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: /Some things/ }),
  ).toBeVisible();
  await page.getByRole("link", { name: "Write a letter", exact: true }).click();
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByLabel("Your name").fill("Alex");
  await page.getByLabel("Their name").fill("Jordan");
  await page
    .getByLabel("Your message")
    .fill("Thank you! <script>alert('xss')</script>\nHappy Christmas.");
  await page.getByLabel("Sign-off").fill("With love");
  await page.reload();
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByLabel("Your name")).toHaveValue("Alex");
  const created = page.waitForResponse(
    (response) =>
      response.url().endsWith("/api/letters") &&
      response.request().method() === "POST" &&
      response.status() === 201,
  );
  await page.getByRole("button", { name: "Preview letter" }).click();
  const draftId = (await (await created).json()).letter.id;
  await page
    .getByRole("button", { name: "Read now — skip the reveal" })
    .click();
  await expect(page.getByText("Thank you!", { exact: false })).toBeVisible();
  await page.getByRole("button", { name: "Publish free letter" }).click();
  const share = page.getByRole("textbox", { name: "Private share link" });
  await expect(share).toHaveValue(/\/open\//);
  const url = await share.inputValue();
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.getByRole("button", { name: "Copy link" }).click();
  await expect(page.getByText("Link copied!", { exact: true })).toBeVisible();
  const noJs = await browser.newContext({ javaScriptEnabled: false });
  const plain = await noJs.newPage();
  await plain.goto(url);
  await expectRecipientOnly(plain);
  await expect(plain.getByText("Thank you!", { exact: false })).toBeVisible();
  await noJs.close();
  const context = await browser.newContext({
    viewport: { width: 320, height: 740 },
    reducedMotion: "reduce",
  });
  const recipient = await context.newPage();
  await recipient.goto(url);
  await expectRecipientOnly(recipient);
  await expect(
    recipient.getByRole("link", { name: "Write your own letter" }),
  ).toHaveCount(0);
  const ownerReader = await page.context().newPage();
  await ownerReader.goto(url);
  await expectRecipientOnly(ownerReader);
  // Reproduce the reported issue: a recipient link opened in the sender's
  // browser shares the old published localStorage draft and guest cookie.
  await ownerReader
    .getByRole("button", { name: "Read now — skip the reveal" })
    .click();
  await ownerReader
    .getByRole("link", { name: "Write your own letter" })
    .click();
  await expect(ownerReader).toHaveURL(/\/create\?draft=[a-f0-9-]{36}/);
  const newFlow = ownerReader.url();
  await expect(
    ownerReader.getByRole("heading", { name: /Set the mood/ }),
  ).toBeVisible();
  await expect(
    ownerReader.getByRole("link", { name: "Manage letter", exact: true }),
  ).toHaveCount(0);
  await expect(
    ownerReader.getByText("Your letter is already sent."),
  ).toHaveCount(0);
  await ownerReader.getByRole("button", { name: "Continue" }).click();
  await expect(ownerReader.getByLabel("Your name")).toHaveValue("");
  await expect(ownerReader.getByLabel("Their name")).toHaveValue("");
  await expect(ownerReader.getByLabel("Your message")).toHaveValue("");
  await ownerReader.getByLabel("Your message").fill("My new letter draft.");
  await ownerReader.reload();
  await ownerReader.getByRole("button", { name: "Continue" }).click();
  await expect(ownerReader.getByLabel("Your message")).toHaveValue(
    "My new letter draft.",
  );
  await ownerReader.goto(url + "/text");
  await expectRecipientOnly(ownerReader);
  await ownerReader
    .getByRole("link", { name: "Write your own letter" })
    .click();
  await expect(ownerReader).toHaveURL(/\/create\?draft=[a-f0-9-]{36}/);
  expect(ownerReader.url()).not.toBe(newFlow);
  await ownerReader.getByRole("button", { name: "Continue" }).click();
  await expect(ownerReader.getByLabel("Your message")).toHaveValue("");
  await ownerReader.close();
  // The original sender can still copy their link and manage their letter.
  await expect(share).toHaveValue(url);
  const textOnlyReader = await context.newPage();
  await textOnlyReader.goto(url + "/text");
  await expectRecipientOnly(textOnlyReader);
  await expect(
    textOnlyReader.getByText("Thank you!", { exact: false }),
  ).toBeVisible();
  await textOnlyReader.close();
  await expect(
    recipient.getByRole("heading", { name: /Something for Jordan/ }),
  ).toBeVisible();
  await recipient
    .getByRole("button", { name: "Read now — skip the reveal" })
    .click();
  await expect(
    recipient
      .locator(".recipient-enhanced")
      .getByText("Thank you!", { exact: false }),
  ).toBeVisible();
  await expect(recipient.locator(".letter-message script")).toHaveCount(0);
  await expectRecipientOnly(recipient);
  await expect(
    recipient.getByRole("link", { name: "Write your own letter" }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Save your letters securely." }),
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Bookmark management page" }),
  ).toHaveCount(0);
  const outsider = await browser.newContext();
  const foreign = await outsider.request.get(
    new URL("/api/letters/" + draftId, url).toString(),
  );
  expect(foreign.status()).toBe(401);
  const outsiderPage = await outsider.newPage();
  await outsiderPage.goto(new URL("/create", url).toString());
  await expect(outsiderPage).toHaveURL(/\/create\?draft=[a-f0-9-]{36}/);
  // A stale or forged browser cache cannot authorize creator controls.
  await outsiderPage.evaluate((id) => {
    localStorage.setItem(
      "dearly-draft-v1",
      JSON.stringify({
        id,
        published: true,
        letter: {
          occasion: "christmas",
          template: "wax-seal",
          senderDisplayName: "Alex",
          recipientDisplayName: "Jordan",
          message: "Stale cached content",
          signoff: "",
        },
      }),
    );
  }, draftId);
  await outsiderPage.goto(new URL("/create/preview", url).toString());
  await expect(
    outsiderPage.getByRole("heading", { name: "This draft is unavailable." }),
  ).toBeVisible();
  await expect(
    outsiderPage.getByRole("link", { name: "Bookmark management page" }),
  ).toHaveCount(0);
  await expect(
    outsiderPage.getByRole("button", { name: "Delete letter" }),
  ).toHaveCount(0);
  await outsiderPage.getByRole("link", { name: "Write a new letter" }).click();
  await expect(
    outsiderPage.getByRole("heading", { name: /Set the mood/ }),
  ).toBeVisible();
  await outsider.close();
  const api = await context.request.get(
    url.replace("/open/", "/api/public/letters/"),
  );
  expect(api.headers()["cache-control"]).toContain("no-store");
  expect(Object.keys((await api.json()).letter)).not.toContain("id");
  await recipient
    .getByRole("button", { name: "I am grateful", exact: true })
    .click();
  await expect(
    recipient
      .getByRole("status")
      .filter({ hasText: "acknowledgement was saved" }),
  ).toBeVisible();
  await recipient.getByRole("button", { name: "Report letter" }).click();
  await recipient.getByRole("button", { name: "Submit report" }).click();
  await expect(
    recipient.getByRole("status").filter({ hasText: "Your report" }),
  ).toBeVisible();
  await recipient.getByRole("button", { name: "Done" }).click();
  // A recipient can deliberately become a new creator without an account.
  const newCreator = await context.newPage();
  await newCreator.goto(url + "/text");
  await newCreator.getByRole("link", { name: "Write your own letter" }).click();
  await newCreator.getByRole("button", { name: "Continue" }).click();
  await expect(newCreator.getByLabel("Your name")).toHaveValue("");
  await newCreator.getByLabel("Your name").fill("Jordan");
  await newCreator.getByLabel("Their name").fill("Alex");
  await newCreator
    .getByLabel("Your message")
    .fill("This is a new and independent letter.");
  await newCreator.getByRole("button", { name: "Preview letter" }).click();
  await expect(newCreator).toHaveURL(/\/create\/preview\?draft=[a-f0-9-]{36}/);
  const scopedPreview = newCreator.url();
  await newCreator.getByRole("link", { name: "Back to editor" }).click();
  await newCreator.getByRole("button", { name: "Continue" }).click();
  await expect(newCreator.getByLabel("Your message")).toHaveValue(
    "This is a new and independent letter.",
  );
  await newCreator.getByRole("button", { name: "Preview letter" }).click();
  await expect(newCreator).toHaveURL(scopedPreview);
  await newCreator.getByRole("button", { name: "Publish free letter" }).click();
  await expect(
    newCreator.getByRole("textbox", { name: "Private share link" }),
  ).toHaveValue(/\/open\//);
  expect(
    await newCreator
      .getByRole("textbox", { name: "Private share link" })
      .inputValue(),
  ).not.toBe(url);
  await newCreator.reload();
  await expect(
    newCreator.getByRole("heading", { name: "Save and manage your letters." }),
  ).toBeVisible();
  await expect(
    newCreator.getByRole("link", { name: "Bookmark management page" }),
  ).toHaveCount(0);
  await newCreator.close();
  await page.goto("/dashboard");
  await expect(
    page.getByRole("heading", { name: "Your letters are private." }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Jordan", exact: true }),
  ).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Manage letter" })).toHaveCount(
    0,
  );
  await page.goto("/create/manage/" + draftId);
  await expect(
    page.getByRole("heading", { name: "Sign in to manage this letter." }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Replace private link" }),
  ).toHaveCount(0);
  await recipient.reload();
  await expectRecipientOnly(recipient);
  await expect(
    recipient.getByRole("heading", { name: /Something for Jordan/ }),
  ).toBeVisible();
  await context.close();
});
test("three interactive sample experiences and responsive layouts", async ({
  page,
}) => {
  for (const width of [320, 360, 390, 430, 768, 1024, 1280, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/");
    await expect(
      page.getByRole("heading", { name: /Some things/ }),
    ).toBeVisible();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
  }
  for (const [template, action, steps] of [
    ["wax-seal", "Break the seal", 1],
    ["frosted-window", "Clear the frost", 3],
    ["christmas-tree", "Light the tree", 3],
  ] as const) {
    await page.goto("/examples?template=" + template);
    for (let i = 0; i < steps; i++)
      await page
        .getByRole("button", { name: action, exact: true })
        .last()
        .click();
    await page.getByRole("button",{name:"Continue to cover"}).click();
    await page
      .getByRole("button", { name: "Open letter", exact: true })
      .click();
    await page.getByRole("button", { name: "Read full letter" }).click();
    await expect(
      page.getByRole("heading", { name: "Dear Jordan," }),
    ).toBeVisible();
    await page.getByRole("button", { name: "Replay reveal" }).click();
    await page
      .getByRole("button", { name: "Read now — skip the reveal" })
      .focus();
    await page.keyboard.press("Enter");
    await expect(
      page.getByRole("heading", { name: "Dear Jordan," }),
    ).toBeVisible();
  }
});
test("premium cannot publish without an entitlement; unauthenticated admin refused", async ({
  page,
  request,
}) => {
  await page.goto("/create");
  await page.getByRole("button", { name: /Frosted Window/ }).click();
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByLabel("Your name").fill("Alex");
  await page.getByLabel("Their name").fill("Jordan");
  await page.getByLabel("Your message").fill("A premium preview.");
  await page.getByRole("button", { name: "Preview letter" }).click();
  await expect(
    page.getByText("This premium letter needs a plan or 10 credits.", { exact: false }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Publish after verified purchase" })
    .click();
  await expect(page.locator("p[role=alert]")).toHaveText(
    /verified premium purchase/,
  );
  const admin = await request.get("/api/admin");
  expect([401, 403, 503]).toContain(admin.status());
  const hook = await request.post("/api/webhooks/paystack", {
    data: { event: "charge.success" },
  });
  expect(hook.status()).toBe(401);
});

test("network failure preserves local draft and allows retry without duplicate publication", async ({
  page,
}) => {
  await page.goto("/create");
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByLabel("Your name").fill("Synthetic sender");
  await page.getByLabel("Their name").fill("Synthetic recipient");
  await page.getByLabel("Your message").fill("Recoverable draft.");
  let failed = false;
  await page.route("**/api/letters", async (route) => {
    if (route.request().method() === "POST" && !failed) {
      failed = true;
      await route.abort("failed");
    } else await route.continue();
  });
  await page.getByRole("button", { name: "Preview letter" }).click();
  await expect(page.locator("p[role=alert]")).toContainText(
    "Could not connect",
  );
  await expect(page.getByLabel("Your message")).toHaveValue(
    "Recoverable draft.",
  );
  await page.reload();
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByLabel("Your message")).toHaveValue(
    "Recoverable draft.",
  );
  await page.getByRole("button", { name: "Preview letter" }).click();
  await expect(
    page.getByRole("button", { name: "Publish free letter" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Publish free letter" }).click();
  await expect(
    page.getByRole("textbox", { name: "Private share link" }),
  ).toHaveValue(/\/open\//);
  await page.goto("/dashboard");
  await expect(
    page.getByRole("heading", { name: "Your letters are private." }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Synthetic recipient", exact: true }),
  ).toHaveCount(0);
});
