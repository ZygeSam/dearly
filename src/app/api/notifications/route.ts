import { api, reply } from "@/lib/http";
import { creator, accountCookie } from "@/composition/identity";
import {
  testDevice,
  deviceSettings,
  validPushEndpoint,
} from "@/composition/response-alerts";
import { responsesEnabled } from "@/shared/infrastructure/responses";
import { DomainError } from "@/shared/domain/errors";
import { originGuard, json, rate } from "@/lib/security";
import { z } from "zod";
const endpoint = z.string().max(2048).refine(validPushEndpoint);
const schema = z.discriminatedUnion("action", [
  z.strictObject({
    action: z.literal("status"),
    endpoint: endpoint.optional(),
  }),
  z.strictObject({ action: z.literal("unsubscribe"), endpoint }),
  z.strictObject({
    action: z.enum(["subscribe", "test"]),
    endpoint,
    keys: z.strictObject({
      auth: z.string().regex(/^[A-Za-z0-9_-]{22}$/),
      p256dh: z.string().regex(/^[A-Za-z0-9_-]{87}$/),
    }),
  }),
]);
export const POST = api(async (req) => {
  originGuard(req);
  if (!responsesEnabled() || !accountCookie(req))
    throw new DomainError("sign_in_required");
  const { owner } = await creator(req);
  await rate(req, "notifications", 45, owner);
  const input = schema.parse(await json(req));
  if (input.action === "test") {
    await rate(req, "notification-test", 3, owner);
    return reply(
      await testDevice(owner, { endpoint: input.endpoint, keys: input.keys }),
    );
  }
  const { action, ...data } = input;
  return reply(await deviceSettings(action, owner, data));
});
