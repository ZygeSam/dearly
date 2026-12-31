import { it, expect, vi, beforeEach, afterEach } from "vitest";
import {
  sampleCheckoutEnabled,
  startSample,
  verifySample,
} from "@/composition/sample-checkout";
vi.mock("@/composition/identity", () => ({
  guestSecret: async () => "synthetic-key",
}));
beforeEach(() => {
  for (const [k, v] of Object.entries({
    NODE_ENV: "development",
    APP_ENV: "",
    APP_BASE_URL: "http://localhost:3000",
    PAYSTACK_CALLBACK_URL: "",
    PAYSTACK_MODE: "test",
    PAYSTACK_SECRET_KEY: "sk_test_mock",
    LETTER_PLANS_ENABLED: "false",
  }))
    vi.stubEnv(k, v);
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});
it.each([
  ["single", 75000],
  ["bundle", 300000],
  ["collection", 750000],
] as const)(
  "initializes %s using the catalogue and validates the returning owner",
  async (id, amount) => {
    let payload: Record<string, unknown> = {};
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url, options) => {
        if (options.body) {
          payload = JSON.parse(options.body);
          return Response.json({
            status: true,
            data: {
              reference: payload.reference,
              authorization_url: "https://checkout.paystack.com/example",
            },
          });
        }
        return Response.json({
          status: true,
          data: {
            ...payload,
            id: 42,
            amount,
            domain: "test",
            status: "success",
          },
        });
      }),
    );
    const result = await startSample("owner", id, "test@example.test");
    expect(payload).toMatchObject({
      currency: "NGN",
      amount: String(amount),
      callback_url: "http://localhost:3000/purchase/return",
    });
    expect(await verifySample("owner", result.reference)).toMatchObject({
      sample: true,
      status: "sample_verified",
    });
    await expect(verifySample("other", result.reference)).rejects.toThrow();
  },
);
it("rejects arbitrary plan amounts, deployed hosts, live keys and enabled credit checkout", async () => {
  await expect(
    startSample("owner", "1", "test@example.test"),
  ).rejects.toThrow();
  for (const [k, v] of Object.entries({
    NODE_ENV: "production",
    PAYSTACK_SECRET_KEY: "sk_live_mock",
    APP_BASE_URL: "https://example.test",
    LETTER_PLANS_ENABLED: "true",
  })) {
    const old = process.env[k];
    vi.stubEnv(k, v);
    expect(sampleCheckoutEnabled()).toBe(false);
    vi.stubEnv(k, old);
  }
});
