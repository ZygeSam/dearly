// Normalize configuration to integer seconds. 3650 days matches the existing
// publication policy ceiling; no infinite, negative or fractional durations.
export const MAX_LINK_DURATION_SECONDS = 3650 * 86400;
const units = { s: 1, m: 60, h: 3600, d: 86400 } as const;

export function parseLinkDuration(value: string): number | null {
  const match = /^([1-9][0-9]{0,8})([smhd])$/.exec(value);
  if (!match) return null;
  const seconds = Number(match[1]) * units[match[2] as keyof typeof units];
  return Number.isSafeInteger(seconds) && seconds <= MAX_LINK_DURATION_SECONDS
    ? seconds
    : null;
}

export function formatLinkDuration(seconds: number): string {
  for (const [size, label] of [
    [86400, "day"],
    [3600, "hour"],
    [60, "minute"],
    [1, "second"],
  ] as const) {
    if (seconds % size === 0) {
      const count = seconds / size;
      return count + " " + label + (count === 1 ? "" : "s");
    }
  }
  return seconds + " seconds";
}
