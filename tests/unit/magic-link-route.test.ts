import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { guest } from "@/modules/identity/infrastructure/guest-session";
import { createHash } from "node:crypto";
import { DomainError } from "@/shared/domain/errors";

const userId = "a6d8c53e-66ed-45a3-b379-aa2f78078c36";
const email = "sample@example.test";
const mock = vi.hoisted(() => ({
  sendCode: vi.fn(),
  verifyCode: vi.fn(),
  verifyLink: vi.fn(),
  enabled: vi.fn(),
  googleEnabled: vi.fn(() => false),
  register: vi.fn(),
  verifyRegistration: vi.fn(),
  login: vi.fn(),
  resetPassword: vi.fn(),
  requestReset: vi.fn(),
  exchangeAdminGoogle: vi.fn(),
  startGoogle: vi.fn(),
  finishGoogle: vi.fn(),
  openSession: vi.fn(),
  readSession: vi.fn(),
  revokeSession: vi.fn(),
  claimAvailable: vi.fn(),
  claim: vi.fn(),
  rate: vi.fn(),
}));
vi.mock("@/modules/identity/infrastructure/supabase-account-provider", () => ({
  supabaseAccountProvider: mock,
  exchangeAdminGoogle: mock.exchangeAdminGoogle,
}));
vi.mock("@/modules/identity/infrastructure/account-repository", () => ({
  accountRepository: mock,
}));
vi.mock("@/lib/security", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/security")>()),
  rate: mock.rate,
}));
import { POST as password } from "@/app/api/account/password/route";
import { POST as adminGoogle } from "@/app/api/admin/google/route";
import { POST as google } from "@/app/api/account/google/route";
import { GET as googleCallback } from "@/app/(site)/account/google/callback/route";
import { POST as sendEmail } from "@/app/api/account/code/route";
import { POST as confirm } from "@/app/api/account/link/route";
import { GET as account } from "@/app/api/account/route";

const origin = "http://localhost:3000";
const tokenHash = "pkce_" + "a".repeat(64);
function post(
  path: string,
  data: unknown,
  cookie = "",
  requestOrigin = origin,
) {
  return new NextRequest(origin + path, {
    method: "POST",
    headers: {
      Origin: requestOrigin,
      "Content-Type": "application/json",
      Cookie: cookie,
    },
    body: JSON.stringify(data),
  });
}
async function requestCookie(requestedEmail = email) {
  const response = await sendEmail(
    post("/api/account/code", { email: requestedEmail }),
  );
  expect(response.status).toBe(200);
  const pending = response.cookies.get("dearly_signin_request")!;
  expect(pending.httpOnly).toBe(true);
  expect(pending.sameSite).toBe("lax");
  expect(pending.maxAge).toBe(1800);
  expect(pending.value).not.toContain(requestedEmail);
  expect(mock.sendCode).toHaveBeenCalledWith(
    requestedEmail,
    origin + "/account/confirm",
  );
  return pending.name + "=" + pending.value;
}
beforeEach(() => {
  vi.stubEnv("APP_BASE_URL", origin);
  vi.stubEnv("GUEST_TOKEN_SECRET", "synthetic-guest-key".repeat(4));
  vi.stubEnv("JOBS_SECRET", "");
  vi.stubEnv("APP_ENV", "");
  vi.stubEnv("LETTER_LINK_EXPIRY", "7d");
  vi.stubEnv("FREE_TRIAL_LIMIT", "3");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "");
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "");
  vi.stubEnv("ACCOUNT_AUTH_ENABLED", "false");
  vi.stubEnv("LEGACY_PASSWORDLESS_ENABLED", "true");
  vi.stubEnv("PAYSTACK_MODE", "disabled");
  vi.stubEnv("OPERATIONAL_LOGS_ENABLED", "false");
  mock.enabled.mockReturnValue(true);
  mock.verifyLink.mockResolvedValue({ userId, email });
  mock.readSession.mockResolvedValue({ userId });
  mock.claimAvailable.mockResolvedValue(false);
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetAllMocks();
});

