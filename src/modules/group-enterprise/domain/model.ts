function validRecipientEmail(email: string) {
  if (email.length > 254) return false;
  const [local, domain, ...extra] = email.split("@");
  if (
    !local ||
    local.length > 64 ||
    !domain ||
    extra.length ||
    !domain.includes(".")
  )
    return false;
  return (
    local.split(".").every((part) => /^[a-z0-9_+%'!-]+$/i.test(part)) &&
    domain
      .split(".")
      .every((label) =>
        /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(label),
      ) &&
    /\.[a-z]{2,63}$/i.test(domain)
  );
}
export const orgRoles = [
  "org_owner",
  "campaign_manager",
  "analyst",
  "viewer",
] as const;

export type OrgRole = (typeof orgRoles)[number];

export type GroupExperienceSummary = {
  id: string;
  title: string;
  recipientName: string;
  occasion: string;
  template: string;
  status: "collecting" | "published" | "revoked" | "deleted";
  contributorCap: number;
  moderationRequired: boolean;
  inviteExpiresAt: string;
  publishedAt: string | null;
  createdAt: string;
  approved: number;
  pending: number;
};

export type GroupContribution = {
  id: string;
  displayName: string;
  message: string;
  visibility: "pending" | "approved" | "hidden" | "removed" | "reported";
  createdAt: string;
};

export type OrganisationSummary = {
  id: string;
  name: string;
  slug: string;
  brandColor: string;
  retentionDays: number;
  status: "active" | "suspended";
  role: OrgRole;
  campaigns: number;
  members: number;
};

export type EnterpriseCampaignSummary = {
  id: string;
  title: string;
  occasion: string;
  template: string;
  senderName: string;
  status: "draft" | "scheduled" | "active" | "completed" | "deleted";
  scheduledFor: string | null;
  createdAt: string;
  total: number;
  queued: number;
  sent: number;
  opened: number;
  suppressed: number;
};

export type AdminGroupEnterpriseStats = {
  groups: {
    total: number;
    collecting: number;
    published: number;
    revoked: number;
    contributionsTotal: number;
    contributionsApproved: number;
    contributionsPending: number;
    contributionsReported: number;
    topGroups: Array<{
      id: string;
      title: string;
      status: string;
      organiser: string;
      approved_contributions: number;
      total_contributions: number;
    }>;
  };
  enterprise: {
    organisations: number;
    activeOrganisations: number;
    orgMembers: number;
    campaigns: number;
    activeCampaigns: number;
    recipientsTotal: number;
    recipientsSent: number;
    recipientsOpened: number;
    recipientsSuppressed: number;
    topOrganisations: Array<{
      id: string;
      name: string;
      slug: string;
      status: string;
      campaigns: number;
      recipients: number;
      sent: number;
      opened: number;
    }>;
  };
};

export function parseBulkRecipients(
  rawLines: string,
  consentBasis: "consent" | "legitimate_interest" = "legitimate_interest",
): Array<{
  name: string;
  email: string;
  consentBasis: "consent" | "legitimate_interest";
  note: string;
}> {
  const seen = new Set<string>();
  const out: Array<{
    name: string;
    email: string;
    consentBasis: "consent" | "legitimate_interest";
    note: string;
  }> = [];

  for (const line of rawLines.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const parts = trimmed.split(",").map((p) => p.trim());
    if (parts.length < 2) continue;
    const [name, rawEmail, note = ""] = parts;
    const email = rawEmail.toLowerCase();
    if (!name || !validRecipientEmail(email)) continue;
    if (seen.has(email)) continue;
    seen.add(email);
    out.push({
      name: name.slice(0, 80),
      email,
      consentBasis,
      note: note.slice(0, 1000),
    });
    if (out.length >= 500) break;
  }
  return out;
}
