import {
  walletEnabled,
  letterPlansEnabled,
} from "@/shared/infrastructure/letter-plans";
import "server-only";
import { rpc } from "@/shared/infrastructure/database";
import { requireResult } from "@/shared/domain/errors";
import type { PurchaseRepository } from "../application/ports";
import type { Purchase } from "../domain/purchase";
type StoredPurchase = Omit<Purchase, "reference"> & {
  paystack_reference: string;
};
function fromStorage({
  paystack_reference,
  ...purchase
}: StoredPurchase): Purchase {
  return { ...purchase, reference: paystack_reference };
}
const action = <T>(
  p_action: string,
  p_owner: string | null,
  p_payload: unknown = {},
) =>
  rpc<T>(
    walletEnabled()
      ? "app_payment_v10"
      : letterPlansEnabled()
        ? "app_payment_v9"
        : "app_payment_v2",
    {
      p_action,
      p_owner,
      p_payload,
    },
  ).then(requireResult);
export const purchaseRepository: PurchaseRepository = {
  initialize: (owner, input) =>
    (input.replaceCrypto
      ? rpc<StoredPurchase>("app_switch_v50", {
          p_owner: owner,
          p_payload: input,
        }).then(requireResult)
      : action<StoredPurchase>("initialize", owner, input)
    ).then(fromStorage),
  read: (reference, owner) =>
    action<StoredPurchase>("read", owner, { reference }).then(fromStorage),
  saveCheckout: (owner, reference, url) =>
    action("checkout", owner, { reference, url }),
  fulfill: (owner, payment) => action("fulfill", owner, payment),
  revoke: (owner, reference, status) =>
    action("revoke", owner, { reference, status }),
};
