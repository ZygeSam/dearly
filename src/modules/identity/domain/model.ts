export type AccountIdentity = { userId: string };
export type ClaimResult = { claimed: number; alreadyClaimed: boolean };
export type DraftNamespace = "guest" | `account:${string}`;
export type AccountStatus = {
  enabled: boolean;
  googleEnabled?: boolean;
  signedIn: boolean;
  namespace: DraftNamespace | null;
  sessionExpired: boolean;
  claimAvailable: boolean;
  claimUnavailable?: boolean;
  registeredTrialLimit?: number;
};
export const ACCOUNT_SESSION_SECONDS = 30 * 86400;
