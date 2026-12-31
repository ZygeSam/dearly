import "server-only";
import { DomainError } from "@/shared/domain/errors";
import { imageForMail } from "./mail-images";
import {
  renderMail,
  createMailWorker,
  createNotifications,
} from "@/modules/notifications/public";
import { mailOutbox } from "@/modules/notifications/infrastructure/outbox";
import {
  mailRouter,
  store,
  services,
} from "@/modules/notifications/infrastructure/mail-router";
export { services };
export const router = mailRouter();
export const notifications = createNotifications(
  router.enabled ? { auto: router } : {},
  "auto",
);
const worker = createMailWorker(mailOutbox, "resend", router, imageForMail);
export const processMail = router.enabled
  ? async () => {
      const result = await worker();
      if (await store<boolean>("check_due", {})) {
        await router.check();
        await store("cleanup", {});
      }
      return result;
    }
  : null;
export async function emailAdmin(
  actor: string,
  action: "report" | "configure" | "check",
  service?: string,
) {
  const get = () => store<object>("report", { actor });
  let report = await get();
  if (action === "configure") {
    if (
      service !== "auto" &&
      !services.some((p) => p === service && router.ready(p))
    )
      throw new DomainError("invalid_input");
    report = await store<object>("configure", { actor, service });
  }
  if (action === "check") {
    await router.check();
    report = await get();
  }
  const previews = (["welcome", "response", "paid", "refunded"] as const).map(
    (kind) => {
      const sample = {
        id: "sample",
        lease: "",
        messageId: null,
        to: "",
        amount: 75000,
        currency: "NGN",
        purchaseId: "DEARLY-EXAMPLE",
      };
      const { subject, html } = renderMail({
        ...sample,
        kind,
      });
      return { subject, html };
    },
  );
  return {
    ...report,
    previews,
    active: router.enabled,
    providers: router.order.map((id) => ({ id, configured: router.ready(id) })),
  };
}
