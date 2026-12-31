import { DomainError } from "@/shared/domain/errors";
import type {
  AccountProvider,
  AccountRepository,
  SessionTokens,
} from "./ports";
const validToken = (token: string | undefined): token is string =>
  Boolean(token && /^[A-Za-z0-9_-]{43}$/.test(token));
export function createAccountService(
  repo: AccountRepository,
  provider: AccountProvider,
  tokens: SessionTokens,
) {
  const requireEnabled = () => {
    if (!provider.enabled()) throw new DomainError("accounts_not_configured");
  };
  const openSession = async (
    identity: { userId: string },
    previousToken?: string,
  ) => {
    const token = tokens.generate();
    await repo.openSession(
      tokens.hash(token),
      identity.userId,
      validToken(previousToken) ? tokens.hash(previousToken) : undefined,
    );
    return { identity, token };
  };
  const checkSessionSchema = async () => {
    await repo.readSession(tokens.hash(tokens.generate()));
  };
  return {
    async ready() {
      if (provider.enabled()) await checkSessionSchema();
    },
    enabled: () => provider.enabled(),
    googleEnabled: () => provider.enabled() && provider.googleEnabled(),
    async register(email: string, password: string) {
      requireEnabled();
      await checkSessionSchema();
      await provider.register(email, password);
    },
    async resendVerification(email: string) {
      requireEnabled();
      await provider.resendVerification(email);
    },
    async verifyRegistration(
      email: string,
      code: string,
      previousToken?: string,
    ) {
      requireEnabled();
      await checkSessionSchema();
      return openSession(
        await provider.verifyRegistration(email, code),
        previousToken,
      );
    },
    async login(email: string, password: string, previousToken?: string) {
      requireEnabled();
      return openSession(await provider.login(email, password), previousToken);
    },
    async requestReset(email: string) {
      requireEnabled();
      await provider.requestReset(email);
    },
    async resetPassword(email: string, code: string, password: string) {
      requireEnabled();
      // Fail closed before changing credentials if the session migration is missing.
      await checkSessionSchema();
      await provider.resetPassword(email, code, password);
    },
    async startGoogle(redirectTo: string) {
      requireEnabled();
      if (!provider.googleEnabled())
        throw new DomainError("accounts_not_configured");
      await checkSessionSchema();
      return provider.startGoogle(redirectTo);
    },
    async finishGoogle(code: string, state: string, previousToken?: string) {
      requireEnabled();
      if (!provider.googleEnabled())
        throw new DomainError("accounts_not_configured");
      await checkSessionSchema();
      return openSession(
        await provider.finishGoogle(code, state),
        previousToken,
      );
    },
    async sendCode(email: string, redirectTo?: string) {
      requireEnabled();
      await provider.sendCode(email, redirectTo);
    },
    async verifyCode(email: string, code: string, previousToken?: string) {
      requireEnabled();
      // The ID comes only from the verified authentication provider.
      const identity = await provider.verifyCode(email, code);
      return openSession(identity, previousToken);
    },
    async verifyLink(
      tokenHash: string,
      matchesRequestedEmail: (email: string) => boolean,
      previousToken?: string,
    ) {
      requireEnabled();
      const verified = await provider.verifyLink(tokenHash);
      // Never sign a browser into an account it did not request (login CSRF).
      if (!matchesRequestedEmail(verified.email))
        throw new DomainError("link_email_mismatch");
      return openSession({ userId: verified.userId }, previousToken);
    },
    async resolve(token?: string) {
      if (!provider.enabled() || !validToken(token)) return null;
      return repo.readSession(tokens.hash(token));
    },
    async signOut(token?: string) {
      if (validToken(token)) await repo.revokeSession(tokens.hash(token));
    },
    claimAvailable: (guestKey: string, userId: string) =>
      repo.claimAvailable(guestKey, userId),
    claim: (guestKey: string, userId: string) => repo.claim(guestKey, userId),
  };
}