describe("magic link route and session", () => {
  it("verifies a browser-bound link, issues a Dearly cookie, and resolves a signed-in account", async () => {
    const cookie = await requestCookie();
    const response = await confirm(
      post("/api/account/link", { tokenHash }, cookie),
    );
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true });
    const session = response.cookies.get("dearly_account")!;
    expect(session.httpOnly).toBe(true);
    expect(session.sameSite).toBe("lax");
    expect(session.value).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(response.cookies.get("dearly_signin_request")?.maxAge).toBe(0);
    expect(mock.openSession).toHaveBeenCalledWith(
      createHash("sha256").update(session.value).digest("hex"),
      userId,
      undefined,
    );
    expect(mock.claim).not.toHaveBeenCalled();
    const status = await account(
      new NextRequest(origin + "/api/account", {
        headers: { Cookie: session.name + "=" + session.value },
      }),
    );
    expect((await status.json()).signedIn).toBe(true);
  });
  it("rejects missing/tampered requests and cross-origin posts before provider verification", async () => {
    const cookie = await requestCookie();
    for (const invalid of ["", cookie + "bad"]) {
      const res = await confirm(
        post("/api/account/link", { tokenHash }, invalid),
      );
      expect((await res.json()).error).toBe("link_request_required");
    }
    const foreign = await confirm(
      post(
        "/api/account/link",
        { tokenHash },
        cookie,
        "https://foreign.invalid",
      ),
    );
    expect(foreign.status).toBe(403);
    expect(mock.verifyLink).not.toHaveBeenCalled();
    expect(mock.openSession).not.toHaveBeenCalled();
  });
  it("does not open a session when the link is for another email", async () => {
    const cookie = await requestCookie("another@example.test");
    const response = await confirm(
      post("/api/account/link", { tokenHash }, cookie),
    );
    expect((await response.json()).error).toBe("link_email_mismatch");
    expect(response.cookies.get("dearly_account")).toBeUndefined();
    expect(mock.openSession).not.toHaveBeenCalled();
  });
  it("rejects expired/replayed links and disabled authentication", async () => {
    const cookie = await requestCookie();
    mock.verifyLink.mockRejectedValueOnce(new DomainError("invalid_code"));
    const expired = await confirm(
      post("/api/account/link", { tokenHash }, cookie),
    );
    expect((await expired.json()).error).toBe("invalid_code");
    expect(mock.openSession).not.toHaveBeenCalled();
    mock.enabled.mockReturnValue(false);
    const disabled = await confirm(
      post("/api/account/link", { tokenHash }, cookie),
    );
    expect(disabled.status).toBe(503);
    expect(mock.verifyLink).toHaveBeenCalledTimes(1);
  });
});

describe("password and Google account routes", () => {
  const pw = "synthetic-password-123";
  it("does not issue a session on registration, rejects weak input and only signs in verified identities", async () => {
    const register = await password(
      post("/api/account/password", {
        action: "register",
        email,
        password: pw,
      }),
    );
    expect(register.status).toBe(200);
    expect(register.cookies.get("dearly_account")).toBeUndefined();
    expect(mock.openSession).not.toHaveBeenCalled();
    const invalid = await password(
      post("/api/account/password", {
        action: "register",
        email,
        password: "short",
      }),
    );
    expect(invalid.status).toBe(400);
    mock.verifyRegistration.mockResolvedValueOnce({ userId });
    const verified = await password(
      post("/api/account/password", {
        action: "verify",
        email,
        code: "123456",
      }),
    );
    expect(verified.cookies.get("dearly_account")?.httpOnly).toBe(true);
    mock.login.mockResolvedValueOnce({ userId });
    const login = await password(
      post("/api/account/password", { action: "login", email, password: pw }),
    );
    expect(login.cookies.get("dearly_account")?.httpOnly).toBe(true);
    expect(mock.claim).not.toHaveBeenCalled();
  });
  it("blocks cross-origin authentication, and never changes the password if session migration is missing", async () => {
    const foreign = await password(
      post(
        "/api/account/password",
        { action: "login", email, password: pw },
        "",
        "https://foreign.invalid",
      ),
    );
    expect(foreign.status).toBe(403);
    expect(mock.login).not.toHaveBeenCalled();
    mock.readSession.mockRejectedValueOnce(
      new DomainError("database_upgrade_required"),
    );
    const reset = await password(
      post("/api/account/password", {
        action: "reset",
        email,
        password: pw,
        code: "123456",
      }),
    );
    expect(reset.status).toBe(503);
    expect(mock.resetPassword).not.toHaveBeenCalled();
  });
  it("clears the browser session after password recovery without automatically signing in", async () => {
    const tok = "a".repeat(43);
    const reset = await password(
      post(
        "/api/account/password",
        { action: "reset", email, password: pw, code: "123456" },
        "dearly_account=" + tok,
      ),
    );
    expect(reset.status).toBe(200);
    expect(reset.cookies.get("dearly_account")?.maxAge).toBe(0);
    expect(mock.revokeSession).toHaveBeenCalled();
    expect(mock.openSession).not.toHaveBeenCalled();
  });
  it("binds Google's code exchange to the initiating browser, creates no sessions on errors, avoids open redirects", async () => {
    mock.googleEnabled.mockReturnValue(true);
    mock.startGoogle.mockResolvedValueOnce({
      url: "https://synthetic.invalid/auth/v1/authorize",
      state: "synthetic-pkce",
    });
    const start = await google(post("/api/account/google", {}));
    const pending = start.cookies.get("dearly_google_request")!;
    expect(pending.httpOnly).toBe(true);
    expect(pending.path).toBe("/account/google/callback");
    expect(await start.json()).toEqual({
      url: "https://synthetic.invalid/auth/v1/authorize",
    });
    const missing = await googleCallback(
      new NextRequest(
        origin +
          "/account/google/callback?code=synthetic&next=https://foreign.invalid",
      ),
    );
    const missingLocation = new URL(missing.headers.get("location")!);
    expect(missingLocation.origin + missingLocation.pathname).toBe(
      origin + "/account",
    );
    expect(missingLocation.searchParams.get("authError")).toBe("google");
    expect(missingLocation.searchParams.get("ref")).toMatch(/^[a-f0-9-]{36}$/);
    expect(mock.finishGoogle).not.toHaveBeenCalled();
    mock.finishGoogle.mockResolvedValueOnce({ userId });
    const result = await googleCallback(
      new NextRequest(
        origin +
          "/account/google/callback?code=synthetic&next=https://foreign.invalid",
        { headers: { Cookie: pending.name + "=" + pending.value } },
      ),
    );
    expect(result.headers.get("location")).toBe(
      origin + "/dashboard?welcome=1",
    );
    expect(result.cookies.get("dearly_google_request")?.maxAge).toBe(0);
    expect(result.cookies.get("dearly_account")?.httpOnly).toBe(true);
    expect(mock.finishGoogle).toHaveBeenCalledWith(
      "synthetic",
      "synthetic-pkce",
    );
    expect(mock.claim).not.toHaveBeenCalled();
  });
});

