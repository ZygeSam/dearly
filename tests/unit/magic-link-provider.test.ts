import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mock = vi.hoisted(() => ({
  signInWithOtp: vi.fn(),
  verifyOtp: vi.fn(),
  signOut: vi.fn(),
  signUp: vi.fn(),
  resend: vi.fn(),
  signInWithPassword: vi.fn(),
  resetPasswordForEmail: vi.fn(),
  updateUser: vi.fn(),
}));
vi.mock("@supabase/supabase-js", () => ({
  createClient: () => ({ auth: mock }),
}));
import { supabaseAccountProvider as provider } from "@/modules/identity/infrastructure/supabase-account-provider";
const userId = "a6d8c53e-66ed-45a3-b379-aa2f78078c36";
const email = "test@example.test";
const tokenHash = "pkce_" + "a".repeat(64);
const verifiedUser = {
  id: userId,
  email: "TEST@example.test",
  email_confirmed_at: "2026-12-23T00:00:00Z",
};

beforeEach(() => {
  vi.stubEnv("ACCOUNT_AUTH_ENABLED", "true");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://synthetic.invalid");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "synthetic-anon");
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "synthetic-service");
  mock.signOut.mockResolvedValue({ error: null });
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetAllMocks();
});

describe("Supabase email provider", () => {
  it("requests an email redirecting to the configured confirmation page", async () => {
    mock.signInWithOtp.mockResolvedValue({ error: null });
    await provider.sendCode(email, "http://localhost:3000/account/confirm");
    expect(mock.signInWithOtp).toHaveBeenCalledWith({
      email,
      options: {
        shouldCreateUser: true,
        emailRedirectTo: "http://localhost:3000/account/confirm",
      },
    });
  });
  it("verifies only the email token hash; never returns provider credentials", async () => {
    mock.verifyOtp.mockResolvedValue({
      data: {
        user: verifiedUser,
        session: { access_token: "private", refresh_token: "private" },
      },
      error: null,
    });
    expect(await provider.verifyLink(tokenHash)).toEqual({ userId, email });
    expect(mock.verifyOtp).toHaveBeenCalledWith({
      token_hash: tokenHash,
      type: "email",
    });
    expect(mock.signOut).toHaveBeenCalledWith({ scope: "local" });
  });
  it("continues to support typed email codes", async () => {
    mock.verifyOtp.mockResolvedValue({
      data: { user: verifiedUser, session: {} },
      error: null,
    });
    expect(await provider.verifyCode(email, "123456")).toEqual({ userId });
    expect(mock.verifyOtp).toHaveBeenCalledWith({
      email,
      token: "123456",
      type: "email",
    });
  });
  it("rejects an expired/replayed token, unconfirmed user, or absent session", async () => {
    mock.verifyOtp.mockResolvedValueOnce({ data: {}, error: { status: 403 } });
    await expect(provider.verifyLink(tokenHash)).rejects.toMatchObject({
      code: "invalid_code",
    });
    mock.verifyOtp.mockResolvedValueOnce({
      data: {
        user: { ...verifiedUser, email_confirmed_at: null },
        session: {},
      },
      error: null,
    });
    await expect(provider.verifyLink(tokenHash)).rejects.toMatchObject({
      code: "invalid_code",
    });
    mock.verifyOtp.mockResolvedValueOnce({
      data: { user: verifiedUser, session: null },
      error: null,
    });
    await expect(provider.verifyLink(tokenHash)).rejects.toMatchObject({
      code: "invalid_code",
    });
  });
});

describe("password account provider", () => {
  const authenticated = {
    data: { user: verifiedUser, session: {} },
    error: null,
  };
  const password = "synthetic-password-123";
  it("registers without exposing a session and rejects unconfirmed-email configuration", async () => {
    mock.signUp.mockResolvedValueOnce({
      data: { user: verifiedUser, session: null },
      error: null,
    });
    await expect(provider.register(email, password)).resolves.toBeUndefined();
    expect(mock.signUp).toHaveBeenCalledWith({ email, password });
    mock.signUp.mockResolvedValueOnce(authenticated);
    await expect(provider.register(email, password)).rejects.toMatchObject({
      code: "auth_confirmation_configuration",
    });
  });
  it("verifies a signup code and uses only the verified account id", async () => {
    mock.verifyOtp.mockResolvedValueOnce(authenticated);
    expect(await provider.verifyRegistration(email, "123456")).toEqual({
      userId,
    });
    expect(mock.verifyOtp).toHaveBeenCalledWith({
      email,
      token: "123456",
      type: "signup",
    });
  });
  it("logs in only confirmed users and gives generic failures", async () => {
    mock.signInWithPassword.mockResolvedValueOnce(authenticated);
    expect(await provider.login(email, password)).toEqual({ userId });
    expect(mock.signInWithPassword).toHaveBeenCalledWith({ email, password });
    mock.signInWithPassword.mockResolvedValueOnce({
      data: { user: null, session: null },
      error: { status: 400 },
    });
    await expect(provider.login(email, password)).rejects.toMatchObject({
      code: "invalid_credentials",
    });
    mock.signInWithPassword.mockResolvedValueOnce({
      ...authenticated,
      data: {
        ...authenticated.data,
        user: { ...verifiedUser, email_confirmed_at: null },
      },
    });
    await expect(provider.login(email, password)).rejects.toMatchObject({
      code: "invalid_credentials",
    });
  });
  it("requests resets privately and uses a recovery code before updating the password", async () => {
    mock.resetPasswordForEmail.mockResolvedValueOnce({
      error: { status: 400 },
    });
    await expect(provider.requestReset(email)).resolves.toBeUndefined();
    mock.verifyOtp.mockResolvedValueOnce({ error: { status: 403 }, data: {} });
    await expect(
      provider.resetPassword(email, "123456", password),
    ).rejects.toMatchObject({ code: "invalid_code" });
    expect(mock.updateUser).not.toHaveBeenCalled();
    mock.verifyOtp.mockResolvedValueOnce(authenticated);
    mock.updateUser.mockResolvedValueOnce({ error: null });
    await expect(
      provider.resetPassword(email, "123456", password),
    ).resolves.toBeUndefined();
    expect(mock.verifyOtp).toHaveBeenLastCalledWith({
      email,
      token: "123456",
      type: "recovery",
    });
    expect(mock.updateUser).toHaveBeenCalledWith({ password });
    expect(mock.signOut).toHaveBeenCalledWith({ scope: "global" });
  });
});
