"use client";
import { useEffect, useState } from "react";
import { request, type DraftNamespace } from "@/lib/client";
import styles from "./desk.module.css";
type Status = { enabled: boolean; loads: number };
const path = "/api/account/mail-images";
export function MailImageSetting({ namespace }: { namespace: DraftNamespace }) {
  const [state, set] = useState<Status>(),
    [busy, wait] = useState(false),
    [error, fail] = useState(false),
    [attempt, retry] = useState(0);
  useEffect(() => {
    let active = true;
    request<Status>(path, "GET", undefined, namespace)
      .then((result) => {
        if (active) {
          set(result);
          fail(false);
        }
      })
      .catch(() => {
        if (active) fail(true);
      });
    return () => {
      active = false;
    };
  }, [namespace, attempt]);
  async function toggle() {
    if (!state || busy) return;
    wait(true);
    fail(false);
    try {
      set(
        await request<Status>(
          path,
          "POST",
          { enabled: !state.enabled },
          namespace,
        ),
      );
    } catch {
      fail(true);
      set(undefined);
    } finally {
      wait(false);
    }
  }
  return (
    <details className={styles.orders}>
      <summary>Email privacy</summary>
      <p>
        Allow a tiny image in new account emails to tell Dearly when images
        load. Email apps can fetch images automatically or block them. This
        cannot confirm you read a message.
      </p>
      <p>
        Each message counts once for up to 30 days. Turning this off removes
        your counts and disables old images. Receipts and alerts still work.
      </p>
      {state && (
        <>
          <label>
            <input
              type="checkbox"
              checked={state.enabled}
              disabled={busy}
              onChange={toggle}
            />{" "}
            Allow email image measurement
          </label>
          <p role="status">
            {busy
              ? "Saving..."
              : state.enabled
                ? "Messages with an image load in the last 30 days: " +
                  state.loads
                : "Measurement off"}
          </p>
        </>
      )}
      {error && (
        <p role="alert">
          Could not confirm your setting.{" "}
          <button className="link-button" onClick={() => retry((n) => n + 1)}>
            Check again
          </button>
        </p>
      )}
    </details>
  );
}
