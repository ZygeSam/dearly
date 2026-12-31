import "server-only";
import { rpc } from "@/shared/infrastructure/database";
import { requireResult } from "@/shared/domain/errors";
import type { ResponseAlertJob, ResponseAlertQueue } from "../public";

function act<T>(p_action: string, p_owner: string | null, p_payload: object) {
  return rpc<T>("app_notifications_v15", {
    p_action,
    p_owner,
    p_payload,
  }).then(requireResult);
}

export const responseAlertQueue: ResponseAlertQueue = {
  deviceAction: (action, owner, payload) => act(action, owner, payload),
  claim: (testInbox) =>
    act<ResponseAlertJob | { skip: true } | null>("claim", null, { testInbox }),
  finish: (result) => act<{ saved: boolean }>("finish", null, result),
};
