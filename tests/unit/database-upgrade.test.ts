import { afterEach, describe, expect, it, vi } from "vitest";

const request = vi.hoisted(() => vi.fn());
vi.mock("@supabase/supabase-js", () => ({
  createClient: () => ({ rpc: request }),
}));
import { rpc } from "@/shared/infrastructure/database";

afterEach(() => {
  vi.unstubAllEnvs();
  request.mockReset();
});

describe("safe deployment error mapping", () => {
  it.each(["PGRST202", "42883"])(
    "classifies a missing v5 RPC (%s)",
    async (code) => {
      vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://synthetic.invalid");
      vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "synthetic");
      request.mockResolvedValue({
        error: { code, message: "private schema details" },
      });
      await expect(
        rpc("app_trial_usage_v5", { p_owner: null, p_limit: 10 }),
      ).rejects.toMatchObject({
        code: "database_upgrade_required",
        message: "database_upgrade_required",
      });
    },
  );

  it("does not expose raw details of an unrelated DB error", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://synthetic.invalid");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "synthetic");
    request.mockResolvedValue({ error: { code: "XX000", message: "private" } });
    await expect(
      rpc("app_trial_usage_v5", { p_owner: null, p_limit: 10 }),
    ).rejects.toThrow("Database operation failed");
  });
});

it.each(["PGRST202", "42883", "42P01", "42703"])(
  "maps v7 schema problem %s safely",
  async (code) => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://synthetic.invalid");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "synthetic");
    request.mockResolvedValue({ error: { code, message: "private" } });
    await expect(
      rpc("app_trial_usage_v7", {
        p_owner: null,
        p_limit: 1,
        p_trial_owner: null,
      }),
    ).rejects.toMatchObject({ code: "database_upgrade_required" });
  },
);
it("maps database permission trouble without exposing secrets", async () => {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://synthetic.invalid");
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "synthetic");
  request.mockResolvedValue({ error: { code: "42501", message: "private" } });
  await expect(
    rpc("app_account_session_v6", {
      p_action: "read",
      p_hash: "a".repeat(64),
      p_user: null,
      p_previous_hash: null,
    }),
  ).rejects.toMatchObject({ code: "database_access_configuration" });
});
