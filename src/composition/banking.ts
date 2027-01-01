import "server-only";
import { z } from "zod";
import { livePaymentsReady } from "@/shared/infrastructure/paystack-mode";
import { DomainError } from "@/shared/domain/errors";
import { money } from "./money";
export function accountMode() {
  const e = process.env;
  if (
    e.PAYSTACK_BANKS_ENABLED !== "true" &&
    e.PAYSTACK_TRANSFERS_ENABLED !== "true"
  )
    return null;
  if (
    e.APP_ENV !== "production" &&
    e.PAYSTACK_MODE === "test" &&
    /^sk_test_[a-zA-Z0-9]+$/.test(e.PAYSTACK_SECRET_KEY || "")
  )
    return "test";
  return livePaymentsReady() ? "live" : null;
}
export function bankMode() {
  const mode = accountMode();
  return process.env.PAYSTACK_TRANSFERS_ENABLED === "true" &&
    (mode === "test" || process.env.PAYSTACK_LIVE_TRANSFERS_APPROVED === "true")
    ? mode
    : null;
}
async function call(path: string, body?: object) {
  if (
    !(path.startsWith("transferrecipient") || path.startsWith("bank")
      ? accountMode()
      : bankMode())
  )
    throw new DomainError("payments_not_configured");
  const r = await fetch("https://api.paystack.co/" + path, {
    method: body ? "POST" : "GET",
    headers: {
      Authorization: "Bearer " + process.env.PAYSTACK_SECRET_KEY,
      "Content-Type": "application/json",
    },
    body: body ? JSON.stringify(body) : undefined,
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(12000),
  }).catch(() => null);
  const result = await r?.json().catch(() => null);
  if (!r?.ok || result?.status !== true || !result.data)
    throw new DomainError("provider_unavailable");
  return result.data as unknown;
}
export async function banks() {
  const items = z
    .array(
      z.object({
        name: z.string(),
        code: z.string(),
        active: z.boolean().optional(),
        is_deleted: z.boolean().optional(),
      }),
    )
    .parse(
      await call("bank?country=nigeria&currency=NGN&type=nuban&perPage=500"),
    );
  return items
    .filter(
      (b) => b.active !== false && !b.is_deleted && /^\d{2,10}$/.test(b.code),
    )
    .map(({ name, code }) => ({ name, code }));
}
export async function resolveBank(
  userId: string,
  bankCode: string,
  account: string,
  confirmed?: string,
) {
  const bank = (await banks()).find((b) => b.code === bankCode);
  if (!bank || !/^\d{10}$/.test(account))
    throw new DomainError("invalid_input");
  const info = z
    .object({
      account_name: z.string().trim().min(1),
      account_number: z.literal(account),
    })
    .parse(
      await call(
        "bank/resolve?account_number=" + account + "&bank_code=" + bankCode,
      ),
    );
  const holder = info.account_name;
  if (!confirmed) return { holder };
  if (confirmed !== holder) throw new DomainError("verification_mismatch");
  const result = z
    .object({
      recipient_code: z.string().regex(/^RCP_[a-zA-Z0-9]+$/),
      details: z.object({
        account_number: z.literal(account),
        bank_code: z.literal(bankCode),
      }),
    })
    .parse(
      await call("transferrecipient", {
        type: "nuban",
        currency: "NGN",
        name: holder,
        bank_code: bankCode,
        account_number: account,
      }),
    );
  return money("save", {
    userId,
    bank: bank.name,
    holder,
    last4: account.slice(-4),
    recipient: result.recipient_code,
    mode: accountMode(),
  });
}
type Transfer = {
  reference: string;
  recipient: string;
  amount: number;
  code?: string;
  state: string;
};
export async function settle(t: Transfer, value: unknown) {
  const d = z
    .object({
      reference: z.string(),
      recipient: z.union([
        z.string(),
        z.object({ recipient_code: z.string() }),
      ]),
      currency: z.literal("NGN"),
      amount: z.number().int().positive(),
      status: z.string(),
      transfer_code: z.string().optional(),
      fee: z.number().int().nonnegative().nullish(),
    })
    .parse(value);
  const recipient =
    typeof d.recipient === "string" ? d.recipient : d.recipient.recipient_code;
  if (
    d.reference !== t.reference ||
    recipient !== t.recipient ||
    d.amount !== t.amount
  )
    throw new DomainError("verification_mismatch");
  const state = ["success", "failed", "reversed", "otp"].includes(d.status)
    ? d.status
    : "pending";
  return money("settle", {
    mode: bankMode(),
    reference: t.reference,
    amount: d.amount,
    currency: d.currency,
    recipient,
    state,
    transferCode: d.transfer_code,
    fee: d.fee,
  });
}
export async function reconcile(reference: string) {
  if (!/^dearly-[a-f0-9-]{36}$/.test(reference) || !bankMode())
    throw new DomainError("invalid_input");
  const t = await money<Transfer>("lookup", { reference, mode: bankMode() });
  return settle(t, await call("transfer/verify/" + reference));
}
export async function processTransfer(
  admin: string,
  id: string,
  action: "send" | "check" | "reject",
  otp?: string,
) {
  const mode = bankMode();
  if (action === "reject") return money("reject", { admin, id });
  if (!mode) throw new DomainError("payments_not_configured");
  const t = await money<Transfer>(action, { admin, id, mode });
  if (action === "send") {
    const result = await call("transfer", {
      source: "balance",
      currency: "NGN",
      recipient: t.recipient,
      amount: t.amount,
      reference: t.reference,
      reason: "Dearly ambassador earnings",
    });
    if (typeof (result as { recipient?: unknown }).recipient === "number")
      return reconcile(t.reference);
    return settle(t, result);
  }
  if (otp) {
    if (t.state !== "otp" || !t.code) throw new DomainError("invalid_state");
    await call("transfer/finalize_transfer", { transfer_code: t.code, otp });
  }
  return reconcile(t.reference);
}
export async function checkTransfers() {
  const mode = bankMode();
  if (!mode) return { checked: 0 };
  const refs = await money<string[]>("unsettled", { mode });
  const checks = await Promise.allSettled(refs.map(reconcile));
  if (checks.some((v) => v.status === "rejected"))
    throw new DomainError("provider_unavailable");
  return { checked: checks.length };
}
