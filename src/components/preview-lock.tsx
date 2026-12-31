import type { ReactNode } from "react";
import { LockKeyhole } from "lucide-react";

/** Creator-only preview guard. Locked content is decorative sample content, not an interactable preview. */
export function PreviewLock({
  children,
  locked,
  loading = false,
  unavailable = false,
}: {
  children: ReactNode;
  locked: boolean;
  loading?: boolean;
  unavailable?: boolean;
}) {
  if (!locked) return <>{children}</>;
  return (
    <div className="preview-locked">
      <div className="preview-locked-content" aria-hidden="true" inert>
        {children}
      </div>
      <div className="preview-lock-overlay" role="status">
        <LockKeyhole size={28} aria-hidden="true" />
        <strong>
          {unavailable
            ? "Preview unavailable"
            : loading
              ? "Checking preview access"
              : "More moments await"}
        </strong>
        <p>
          {unavailable
            ? "We’ll unlock your preview once we can confirm your sending access."
            : loading
              ? "You can keep writing while we check your allowance."
              : "You’ve sent all your complimentary letters. Keep writing and save your next message for a paid plan."}
        </p>
      </div>
    </div>
  );
}
