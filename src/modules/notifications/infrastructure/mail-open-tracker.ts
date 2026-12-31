import "server-only";
import { rpc } from "@/shared/infrastructure/database";
import { requireResult } from "@/shared/domain/errors";
import {
  normalizeTrackingOrigin,
  type MailOpenStatus,
  type MailOpenTracker,
} from "../public";

export function mailImageAction<T>(
  p_action: "load" | "cleanup" | "issue" | "status" | "consent",
  p_payload: object,
) {
  return rpc<T>("app_mail_images_v17", { p_action, p_payload }).then(
    requireResult,
  );
}

export function createMailOpenTracker(options: {
  enabled: () => boolean;
  appBaseUrl: () => string | undefined;
  nodeEnv: () => string | undefined;
  appEnv: () => string | undefined;
}): MailOpenTracker {
  return {
    get enabled() {
      return options.enabled();
    },
    async issue({ id, lease }) {
      if (!options.enabled()) return undefined;
      const origin = normalizeTrackingOrigin(
        options.appBaseUrl(),
        options.nodeEnv(),
        options.appEnv(),
      );
      if (!origin) return undefined;
      const { token } = await mailImageAction<{ token?: string }>("issue", {
        id,
        lease,
      });
      return token
        ? origin + "/api/mail/image?t=" + encodeURIComponent(token)
        : undefined;
    },
    async recordLoad(token) {
      if (!options.enabled()) return;
      await mailImageAction("load", { token });
    },
    status: (member) => mailImageAction<MailOpenStatus>("status", { member }),
    setConsent: (member, enabled) =>
      mailImageAction<MailOpenStatus>("consent", { member, enabled }),
    async cleanup() {
      if (options.enabled()) await mailImageAction("cleanup", {});
    },
  };
}
