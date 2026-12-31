import "server-only";
import { createR2StorageProvider } from "@/modules/media/infrastructure/r2";
import { mediaRepository } from "@/modules/media/infrastructure/repository";

export function mediaStorageEnabled() {
  return process.env.MEDIA_STORAGE_ENABLED === "true";
}

const {
  R2_ACCOUNT_ID,
  R2_ACCESS_KEY_ID,
  R2_SECRET_ACCESS_KEY,
  R2_BUCKET,
  R2_CDN_BASE_URL,
  R2_CDN_SIGNING_SECRET,
} = process.env;

export const objectStorage = createR2StorageProvider(
  R2_ACCOUNT_ID && R2_ACCESS_KEY_ID && R2_SECRET_ACCESS_KEY && R2_BUCKET
    ? {
        accountId: R2_ACCOUNT_ID,
        accessKeyId: R2_ACCESS_KEY_ID,
        secretAccessKey: R2_SECRET_ACCESS_KEY,
        bucket: R2_BUCKET,
        cdnBaseUrl: R2_CDN_BASE_URL,
        cdnSigningSecret: R2_CDN_SIGNING_SECRET || process.env.GUEST_TOKEN_SECRET,
      }
    : null,
);

export const media = mediaRepository;
