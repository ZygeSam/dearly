import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { randomBytes } from "node:crypto";
import {
  guest,
  rotatedGuest,
} from "@/modules/identity/infrastructure/guest-session";
import { hmac, sha } from "@/shared/infrastructure/crypto";
const origin = "http://localhost:3000",
  key = "synthetic-guest-secret".repeat(4);
const req = (value?: string) =>
  new NextRequest(origin, {
    headers: value ? { Cookie: "dearly_guest=" + value } : {},
  });
beforeEach(() => {
  vi.stubEnv("GUEST_TOKEN_SECRET", key);
});
afterEach(() => vi.unstubAllEnvs());
describe("guest capability and stable trial key", () => {
  it("preserves old guest identity and allowance while retiring its ownership capability after claim", async () => {
    const id = randomBytes(32).toString("base64url");
    const legacy = id + "." + hmac(key, "guest:" + id);
    expect(await guest(req(legacy))).toEqual({
      owner: sha(id),
      trialOwner: sha(id),
      cookie: null,
    });
    const rotated = await rotatedGuest(req(legacy));
    const newer = await guest(req(rotated));
    expect(newer.owner).not.toBe(sha(id));
    expect(newer.trialOwner).toBe(sha(id));
    expect(
      (await guest(req(await rotatedGuest(req(rotated))))).trialOwner,
    ).toBe(sha(id));
  });
  it("does not trust a modified quota identifier", async () => {
    const initial = await guest(req(), true);
    const [id, , signature] = initial.cookie!.split(".");
    const tampered =
      id + "." + randomBytes(32).toString("base64url") + "." + signature;
    await expect(guest(req(tampered))).rejects.toMatchObject({
      code: "ownership_required",
    });
    expect((await guest(req(initial.cookie!))).trialOwner).toBe(initial.owner);
  });
});
