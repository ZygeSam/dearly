import type { AccountIdentity, ClaimResult } from "../domain/model";
export interface AccountProvider {
  enabled(): boolean;
  googleEnabled(): boolean;
  register(email: string, password: string): Promise<void>;
  resendVerification(email: string): Promise<void>;
  verifyRegistration(email: string, code: string): Promise<AccountIdentity>;
  login(email: string, password: string): Promise<AccountIdentity>;
  requestReset(email: string): Promise<void>;
  resetPassword(email: string, code: string, password: string): Promise<void>;
  startGoogle(redirectTo: string): Promise<{ url: string; state: string }>;
  finishGoogle(code: string, state: string): Promise<AccountIdentity>;
  sendCode(email: string, redirectTo?: string): Promise<void>;
  verifyCode(email: string, code: string): Promise<AccountIdentity>;
  verifyLink(tokenHash: string): Promise<AccountIdentity & { email: string }>;
}
export interface AccountRepository {
  openSession(
    hash: string,
    userId: string,
    previousHash?: string,
  ): Promise<void>;
  readSession(hash: string): Promise<AccountIdentity | null>;
  revokeSession(hash: string): Promise<void>;
  claimAvailable(guestKey: string, userId: string): Promise<boolean>;
  claim(guestKey: string, userId: string): Promise<ClaimResult>;
}
export interface SessionTokens {
  generate(): string;
  hash(token: string): string;
}
