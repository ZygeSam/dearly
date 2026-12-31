import "server-only";
import {
  createLifecycleService,
  type JobStats,
} from "@/modules/lifecycle/public";
import { rpc } from "@/shared/infrastructure/database";
export const lifecycle = createLifecycleService({
  run: (p_limit) => rpc<JobStats>("app_run_jobs_v4", { p_limit }),
});
