import type { NextRequest } from "next/server";
import { handle, reply } from "@/lib/http";
import { originGuard, rate } from "@/lib/security";
import {
  adminGoogleRequest,
  clearAdminGoogle,
  exchangeAdminGoogle,
} from "@/composition/identity";
export async function POST(req: NextRequest) {
  const result = await handle(async () => {
    originGuard(req);
    const { code, state } = await adminGoogleRequest(req);
    await rate(req, "admin-google", 20);
    return reply(await exchangeAdminGoogle(code, state));
  });
  return clearAdminGoogle(result);
}
