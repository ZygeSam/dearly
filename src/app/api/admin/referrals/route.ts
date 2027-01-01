import { money } from "@/composition/money";
import { processTransfer } from "@/composition/banking";
import { z } from "zod";
import { api, reply } from "@/lib/http";
import { json, originGuard, rate } from "@/lib/security";
import { identifiedReport, requireAdmin } from "@/composition/admin";
import { referrals, referralsEnabled } from "@/composition/referrals";
import { DomainError } from "@/shared/domain/errors";

const postSchema = z.discriminatedUnion("action", [
  z.strictObject({
    action: z.literal("process_payout"),
    id: z.uuid(),
    status: z.enum(["approved", "check", "rejected"]),
    otp: z
      .string()
      .regex(/^\d{4,10}$/)
      .optional(),
    reference: z.string().trim().max(120).optional(),
  }),
  z.strictObject({
    action: z.literal("admin_status"),
    userId: z.uuid(),
    status: z.enum(["active", "paused", "suspended"]),
  }),
  z.strictObject({
    action: z.literal("admin_set_override"),
    overrideBps: z.union([z.literal(0), z.literal(20), z.literal(50)]),
  }),
]);

export const GET = api(async (req) => {
  if (!referralsEnabled()) throw new DomainError("not_found");
  await rate(req, "admin-referrals", 60);
  const admin = await requireAdmin(req);
  return reply(await identifiedReport(admin, await money("admin", { admin })));
});

export const POST = api(async (req) => {
  originGuard(req);
  if (!referralsEnabled()) throw new DomainError("not_found");
  await rate(req, "admin-referrals-write", 30);
  const admin = await requireAdmin(req);
  const data = postSchema.parse(await json(req));
  if (data.action === "process_payout") {
    return reply(
      await processTransfer(
        admin,
        data.id,
        data.status === "approved"
          ? "send"
          : data.status === "check"
            ? "check"
            : "reject",
        data.otp,
      ),
    );
  }
  if (data.action === "admin_status") {
    return reply(await referrals.adminStatus(admin, data.userId, data.status));
  }
  return reply(await referrals.adminSetOverride(admin, data.overrideBps));
});
