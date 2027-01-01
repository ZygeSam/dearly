import Link from "next/link";
export type Allowance = {
  limit: number;
  remaining: number;
  refresh: string | null;
};
export function CollaborationAllowance({
  value,
  kind,
}: {
  value?: Allowance;
  kind: string;
}) {
  if (!value) return null;
  return (
    <p className="notice">
      <strong>
        {value.remaining} of {value.limit} {kind}{" "}
        {value.limit === 1 ? "send" : "sends"} left
      </strong>{" "}
      {value.refresh
        ? "Refreshes " + new Date(value.refresh).toLocaleDateString() + "."
        : "One-time free trial."}{" "}
      {kind === "group"
        ? "Publishing a new group letter counts once. Republishing it is free."
        : "Launching a campaign counts once, regardless of recipient count."}{" "}
      {!value.remaining && <Link href="/pricing">View passes</Link>}
    </p>
  );
}
