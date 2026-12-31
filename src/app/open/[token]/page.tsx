import Recipient from "@/components/recipient";
import { headers } from "next/headers";
import { NextRequest } from "next/server";
import { resolvePublicLetter } from "@/lib/public-letter";
import { ApiError } from "@/lib/security";
import { DomainError } from "@/shared/domain/errors";
export const dynamic = "force-dynamic";
export const metadata = {
  title: "A little something for you",
  description: "Someone sent a little warmth with Dearly.",
  robots: { index: false, follow: false },
};
export default async function Page({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  let props: React.ComponentProps<typeof Recipient>;
  try {
    // No token is placed in the synthetic request URL or logs.
    const req = new NextRequest("https://dearly.invalid", {
      headers: new Headers(await headers()),
    });
    const letter = await resolvePublicLetter(req, token);
    props = { token, letter };
  } catch (e) {
    const missing =
      (e instanceof ApiError || e instanceof DomainError) &&
      e.code === "not_found";
    props = { token, status: missing ? "missing" : "error" };
  }
  return <Recipient {...props} />;
}
