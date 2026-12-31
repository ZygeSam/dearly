export type ReportReason =
  "harassment" | "spam" | "impersonation" | "unsafe" | "other";
export function createModerationService(
  repo: {
    report(
      hash: string,
      reason: ReportReason,
      details: string,
    ): Promise<unknown>;
  },
  hash: (value: string) => string,
) {
  return {
    report: (token: string, reason: ReportReason, details: string) =>
      repo.report(hash(token), reason, details),
  };
}
