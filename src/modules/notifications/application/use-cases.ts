import { DomainError } from "@/shared/domain/errors";
import {
  normalizeTrackingOrigin,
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
  let formatted = "";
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
    formatted = amount;
    const paid = job.kind === "paid";
    subject = paid ? "Your Dearly payment receipt" : "Your Dearly refund";
    body =
      (paid ? "We received your payment of " : "We processed your refund of ") +
      amount +
      ". Order reference: " +
      job.purchaseId +
      ".";
  }
  const financial = job.kind === "paid" || job.kind === "refunded";
  const title =
    job.kind === "welcome"
      ? "A little kindness starts here."
      : job.kind === "response"
        ? "Someone wrote back."
        : job.kind === "paid"
          ? "Payment received"
          : "Refund processed";
  const action =
    job.kind === "welcome"
      ? "Write a letter"
      : job.kind === "response"
        ? "Read my response"
        : "View order history";
  const origin = normalizeTrackingOrigin(
    process.env.APP_BASE_URL,
    process.env.NODE_ENV,
    process.env.APP_ENV,
  );
  const url = origin
    ? origin +
      (financial
        ? "/dashboard#orders"
        : job.kind === "welcome"
          ? "/create"
          : "/dashboard")
    : "";
  const summary = financial
    ? `<div style="padding:20px;background:#f8f5ed;border-radius:14px;margin:22px 0"><div style="font-size:14px;color:#556452">${job.kind === "paid" ? "Amount paid" : "Amount refunded"}</div><strong style="display:block;font:700 27px Georgia,serif;margin:6px 0 16px">${escapeHtml(formatted)}</strong><div style="font-size:14px;color:#556452">Order reference</div><div style="font-size:14px;overflow-wrap:anywhere;word-break:break-all">${escapeHtml(job.purchaseId)}</div></div>`
    : "";
  return {
    id: "dearly-mail-" + job.id,
    to: job.to,
    subject,
    text:
      subject +
      "\n\n" +
      body +
      (url ? "\n\n" + action + ": " + url : "") +
      "\n\nDearly",
    html: `<!doctype html><html lang="en"><head><meta name="viewport" content="width=device-width,initial-scale=1"><meta charset="utf-8"><title>${escapeHtml(subject)}</title></head>
<body style="margin:0;background:#f8f5ed;font:16px/1.65 Arial,sans-serif;color:#193e33">
<div style="display:none;max-height:0;overflow:hidden">${title}</div>
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f8f5ed"><tr><td align="center" style="padding:26px 12px">
<table role="presentation" cellspacing="0" cellpadding="0" width="100%" style="max-width:560px;background:#fffefa;border:1px solid #e4ded0;border-radius:22px">
<tr><td style="background:#184a3b;border-radius:22px 22px 0 0;padding:24px 28px;color:#fffaf0;font:bold 32px Georgia,serif;letter-spacing:-1px">dearly<span style="color:#eac889">.</span></td></tr>
<tr><td style="padding:30px 26px;text-align:left"><h1 style="font:normal 32px/1.16 Georgia,serif;margin:0 0 16px;color:#10392e">${title}</h1>
<p style="margin:0 0 20px">${financial ? (job.kind === "paid" ? "Thank you for your purchase. Keep this receipt for your records." : "Your refund has been processed. Your bank may take some time to show it.") : escapeHtml(body)}</p>${summary}
${url ? `<a href="${escapeHtml(url)}" style="display:inline-block;background:#184a3b;color:#ffffff;padding:13px 23px;font-weight:bold;text-decoration:none;border-radius:28px">${action}</a>` : ""}
<p style="margin:28px 0 0;color:#53655d;font:italic 18px Georgia,serif">With warmth,<br>Dearly</p></td></tr>
<tr><td style="padding:18px 26px;border-top:1px solid #e4ded0;font:13px/1.6 Arial,sans-serif;color:#53655d;text-align:left">This is a private account notification. Dearly will never ask you to send a password by email.
${imageUrl ? `<br>You enabled email image measurement. Change this in My letters.<img alt="" width="1" height="1" aria-hidden="true" src="${escapeHtml(imageUrl)}" />` : ""}</td></tr></table></td></tr></table></body></html>`,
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
      sendErrors: 0,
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
          if (sent.service) result.service = sent.service;
        }
      } catch {
        if (job.messageId) stats.statusUnavailable++;
        else stats.sendErrors++;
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
