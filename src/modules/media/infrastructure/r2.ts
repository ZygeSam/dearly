import "server-only";
import { createHash, createHmac } from "node:crypto";
import type { ObjectStorageProvider } from "../application/ports";

function sha256Hex(value: string) {
  return createHash("sha256").update(value, "utf8").digest("hex");
}

function hmacBuf(key: string | Buffer, data: string) {
  return createHmac("sha256", key).update(data, "utf8").digest();
}

function encodeRfc3986Path(path: string) {
  return path
    .split("/")
    .map((seg) => encodeURIComponent(seg))
    .join("/");
}

function signingKey(secret: string, dateStamp: string, region = "auto", service = "s3") {
  const kDate = hmacBuf("AWS4" + secret, dateStamp);
  const kRegion = hmacBuf(kDate, region);
  const kService = hmacBuf(kRegion, service);
  return hmacBuf(kService, "aws4_request");
}

export type R2Config = {
  accountId: string;
  accessKeyId: string;
  secretAccessKey: string;
  bucket: string;
  cdnBaseUrl?: string;
  cdnSigningSecret?: string;
};

/**
 * Zero-dependency Cloudflare R2 (S3v4) + Cloudflare CDN signed URL adapter.
 * Binds Content-Type and Content-Length into the presigned PUT signature so
 * clients cannot upload oversized or mismatched-MIME objects.
 */
export function createR2StorageProvider(cfg: R2Config | null): ObjectStorageProvider {
  const host = cfg ? `${cfg.accountId}.r2.cloudflarestorage.com` : "";
  const cdnBase = cfg?.cdnBaseUrl?.replace(/\/+$/, "") || "";

  function presignS3(
    method: "PUT" | "GET" | "DELETE",
    objectKey: string,
    expiresSeconds: number,
    extraHeaders: Record<string, string> = {},
  ) {
    if (!cfg) throw new Error("R2 storage not configured");
    const now = new Date();
    const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, "");
    const dateStamp = amzDate.slice(0, 8);
    const scope = `${dateStamp}/auto/s3/aws4_request`;
    const uri = `/${cfg.bucket}/${encodeRfc3986Path(objectKey)}`;

    const headers: Record<string, string> = {
      host,
      ...Object.fromEntries(
        Object.entries(extraHeaders).map(([k, v]) => [k.toLowerCase(), v]),
      ),
    };
    const signedHeaderKeys = Object.keys(headers).sort();
    const signedHeaders = signedHeaderKeys.join(";");
    const canonicalHeaders = signedHeaderKeys
      .map((k) => `${k}:${headers[k]}\n`)
      .join("");

    const queryParams = new URLSearchParams({
      "X-Amz-Algorithm": "AWS4-HMAC-SHA256",
      "X-Amz-Credential": `${cfg.accessKeyId}/${scope}`,
      "X-Amz-Date": amzDate,
      "X-Amz-Expires": String(expiresSeconds),
      "X-Amz-SignedHeaders": signedHeaders,
    });
    queryParams.sort();
    const canonicalQuery = queryParams.toString();

    const canonicalRequest = [
      method,
      uri,
      canonicalQuery,
      canonicalHeaders,
      signedHeaders,
      "UNSIGNED-PAYLOAD",
    ].join("\n");

    const stringToSign = [
      "AWS4-HMAC-SHA256",
      amzDate,
      scope,
      sha256Hex(canonicalRequest),
    ].join("\n");

    const sig = createHmac(
      "sha256",
      signingKey(cfg.secretAccessKey, dateStamp),
    )
      .update(stringToSign, "utf8")
      .digest("hex");

    return `https://${host}${uri}?${canonicalQuery}&X-Amz-Signature=${sig}`;
  }

  return {
    enabled: cfg !== null,
    cdnConfigured: Boolean(cdnBase),

    signUpload({ objectKey, mimeType, byteSize, expiresSeconds = 300 }) {
      const headers = {
        "content-type": mimeType,
        "content-length": String(byteSize),
        "x-content-type-options": "nosniff",
      };
      const uploadUrl = presignS3("PUT", objectKey, expiresSeconds, headers);
      return {
        uploadUrl,
        method: "PUT",
        headers,
        expiresInSeconds: expiresSeconds,
      };
    },

    signRead(objectKey, expiresSeconds = 300) {
      if (cdnBase && cfg?.cdnSigningSecret) {
        const exp = Math.floor(Date.now() / 1000) + expiresSeconds;
        const path = `/${encodeRfc3986Path(objectKey)}`;
        const sig = createHmac("sha256", cfg.cdnSigningSecret)
          .update(`${path}:${exp}`, "utf8")
          .digest("base64url");
        return `${cdnBase}${path}?exp=${exp}&sig=${sig}`;
      }
      return presignS3("GET", objectKey, expiresSeconds);
    },

    async deleteObject(objectKey) {
      if (!cfg) return;
      const url = presignS3("DELETE", objectKey, 60);
      await fetch(url, {
        method: "DELETE",
        signal: AbortSignal.timeout(8000),
      }).catch(() => undefined);
    },
  };
}
