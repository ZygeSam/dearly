import "server-only";
import { rpc } from "@/shared/infrastructure/database";
import { requireResult } from "@/shared/domain/errors";
export function money<T = Record<string, unknown>>(
  p_action: string,
  p_payload: object,
) {
  return rpc<T>("app_money_v43", { p_action, p_payload }).then(requireResult);
}
