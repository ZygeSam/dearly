import { imageForMail } from "./mail-images";
import "server-only";
import {
  createMailWorker,
  createNotifications,
} from "@/modules/notifications/public";
import { mailOutbox } from "@/modules/notifications/infrastructure/outbox";
import { resendEmail } from "@/modules/notifications/infrastructure/resend";
const { EMAIL_PROVIDER, RESEND_API_KEY, EMAIL_FROM } = process.env;
const adapter =
  EMAIL_PROVIDER === "resend" && RESEND_API_KEY && EMAIL_FROM
    ? resendEmail(
        RESEND_API_KEY,
        EMAIL_FROM,
        fetch,
        process.env.RESEND_STATUS_API_KEY || RESEND_API_KEY,
      )
    : null;
export const notifications = createNotifications(
  adapter ? { resend: adapter } : {},
  EMAIL_PROVIDER || "disabled",
);
export const processMail = adapter
  ? createMailWorker(mailOutbox, "resend", adapter, imageForMail)
  : null;
