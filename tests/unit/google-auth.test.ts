import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import { createHash } from "node:crypto";
import { supabaseAccountProvider as provider } from "@/modules/identity/infrastructure/supabase-account-provider";
import {
  issueGoogleRequest,
  readGoogleRequest,
} from "@/modules/identity/infrastructure/pending-google";

const secret = "synthetic-guest-key".repeat(4);
beforeEach(() => {
  vi.stubEnv("ACCOUNT_AUTH_ENABLED", "true");
  vi.stubEnv("GOOGLE_AUTH_ENABLED", "true");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://synthetic.invalid");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "synthetic-anon");
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "synthetic-service");
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("Google server PKCE", () => {
  it("uses the real SDK to generate S256 PKCE and preserves the matching verifier across requests", async () => {
    const result = await provider.startGoogle(
      "http://localhost:3000/account/google/callback",
    );
    const url = new URL(result.url);
    expect(url.origin).toBe("https://synthetic.invalid");
    expect(url.searchParams.get("provider")).toBe("google");
    expect(url.searchParams.get("redirect_to")).toContain(
      "/account/google/callback",
    );
    const state = JSON.parse(result.state);
    const verifier = JSON.parse(
      state.entries["dearly-google-pkce-code-verifier"],
    );
    expect(url.searchParams.get("code_challenge")).toBe(
      createHash("sha256").update(verifier).digest("base64url"),
    );
    expect(result.url).not.toContain(verifier);
    const request = issueGoogleRequest(secret, result.state, 1000);
    expect(readGoogleRequest(secret, request, 1000)).toBe(result.state);
    expect(readGoogleRequest(secret, request + "x", 1000)).toBeNull();
    expect(readGoogleRequest(secret, request, 601000)).toBeNull();
    expect(readGoogleRequest("another secret", request, 2000)).toBeNull();
  });
  it("exchanges the provider code with the original verifier using the real SDK", async () => {
    const { state } = await provider.startGoogle(
      "http://localhost:3000/account/google/callback",
    );
    const verifier = JSON.parse(
      JSON.parse(state).entries["dearly-google-pkce-code-verifier"],
    );
    const id = "a6d8c53e-66ed-45a3-b379-aa2f78078c36";
    const exp = Math.floor(Date.now() / 1000) + 3600;
    const token = [
      Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString(
        "base64url",
      ),
      Buffer.from(
        JSON.stringify({ sub: id, exp, aud: "authenticated" }),
      ).toString("base64url"),
      "synthetic",
    ].join(".");
    const fetchMock = vi.fn(
      async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = new URL(String(input));
        if (url.pathname.endsWith("/token")) {
          expect(url.searchParams.get("grant_type")).toBe("pkce");
          expect(JSON.parse(String(init?.body))).toEqual({
            auth_code: "test-code",
            code_verifier: verifier,
          });
          return Response.json({
            access_token: token,
            refresh_token: "synthetic-refresh",
            token_type: "bearer",
            expires_in: 3600,
            user: {
              id,
              email: "synthetic@example.test",
              email_confirmed_at: new Date().toISOString(),
              aud: "authenticated",
            },
          });
        }
        if (url.pathname.endsWith("/logout"))
          return new Response(null, { status: 204 });
        throw new Error("Unexpected provider request");
      },
    );
    vi.stubGlobal("fetch", fetchMock);
    expect(await provider.finishGoogle("test-code", state)).toEqual({
      userId: id,
    });
    expect(fetchMock).toHaveBeenCalled();
  });
  it("rejects Google authentication when not enabled", async () => {
    vi.stubEnv("GOOGLE_AUTH_ENABLED", "false");
    await expect(
      provider.startGoogle("http://localhost:3000/account/google/callback"),
    ).rejects.toMatchObject({ code: "accounts_not_configured" });
  });
});
