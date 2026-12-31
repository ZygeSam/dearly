import { z } from "zod";
import { api, reply } from "@/lib/http";
import { appOrigin, json, originGuard, rate } from "@/lib/security";
import { requireAccount } from "@/composition/identity";
import {
  generateOpaqueToken,
  groupLinkToken,
  groupEnterprise,
  groupEnterpriseEnabled,
  hashOpaqueToken,
} from "@/composition/group-enterprise";
import { DomainError } from "@/shared/domain/errors";

const postSchema = z.discriminatedUnion("action", [
  z.strictObject({
    action: z.enum(["unpublish", "replace_invite", "replace_public"]),
    groupId: z.uuid(),
  }),
  z.strictObject({
    action: z.literal("create"),
    title: z.string().trim().min(2).max(120),
    recipientName: z.string().trim().min(1).max(80),
    occasion: z.string().trim().max(40).default("gratitude"),
    template: z
      .enum(["wax-seal", "frosted-window", "christmas-tree"])
      .default("wax-seal"),
    inviteDays: z.number().int().min(1).max(90).default(14),
    contributorCap: z.number().int().min(1).max(200).default(50),
    moderationRequired: z.boolean().default(true),
  }),
  z.strictObject({
    action: z.literal("moderate"),
    contributionId: z.uuid(),
    visibility: z.enum(["approved", "hidden", "removed"]),
  }),
  z.strictObject({
    action: z.literal("publish"),
    groupId: z.uuid(),
  }),
  z.strictObject({
    action: z.literal("revoke"),
    groupId: z.uuid(),
  }),
]);

export const GET = api(async (req) => {
  if (!groupEnterpriseEnabled()) throw new DomainError("not_found");
  const identity = await requireAccount(req);
  await rate(req, "groups-read", 90, "user:" + identity.userId);
  const id = req.nextUrl.searchParams.get("id");
  if (id) {
    const { linkNonce, linkHash, ...detail } =
      await groupEnterprise.groupDetail(identity.userId, z.uuid().parse(id));
    const token =
      linkNonce && (await groupLinkToken(identity.userId, linkNonce));
    const link =
      token && hashOpaqueToken(token) === linkHash
        ? appOrigin(req) +
          "/open/group/" +
          token +
          (detail.group.status === "collecting" ? "?mode=invite" : "")
        : null;
    return reply({ ...detail, link });
  }
  return reply(await groupEnterprise.groupList(identity.userId));
});

export const POST = api(async (req) => {
  originGuard(req);
  if (!groupEnterpriseEnabled()) throw new DomainError("not_found");
  const identity = await requireAccount(req);
  await rate(req, "groups-write", 30, "user:" + identity.userId);
  const data = postSchema.parse(await json(req));

  if (data.action === "create") {
    const linkNonce = generateOpaqueToken();
    const inviteToken = await groupLinkToken(identity.userId, linkNonce);
    const res = await groupEnterprise.groupCreate({
      userId: identity.userId,
      title: data.title,
      recipientName: data.recipientName,
      occasion: data.occasion,
      template: data.template,
      linkNonce,
      inviteHash: hashOpaqueToken(inviteToken),
      inviteDays: data.inviteDays,
      contributorCap: data.contributorCap,
      moderationRequired: data.moderationRequired,
    });
    return reply(
      {
        ...res,
        inviteUrl:
          appOrigin(req) + "/open/group/" + inviteToken + "?mode=invite",
      },
      201,
    );
  }

  if (data.action === "moderate") {
    return reply(
      await groupEnterprise.groupModerate(
        identity.userId,
        data.contributionId,
        data.visibility,
      ),
    );
  }

  if (data.action === "publish") {
    const linkNonce = generateOpaqueToken();
    const publicToken = await groupLinkToken(identity.userId, linkNonce);
    const res = await groupEnterprise.groupPublish(
      identity.userId,
      data.groupId,
      hashOpaqueToken(publicToken),
      linkNonce,
    );
    return reply({
      ...res,
      url: appOrigin(req) + "/open/group/" + publicToken,
    });
  }

  if (data.action !== "revoke") {
    const nonce = generateOpaqueToken();
    return reply(
      await groupEnterprise.groupChangeLink(
        identity.userId,
        data.groupId,
        data.action,
        nonce,
        hashOpaqueToken(await groupLinkToken(identity.userId, nonce)),
      ),
    );
  }
  return reply(
    await groupEnterprise.groupRevoke(identity.userId, data.groupId),
  );
});
