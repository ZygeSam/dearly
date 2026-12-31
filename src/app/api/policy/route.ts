import { api, reply } from "@/lib/http";
import { letters } from "@/composition/letters";
export const GET = api(async () => reply(await letters.policy()));
