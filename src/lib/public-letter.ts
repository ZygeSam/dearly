import "server-only";
import { NextRequest } from "next/server";
import { ApiError, rate } from "./security";
import { tokenSchema } from "./contracts";
import { letters } from "@/composition/letters";
import { resolveLetterReveal } from "@/composition/reveals";
import { assertReleaseConfiguration } from "@/shared/infrastructure/release";
export async function resolvePublicLetter(req: NextRequest, token: string) {
  assertReleaseConfiguration();
  const parsed = tokenSchema.safeParse(token);
  if (!parsed.success) throw new ApiError(404, "not_found");
  await rate(req, "resolve", 300);
  const [letter, reveal] = await Promise.all([
    letters.resolve(parsed.data),
    resolveLetterReveal(parsed.data),
  ]);
  return {
    ...letter,
    ...(reveal.revealKey ? { revealKey: reveal.revealKey } : {}),
    ...(reveal.revealConfig ? { revealConfig: reveal.revealConfig } : {}),
  };
}
