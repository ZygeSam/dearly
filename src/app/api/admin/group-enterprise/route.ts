import { z } from "zod";
import { api, reply } from "@/lib/http";
import { rate } from "@/lib/security";
import { requireAdmin } from "@/composition/admin";
import {
  groupEnterprise,
  groupEnterpriseEnabled,
} from "@/composition/group-enterprise";
import { DomainError } from "@/shared/domain/errors";

export const GET = api(async (req) => {
  if (!groupEnterpriseEnabled()) throw new DomainError("not_found");
  await rate(req, "admin-group-enterprise", 60);
  const admin = await requireAdmin(req);
  const days = z
    .enum(["0", "7", "30", "90"])
    .default("30")
    .parse(req.nextUrl.searchParams.get("days") ?? undefined);
  return reply(await groupEnterprise.adminSummary(admin, Number(days)));
});
