import { randomBytes } from "node:crypto";
import { z } from "zod";
import { supportCall } from "@/composition/admin";
import { api, reply } from "@/lib/http";
import { json, originGuard, rate, sha } from "@/lib/security";
const input = z.discriminatedUnion("action", [
  z
    .object({
      action: z.literal("submit"),
      category: z.enum(["support", "suggestion", "feedback"]),
      message: z.string().trim().min(5).max(3000),
      email: z.union([z.string().trim().email().max(254), z.literal("")]),
    })
    .strict(),
  z
    .object({
      action: z.literal("lookup"),
      code: z
        .string()
        .trim()
        .regex(/^[a-f0-9]{40}$/),
    })
    .strict(),
]);
export const POST = api(async (req) => {
  originGuard(req);
  const data = input.parse(await json(req));
  await rate(req, "support-" + data.action, data.action === "lookup" ? 30 : 6);
  if (data.action === "lookup")
    return reply(await supportCall(null, "lookup", { hash: sha(data.code) }));
  const code = randomBytes(20).toString("hex");
  await supportCall(null, "submit", {
    category: data.category,
    email: data.email,
    message: data.message,
    hash: sha(code),
  });
  return reply({ code });
});
