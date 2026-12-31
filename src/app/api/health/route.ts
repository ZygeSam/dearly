import { reply } from "@/lib/http";
export const dynamic = "force-dynamic";
export function GET() {
  return reply({ status: "ok" });
}
