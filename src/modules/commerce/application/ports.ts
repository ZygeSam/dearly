import type { Market } from "@/modules/catalogue/public";
import type {
  Purchase,
  PurchaseInput,
  VerifiedPayment,
} from "../domain/purchase";
export interface PurchaseRepository {
  initialize(
    owner: string,
    input: Omit<PurchaseInput, "email"> & Market & { reference: string },
  ): Promise<Purchase>;
  read(reference: string, owner: string | null): Promise<Purchase>;
  saveCheckout(owner: string, reference: string, url: string): Promise<unknown>;
  fulfill(
    owner: string | null,
    payment: VerifiedPayment,
  ): Promise<{ status: string }>;
  revoke(
    owner: string | null,
    reference: string,
    status: "refunded" | "reversed" | "disputed",
  ): Promise<{ status: string }>;
}
export interface PaymentProvider {
  enabled(): boolean;
  initialize(input: {
    email: string;
    purchase: Purchase;
  }): Promise<{ checkoutUrl: string; reference: string }>;
  verify(reference: string): Promise<VerifiedPayment>;
}
