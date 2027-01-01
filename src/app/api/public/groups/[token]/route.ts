import { requireAccount } from "@/composition/identity";
import { NextRequest } from "next/server";
import { z } from "zod";
import { handle, reply } from "@/lib/http";
import { json, originGuard, rate } from "@/lib/security";
import {
  groupEnterprise,
  groupNoteKey,
  groupEnterpriseEnabled,
  hashOpaqueToken,
} from "@/composition/group-enterprise";
import { DomainError } from "@/shared/domain/errors";

const tokenSchema = z.string().regex(/^[A-Za-z0-9_-]{16,80}$/);
const contributeSchema = z.strictObject({
  displayName: z.string().trim().min(1).max(80),
  message: z.string().trim().min(1).max(3000),
});

export const GET = (
  req: NextRequest,
  ctx: { params: Promise<{ token: string }> },
) =>
  handle(async () => {
    if (!groupEnterpriseEnabled()) throw new DomainError("not_found");
    await rate(req, "public-group-read", 120);
    const token = tokenSchema.parse((await ctx.params).token);
    const hash = hashOpaqueToken(token);
    if (req.nextUrl.searchParams.get("mode") === "invite") {
      await requireAccount(req);
      return reply({ invite: await groupEnterprise.groupInviteInfo(hash) });
    }
    return reply({ group: await groupEnterprise.groupPublicRead(hash) });
  });

export const POST = (
  req: NextRequest,
  ctx: { params: Promise<{ token: string }> },
) =>
  handle(async () => {
    originGuard(req);
    if (!groupEnterpriseEnabled()) throw new DomainError("not_found");
    const token = tokenSchema.parse((await ctx.params).token);
    const member = await requireAccount(req);
    const owner = "user:" + member.userId;
    await rate(req, "group-contribute", 20, owner);
    const body = contributeSchema.parse(await json(req));
    const res = await groupEnterprise.groupContribute({
      inviteHash: hashOpaqueToken(token),
      // Scope duplicate detection to one signed note. Rate limits stay per member.
      actorHash: groupNoteKey(owner, body.displayName, body.message),
      displayName: body.displayName,
      message: body.message,
    });
    return reply(res, 201);
  });
