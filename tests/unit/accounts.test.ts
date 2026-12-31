import { describe, expect, it, vi } from "vitest";
import {
  createAccountService,
  type AccountProvider,
  type AccountRepository,
} from "@/modules/identity/public";
import { createHash, randomBytes, randomUUID } from "node:crypto";
const hash = (token: string) =>
  createHash("sha256").update(token).digest("hex");
function setup(enabled = true) {
  const userId = randomUUID();
  const provider: AccountProvider = {
    enabled: () => enabled,
    googleEnabled: () => enabled,
    register: vi.fn(async () => {}),
    resendVerification: vi.fn(async () => {}),
    verifyRegistration: vi.fn(async () => ({ userId })),
    login: vi.fn(async () => ({ userId })),
    requestReset: vi.fn(async () => {}),
    resetPassword: vi.fn(async () => {}),
    startGoogle: vi.fn(async () => ({
      url: "https://synthetic.invalid",
      state: "pkce",
    })),
    finishGoogle: vi.fn(async () => ({ userId })),
    sendCode: vi.fn(async () => {}),
    verifyCode: vi.fn(async () => ({ userId })),
    verifyLink: vi.fn(async () => ({ userId, email: "sample@example.test" })),
  };
  const repo: AccountRepository = {
    openSession: vi.fn(async () => {}),
    readSession: vi.fn(async () => ({ userId })),
    revokeSession: vi.fn(async () => {}),
    claimAvailable: vi.fn(async () => true),
    claim: vi.fn(async () => ({ claimed: 1, alreadyClaimed: false })),
  };
  const service = createAccountService(repo, provider, {
    generate: () => randomBytes(32).toString("base64url"),
    hash,
  });
  return { service, provider, repo, userId };
}
describe("identity use cases", () => {
  it("does not contact provider or database while auth is disabled", async () => {
    const { service, provider, repo } = setup(false);
    await expect(service.sendCode("sample@example.test")).rejects.toMatchObject(
      { code: "accounts_not_configured" },
    );
    await expect(
      service.verifyCode("sample@example.test", "123456"),
    ).rejects.toMatchObject({ code: "accounts_not_configured" });
    expect(
      await service.resolve(randomBytes(32).toString("base64url")),
    ).toBeNull();
    await expect(
      service.verifyLink("synthetic", () => true),
    ).rejects.toMatchObject({ code: "accounts_not_configured" });
    expect(provider.verifyLink).not.toHaveBeenCalled();
    expect(provider.verifyCode).not.toHaveBeenCalled();
    expect(repo.readSession).not.toHaveBeenCalled();
  });
  it("uses provider-verified identity and only stores opaque token hashes; never auto-claims", async () => {
    const { service, repo, userId } = setup();
    const previous = randomBytes(32).toString("base64url");
    const result = await service.verifyCode(
      "sample@example.test",
      "123456",
      previous,
    );
    expect(result.identity.userId).toBe(userId);
    expect(result.token).not.toBe(previous);
    expect(repo.openSession).toHaveBeenCalledWith(
      hash(result.token),
      userId,
      hash(previous),
    );
    expect(repo.claim).not.toHaveBeenCalled();
    expect(await service.resolve(result.token)).toEqual({ userId });
    expect(repo.readSession).toHaveBeenCalledWith(hash(result.token));
    await service.signOut(result.token);
    expect(repo.revokeSession).toHaveBeenCalledWith(hash(result.token));
  });
  it("ignores malformed tokens and requires explicit claim", async () => {
    const { service, repo, userId } = setup();
    expect(await service.resolve("forged")).toBeNull();
    await service.signOut("forged");
    expect(repo.readSession).not.toHaveBeenCalled();
    expect(repo.revokeSession).not.toHaveBeenCalled();
    await service.claim("guest", userId);
    expect(repo.claim).toHaveBeenCalledWith("guest", userId);
  });
});
