import "server-only";
import * as webpush from "web-push";
import type {
  PushPayload,
  PushProvider,
  PushResult,
  PushSubscriptionData,
} from "../public";

export type VapidConfig = Readonly<{
  publicKey: string;
  privateKey: string;
  subject: string;
}>;

export function createWebPushProvider(vapid: VapidConfig | null): PushProvider {
  return {
    publicKey: vapid?.publicKey ?? null,
    configured: vapid !== null,
    async send(
      subscription: PushSubscriptionData,
      payload: PushPayload,
      options?: { ttlSeconds?: number; timeoutMs?: number },
    ): Promise<PushResult> {
      if (!vapid) return "retry";
      try {
        await webpush.sendNotification(
          subscription as webpush.PushSubscription,
          JSON.stringify(payload),
          {
            vapidDetails: vapid,
            TTL: options?.ttlSeconds ?? 3600,
            timeout: options?.timeoutMs ?? 7000,
          },
        );
        return "accepted";
      } catch (e) {
        if (
          e instanceof webpush.WebPushError &&
          [404, 410].includes(e.statusCode)
        ) {
          return "gone";
        }
        return "retry";
      }
    },
  };
}
