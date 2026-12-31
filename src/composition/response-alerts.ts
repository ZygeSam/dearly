import "server-only";
import { randomUUID } from "node:crypto";
import {
  createResponseAlertService,
  validPushEndpoint,
  type PushSubscriptionData,
} from "@/modules/notifications/public";
import { createWebPushProvider } from "@/modules/notifications/infrastructure/webpush";
import { responseAlertQueue } from "@/modules/notifications/infrastructure/response-queue";
import { router } from "./notifications";
import { responsesEnabled } from "@/shared/infrastructure/responses";

const {
  VAPID_PUBLIC_KEY,
  VAPID_PRIVATE_KEY,
  VAPID_SUBJECT,

  EMAIL_FROM,
} = process.env;

const testInbox =
  process.env.APP_ENV !== "production" && router.enabled && EMAIL_FROM
    ? process.env.RESEND_TEST_INBOX?.trim().toLowerCase()
    : undefined;

const pushProvider = createWebPushProvider(
  VAPID_PUBLIC_KEY && VAPID_PRIVATE_KEY && VAPID_SUBJECT
    ? {
        publicKey: VAPID_PUBLIC_KEY,
        privateKey: VAPID_PRIVATE_KEY,
        subject: VAPID_SUBJECT,
      }
    : null,
);

const emailProvider = router.enabled ? router : null;

const service = createResponseAlertService({
  queue: responseAlertQueue,
  push: pushProvider,
  email: emailProvider,
  enabled: responsesEnabled,
  testInbox,
  generateId: randomUUID,
});

export { validPushEndpoint };
export const deviceSettings = (
  action: string,
  owner: string,
  payload: object,
) => service.deviceSettings(action, owner, payload);
export const deliverResponses = () => service.deliverResponses();
export const testDevice = (owner: string, subscription: PushSubscriptionData) =>
  service.testDevice(owner, subscription);
