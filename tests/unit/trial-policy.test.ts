import { describe, expect, it, vi } from "vitest";
import {
  createLetterService,
  isTrialUsage,
  type LetterRepository,
} from "@/modules/letters/public";
import { requireTrialLimit } from "@/shared/infrastructure/trial-limit";

describe("live trial configuration", () => {
  it("reads the current limit for every status request and every publication", async () => {
    let limit = 3;
    const trials = vi.fn(async (_owner: string | null, limit: number) => ({
      limit,
      used: 3,
      remaining: limit - 3,
    }));
    const publish = vi.fn(async () => ({ expiresAt: null }));
    const service = createLetterService(
      { trials, publish } as unknown as LetterRepository,
      { generate: () => "token", hash: () => "hash" },
      () => 60,
      () => limit,
    );
    expect(await service.trials("owner")).toEqual({
      limit: 3,
      used: 3,
      remaining: 0,
    });
    limit = 10;
    expect(await service.trials("owner")).toEqual({
      limit: 10,
      used: 3,
      remaining: 7,
    });
    await service.publish("owner", "draft", false, null, false, true);
    expect(publish).toHaveBeenLastCalledWith(
      "owner",
      "draft",
      "hash",
      false,
      60,
      10,
      null,
      false,
      true,
    );
    await service.publish("owner", "draft");
    expect(publish).toHaveBeenLastCalledWith(
      "owner",
      "draft",
      "hash",
      false,
      60,
      10,
      null,
    );
  });

  it("rejects stale or malformed responses instead of interpreting them as exhaustion", async () => {
    const service = createLetterService(
      {
        trials: async () => ({ limit: 3, used: 3, remaining: 0 }),
      } as unknown as LetterRepository,
      { generate: () => "token", hash: () => "hash" },
      () => 60,
      () => 10,
    );
    await expect(service.trials("owner")).rejects.toMatchObject({
      code: "service_unavailable",
    });
    for (const invalid of [
      null,
      {},
      { limit: 10, used: 1, remaining: 0 },
      { limit: 10, used: 11, remaining: -1 },
      { limit: "10", used: 0, remaining: 10 },
    ])
      expect(isTrialUsage(invalid)).toBe(false);
    expect(isTrialUsage({ limit: 10, used: 2, remaining: 8 })).toBe(true);
    expect(isTrialUsage({ limit: 0, used: 0, remaining: 0 })).toBe(true);
  });

  it("identifies a malformed environment setting separately", () => {
    vi.stubEnv("GUEST_FREE_TRIAL_LIMIT", "invalid");
    try {
      expect(() => requireTrialLimit()).toThrow("trial_limit_invalid");
    } finally {
      vi.unstubAllEnvs();
    }
  });
});

it("adds unused guest capacity for members and respects a disabled member trial", async () => {
  vi.stubEnv("GUEST_FREE_TRIAL_LIMIT", "5");
  vi.stubEnv("REGISTERED_FREE_TRIAL_LIMIT", "1");
  try {
    expect(requireTrialLimit(null)).toBe(5);
    expect(requireTrialLimit("a".repeat(64))).toBe(5);
    expect(requireTrialLimit("user:a6d8c53e-66ed-45a3-b379-aa2f78078c36")).toBe(
      6,
    );
    vi.stubEnv("REGISTERED_FREE_TRIAL_LIMIT", "0");
    expect(requireTrialLimit("user:a6d8c53e-66ed-45a3-b379-aa2f78078c36")).toBe(
      0,
    );
    vi.stubEnv("REGISTERED_FREE_TRIAL_LIMIT", "2.5");
    expect(() =>
      requireTrialLimit("user:a6d8c53e-66ed-45a3-b379-aa2f78078c36"),
    ).toThrow("trial_limit_invalid");
    expect(requireTrialLimit(null)).toBe(5);
  } finally {
    vi.unstubAllEnvs();
  }
});
