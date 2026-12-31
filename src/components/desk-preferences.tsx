"use client";
import { useEffect, useState } from "react";
import { request, type DraftNamespace } from "@/lib/client";
import styles from "./desk.module.css";
export type DeskSettings = {
  namespace: DraftNamespace;
  name: string;
  locale: string;
  zone: string;
  privateMode: boolean;
  reminders: boolean;
};
const locales = ["en-NG", "en-GB", "en-US", "fr-FR", "de-DE", "es-ES", "pt-BR"];
const zones = ["UTC", ...Intl.supportedValuesOf("timeZone")];
export function deviceSettings(namespace: DraftNamespace): DeskSettings {
  const base = {
    namespace,
    name: "",
    locale: "",
    zone: "",
    privateMode: false,
    reminders: true,
  };
  try {
    const v = JSON.parse(
      localStorage.getItem("dearly-desk:" + namespace) ?? "{}",
    );
    return {
      ...base,
      locale: locales.includes(v.locale) ? v.locale : "",
      zone: zones.includes(v.zone) ? v.zone : "",
      privateMode: v.privateMode === true,
      reminders: v.reminders !== false,
    };
  } catch {
    return base;
  }
}
export function DeskPreferences({
  namespace,
  update,
}: {
  namespace: DraftNamespace;
  update: (p: DeskSettings) => void;
}) {
  const [prefs, set] = useState(() => deviceSettings(namespace));
  const [profile, loaded] = useState(false),
    [busy, wait] = useState(false),
    [message, tell] = useState("");
  useEffect(() => {
    let live = true;
    request<{ name: string }>(
      "/api/account/profile",
      "GET",
      undefined,
      namespace,
    )
      .then(({ name }) => {
        if (live && typeof name === "string") {
          const data = { ...deviceSettings(namespace), name };
          set(data);
          update(data);
          loaded(true);
        }
      })
      .catch(() => {
        if (live) tell("Name unavailable. Device settings still work.");
      });
    return () => {
      live = false;
    };
  }, [namespace, update]);
  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    wait(true);
    try {
      const { name, zone, locale, privateMode, reminders } = prefs;
      const confirmed = profile
        ? await request<{ name: string }>(
            "/api/account/profile",
            "POST",
            { name },
            namespace,
          )
        : { name: "" };
      update({ ...prefs, name: confirmed.name });
      try {
        localStorage.setItem(
          "dearly-desk:" + namespace,
          JSON.stringify({ zone, locale, privateMode, reminders }),
        );
        tell("Preferences saved.");
      } catch {
        tell(
          "Device storage is unavailable. These settings last until refresh.",
        );
      }
    } catch {
      tell("Unable to save your profile. Check the name and try again.");
    } finally {
      wait(false);
    }
  }
  return (
    <details open className={styles.orders}>
      <summary>Display &amp; privacy</summary>
      <form onSubmit={save} className="form-stack">
        <label>
          Display name
          <input
            disabled={!profile || busy}
            value={prefs.name}
            maxLength={60}
            autoComplete="nickname"
            onChange={(e) => set({ ...prefs, name: e.target.value })}
          />
        </label>
        <small>
          Your name belongs to your account. The following preferences apply to
          letter listings in this browser.
        </small>
        <label>
          Date format
          <select
            value={prefs.locale}
            onChange={(e) => set({ ...prefs, locale: e.target.value })}
          >
            <option value="">Browser default</option>
            {locales.map((l) => (
              <option key={l} value={l}>
                {l} ·{" "}
                {new Date("2026-09-23T12:00:00Z").toLocaleDateString(l, {
                  dateStyle: "medium",
                  timeZone: "UTC",
                })}
              </option>
            ))}
          </select>
        </label>
        <label>
          Time zone
          <select
            value={prefs.zone}
            onChange={(e) => set({ ...prefs, zone: e.target.value })}
          >
            <option value="">Device time</option>
            {zones.map((z) => (
              <option key={z}>{z}</option>
            ))}
          </select>
        </label>
        <label>
          <input
            type="checkbox"
            checked={prefs.privateMode}
            onChange={(e) => set({ ...prefs, privateMode: e.target.checked })}
          />{" "}
          Hide names in the letter collection
        </label>
        <label>
          <input
            type="checkbox"
            checked={prefs.reminders}
            onChange={(e) => set({ ...prefs, reminders: e.target.checked })}
          />{" "}
          Remind me here seven days before a link expires
        </label>
        <button className="btn btn-secondary" disabled={busy}>
          {busy ? "Saving…" : "Save preferences"}
        </button>
        {message && <p role="status">{message}</p>}
      </form>
    </details>
  );
}
