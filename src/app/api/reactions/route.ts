import { api, reply } from "@/lib/http";
import { json, originGuard, rate, guest, setGuest } from "@/lib/security";
import { tokenSchema } from "@/lib/contracts";
import { reactionChoices, type Reaction } from "@/modules/recipient/public";
import { reactions } from "@/composition/recipient";
import { z } from "zod";
const schema = z
  .object({
    token: tokenSchema,
    reaction: z.enum(Object.keys(reactionChoices) as [Reaction, ...Reaction[]]),
  })
  .strict();
export const POST = api(async (req) => {
  originGuard(req);
  const data = schema.parse(await json(req));
  const actor = await guest(req, true);
  await rate(req, "reaction", 40, actor.owner);
  const result = await reactions.react(data.token, actor.owner, data.reaction);
  return setGuest(reply(result), actor.cookie);
});
