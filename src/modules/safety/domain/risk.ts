export const riskEventTypes = [
  "guest_create",
  "account_register",
  "account_login",
  "account_claim",
  "letter_publish",
  "trial_exhausted",
  "payment_init",
  "reaction",
  "report",
  "referral_click",
  "referral_attribute",
  "reward_claim",
] as const;

export type RiskEventType = (typeof riskEventTypes)[number];
export type RiskDecision = "allow" | "flag" | "challenge" | "block";
export type RiskSeverity = "low" | "medium" | "high" | "critical";

export type RiskSignal = {
  eventType: RiskEventType;
  actorKey: string;
  deviceHash?: string | null;
  ipHash?: string | null;
  subnetHash?: string | null;
  uaHash?: string | null;
  emailHash?: string | null;
  targetKey?: string | null;
  enforce?: boolean;
};

export type RiskEvaluation = {
  decision: RiskDecision;
  rawDecision: RiskDecision;
  severity: RiskSeverity;
  rules: string[];
  eventId: string | null;
};

export type RiskSummary = {
  open: number;
  blocked: number;
  challenged: number;
  events: Array<{
    id: string;
    rule: string;
    severity: RiskSeverity;
    decision: RiskDecision;
    event: RiskEventType;
    status: "open" | "resolved" | "dismissed";
    details: Record<string, unknown>;
    time: string;
  }>;
};

/**
 * Normalizes an email address solely for alias-farming detection before HMAC hashing.
 * Collapses +tags for all providers and dots for Gmail/Googlemail.
 */
export function normalizeEmailForRisk(raw: string): string {
  const trimmed = raw.trim().toLowerCase();
  const at = trimmed.lastIndexOf("@");
  if (at <= 0 || at === trimmed.length - 1) return trimmed;
  let local = trimmed.slice(0, at);
  let domain = trimmed.slice(at + 1);
  const plus = local.indexOf("+");
  if (plus >= 0) local = local.slice(0, plus);
  if (domain === "googlemail.com") domain = "gmail.com";
  if (domain === "gmail.com") local = local.replaceAll(".", "");
  return `${local}@${domain}`;
}

/**
 * Extracts a coarse network prefix for cookie-wipe / incognito burst detection:
 * IPv4 /24 (first 3 octets) or IPv6 /48 (first 3 hextets).
 * Returns null for unrecognized or loopback/untrusted inputs.
 */
export function extractSubnetPrefix(ip: string): string | null {
  const value = ip.trim().toLowerCase();
  if (!value || value === "local-untrusted") return null;
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(value)) {
    const parts = value.split(".").map(Number);
    if (parts.some((n) => n < 0 || n > 255)) return null;
    if (parts[0] === 127 || (parts[0] === 10 && parts[1] === 0)) return null;
    return `v4:${parts[0]}.${parts[1]}.${parts[2]}.0/24`;
  }
  if (value.includes(":")) {
    const clean = value.split("%")[0];
    if (clean === "::1") return null;
    const expanded = expandIpv6(clean);
    if (!expanded) return null;
    return `v6:${expanded.slice(0, 3).join(":")}::/48`;
  }
  return null;
}

function expandIpv6(address: string): string[] | null {
  const halves = address.split("::");
  if (halves.length > 2) return null;
  const left = halves[0] ? halves[0].split(":") : [];
  const right = halves[1] ? halves[1].split(":") : [];
  if (halves.length === 1) {
    return left.length === 8 && left.every((h) => /^[0-9a-f]{1,4}$/.test(h))
      ? left.map((h) => h.padStart(4, "0"))
      : null;
  }
  const missing = 8 - left.length - right.length;
  if (missing < 1) return null;
  const full = [...left, ...Array<string>(missing).fill("0"), ...right];
  return full.every((h) => /^[0-9a-f]{1,4}$/.test(h))
    ? full.map((h) => h.padStart(4, "0"))
    : null;
}
