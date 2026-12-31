import "server-only";
import { rpc } from "@/shared/infrastructure/database";
import { requireResult } from "@/shared/domain/errors";
import type {
  AdminGroupEnterpriseStats,
  EnterpriseCampaignSummary,
  GroupContribution,
  GroupExperienceSummary,
  OrganisationSummary,
  OrgRole,
} from "../domain/model";

const call = <T>(p_action: string, p_payload: object) =>
  rpc<T>(
    [
      "group_detail",
      "group_unpublish",
      "group_replace_invite",
      "group_replace_public",
    ].includes(p_action) || "linkNonce" in p_payload
      ? "app_group_links_v35"
      : "app_group_enterprise_v24",
    { p_action, p_payload },
  ).then(requireResult);

export const groupEnterpriseRepository = {
  // Group appreciation
  groupCreate: (payload: {
    userId: string;
    title: string;
    recipientName: string;
    occasion: string;
    template: string;
    linkNonce?: string;
    inviteHash: string;
    inviteDays?: number;
    contributorCap?: number;
    moderationRequired?: boolean;
  }) =>
    call<{ id: string; status: string; inviteExpiresAt: string }>(
      "group_create",
      payload,
    ),
  groupList: (userId: string) =>
    call<{ items: GroupExperienceSummary[] }>("group_list", { userId }),
  groupDetail: (userId: string, groupId: string) =>
    call<{
      linkNonce?: string;
      linkHash?: string;
      group: GroupExperienceSummary;
      contributions: GroupContribution[];
    }>("group_detail", { userId, groupId }),
  groupInviteInfo: (inviteHash: string) =>
    call<{
      id: string;
      title: string;
      recipientName: string;
      occasion: string;
      spotsRemaining: number;
    }>("group_invite_info", { inviteHash }),
  groupContribute: (payload: {
    inviteHash: string;
    userId?: string | null;
    actorHash: string;
    displayName: string;
    message: string;
  }) => call<{ id: string; visibility: string }>("group_contribute", payload),
  groupModerate: (
    userId: string,
    contributionId: string,
    visibility: "approved" | "hidden" | "removed",
  ) =>
    call<{ ok: boolean; visibility: string }>("group_moderate", {
      userId,
      contributionId,
      visibility,
    }),
  groupChangeLink: (
    userId: string,
    groupId: string,
    action: "unpublish" | "replace_invite" | "replace_public",
    linkNonce: string,
    hash: string,
  ) =>
    call<{ ok: boolean }>("group_" + action, {
      userId,
      groupId,
      linkNonce,
      inviteHash: hash,
      publicHash: hash,
    }),
  groupPublish: (
    userId: string,
    groupId: string,
    publicHash: string,
    linkNonce?: string,
  ) =>
    call<{ ok: boolean; status: string }>("group_publish", {
      userId,
      groupId,
      ...(linkNonce ? { linkNonce } : {}),
      publicHash,
    }),
  groupRevoke: (userId: string, groupId: string) =>
    call<{ ok: boolean; status: string }>("group_revoke", {
      userId,
      groupId,
    }),
  groupPublicRead: (publicHash: string) =>
    call<{
      title: string;
      recipientName: string;
      occasion: string;
      template: string;
      publishedAt: string;
      contributions: Array<{
        displayName: string;
        message: string;
        createdAt: string;
      }>;
    }>("group_public_read", { publicHash }),

  // Enterprise organisations & campaigns
  orgCreate: (payload: {
    userId: string;
    name: string;
    slug: string;
    brandColor?: string;
    retentionDays?: number;
  }) => call<{ id: string; slug: string }>("org_create", payload),
  orgList: (userId: string) =>
    call<{ items: OrganisationSummary[] }>("org_list", { userId }),
  orgAddMember: (
    userId: string,
    orgId: string,
    targetUserId: string,
    role: OrgRole,
  ) =>
    call<{ ok: boolean }>("org_add_member", {
      userId,
      orgId,
      targetUserId,
      role,
    }),
  orgSuppress: (
    userId: string,
    orgId: string,
    emailHash: string,
    reason?: string,
  ) =>
    call<{ ok: boolean }>("org_suppress", {
      userId,
      orgId,
      emailHash,
      reason,
    }),
  campaignCreate: (payload: {
    userId: string;
    orgId: string;
    title: string;
    occasion: string;
    template: string;
    senderName: string;
    scheduledFor?: string;
  }) => call<{ id: string; status: string }>("campaign_create", payload),
  campaignList: (userId: string, orgId: string) =>
    call<{ items: EnterpriseCampaignSummary[] }>("campaign_list", {
      userId,
      orgId,
    }),
  campaignImport: (
    userId: string,
    campaignId: string,
    recipients: Array<{
      name: string;
      recipientHash: string;
      consentBasis: string;
      note: string;
      tokenHash: string;
    }>,
  ) =>
    call<{ inserted: number; suppressed: number; skipped: number }>(
      "campaign_import",
      { userId, campaignId, recipients },
    ),
  campaignLaunch: (userId: string, campaignId: string) =>
    call<{ ok: boolean; status: string }>("campaign_launch", {
      userId,
      campaignId,
    }),

  // Admin stats & leaderboards
  adminSummary: (admin: string, days = 30) =>
    call<AdminGroupEnterpriseStats>("admin_summary", { admin, days }),
};
