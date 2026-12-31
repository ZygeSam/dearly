import { api, reply } from "@/lib/http";
import { accountStatus } from "@/composition/identity";
export const GET = api(async (req) => reply(await accountStatus(req)));
