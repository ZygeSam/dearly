import { describe, it, expect } from "vitest";
import {
  letterSchema,
  sampleLetter,
  tokenSchema,
  purchaseSchema,
} from "@/lib/contracts";
import { analyticsSchema } from "@/modules/audit/presentation/analytics-schema";
import { verifySignature } from "@/modules/commerce/infrastructure/signature";
import { createHmac, randomUUID } from "node:crypto";
import { verifyMapping as verifyNormalized } from "@/modules/commerce/domain/verification";
import { type Purchase } from "@/modules/commerce/public";
import {
  unattemptedCheckout,
  parseVerification,
} from "@/modules/commerce/infrastructure/paystack";
const verifyMapping = (purchase: Purchase, data: unknown) =>
  verifyNormalized(purchase, parseVerification(data));
describe("trust boundaries", () => {
  it("accepts literal plain text and rejects oversized and missing fields", () => {
    expect(
      letterSchema.parse({
        ...sampleLetter,
        message: "<script>alert(1)</script>",
      }).message,
    ).toBe("<script>alert(1)</script>");
    expect(
      letterSchema.safeParse({ ...sampleLetter, message: "x".repeat(20001) })
        .success,
    ).toBe(false);
    expect(
      letterSchema.safeParse({ ...sampleLetter, senderDisplayName: " " })
        .success,
    ).toBe(false);
    expect(
      letterSchema.safeParse({ ...sampleLetter, isPremium: true }).success,
    ).toBe(false);
  });
  it("rejects invalid token formats and browser-supplied purchase amounts", () => {
    expect(tokenSchema.safeParse("123").success).toBe(false);
    expect(
      purchaseSchema.safeParse({
        letterId: randomUUID(),
        product: "frosted-window",
        idempotencyKey: randomUUID(),
        email: "test@example.org",
        amount: 1,
      }).success,
    ).toBe(false);
  });
  it("rejects analytics containing private information", () => {
    expect(
      analyticsSchema.safeParse({
        event: "recipient_opened",
        properties: { template: "wax-seal", message: "private" },
      }).success,
    ).toBe(false);
    expect(
      analyticsSchema.safeParse({
        event: "recipient_opened",
        properties: { template: "wax-seal" },
      }).success,
    ).toBe(true);
  });
});
describe("webhook signing", () => {
  const raw = Buffer.from(
      '{"event":"charge.success","data":{"reference":"test"}}',
    ),
    secret = "test-signing-secret",
    t = 1760000000;
  const sig = createHmac("sha512", secret)
    .update(t + ".")
    .update(raw)
    .digest("hex");
  it("verifies original bytes with timestamp and rejects changes/replays", () => {
    const h = new Headers({
      "Paystack-Signature": `t=${t},v1=whk_test:${sig}`,
    });
    expect(verifySignature(raw, h, { mode: "timestamped", secret }, t)).toBe(
      true,
    );
    expect(
      verifySignature(
        Buffer.from(raw.toString() + " "),
        h,
        { mode: "timestamped", secret },
        t,
      ),
    ).toBe(false);
    expect(
      verifySignature(raw, h, { mode: "timestamped", secret }, t + 301),
    ).toBe(false);
  });
  it("supports explicitly selected legacy and disallows modern-header downgrade", () => {
    const legacy = createHmac("sha512", secret).update(raw).digest("hex");
    const h = new Headers({ "x-paystack-signature": legacy });
    expect(
      verifySignature(raw, h, { mode: "legacy", legacySecret: secret }, t),
    ).toBe(true);
    expect(
      verifySignature(raw, h, { mode: "timestamped", legacySecret: secret }, t),
    ).toBe(false);
    h.set("paystack-signature", "t=" + t + ",v1=whk_test:invalid");
    expect(
      verifySignature(raw, h, { mode: "legacy", legacySecret: secret }, t),
    ).toBe(false);
  });
});
describe("payment verification", () => {
  const p: Purchase = {
    id: "order",
    letter_id: "letter",
    product_code: "premium",
    amount_minor: 10000,
    currency: "NGN",
    status: "pending",
    reference: "reference",
    checkout_url: null,
  };
  const valid = {
    id: 123,
    reference: p.reference,
    amount: p.amount_minor,
    currency: p.currency,
    status: "success",
    metadata: { orderId: p.id, letterId: p.letter_id },
  };
  it("matches the original requested price with customer fees and rejects short payments", () => {
    expect(
      verifyMapping(p, { ...valid, requested_amount: 10000, amount: 10153 })
        .amount,
    ).toBe(10000);
    expect(() =>
      verifyMapping(p, { ...valid, requested_amount: 10000, amount: 9999 }),
    ).toThrow("verification_mismatch");
    expect(() =>
      verifyMapping(p, { ...valid, requested_amount: 9999 }),
    ).toThrow("verification_mismatch");
  });
  it("distinguishes unattempted bank checkout from money in transit", () => {
    const log = {
      attempts: 0,
      success: false,
      history: [{ type: "pending", message: "Checkout" }],
    };
    const d = {
      status: "ongoing",
      gateway_response: "The transaction was not completed",
      channel: "bank",
      paid_at: null,
      log,
    };
    expect(unattemptedCheckout(d)).toBe(true);
    for (const change of [
      { log: null },
      { status: "success" },
      { status: "pending" },
      { paid_at: "today" },
      { log: { ...log, attempts: 1 } },
      {
        log: {
          ...log,
          history: [{ type: "pending", message: "Waiting for transfer" }],
        },
      },
    ])
      expect(unattemptedCheckout({ ...d, ...change })).toBe(false);
  });
  it("checks reference, amount, currency and order mapping", () => {
    expect(verifyMapping(p, valid).status).toBe("success");
    for (const wrong of [
      { amount: 1 },
      { currency: "USD" },
      { reference: "wrong" },
      { metadata: { orderId: "wrong", letterId: p.letter_id } },
    ])
      expect(() => verifyMapping(p, { ...valid, ...wrong })).toThrow(
        "verification_mismatch",
      );
  });
  it("does not convert non-success status to paid", () =>
    expect(verifyMapping(p, { ...valid, status: "abandoned" }).status).toBe(
      "abandoned",
    ));
});
