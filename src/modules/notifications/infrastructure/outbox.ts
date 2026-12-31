import "server-only";
import { rpc } from "@/shared/infrastructure/database";
import type { Outbox } from "../public";
export const mailOutbox: Outbox = {
  claim: (provider) =>
    rpc("app_mail_v8", { p_action: "claim", p_payload: { provider } }),
  finish: (result) =>
    rpc(result.service ? "app_mail_routing_v36" : "app_mail_v8", {
      p_action: "finish",
      p_payload: result,
    }),
};
