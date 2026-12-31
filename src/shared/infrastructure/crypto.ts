import "server-only";
import { createHash, createHmac, timingSafeEqual } from "node:crypto";
export const sha = (v: string | Buffer) =>
  createHash("sha256").update(v).digest("hex");
export const hmac = (secret: string, v: string) =>
  createHmac("sha256", secret).update(v).digest("base64url");
export function equal(a: string, b: string) {
  const x = Buffer.from(a),
    y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}
