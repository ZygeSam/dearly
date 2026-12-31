import { DomainError } from "@/shared/domain/errors";
import type { Purchase, VerifiedPayment } from "./purchase";
export function verifyMapping(purchase: Purchase, payment: VerifiedPayment) {
  if (
    payment.reference !== purchase.reference ||
    payment.amount !== purchase.amount_minor ||
    payment.currency !== purchase.currency ||
    payment.orderId !== purchase.id ||
    payment.letterId !== purchase.letter_id ||
    (purchase.transaction_id &&
      purchase.transaction_id !== payment.transactionId) ||
    !payment.transactionId
  )
    throw new DomainError("verification_mismatch");
  return payment;
}
