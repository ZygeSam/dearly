"use client";
import { useEffect, useState } from "react";
import { request, type DraftNamespace } from "@/lib/client";
type Settings = {
  subscribed: boolean;
  publicKey: string | null;
  emailMode: "off" | "live" | "test";
};
async function browserStep<T>(task: Promise<T>) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      task,
      new Promise<never>((_, reject) => {
        timer = setTimeout(
          () =>
            reject(new DOMException("Push service timed out", "AbortError")),
          15000,
        );
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}
const endpoint = "/api/notifications";
const supportsPush = () =>
  window.isSecureContext &&
  "serviceWorker" in navigator &&
  "PushManager" in window &&
  "Notification" in window;
export function ResponseAlerts({
  namespace,
  email,
  disabled,
  change,
}: {
  namespace: DraftNamespace;
  email: boolean;
  disabled: boolean;
  change: (v: boolean) => void;
}) {
  const [result, report] = useState("");
  const [settings, set] = useState<Settings>(),
    [error, tell] = useState(""),
    [pending, wait] = useState(false),
    [supported, support] = useState(false);
  useEffect(() => {
    let live = true;
    async function load() {
      const available = supportsPush();
      const registration = available
        ? await navigator.serviceWorker.getRegistration()
        : undefined;
      const sub = await registration?.pushManager.getSubscription();
      const v = await request<Settings>(
        endpoint,
        "POST",
        { action: "status", endpoint: sub?.endpoint },
        namespace,
      );
      if (live) {
        support(available);
        set(v);
      }
    }
    void load().catch(() => {
      if (live)
        tell("Notification preferences are unavailable. Refresh to retry.");
    });
    return () => {
      live = false;
    };
  }, [namespace]);
  async function test() {
    if (pending || !settings?.subscribed) return;
    wait(true);
    tell("");
    report("Contacting the push service...");
    try {
      const reg = await navigator.serviceWorker.getRegistration();
      const sub = await reg?.pushManager.getSubscription();
      if (!reg || !sub || Notification.permission !== "granted") {
        report("");
        tell(
          "Enable notifications for this site and reconnect push on this device.",
        );
        return;
      }
      const { id } = await request<{ id: string }>(
        endpoint,
        "POST",
        { action: "test", endpoint: sub.endpoint, keys: sub.toJSON().keys },
        namespace,
      );
      report("The push service accepted the test. Checking this device...");
      for (let attempt = 0; attempt < 8; attempt++) {
        const notifications = await reg.getNotifications({
          tag: "dearly-response-" + id,
        });
        if (notifications.length) {
          report("This browser displayed the test notification.");
          return;
        }
        await new Promise((resolve) => setTimeout(resolve, 1000));
      }
      report(
        "The service accepted the test. This browser could not confirm display.",
      );
    } catch {
      report("");
      tell(
        "Could not confirm the test. Check permissions and your connection before retrying.",
      );
    } finally {
      wait(false);
    }
  }
  async function toggle() {
    if (!settings?.publicKey || pending) return;
    report("");
    tell("");
    wait(true);
    try {
      if (
        !settings.subscribed &&
        (await Notification.requestPermission()) !== "granted"
      ) {
        tell("Allow notifications in your browser settings to turn on push.");
        return;
      }
      await browserStep(navigator.serviceWorker.register("/sw.js"));
      const reg = await browserStep(navigator.serviceWorker.ready);
      const current = await reg.pushManager.getSubscription();
      if (settings.subscribed) {
        if (current) {
          await request(
            endpoint,
            "POST",
            { action: "unsubscribe", endpoint: current.endpoint },
            namespace,
          );
          await current.unsubscribe();
        }
      } else {
        const sub =
          current ??
          (await browserStep(
            reg.pushManager.subscribe({
              userVisibleOnly: true,
              applicationServerKey: settings.publicKey,
            }),
          ));
        const { keys } = sub.toJSON();
        await request(
          endpoint,
          "POST",
          { action: "subscribe", endpoint: sub.endpoint, keys },
          namespace,
        );
      }
      set({ ...settings, subscribed: !settings.subscribed });
    } catch (err) {
      tell(
        err instanceof DOMException && err.name === "AbortError"
          ? "Your browser could not connect to its push service. Check your connection and try again in a regular browser window. You can still read replies in My letters."
          : err instanceof DOMException && err.name === "NotAllowedError"
            ? "Allow notifications for this site in your browser settings, then try again."
            : "Could not change push alerts. Check browser permissions or try again on a supported device.",
      );
    } finally {
      wait(false);
    }
  }
  return (
    <section aria-label="Response notifications">
      <label>
        <input
          type="checkbox"
          checked={email}
          disabled={
            disabled || !settings || (!email && settings.emailMode === "off")
          }
          onChange={(e) => change(e.target.checked)}
        />{" "}
        Email me when a response arrives
      </label>
      {settings?.emailMode === "off" && (
        <small>
          Email delivery is unavailable for this inbox during testing.
        </small>
      )}
      {settings?.emailMode === "test" && (
        <small>Resend test delivery is enabled for this address.</small>
      )}
      {settings &&
        (supported && settings.publicKey ? (
          <button
            type="button"
            className="btn btn-small btn-secondary"
            disabled={pending}
            onClick={toggle}
          >
            {pending
              ? "Updating…"
              : settings.subscribed
                ? "Turn off push on this device"
                : "Turn on push on this device"}
          </button>
        ) : (
          <small>
            Push requires a supported browser and a secure connection. On
            iPhone, open Dearly from the Home Screen.
          </small>
        ))}
      <small>
        Alerts contain no letter or response text. Only enable push on your own
        device.
      </small>
      {settings?.subscribed && supported && settings.publicKey && (
        <button
          type="button"
          className="link-button"
          disabled={pending || disabled}
          onClick={test}
        >
          Send a test notification
        </button>
      )}
      {result && <p role="status">{result}</p>}
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
