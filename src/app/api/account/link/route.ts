import { api, reply } from "@/lib/http";
import { originGuard, json, rate } from "@/lib/security";
import {
  accounts,
  accountCookie,
  requireLinkRequest,
  setAccount,
} from "@/composition/identity";
import { DomainError } from "@/shared/domain/errors";
import { z } from "zod";
const schema = z
  .object({
    tokenHash: z.string().regex(/^[A-Za-z0-9_-]{32,256}$/),
  })
  .strict();

// Never consume an emailed bearer token on GET (email scanners follow links).
export const POST = api(async (req) => {
  originGuard(req);
  const { tokenHash } = schema.parse(await json(req));
  if (!accounts.enabled() || process.env.LEGACY_PASSWORDLESS_ENABLED !== "true")
    throw new DomainError("accounts_not_configured");
  await rate(req, "auth-link-request", 30);
  const pending = await requireLinkRequest(req);
  await rate(req, "auth-link-verify", 20, pending.emailKey);
  const result = await accounts.verifyLink(
    tokenHash,
    pending.matchesEmail,
    accountCookie(req),
  );
  return setAccount(reply({ ok: true }), result.token);
});
