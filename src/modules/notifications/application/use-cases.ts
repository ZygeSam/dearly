import { DomainError } from "@/shared/domain/errors";
import {
  validPushEndpoint,
  type DeviceAlertSettings,
  type EmailMessage,
  type OutboxJob,
  type PushResult,
  type PushSubscriptionData,
} from "../domain/models";
import type {
  DeliveryTracker,
  EmailProvider,
  Outbox,
  PushProvider,
  ResponseAlertQueue,
} from "./ports";

function escapeHtml(value: string) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

export function renderMail(job: OutboxJob, imageUrl?: string): EmailMessage {
  let subject = "Welcome to Dearly";
  let body =
    "Your account is ready. Open My letters to start a new letter or move guest letters from the browser where you wrote them.";
  if (job.kind === "response") {
    subject = "A private response arrived";
    body = "Sign in to Dearly and open My letters to read your response.";
  } else if (job.kind !== "welcome") {
    const format = new Intl.NumberFormat("en", {
      style: "currency",
      currency: job.currency,
    });
    const amount = format.format(
      job.amount / 10 ** (format.resolvedOptions().maximumFractionDigits ?? 2),
    );
    const paid = job.kind === "paid";
    subject = paid ? "Your Dearly payment receipt" : "Your Dearly refund";
    body =
      (paid ? "We received your payment of " : "We processed your refund of ") +
      amount +
      ". Order reference: " +
      job.purchaseId +
      ".";
  }
  return {
    id: "dearly-mail-" + job.id,
    to: job.to,
    subject,
    text: subject + "\n\n" + body + "\n\nDearly",
    html:
      '<main style="font:16px/1.6 Georgia,serif;color:#15483b"><h1>' +
      escapeHtml(subject) +
      "</h1><p>" +
      escapeHtml(body) +
      "</p><p>Dearly</p>" +
      (imageUrl
        ? '<small>You enabled email image measurement. Change this in My letters.</small><img alt="" width="1" height="1" aria-hidden="true" src="' +
          escapeHtml(imageUrl) +
          '" />'
        : "") +
      "</main>",
  };
}

export function createNotifications(
  providers: Record<string, EmailProvider>,
  primary: string,
) {
  return {
    async sendEmail(message: EmailMessage, provider = primary) {
      if (!Object.hasOwn(providers, provider))
        throw Error("Email provider unavailable");
      return providers[provider].send(message);
    },
  };
}

export function createMailWorker(
  outbox: Outbox,
  provider: string,
  adapter: EmailProvider & DeliveryTracker,
  imageFor?: (job: OutboxJob) => Promise<string | undefined>,
) {
  return async function run() {
    const stats = {
      accepted: 0,
      delivered: 0,
      statusUnavailable: 0,
      bounced: 0,
      failed: 0,
      retry: 0,
      skipped: 0,
    };
    for (let i = 0; i < 2; i++) {
      const job = await outbox.claim(provider);
      if (!job) break;
      if ("skipped" in job) {
        stats.skipped++;
        continue;
      }
      const result: Parameters<Outbox["finish"]>[0] = {
        id: job.id,
        lease: job.lease,
        outcome: "retry",
      };
      try {
        if (job.messageId) {
          const state = await adapter.status(job.messageId);
          if (state !== "pending") result.outcome = state;
        } else {
          // Optional open measurement must never block a transactional email.
          const imageUrl = await imageFor?.(job).catch(() => undefined);
          const sent = await adapter.send(renderMail(job, imageUrl));
          result.outcome = "accepted";
          result.messageId = sent.providerMessageId;
        }
      } catch {
        if (job.messageId) stats.statusUnavailable++;
        // Keep the same idempotency key on ambiguous sends. Never log addresses or provider responses.
      }
      if ((await outbox.finish(result)).saved) stats[result.outcome]++;
    }
    return stats;
  };
}

export function createResponseAlertService(deps: {
  queue: ResponseAlertQueue;
  push: PushProvider;
  email: EmailProvider | null;
  enabled: () => boolean;
  testInbox: string | undefined;
  generateId: () => string;
}) {
  return {
    async deviceSettings(
      action: string,
      owner: string,
      payload: object,
    ): Promise<DeviceAlertSettings> {
      const result = await deps.queue.deviceAction(
        action,
        owner,
        action === "status"
          ? { ...payload, testInbox: deps.testInbox }
          : payload,
      );
      return {
        subscribed: result.subscribed,
        publicKey: deps.push.publicKey,
        emailMode: result.mailLive ? "live" : result.testInbox ? "test" : "off",
      };
    },

    async deliverResponses() {
      const totals = { accepted: 0, retry: 0, gone: 0, skipped: 0, stale: 0 };
      if (!deps.enabled()) return totals;
      for (let i = 0; i < 10; i++) {
        const job = await deps.queue.claim(deps.testInbox);
        if (!job) break;
        if ("skip" in job) {
          totals.skipped++;
          continue;
        }
        let state: PushResult = "retry";
        try {
          if (
            job.subscription &&
            deps.push.configured &&
            validPushEndpoint(job.subscription.endpoint)
          ) {
            state = await deps.push.send(
              job.subscription,
              { id: job.id },
              { ttlSeconds: 3600, timeoutMs: 7000 },
            );
          } else if (
            job.email &&
            deps.email &&
            deps.testInbox &&
            job.email.toLowerCase() === deps.testInbox
          ) {
            const message = renderMail({
              id: job.id,
              lease: job.lease,
              to: job.email,
              kind: "response",
              messageId: null,
            });
            await deps.email.send(message);
            state = "accepted";
          }
        } catch {
          state = "retry";
        }
        const saved = await deps.queue.finish({
          id: job.id,
          lease: job.lease,
          state,
        });
        if (saved.saved) totals[state]++;
        else totals.stale++;
      }
      return totals;
    },

    async testDevice(owner: string, subscription: PushSubscriptionData) {
      if (
        !deps.enabled() ||
        !deps.push.configured ||
        !validPushEndpoint(subscription.endpoint)
      ) {
        throw new DomainError("not_configured");
      }
      const { subscribed } = await this.deviceSettings("status", owner, {
        endpoint: subscription.endpoint,
      });
      if (!subscribed) throw new DomainError("not_found");
      const id = deps.generateId();
      const outcome = await deps.push.send(
        subscription,
        { id, kind: "test" },
        { ttlSeconds: 60, timeoutMs: 7000 },
      );
      if (outcome === "gone") {
        await deps.queue
          .deviceAction("unsubscribe", owner, {
            endpoint: subscription.endpoint,
          })
          .catch(() => undefined);
        throw new DomainError("not_found");
      }
      if (outcome !== "accepted") throw new DomainError("provider_unavailable");
      return { id };
    },
  };
}
