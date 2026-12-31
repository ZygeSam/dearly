import { createHmac, timingSafeEqual } from "node:crypto";
const matches = (expected: Buffer, hex: string) =>
  /^[a-f0-9]{128}$/.test(hex) &&
  timingSafeEqual(expected, Buffer.from(hex, "hex"));
export function verifySignature(
  raw: Buffer,
  headers: Headers,
  config: { mode: string; secret?: string; legacySecret?: string },
  now = Math.floor(Date.now() / 1000),
) {
  const modern = headers.get("paystack-signature");
  if (modern) {
    if (!config.secret) return false;
    const fields = modern.split(",").map((s) => s.trim().split("="));
    const timestamps = fields.filter(([k]) => k === "t").map(([, v]) => v);
    if (
      timestamps.length !== 1 ||
      !/^\d+$/.test(timestamps[0]) ||
      Math.abs(now - Number(timestamps[0])) > 300
    )
      return false;
    const expected = createHmac("sha512", config.secret)
      .update(timestamps[0] + ".")
      .update(raw)
      .digest();
    return fields
      .filter(([k]) => k === "v1")
      .some(([, v]) => {
        const [kid, hex] = v?.split(":") ?? [];
        return (
          /^whk_[A-Za-z0-9]+$/.test(kid || "") && matches(expected, hex || "")
        );
      });
  }
  return (
    config.mode === "legacy" &&
    !!config.legacySecret &&
    matches(
      createHmac("sha512", config.legacySecret).update(raw).digest(),
      headers.get("x-paystack-signature") || "",
    )
  );
}
