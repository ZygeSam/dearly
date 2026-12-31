import type { PaymentProvider } from "./ports";
import { DomainError } from "@/shared/domain/errors";
export const paymentReference =
  /^dearly-(?:[a-z][a-z0-9]{0,19}-)?[a-f0-9]{48}$/;
export function paymentRouter(
  providers: Record<string, PaymentProvider>,
  primary: string,
  legacy: string,
) {
  function resolve(reference: string) {
    if (!paymentReference.test(reference))
      throw new DomainError("payments_not_configured");
    const parts = reference.split("-");
    const id = parts.length === 2 ? legacy : parts[1];
    if (!Object.hasOwn(providers, id) || !providers[id].enabled())
      throw new DomainError("payments_not_configured");
    return providers[id];
  }
  return {
    enabled: () =>
      Object.hasOwn(providers, primary) && providers[primary].enabled(),
    initialize: (input) => resolve(input.purchase.reference).initialize(input),
    verify: (reference) => resolve(reference).verify(reference),
  } satisfies PaymentProvider;
}
