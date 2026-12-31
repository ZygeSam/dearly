import { reply } from "@/lib/http";
import { configurationReady } from "@/shared/infrastructure/release";
import { accounts } from "@/composition/identity";
import { letters } from "@/composition/letters";
export const dynamic = "force-dynamic";
export async function GET() {
  if (!configurationReady()) return reply({ status: "not_ready" }, 503);
  try {
    const [policy] = await Promise.all([
      letters.policy(),
      letters.trials(null),
      accounts.ready(),
    ]);
    if (!policy?.maxChars) return reply({ status: "not_ready" }, 503);
    return reply({ status: "ready" });
  } catch {
    return reply({ status: "not_ready" }, 503);
  }
}
