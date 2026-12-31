import { expect, it, vi } from "vitest";
import { supabaseAdmin } from "@/shared/infrastructure/database";
it("uses a single read retry budget and sends mutations once through the SDK", async () => {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://example.invalid");
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "fake-key");
  const stub = vi.fn(
    async () => new Response('{"message":"unavailable"}', { status: 503 }),
  );
  vi.stubGlobal("fetch", stub);
  try {
    const client = supabaseAdmin();
    await client.rpc("app_reveals_v25", { p_action: "catalogue" });
    expect(stub).toHaveBeenCalledTimes(2);
    stub.mockClear();
    await client.rpc("app_payment_v10", { p_action: "fulfill" });
    expect(stub).toHaveBeenCalledTimes(1);
    stub.mockClear();
    await client.from("products").select("code");
    expect(stub).toHaveBeenCalledTimes(2);
  } finally {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    Reflect.deleteProperty(globalThis, "dearlySupabase");
  }
});
