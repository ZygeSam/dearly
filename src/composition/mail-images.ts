import "server-only";
import {
  createMailOpenTracker,
  mailImageAction,
} from "@/modules/notifications/infrastructure/mail-open-tracker";

export const mailOpenTracker = createMailOpenTracker({
  enabled: () => process.env.MAIL_IMAGE_LOADS_ENABLED === "true",
  appBaseUrl: () => process.env.APP_BASE_URL,
  nodeEnv: () => process.env.NODE_ENV,
  appEnv: () => process.env.APP_ENV,
});

export const imagesEnabled = () => mailOpenTracker.enabled;
export const imageAction = mailImageAction;
export const imageForMail = (job: { id: string; lease: string }) =>
  mailOpenTracker.issue(job);
export const clearExpiredImages = () => mailOpenTracker.cleanup();
