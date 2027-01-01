export type Purchase = {
  id: string;
  letter_id: string;
  credits?: number;
  product_code: string;
  amount_minor: number;
  currency: string;
  status: string;
  reference: string;
  transaction_id?: string | null;
  checkout_url: string | null;
  price_version_id?: string | null;
  purchase_market?: string | null;
  duration_days?: number | null;
};
export type PurchaseInput = {
  letterId: string;
  product: string;
  replaceCrypto?: string;
  idempotencyKey: string;
  email: string;
  priceVersionId?: string;
  customCredits?: number;
  quotedMinor?: number;
};
export type VerifiedPayment = {
  reference: string;
  amount: number;
  currency: string;
  orderId: string;
  letterId: string;
  transactionId: string;
  status: string;
};
