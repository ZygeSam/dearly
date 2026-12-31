export type EmailMessage = Readonly<{
  id: string;
  to: string;
  subject: string;
  text: string;
  html?: string;
}>;

export type DeliveryState = "delivered" | "bounced" | "failed" | "pending";

export type OutboxJob = {
  id: string;
  lease: string;
  to: string;
  messageId: string | null;
} & (
  | { kind: "welcome" }
  | { kind: "response" }
  | {
      kind: "paid" | "refunded";
      amount: number;
      currency: string;
      purchaseId: string;
    }
);

export type PushSubscriptionData = Readonly<{
  endpoint: string;
  keys: Readonly<{ auth: string; p256dh: string }>;
  expirationTime?: number | null;
}>;

export type PushPayload = Readonly<{
  id: string;
  kind?: "test";
}>;

export type PushResult = "accepted" | "gone" | "retry";

export type ResponseAlertJob = Readonly<{
  id: string;
  lease: string;
  email: string | null;
  subscription: PushSubscriptionData | null;
}>;

export type DeviceAlertSettings = Readonly<{
  subscribed: boolean;
  publicKey: string | null;
  emailMode: "live" | "test" | "off";
}>;

export type MailOpenStatus = Readonly<{
  enabled: boolean;
  loads: number;
}>;

export function validPushEndpoint(value: string): boolean {
  try {
    const u = new URL(value);
    return (
      !u.username &&
      !u.password &&
      !u.port &&
      !u.hash &&
      u.protocol === "https:" &&
      u.pathname.length > 1 &&
      ([
        "fcm.googleapis.com",
        "updates.push.services.mozilla.com",
        "push.services.mozilla.com",
        "web.push.apple.com",
      ].includes(u.hostname) ||
        u.hostname.endsWith(".push.apple.com") ||
        u.hostname.endsWith(".notify.windows.com"))
    );
  } catch {
    return false;
  }
}

export function normalizeTrackingOrigin(
  appBaseUrl: string | undefined,
  nodeEnv: string | undefined,
  appEnv: string | undefined,
): string | null {
  if (!appBaseUrl) return null;
  try {
    const parsed = new URL(appBaseUrl.trim());
    const localDev =
      nodeEnv !== "production" &&
      !appEnv &&
      parsed.protocol === "http:" &&
      ["localhost", "127.0.0.1"].includes(parsed.hostname);
    if (!localDev && parsed.protocol !== "https:") return null;
    if (parsed.pathname !== "/" && parsed.pathname !== "") return null;
    if (parsed.search || parsed.hash || parsed.username || parsed.password)
      return null;
    return parsed.origin;
  } catch {
    return null;
  }
}
