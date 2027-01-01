import { test, expect } from "@playwright/test";

test("optional account screen preserves guest navigation when authentication is off", async ({
  page,
}) => {
  await page.goto("/account");
  await expect(
    page.getByText("Account sign-in is not enabled yet.", { exact: false }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Sign in", exact: true }),
  ).toHaveCount(0);
  await page.getByRole("link", { name: "Continue without an account" }).click();
  await expect(
    page.getByRole("heading", { name: /Set the mood/ }),
  ).toBeVisible();
  await page.goto("/dashboard");
  await expect(
    page.getByRole("heading", { name: "Your letters are private." }),
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Create account", exact: true }),
  ).toBeVisible();
});

test("expired account cookies fail closed and can be explicitly cleared", async ({
  page,
  context,
  baseURL,
}) => {
  await context.addCookies([
    {
      name: "dearly_account",
      value: "a".repeat(43),
      url: baseURL!,
      httpOnly: true,
      sameSite: "Lax",
    },
  ]);
  await page.goto("/dashboard");
  await expect(
    page
      .getByRole("alert")
      .filter({ hasText: "Your account session expired." }),
  ).toBeVisible();
  await page.getByRole("link", { name: "Already registered? Sign in" }).click();
  await expect(
    page.getByText("Your previous account session has expired.", {
      exact: false,
    }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Clear expired session" }).click();
  await expect(
    page.getByRole("link", { name: "Continue without an account" }),
  ).toBeVisible();
  expect(
    (await context.cookies()).some((c) => c.name === "dearly_account"),
  ).toBe(false);
});

test("the final trial keeps sharing available and offers registration before pricing", async ({
  page,
  baseURL,
}) => {
  const letter = {
    occasion: "christmas",
    template: "wax-seal",
    senderDisplayName: "Synthetic",
    recipientDisplayName: "Synthetic",
    message: "Free trial",
    signoff: "",
  };
  for (let i = 0; i < 2; i++) {
    const created = await page.request.post("/api/letters", {
      data: letter,
      headers: { Origin: baseURL! },
    });
    expect(created.status()).toBe(201);
    const { letter: saved } = await created.json();
    expect(
      (
        await page.request.post("/api/letters/" + saved.id + "/publish", {
          headers: { Origin: baseURL! },
        })
      ).status(),
    ).toBe(200);
  }
  await page.goto("/create?new=1");
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByLabel("Your name").fill("Synthetic");
  await page.getByLabel("Their name").fill("Synthetic");
  await page.getByLabel("Your message").fill("Last trial");
  await page.getByRole("button", { name: "Preview letter" }).click();
  await expect(page.getByText("1 of 3 free letters remaining.")).toBeVisible();
  await expect(page.getByRole("region", { name: "Pricing plans" })).toHaveCount(
    0,
  );
  await page.getByRole("button", { name: "Create private link" }).click();
  await expect(
    page.getByRole("textbox", { name: "Private share link" }),
  ).toHaveValue(/\/open\//);
  await expect(page.getByRole("region", { name: "Pricing plans" })).toHaveCount(
    0,
  );
  await expect(
    page.getByRole("button", { name: "Share", exact: true }),
  ).toBeEnabled();
  await expect(
    page.getByRole("region", { name: "Free member trial" }).getByRole("link"),
  ).toHaveAttribute("href", "/account?intent=signup");
  await page.goto("/create?new=1");
  const popup = page.getByRole("dialog", { name: "One more letter, on us." });
  await expect(popup.getByRole("link")).toHaveAttribute(
    "href",
    "/account?intent=signup",
  );
  await popup.getByRole("button", { name: "Keep writing" }).click();
  await expect(
    page.getByText("More moments await", { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("region", { name: "Pricing plans" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByLabel("Your name").fill("Synthetic");
  await page.getByLabel("Their name").fill("Synthetic");
  await page.getByLabel("Your message").fill("Draft after quota");
  await expect(
    page.getByRole("button", { name: "Preview letter" }),
  ).toBeDisabled();
  await expect(page.locator(".preview-locked-content")).toHaveCSS(
    "filter",
    "blur(8px)",
  );
  await expect(page.locator(".preview-locked-content")).toHaveAttribute(
    "inert",
    "",
  );
  await page.getByRole("button", { name: "Save draft" }).click();
  await expect(
    page.getByText("Draft saved. You can continue writing."),
  ).toBeVisible();
  const scope = new URL(page.url()).searchParams.get("draft");
  await page.goto("/create/preview?draft=" + scope);
  await expect(
    page.getByText("More moments await", { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Choose a plan to send more" }),
  ).toBeDisabled();
});

test("a failed allowance check is not exhaustion and retry can restore a raised limit", async ({
  page,
}) => {
  let failure = true;
  await page.route("**/api/trials", async (route) => {
    if (failure)
      return route.fulfill({
        status: 503,
        json: { error: "database_upgrade_required" },
        headers: { "X-Request-Id": "synthetic-check" },
      });
    return route.fulfill({ json: { limit: 10, used: 3, remaining: 7 } });
  });
  await page.goto("/create?new=1");
  await expect(page.getByText("A little pause, not the end.")).toBeVisible();
  await expect(page.getByRole("region", { name: "Pricing plans" })).toHaveCount(
    0,
  );
  await expect(page.locator(".preview-locked-content")).toHaveCount(0);
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByLabel("Your name").fill("Synthetic");
  await page.getByLabel("Their name").fill("Synthetic");
  await page.getByLabel("Your message").fill("Still writing");
  await expect(
    page.getByRole("button", { name: "Preview letter" }),
  ).toBeDisabled();
  failure = false;
  await page
    .getByRole("button", { name: "Check sending access again" })
    .click();
  await expect(page.getByText("7 of 10 free letters remaining.")).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Preview letter" }),
  ).toBeEnabled();
  await expect(page.locator(".preview-locked-content")).toHaveCount(0);
  await expect(page.getByLabel("Your message")).toHaveValue("Still writing");
});

test("email link requires explicit confirmation then shows guest recovery", async ({
  page,
}) => {
  let signedIn = false;
  let verification = 0;
  let claims = 0;
  await page.route("**/api/account/claim", async (route) => {
    expect(route.request().method()).toBe("POST");
    claims++;
    await route.fulfill({ json: { claimed: 1 } });
  });
  await page.route("**/api/letters", async (route) => {
    const items = ["Existing letter", ...(claims ? ["Guest letter"] : [])].map(
      (recipient_name, id) => ({
        id,
        recipient_name,
        status: "draft",
        template_key: "wax-seal",
        created_at: "2026-01-01",
      }),
    );
    await route.fulfill({ json: { items, nextCursor: null } });
  });
  const tokenHash = "pkce_" + "a".repeat(64);
  await page.route("**/api/account", async (route) =>
    route.fulfill({
      json: {
        enabled: true,
        signedIn,
        namespace: signedIn ? "account:synthetic" : "guest",
        sessionExpired: false,
        claimAvailable: signedIn && !claims,
      },
    }),
  );
  await page.route("**/api/account/link", async (route) => {
    expect(route.request().method()).toBe("POST");
    expect(route.request().postDataJSON()).toEqual({ tokenHash });
    verification++;
    signedIn = true;
    await route.fulfill({ json: { ok: true } });
  });
  await page.goto("/account/confirm#token_hash=" + tokenHash);
  await expect(
    page.getByRole("button", { name: "Continue securely" }),
  ).toBeVisible();
  expect(new URL(page.url()).hash).toBe("");
  expect(verification).toBe(0);
  await page.getByRole("button", { name: "Continue securely" }).click();
  await expect(
    page.getByRole("heading", { name: "My letters." }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Move guest letters" }),
  ).toBeVisible();
  await expect(page).toHaveURL(/dashboard\?welcome=1$/);
  await expect(
    page.getByRole("heading", { name: "Existing letter" }),
  ).toBeVisible();
  await expect(
    page.getByRole("banner").getByRole("link", { name: "Write a letter" }),
  ).toHaveAttribute("href", "/create");
  await page.getByRole("button", { name: "Move guest letters" }).click();
  await page.getByRole("button", { name: "Cancel" }).click();
  expect(claims).toBe(0);
  await page.getByRole("button", { name: "Move guest letters" }).click();
  await page.getByRole("button", { name: "Confirm & move letters" }).click();
  await expect(
    page.getByRole("heading", { name: "Guest letter", exact: true }),
  ).toBeVisible();
  expect(claims).toBe(1);
  expect(verification).toBe(1);
});

test("Google-only entry keeps referral codes and hides password recovery", async ({
  page,
}) => {
  await page.route("**/api/account", (route) =>
    route.fulfill({
      json: {
        enabled: true,
        googleEnabled: true,
        signedIn: false,
        namespace: "guest",
        registeredTrialLimit: 1,
      },
    }),
  );
  await page.goto("/account");
  await expect(
    page.getByRole("button", { name: "Continue with Google" }),
  ).toBeVisible();
  await expect(
    page.locator(
      "input[type=password], input[type=email], .auth-resend, .auth-divider",
    ),
  ).toHaveCount(0);
  await page.getByRole("button", { name: "Switch to create account" }).click();
  await expect(page.getByLabel("Referral ID (optional)")).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Continue with Google" }),
  ).toBeVisible();
  await expect(
    page.locator("input[type=password], input[type=email], .auth-divider"),
  ).toHaveCount(0);
});

test("password account entry points, verification and recovery use the new flow", async ({
  page,
}) => {
  let signedIn = false;
  const actions: string[] = [];
  await page.route("**/api/account", async (route) =>
    route.fulfill({
      json: {
        enabled: true,
        googleEnabled: false,
        signedIn,
        namespace: signedIn ? "account:synthetic" : "guest",
        sessionExpired: false,
        claimAvailable: false,
        registeredTrialLimit: 1,
      },
    }),
  );
  await page.route("**/api/letters", async (route) =>
    route.fulfill({ json: { items: [], nextCursor: null } }),
  );
  await page.route("**/api/trials", async (route) =>
    route.fulfill({
      json: {
        limit: 3,
        used: 0,
        remaining: 3,
        access: { plan: null, purchased: false },
      },
    }),
  );
  await page.route("**/api/account/password", async (route) => {
    const body = route.request().postDataJSON();
    actions.push(body.action);
    if (body.action === "verify" || body.action === "login") signedIn = true;
    await route.fulfill({ json: { ok: true } });
  });
  await page.goto("/account?intent=signup");

  await page.getByLabel("Email address").fill("synthetic@example.test");
  await page
    .getByLabel("Password", { exact: true })
    .fill("synthetic-password-123");
  await page.getByRole("button", { name: "Show password" }).click();
  await expect(page.getByLabel("Password", { exact: true })).toHaveAttribute(
    "type",
    "text",
  );
  await page
    .getByRole("button", { name: "Create account", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Check your inbox." }),
  ).toBeVisible();
  await page.getByLabel("Verification code").fill("123456");
  await page.getByRole("button", { name: "Verify email", exact: true }).click();
  await page.waitForURL(/\/dashboard\?welcome=1$/, {
    waitUntil: "domcontentloaded",
    timeout: 45000,
  });
  await expect(
    page.getByRole("heading", { name: "Your next letter starts here." }),
  ).toBeVisible();
  await expect(page.getByText("3 of 3 free letters remaining.")).toBeVisible();
  await expect(
    page.getByRole("main").getByRole("link", { name: "Referrals" }),
  ).toBeVisible();
  expect(actions).toEqual(["register", "verify"]);
  signedIn = false;
  await page.goto("/account?intent=signin");
  await page.getByRole("button", { name: "Forgot password?" }).click();
  await page.getByLabel("Email address").fill("synthetic@example.test");
  await page.getByRole("button", { name: "Send reset code" }).click();
  await page.getByLabel("Password reset code").fill("123456");
  await page
    .getByLabel("New password", { exact: true })
    .fill("updated-synthetic-password");

  await page.getByRole("button", { name: "Update password" }).click();
  await expect(page.getByRole("status")).toHaveText(
    "Password updated. Sign in with your new password.",
  );
  await page
    .getByLabel("Password", { exact: true })
    .fill("updated-synthetic-password");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page.waitForURL(/\/dashboard\?welcome=1$/, {
    waitUntil: "domcontentloaded",
    timeout: 45000,
  });
  await expect(
    page.getByRole("heading", { name: "Your next letter starts here." }),
  ).toBeVisible();
  expect(actions).toEqual([
    "register",
    "verify",
    "request-reset",
    "reset",
    "login",
  ]);
});

test("account status error has a working retry and never treats an unavailable session as a guest", async ({
  page,
}) => {
  let failing = true;
  await page.route("**/api/account", async (route) =>
    failing
      ? route.fulfill({
          status: 503,
          json: { error: "service_unavailable" },
          headers: { "X-Request-Id": "synthetic-reference" },
        })
      : route.fulfill({
          json: {
            enabled: true,
            googleEnabled: true,
            signedIn: true,
            namespace: "account:synthetic",
            sessionExpired: false,
            claimAvailable: false,
            claimUnavailable: true,
            registeredTrialLimit: 1,
          },
        }),
  );
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/account");
  await expect(
    page.getByRole("heading", { name: "We couldn’t connect." }),
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Continue without an account" }),
  ).toHaveCount(0);
  await expect(page.getByRole("main").getByRole("alert")).toBeVisible();
  await expect(page.getByRole("main").getByRole("alert")).not.toContainText(
    "synthetic-reference",
  );
  failing = false;
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(
    page.getByRole("heading", { name: "Your account." }),
  ).toBeVisible();
  await expect(
    page.getByText("We couldn’t check for guest letters right now.", {
      exact: false,
    }),
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: "My letters", exact: true }).last(),
  ).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
});

test("sign-in hides support IDs and an unverified account can request another code", async ({
  page,
}) => {
  await page.route("**/api/account", (route) =>
    route.fulfill({
      json: { enabled: true, signedIn: false, namespace: "guest" },
    }),
  );
  const calls: string[] = [];
  await page.route("**/api/account/password", (route) => {
    const action = route.request().postDataJSON().action;
    calls.push(action);
    return action === "resend"
      ? route.fulfill({ json: { ok: true } })
      : route.fulfill({
          status: 400,
          headers: { "X-Request-Id": "hidden-id" },
          json: {
            error: action === "login" ? "invalid_credentials" : "invalid_code",
          },
        });
  });
  await page.goto("/account?intent=signin");
  await page.getByLabel("Email address").fill("writer@example.test");
  await page.getByLabel("Password", { exact: true }).fill("synthetic-password");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByRole("main").getByRole("alert")).toContainText(
    "incorrect",
  );
  await expect(page.getByRole("main").getByRole("alert")).not.toContainText(
    "hidden-id",
  );
  await page
    .getByRole("button", { name: "Send a new verification code" })
    .click();
  await page.getByLabel("Verification code").fill("12345678");
  await page.getByRole("button", { name: "Verify email", exact: true }).click();
  await expect(page.getByRole("main").getByRole("alert")).toContainText(
    "expired",
  );
  await expect(page.getByRole("main").getByRole("alert")).not.toContainText(
    "Reference:",
  );
  expect(calls).toEqual(["login", "resend", "verify"]);
});
