import "server-only";
import { rpc } from "@/shared/infrastructure/database";
import { requireResult } from "@/shared/domain/errors";
import type { EmailMessage } from "../public";
import { resendEmail } from "./resend";
export const services = [
  "resend",
  "brevo",
  "postmark",
  "mailgun",
  "nodemailer",
] as const;
type Service = (typeof services)[number];
type Mode = Service | "auto";
type Result =
  | "accepted"
  | "reachable"
  | "access denied"
  | "limited"
  | "rejected"
  | "unavailable"
  | "unknown"
  | "recipient rejected"
  | "status unavailable";
type Env = Record<string, string | undefined>;
type Store = <T>(action: string, payload: object) => Promise<T>;
export const store: Store = async <T>(p_action: string, p_payload: object) =>
  requireResult(await rpc<T>("app_mail_routing_v36", { p_action, p_payload }));
class Failure extends Error {
  constructor(public result: Result) {
    super(result);
  }
}
const httpError = (code: number) =>
  new Failure(
    code === 401 || code === 403
      ? "access denied"
      : code === 429
        ? "limited"
        : code === 408 || code === 504
          ? "unknown"
          : code >= 500
            ? "unavailable"
            : "rejected",
  );
function failure(err: unknown): Result {
  if (err instanceof Failure) return err.result;
  const e = err as {
    responseCode?: number;
    code?: string;
    cause?: { code?: string };
  };
  const code = e?.cause?.code || e?.code;
  if (code === "EAUTH") return "access denied";
  if (code === "EENVELOPE") return "recipient rejected";
  if (e?.responseCode && e.responseCode >= 400) return "rejected";
  if (
    [
      "ENOTFOUND",
      "EAI_AGAIN",
      "ECONNREFUSED",
      "UND_ERR_CONNECT_TIMEOUT",
    ].includes(code ?? "")
  )
    return "unavailable";
  return "unknown";
}
export function mailRouter(
  env: Env = process.env,
  db: Store = store,
  send: typeof fetch = fetch,
) {
  const from = env.EMAIL_FROM?.trim() || "";
  const primary = env.EMAIL_PROVIDER ?? "disabled";
  const enabled = primary === "auto" || services.some((p) => p === primary);
  const order = services
    .filter((p) => p !== "nodemailer")
    .sort((a, b) => Number(b === primary) - Number(a === primary)) as Service[];
  order.push("nodemailer");
  const address = from.match(/<([^<>]+)>$/)?.[1] ?? from;
  const domain = env.MAILGUN_DOMAIN || "";
  const configured: Record<Service, boolean> = {
    resend: !!env.RESEND_API_KEY,
    brevo: !!env.BREVO_API_KEY,
    postmark: !!env.POSTMARK_SERVER_TOKEN,
    mailgun: !!env.MAILGUN_API_KEY && /^[a-z0-9.-]+$/i.test(domain),
    nodemailer: !!(
      env.SMTP_HOST &&
      env.SMTP_USER &&
      env.SMTP_PASS &&
      ["465", "587"].includes(env.SMTP_PORT || "587")
    ),
  };
  const ready = (s: Service) => !!from && configured[s];
  const resend = resendEmail(
    env.RESEND_API_KEY || "",
    from,
    send,
    env.RESEND_STATUS_API_KEY || env.RESEND_API_KEY,
  );
  async function call(s: Service, m?: EmailMessage) {
    if (s === "nodemailer") {
      const { createTransport } = await import("nodemailer");
      const port = Number(env.SMTP_PORT || 587);
      const client = createTransport({
        host: env.SMTP_HOST,
        port,
        secure: port === 465,
        requireTLS: true,
        auth: { user: env.SMTP_USER, pass: env.SMTP_PASS },
        connectionTimeout: 5500,
        greetingTimeout: 5500,
        socketTimeout: 10000,
        disableFileAccess: true,
        disableUrlAccess: true,
      });
      try {
        if (!m) {
          await client.verify();
          return "";
        }
        const info = await client.sendMail({
          from,
          to: m.to,
          subject: m.subject,
          html: m.html,
          text: m.text,
        });
        if (!info.accepted.length) throw new Failure("recipient rejected");
        return info.messageId;
      } finally {
        client.close();
      }
    }
    const headers: Record<string, string> = { Accept: "application/json" };
    let url: string, body: FormData | string | undefined;
    const json = (obj: object) => {
      headers["Content-Type"] = "application/json";
      return JSON.stringify(obj);
    };
    if (s === "resend") {
      url = "https://api.resend.com/" + (m ? "emails" : "domains");
      headers.Authorization =
        "Bearer " +
        (m
          ? env.RESEND_API_KEY
          : env.RESEND_STATUS_API_KEY || env.RESEND_API_KEY);
      if (m) {
        headers["Idempotency-Key"] = m.id;
        body = json({
          from,
          to: m.to,
          subject: m.subject,
          text: m.text,
          html: m.html,
        });
      }
    } else if (s === "brevo") {
      url = "https://api.brevo.com/v3/" + (m ? "smtp/email" : "account");
      headers["api-key"] = env.BREVO_API_KEY!;
      if (m)
        body = json({
          sender: { email: address, name: "Dearly" },
          to: [{ email: m.to }],
          subject: m.subject,
          htmlContent: m.html,
          textContent: m.text,
        });
    } else if (s === "postmark") {
      url = "https://api.postmarkapp.com/" + (m ? "email" : "server");
      headers["X-Postmark-Server-Token"] = env.POSTMARK_SERVER_TOKEN!;
      if (m)
        body = json({
          From: from,
          To: m.to,
          Subject: m.subject,
          HtmlBody: m.html,
          TextBody: m.text,
          TrackOpens: false,
          TrackLinks: "None",
        });
    } else {
      url =
        "https://api" +
        (env.MAILGUN_REGION === "eu" ? ".eu" : "") +
        ".mailgun.net/" +
        (m ? "v3/" + domain + "/messages" : "v4/domains/" + domain);
      headers.Authorization =
        "Basic " + Buffer.from("api:" + env.MAILGUN_API_KEY).toString("base64");
      if (m) {
        body = new FormData();
        for (const [key, val] of Object.entries({
          from,
          to: m.to,
          subject: m.subject,
          text: m.text,
          html: m.html,
          "o:tracking": "no",
        }))
          if (val) body.set(key, val);
      }
    }
    const res = await send(url, {
      headers,
      method: m ? "POST" : "GET",
      body,
      redirect: "error",
      cache: "no-store",
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) {
      if (m && res.status >= 400 && res.status < 500) {
        const data = await res.json().catch(() => null);
        // A sender-domain restriction is not a recipient suppression.
        if (
          s === "resend" &&
          /only send testing emails|verify a domain|domain is not verified/i.test(
            String(data?.message),
          )
        )
          throw new Failure("access denied");
        if (
          data?.ErrorCode === 406 ||
          /recipient|suppressed|unsubscrib|blacklist|blocklist|invalid.*address|inactive/i.test(
            String(data?.message ?? data?.Message),
          )
        )
          throw new Failure("recipient rejected");
        if (
          /quota|not enough credits|daily limit|insufficient credits/i.test(
            String(data?.message ?? data?.Message),
          )
        )
          throw new Failure("limited");
        if (
          /sender signature|sender domain|domain is not verified/i.test(
            String(data?.message ?? data?.Message),
          )
        )
          throw new Failure("access denied");
      }
      throw httpError(res.status);
    }
    if (!m) {
      await res.body?.cancel();
      return "";
    }
    const data = await res.json();
    const id = data?.id ?? data?.messageId ?? data?.MessageID;
    if (typeof id !== "string" || !id) throw new Failure("unknown");
    return id;
  }
  async function check() {
    await Promise.all(
      order.filter(ready).map(async (service) => {
        let result: Result = "reachable";
        try {
          await call(service);
        } catch (e) {
          result = failure(e);
        }
        await db("signal", { service, channel: "check", result });
      }),
    );
  }
  async function route(message: EmailMessage) {
    if (!enabled) throw Error("Email disabled");
    const mode = await db<Mode>("mode", {});
    for (const service of order.filter(
      (s) => ready(s) && (mode === "auto" || mode === s),
    )) {
      const job = message.id;
      const lock = await db<{
        reserved: boolean;
        receipt?: string;
        service?: Service;
      }>("reserve", { service, job });
      if (!lock.reserved) {
        if (lock.receipt && lock.service)
          return { providerMessageId: lock.receipt, service: lock.service };
        throw Error("Awaiting provider confirmation");
      }
      let receipt: string;
      try {
        receipt = await call(service, message);
      } catch (e) {
        const result = failure(e);
        await db("result", { channel: "send", service, job, result });
        if (["unknown", "recipient rejected", "rejected"].includes(result))
          throw Error("Email not confirmed");
        continue;
      }
      await db("result", {
        channel: "send",
        job,
        service,
        receipt,
        result: "accepted",
      });
      return { providerMessageId: receipt, service };
    }
    throw Error("No available mail provider");
  }
  return {
    enabled,
    order,
    ready,
    check,
    send: route,
    async status(id: string) {
      try {
        const state = await resend.status(id);
        await db("signal", {
          service: "resend",
          channel: "delivery",
          result: state,
        });
        return state;
      } catch {
        await db("signal", {
          service: "resend",
          channel: "delivery",
          result: "status unavailable",
        });
        throw Error("Status unavailable");
      }
    },
  };
}
