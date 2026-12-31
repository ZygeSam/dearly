"use client";
import { errorMessage, type ClientError } from "@/lib/client";
import type { TrialUsage } from "@/lib/contracts";

/** Availability errors are deliberately separate from paid-plan messaging. */
export function TrialNotice({
  trials,
  error,
  checking,
  onRetry,
  showRemaining = true,
}: {
  trials: TrialUsage | null;
  error: ClientError | null;
  checking: boolean;
  onRetry: () => void;
  showRemaining?: boolean;
}) {
  if (error)
    return (
      <div className="error" role="alert">
        <strong>A little pause, not the end.</strong>
        <p>
          {errorMessage(error)} Your words are safe; sending is paused until we
          can verify your access.
        </p>
        <button className="link-button" onClick={onRetry}>
          Check sending access again
        </button>
        {error.requestId && (
          <p className="muted">Reference: {error.requestId}</p>
        )}
      </div>
    );
  if (checking)
    return (
      <p role="status" className="notice">
        Checking your sending access…
      </p>
    );
  if (showRemaining && trials?.access?.letters && !trials.remaining)
    return (
      <p className="notice">
        {trials.access.letters} plan letters left this month.
      </p>
    );
  if (showRemaining && trials?.credits && !trials.remaining)
    return (
      <p className="notice">
        {trials.credits} {trials.credits === 1 ? "credit" : "credits"}{" "}
        remaining.
      </p>
    );
  if (showRemaining && trials && trials.remaining > 0)
    return (
      <p className="notice">
        {trials.remaining} of {trials.limit} free{" "}
        {trials.limit === 1 ? "letter" : "letters"} remaining.
      </p>
    );
  return null;
}
