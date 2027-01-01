import { identifiedReport } from "@/composition/admin";
import { internalCreditsEnabled } from "@/shared/infrastructure/letter-plans";
import { paymentReference } from "@/modules/commerce/public";
import { api, reply } from "@/lib/http";
import { operations, requireAdmin, adminOperations } from "@/composition/admin";
import { riskAdmin } from "@/composition/safety";
import { originGuard, json, rate } from "@/lib/security";
import { z } from "zod";
import {
  commerce,
  refreshCrypto,
  verifiedFlutterwaveRefund,
} from "@/composition/commerce";
export const GET = api(async (req) => {
  await rate(req, "admin", 120);
  const id = await requireAdmin(req);
  if (req.nextUrl.searchParams.get("section") === "risk") {
    const query = z
      .object({ days: z.enum(["0", "7", "30", "90"]).default("30") })
      .parse(Object.fromEntries(req.nextUrl.searchParams));
    return reply(await riskAdmin.summary(id, Number(query.days)));
  }
  if (req.nextUrl.searchParams.has("section")) {
    const query = z
      .object({
        section: z.enum([
          "overview",
          "members",
          "guests",
          "audit",
          "letters",
          "payments",
          "responses",
        ]),
        days: z.enum(["0", "7", "30", "90"]).default("30"),
        page: z.coerce.number().int().min(0).max(100000).default(0),
        q: z.string().max(100).default(""),
      })
      .parse(Object.fromEntries(req.nextUrl.searchParams));
    return reply(await operations(id, query));
  }
  const result = (await adminOperations.action("list", id, {})) as Record<
    string,
    unknown
  >;
  await identifiedReport(id, result);
  return reply({
    ...result,
    operations: !!result.canAward,
    canAward: internalCreditsEnabled() && !!result.canAward,
  });
});
export const POST = api(async (req) => {
  originGuard(req);
  await rate(req, "admin-write", 40);
  const id = await requireAdmin(req);
  const data = z
    .discriminatedUnion("action", [
      z.strictObject({
        action: z.literal("award"),
        id: z.uuid(),
        user: z.uuid(),
        points: z.number().int().min(1).max(1000),
        expiry: z.iso.datetime(),
        reason: z.string().trim().min(3).max(120),
      }),
      z.strictObject({
        action: z.literal("price"),
        newPoints: z.number().int().min(1).max(1000).optional(),
        market: z.string().regex(/^[A-Z]{2}$/),
        currency: z.string().regex(/^[A-Z]{3}$/),
        product: z.string().regex(/^[a-z0-9-]{1,60}$/),
        amount: z.number().int().positive().max(1000000000),
        days: z.number().int().min(1).max(3650),
        enabled: z.boolean(),
        effective: z.iso.datetime().optional(),
      }),
      z
        .object({
          action: z.enum([
            "disable",
            "resolved",
            "dismissed",
            "resolve_response",
          ]),
          id: z.uuid(),
        })
        .strict(),
      z
        .object({
          action: z.literal("risk_review"),
          id: z.uuid(),
          status: z.enum(["resolved", "dismissed"]),
        })
        .strict(),
      z
        .object({
          action: z.literal("reconcile"),
          id: z.uuid(),
          reference: z.string().regex(paymentReference),
          cryptoPaymentId: z
            .string()
            .regex(/^\d{1,32}$/)
            .optional(),
          flutterwaveRefundId: z.number().int().positive().optional(),
        })
        .strict(),
    ])
    .parse(await json(req));
  if (data.action === "award") {
    if (
      !internalCreditsEnabled() ||
      process.env.PRICING_ADMIN_ENABLED !== "true"
    )
      return reply({ error: "not_found" }, 404);
    return reply(await adminOperations.award(id, data));
  }
  if (data.action === "price") {
    if (process.env.PRICING_ADMIN_ENABLED !== "true")
      return reply({ error: "not_found" }, 404);
    return reply(await adminOperations.action("price", id, data));
  }
  if (data.action === "reconcile") {
    await adminOperations.action("reconcile", id, {
      id: data.id,
      reference: data.reference,
    });
    if (data.cryptoPaymentId) {
      const record = await refreshCrypto(data.reference, data.cryptoPaymentId);
      const result = await commerce.verifyPurchase(data.reference, null);
      return reply({ ...result, cryptoState: record.state });
    }
    if (data.flutterwaveRefundId) {
      if (!data.reference.startsWith("dearly-flutterwave-"))
        return reply({ error: "verification_mismatch" }, 409);
      const payment = await verifiedFlutterwaveRefund(data.flutterwaveRefundId);
      if (!payment) return reply({ status: "refund_pending" });
      if (payment.reference !== data.reference)
        return reply({ error: "verification_mismatch" }, 409);
      return reply(await commerce.applyVerifiedRefund(payment));
    }
    return reply(await commerce.verifyPurchase(data.reference, null));
  }
  if (data.action === "risk_review") {
    return reply(await riskAdmin.review(id, data.id, data.status));
  }
  return reply(await adminOperations.action(data.action, id, { id: data.id }));
});
