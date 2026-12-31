import { after } from "next/server";
import { deliverResponses } from "@/composition/response-alerts";
import { api, reply } from "@/lib/http";
import { originGuard, json, rate } from "@/lib/security";
import { creator, accountCookie } from "@/composition/identity";
import { responseAction, responseHash } from "@/composition/recipient";
import { responsesEnabled } from "@/shared/infrastructure/responses";
import { tokenSchema } from "@/lib/contracts";
import { DomainError } from "@/shared/domain/errors";
import { z } from "zod";
const schema = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("available"), token: tokenSchema }),
  z.strictObject({
    action: z.literal("send"),
    token: tokenSchema,
    body: z.string().trim().min(1).max(1000),
  }),
  z.strictObject({ action: z.literal("list") }),
  z.strictObject({
    action: z.literal("settings"),
    enabled: z.boolean(),
    email: z.boolean(),
  }),
  z.strictObject({ action: z.enum(["hide", "block", "report"]), id: z.uuid() }),
]);
export const POST = api(async (req) => {
  originGuard(req);
  if (!responsesEnabled()) throw new DomainError("not_found");
  const data = schema.parse(await json(req));
  if (data.action === "available") {
    await rate(req, "response-check", 100);
    return reply(
      await responseAction("available", null, {
        hash: responseHash(data.token),
      }),
    );
  }
  if (!accountCookie(req)) throw new DomainError("sign_in_required");
  const { owner } = await creator(req);
  await rate(
    req,
    data.action === "send" ? "response-send" : "response-inbox",
    data.action === "send" ? 12 : 90,
    owner,
  );
  const result = await responseAction(
    data.action,
    owner,
    data.action === "send"
      ? { hash: responseHash(data.token), body: data.body }
      : data,
  );
  if (data.action === "send")
    after(async () => {
      await deliverResponses().catch(() =>
        console.warn("Response notification retry pending"),
      );
    });
  return reply(result);
});
