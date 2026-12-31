import { z } from "zod";
import { api, reply } from "@/lib/http";
import { json, originGuard, rate } from "@/lib/security";
import { requireAdmin } from "@/composition/admin";
import { emailAdmin, services } from "@/composition/notifications";
const schema = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("report") }),
  z.strictObject({ action: z.literal("check") }),
  z.strictObject({
    action: z.literal("configure"),
    service: z.enum(["auto", ...services]),
  }),
]);
export const POST = api(async (req) => {
  originGuard(req);
  const actor = await requireAdmin(req);
  const input = schema.parse(await json(req));
  await rate(
    req,
    "email-" + input.action,
    input.action === "check" ? 4 : 30,
    "user:" + actor,
  );
  return reply(
    await emailAdmin(
      actor,
      input.action,
      "service" in input ? input.service : undefined,
    ),
  );
});
