import { z } from "zod";
import { api, reply } from "@/lib/http";
import { json, originGuard, rate } from "@/lib/security";
import { requireAccount } from "@/composition/identity";
import {
  generateOpaqueToken,
  groupEnterprise,
  groupEnterpriseEnabled,
  hashOpaqueToken,
  hashOrgRecipientEmail,
} from "@/composition/group-enterprise";
import { orgRoles, parseBulkRecipients } from "@/modules/group-enterprise/public";
import { DomainError } from "@/shared/domain/errors";

const postSchema = z.discriminatedUnion("action", [
  z.strictObject({
    action: z.literal("org_create"),
    name: z.string().trim().min(2).max(120),
    slug: z.string().trim().toLowerCase().regex(/^[a-z0-9][a-z0-9-]{2,40}$/),
    brandColor: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
    retentionDays: z.number().int().min(7).max(1825).optional(),
  }),
  z.strictObject({
    action: z.literal("org_add_member"),
    orgId: z.uuid(),
    targetUserId: z.uuid(),
    role: z.enum(orgRoles),
  }),
  z.strictObject({
    action: z.literal("org_suppress"),
    orgId: z.uuid(),
    email: z.string().trim().pipe(z.email().max(254)),
    reason: z.string().trim().max(60).optional(),
  }),
  z.strictObject({
    action: z.literal("campaign_create"),
    orgId: z.uuid(),
    title: z.string().trim().min(2).max(120),
    occasion: z.string().trim().max(40).default("gratitude"),
    template: z.enum(["wax-seal", "frosted-window", "christmas-tree"]).default("wax-seal"),
    senderName: z.string().trim().min(1).max(80),
    scheduledFor: z.iso.datetime().optional(),
  }),
  z.strictObject({
    action: z.literal("campaign_import"),
    orgId: z.uuid(),
    campaignId: z.uuid(),
    rawLines: z.string().trim().min(3).max(50000),
    consentBasis: z.enum(["consent", "legitimate_interest"]).default("legitimate_interest"),
  }),
  z.strictObject({
    action: z.literal("campaign_launch"),
    campaignId: z.uuid(),
  }),
]);

export const GET = api(async (req) => {
  if (!groupEnterpriseEnabled()) throw new DomainError("not_found");
  const identity = await requireAccount(req);
  await rate(req, "enterprise-read", 90, "user:" + identity.userId);
  const orgId = req.nextUrl.searchParams.get("orgId");
  if (orgId) {
    return reply(
      await groupEnterprise.campaignList(identity.userId, z.uuid().parse(orgId)),
    );
  }
  return reply(await groupEnterprise.orgList(identity.userId));
});

export const POST = api(async (req) => {
  originGuard(req);
  if (!groupEnterpriseEnabled()) throw new DomainError("not_found");
  const identity = await requireAccount(req);
  await rate(req, "enterprise-write", 30, "user:" + identity.userId);
  const data = postSchema.parse(await json(req));

  switch (data.action) {
    case "org_create":
      return reply(
        await groupEnterprise.orgCreate({
          userId: identity.userId,
          name: data.name,
          slug: data.slug,
          brandColor: data.brandColor,
          retentionDays: data.retentionDays,
        }),
        201,
      );
    case "org_add_member":
      return reply(
        await groupEnterprise.orgAddMember(
          identity.userId,
          data.orgId,
          data.targetUserId,
          data.role,
        ),
      );
    case "org_suppress":
      return reply(
        await groupEnterprise.orgSuppress(
          identity.userId,
          data.orgId,
          await hashOrgRecipientEmail(data.orgId, data.email),
          data.reason,
        ),
      );
    case "campaign_create":
      return reply(
        await groupEnterprise.campaignCreate({
          userId: identity.userId,
          orgId: data.orgId,
          title: data.title,
          occasion: data.occasion,
          template: data.template,
          senderName: data.senderName,
          scheduledFor: data.scheduledFor,
        }),
        201,
      );
    case "campaign_import": {
      const parsed = parseBulkRecipients(data.rawLines, data.consentBasis);
      if (!parsed.length) throw new DomainError("invalid_input");
      const recipients = await Promise.all(
        parsed.map(async (r) => ({
          name: r.name,
          recipientHash: await hashOrgRecipientEmail(data.orgId, r.email),
          consentBasis: r.consentBasis,
          note: r.note,
          tokenHash: hashOpaqueToken(generateOpaqueToken()),
        })),
      );
      return reply(
        await groupEnterprise.campaignImport(
          identity.userId,
          data.campaignId,
          recipients,
        ),
      );
    }
    case "campaign_launch":
      return reply(
        await groupEnterprise.campaignLaunch(identity.userId, data.campaignId),
      );
  }
});
