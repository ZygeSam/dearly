import type {
  DeliveryState,
  EmailMessage,
  MailOpenStatus,
  OutboxJob,
  PushPayload,
  PushResult,
  PushSubscriptionData,
  ResponseAlertJob,
} from "../domain/models";

/** Sends a transactional email message using a stable idempotency key. */
export interface EmailProvider {
  send(
    message: EmailMessage,
  ): Promise<{ providerMessageId: string; service?: string }>;
}

/** Polls delivery status for a previously accepted provider message ID. */
export interface DeliveryTracker {
  status(id: string): Promise<DeliveryState>;
}

/** Transactional outbox for account/receipt/refund email jobs. */
export interface Outbox {
  claim(provider: string): Promise<OutboxJob | { skipped: true } | null>;
  finish(result: {
    id: string;
    lease: string;
    outcome: "accepted" | "retry" | "delivered" | "bounced" | "failed";
    service?: string;
    messageId?: string;
  }): Promise<{ saved: boolean }>;
}

/** Sends Web Push notifications through an abstract provider (e.g. VAPID/web-push). */
export interface PushProvider {
  readonly publicKey: string | null;
  readonly configured: boolean;
  send(
    subscription: PushSubscriptionData,
    payload: PushPayload,
    options?: { ttlSeconds?: number; timeoutMs?: number },
  ): Promise<PushResult>;
}

/** Persistence port for device subscriptions and response-alert delivery queue. */
export interface ResponseAlertQueue {
  deviceAction(
    action: string,
    owner: string,
    payload: object,
  ): Promise<{ subscribed: boolean; testInbox: boolean; mailLive: boolean }>;
  claim(testInbox?: string): Promise<ResponseAlertJob | { skip: true } | null>;
  finish(result: {
    id: string;
    lease: string;
    state: "accepted" | "gone" | "retry";
  }): Promise<{ saved: boolean }>;
}

/** Consent-gated email image-load (open) tracking port. */
export interface MailOpenTracker {
  readonly enabled: boolean;
  issue(job: { id: string; lease: string }): Promise<string | undefined>;
  recordLoad(token: string): Promise<void>;
  status(memberId: string): Promise<MailOpenStatus>;
  setConsent(memberId: string, enabled: boolean): Promise<MailOpenStatus>;
  cleanup(): Promise<void>;
}
