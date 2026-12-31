import { mailOpenTracker } from "@/composition/mail-images";
import { z } from "zod";
export const dynamic = "force-dynamic";
const pixel = Buffer.from(
  "R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7",
  "base64",
);
const headers = {
  "Content-Type": "image/gif",
  "Cache-Control": "private, no-store, max-age=0",
  "X-Robots-Tag": "noindex, nofollow",
  "Referrer-Policy": "no-referrer",
};
export function HEAD() {
  return new Response(null, { headers });
}
export async function GET(req: Request) {
  const token = new URL(req.url).searchParams.get("t");
  if (token && mailOpenTracker.enabled && z.uuid().safeParse(token).success) {
    await mailOpenTracker.recordLoad(token).catch(() => undefined);
  }
  return new Response(pixel, { headers });
}
