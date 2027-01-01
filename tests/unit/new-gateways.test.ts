import { it, expect, vi, afterEach } from "vitest";
import { createHmac } from "node:crypto";
import {
  hostedProvider,
  hostedEvent,
  signed,
} from "@/modules/commerce/infrastructure/hosted";
import { bankMode, settle } from "@/composition/banking";
const db = vi.hoisted(() => vi.fn());
vi.mock("@/shared/infrastructure/database", () => ({ rpc: db }));
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  db.mockReset();
});
it("checks signature rotation, freshness and the original bytes", () => {
  const body = Buffer.from('{"data":42}'),
    secret = "some-example-secret";
  const sign = createHmac("sha256", secret)
      .update("123.")
      .update(body)
      .digest("hex"),
    header = "t=123,v1=invalid,v1=" + sign;
  expect(signed(body, header, secret, 124)).toBe(true);
  expect(signed(body, header, secret, 424)).toBe(false);
  expect(signed(Buffer.from("other"), header, secret, 123)).toBe(false);
});
for (const provider of ["bachs", "stripe"] as const)
  it(
    "initializes " + provider + " checkout and verifies signed events",
    async () => {
      const stripe = provider === "stripe",
        id = provider.toUpperCase(),
        secret = "testing-a-webhook-secret";
      vi.stubEnv("APP_ENV", "test");
      vi.stubEnv("APP_BASE_URL", "https://dearly.example");
      vi.stubEnv(id + "_MODE", "test");
      vi.stubEnv(
        id + "_SECRET_KEY",
        stripe ? "sk_test_sample" : "sk_sandbox_sample",
      );
      vi.stubEnv(id + "_WEBHOOK_SECRET", secret);
      const reference = "dearly-" + provider + "-" + "a".repeat(48),
        session = stripe ? "cs_test_example" : "chk_example";
      const checkoutUrl =
        "https://checkout." + (stripe ? "stripe.com" : "bachs.io") + "/c/test";
      const providerFetch = vi
        .fn()
        .mockResolvedValueOnce(
          Response.json(
            stripe
              ? { url: checkoutUrl, id: session }
              : { checkout_url: checkoutUrl, checkout_id: session },
          ),
        );
      vi.stubGlobal("fetch", providerFetch);
      db.mockImplementation(async (_name, { p_action, p_payload }) => ({
        reference,
        session,
        ...p_payload,
        ...(p_action === "proof" ? { status: "success" } : {}),
      }));
      const gateway = hostedProvider(provider);
      expect(
        await gateway.initialize({
          email: "test@example.invalid",
          purchase: {
            id: "demo",
            letter_id: "wallet",
            product_code: "plan-basic-month",
            amount_minor: 150000,
            currency: "NGN",
            status: "pending",
            reference,
            checkout_url: null,
          },
        }),
      ).toEqual({ checkoutUrl, reference });
      const payload = providerFetch.mock.calls[0][1];
      expect(payload.headers["Idempotency-Key"]).toBe(reference);
      expect(payload.body).toContain(stripe ? "150000" : "1500.00");
      const raw = Buffer.from(
        JSON.stringify(
          stripe
            ? {
                type: "checkout.session.completed",
                livemode: false,
                data: { object: { id: session, payment_status: "paid" } },
              }
            : {
                type: "collection.succeeded",
                data: {
                  checkout_id: session,
                  status: "SUCCEEDED",
                  currency: "NGN",
                  amount: "1500.00",
                  charge_id: "ch_abc",
                },
              },
        ),
      );
      await expect(hostedEvent(provider, raw, new Headers())).rejects.toThrow(
        "invalid_signature",
      );
      const ts = Math.floor(Date.now() / 1000);
      const signature = createHmac("sha256", secret)
        .update(ts + ".")
        .update(raw)
        .digest("hex");
      const headers = new Headers({
        [stripe ? "stripe-signature" : "x-bachs-signature-v2"]:
          "t=" + ts + ",v1=" + signature,
      });
      expect(await hostedEvent(provider, raw, headers)).toEqual(reference);
      if (stripe) {
        providerFetch.mockResolvedValueOnce(
          Response.json({
            id: session,
            client_reference_id: reference,
            livemode: false,
            mode: "payment",
            payment_status: "paid",
            status: "complete",
            payment_intent: "pi_demo",
            currency: "ngn",
            amount_total: 150000,
          }),
        );
        expect(await gateway.verify(reference)).toMatchObject({
          status: "success",
          transactionId: "pi_demo",
        });
      }
      expect(db).toHaveBeenCalledWith(
        "app_money_v43",
        expect.objectContaining({
          p_action: "proof",
          p_payload: expect.objectContaining({
            amount: 150000,
            currency: "NGN",
            session,
          }),
        }),
      );
      vi.stubEnv("APP_ENV", "production");
      expect(gateway.enabled()).toBe(false);
    },
  );
it("rejects mismatched transfer destinations and test keys in production", async () => {
  vi.stubEnv("APP_ENV", "production");
  vi.stubEnv("PAYSTACK_TRANSFERS_ENABLED", "true");
  vi.stubEnv("PAYSTACK_MODE", "test");
  vi.stubEnv("PAYSTACK_SECRET_KEY", "sk_test_mock");
  expect(bankMode()).toBeNull();
  const t = {
    recipient: "RCP_expected",
    reference: "test",
    amount: 500000,
    state: "pending",
  };
  await expect(
    settle(t, {
      ...t,
      recipient: "RCP_other",
      currency: "NGN",
      status: "success",
    }),
  ).rejects.toThrow("verification_mismatch");
  expect(db).not.toHaveBeenCalled();
});