describe("account recovery and diagnostics", () => {
  it("does not lose a verified account when optional guest recovery fails, but still fails closed when session validation fails", async () => {
    const g = await guest(new NextRequest(origin), true);
    const req = new NextRequest(origin + "/api/account", {
      headers: {
        Cookie:
          "dearly_account=" + "a".repeat(43) + "; dearly_guest=" + g.cookie,
      },
    });
    mock.claimAvailable.mockRejectedValueOnce(
      new DomainError("database_upgrade_required"),
    );
    const res = await account(req);
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({
      signedIn: true,
      claimAvailable: false,
      claimUnavailable: true,
      registeredTrialLimit: 1,
    });
    mock.readSession.mockRejectedValueOnce(
      new DomainError("database_upgrade_required"),
    );
    const failure = await account(req);
    expect(failure.status).toBe(503);
    expect(await failure.json()).toEqual({
      error: "database_upgrade_required",
    });
  });
  it("provides a safe retry category when the Google callback hits a deployment failure", async () => {
    mock.googleEnabled.mockReturnValue(true);
    mock.startGoogle.mockResolvedValueOnce({
      url: "https://synthetic.invalid",
      state: "private-pkce",
    });
    const start = await google(post("/api/account/google", {}));
    const cookie = start.cookies.get("dearly_google_request")!;
    mock.readSession.mockRejectedValueOnce(
      new DomainError("database_access_configuration"),
    );
    const res = await googleCallback(
      new NextRequest(origin + "/account/google/callback?code=private-code", {
        headers: { Cookie: cookie.name + "=" + cookie.value },
      }),
    );
    const target = new URL(res.headers.get("location")!);
    expect(target.searchParams.get("authError")).toBe(
      "database_access_configuration",
    );
    expect(target.searchParams.get("ref")).toMatch(/^[a-f0-9-]{36}$/);
    expect(target.toString()).not.toContain("private");
    expect(res.cookies.get("dearly_account")).toBeUndefined();
  });
});

it("routes signed admin Google requests through a short-lived HttpOnly handoff and keeps the member session separate", async () => {
  mock.googleEnabled.mockReturnValue(true);
  mock.startGoogle.mockResolvedValueOnce({
    url: "https://synthetic.invalid/auth/v1/authorize",
    state: "synthetic-pkce",
  });
  const start = await google(post("/api/account/google?intent=admin", {}));
  const cookie = start.cookies.get("dearly_google_request")!;
  const cb = await googleCallback(
    new NextRequest(
      origin +
        "/account/google/callback?code=synthetic&next=https://foreign.invalid",
      { headers: { Cookie: cookie.name + "=" + cookie.value } },
    ),
  );
  expect(cb.headers.get("location")).toBe(origin + "/admin?google=continue");
  expect(cb.cookies.get("dearly_account")).toBeUndefined();
  const handoff = cb.cookies.get("dearly_admin_google")!;
  expect(handoff).toMatchObject({
    httpOnly: true,
    maxAge: 60,
    path: "/api/admin/google",
  });
  const path = "/api/admin/google",
    header = handoff.name + "=" + handoff.value;
  expect((await adminGoogle(post(path, {}, header + "tampered"))).ok).toBe(
    false,
  );
  expect(
    (await adminGoogle(post(path, {}, header, "https://foreign.invalid")))
      .status,
  ).toBe(403);
  expect(mock.exchangeAdminGoogle).not.toHaveBeenCalled();
  mock.exchangeAdminGoogle.mockResolvedValueOnce({
    access_token: "synthetic",
    refresh_token: "fixture",
  });
  const finish = await adminGoogle(post(path, {}, header));
  expect(finish.status).toBe(200);
  expect(finish.headers.get("cache-control")).toContain("no-store");
  expect(finish.cookies.get("dearly_admin_google")?.maxAge).toBe(0);
  expect(mock.exchangeAdminGoogle).toHaveBeenCalledWith(
    "synthetic",
    "synthetic-pkce",
  );
});
