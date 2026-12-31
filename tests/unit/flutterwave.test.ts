import { afterEach, beforeEach, it, expect, vi } from "vitest";
import { NextRequest } from "next/server";
import {
  flutterwaveProvider as flw,
  verifiedFlutterwaveRefund,
} from "@/modules/commerce/infrastructure/flutterwave";
import {
  createCommerceService,
  type PurchaseRepository,
} from "@/modules/commerce/public";
import { POST } from "@/app/api/webhooks/flutterwave/route";
const db = vi.hoisted(() => vi.fn());
vi.mock("@/shared/infrastructure/database", () => ({ rpc: db }));
const ref = "dearly-flutterwave-" + "a".repeat(48);
const key = "k".repeat(32);
const purchase = {
  id: "order",
  letter_id: "letter",
  amount_minor: 75001,
  reference: ref,
  product_code: "one",
  currency: "NGN",
  status: "pending",
  checkout_url: null,
};
const tx = {
  id: 27,
  tx_ref: ref,
  status: "successful",
  amount: "750.01",
  currency: "NGN",
  meta: { orderId: "order", letterId: "letter" },
};
const request = vi.fn();
const respond = (data: unknown) =>
  request.mockResolvedValueOnce(Response.json({ status: "success", data }));
beforeEach(() => {
  for (const [name, value] of Object.entries({
    APP_ENV: "",
    APP_BASE_URL: "https://example.test",
    FLUTTERWAVE_MODE: "test",
    FLUTTERWAVE_SECRET_KEY: "FLWSECK_TEST-mock-X",
    FLUTTERWAVE_WEBHOOK_SECRET: key,
  }))
    vi.stubEnv(name, value);
  vi.stubGlobal("fetch", request);
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.resetAllMocks();
});
it("rejects live credentials and production use", () => {
  vi.stubEnv("APP_ENV", "production");
  expect(flw.enabled()).toBe(false);
  vi.stubEnv("APP_ENV", "");
  vi.stubEnv("FLUTTERWAVE_SECRET_KEY", "live");
  expect(flw.enabled()).toBe(false);
});
it("coalesces simultaneous checkouts and sends exact amounts", async () => {
  const repo = {
    initialize: vi.fn(async () => purchase),
    saveCheckout: vi.fn(),
  } as unknown as PurchaseRepository;
  const service = createCommerceService(
    repo,
    flw,
    () => ({ market: "NG", currency: "NGN" }),
    () => ref,
  );
  respond({ link: "https://checkout.flutterwave.com/v3/hosted/pay/test" });
  const init = () =>
    service.initialize("member", {
      letterId: "letter",
      product: "one",
      idempotencyKey: "key",
      email: "buyer@example.test",
    });
  await Promise.all([init(), init()]);
  expect(request).toHaveBeenCalledTimes(1);
  expect(JSON.parse(request.mock.calls[0][1].body)).toMatchObject({
    amount: "750.01",
    tx_ref: ref,
    meta: tx.meta,
  });
  expect(repo.saveCheckout).toHaveBeenCalledTimes(1);
});
it("rejects untrusted checkout links and mismatched verification", async () => {
  respond({ link: "https://example.test/v3/hosted/pay/x" });
  await expect(
    flw.initialize({ email: "test@example.test", purchase }),
  ).rejects.toThrow();
  for (const change of [
    { amount: "750.011" },
    { tx_ref: "other" },
    { currency: "USD" },
    { meta: null },
  ]) {
    respond({ ...tx, ...change });
    await expect(flw.verify(ref)).rejects.toThrow();
  }
  respond(tx);
  expect(await flw.verify(ref)).toMatchObject({
    amount: 75001,
    transactionId: "flutterwave:27",
    status: "success",
  });
});
it("requires confirmed full refunds linked to the verified transaction", async () => {
  const refund = {
    id: 5,
    transaction_id: 27,
    amount_refunded: 750.01,
    status: "completed-mpgs",
  };
  respond({ ...refund, status: "completed" });
  expect(await verifiedFlutterwaveRefund(5)).toBeNull();
  respond({ ...refund, amount_refunded: 2 });
  respond(tx);
  await expect(verifiedFlutterwaveRefund(5)).rejects.toThrow();
  respond(refund);
  respond(tx);
  expect(await verifiedFlutterwaveRefund(5)).toMatchObject({
    reference: ref,
    status: "refunded",
    amount: 75001,
  });
});
function post(secret = key, reference = ref) {
  return POST(
    new NextRequest("https://example.test/api/webhooks/flutterwave", {
      method: "POST",
      headers: { "verif-hash": secret },
      body: JSON.stringify({
        event: "charge.completed",
        data: { tx_ref: reference },
      }),
    }),
  );
}
it("rejects unauthorized webhooks and ignores other processors", async () => {
  expect((await post("wrong")).status).toBe(401);
  expect((await post(key, "dearly-" + "a".repeat(48))).status).toBe(200);
  expect(db).not.toHaveBeenCalled();
});
it("rechecks payment before fulfilment and deduplicates webhook retries", async () => {
  let done = false;
  db.mockImplementation(async (name, args) => {
    if (name === "app_event") {
      if (args.p_action === "processed") done = true;
      return !done;
    }
    if (args.p_action === "read")
      return { ...purchase, paystack_reference: ref };
    return { status: "paid" };
  });
  respond({ ...tx, amount: 1 });
  expect((await post()).ok).toBe(false);
  expect(done).toBe(false);
  respond(tx);
  expect((await post()).ok).toBe(true);
  expect(done).toBe(true);
  expect((await post()).ok).toBe(true);
  expect(
    db.mock.calls.filter(([, args]) => args.p_action === "fulfill"),
  ).toHaveLength(1);
  expect(request).toHaveBeenCalledTimes(2);
});

it("does not revoke an entire purchase for a partial refund notification", async () => {
  const repo = {
    read: vi.fn(async () => purchase),
    revoke: vi.fn(),
  } as unknown as PurchaseRepository;
  const service = createCommerceService(
    repo,
    flw,
    () => null,
    () => ref,
  );
  await expect(
    service.verifyAndRevoke(ref, "refunded", { amount: 100, currency: "NGN" }),
  ).rejects.toThrow();
  expect(repo.revoke).not.toHaveBeenCalled();
});
