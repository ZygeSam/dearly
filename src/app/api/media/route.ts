import { randomUUID } from "node:crypto";
import { z } from "zod";
import { api, reply } from "@/lib/http";
import { json, originGuard, rate, sha } from "@/lib/security";
import { creator } from "@/composition/identity";
import { media, mediaStorageEnabled, objectStorage } from "@/composition/media";
import {
  buildOpaqueObjectKey,
  hasValidMagicBytes,
  mediaKinds,
  validateMediaRequest,
} from "@/modules/media/public";
import { DomainError } from "@/shared/domain/errors";

const postSchema = z.discriminatedUnion("action", [
  z.strictObject({
    action: z.literal("reserve"),
    letterId: z.uuid(),
    kind: z.enum(mediaKinds),
    mimeType: z.string().trim().max(64),
    byteSize: z.number().int().positive().max(15728640),
    headerBase64: z.string().max(64).optional(),
  }),
  z.strictObject({
    action: z.literal("confirm"),
    assetId: z.uuid(),
    sha256Hex: z
      .string()
      .regex(/^[a-f0-9]{64}$/)
      .optional(),
  }),
  z.strictObject({
    action: z.literal("delete"),
    assetId: z.uuid(),
  }),
]);

export const GET = api(async (req) => {
  if (!mediaStorageEnabled()) throw new DomainError("not_found");
  const user = await creator(req);
  await rate(req, "media-read", 90, user.owner);
  const letterId = z.uuid().parse(req.nextUrl.searchParams.get("letterId"));
  const { items } = await media.listForLetter(user.owner, letterId);
  return reply({
    r2Configured: objectStorage.enabled,
    cdnConfigured: objectStorage.cdnConfigured,
    items: items.map((item) => ({
      ...item,
      ...(objectStorage.enabled
        ? { url: objectStorage.signRead(item.objectKey, 300) }
        : {}),
    })),
  });
});

export const POST = api(async (req) => {
  originGuard(req);
  if (!mediaStorageEnabled()) throw new DomainError("not_found");
  const user = await creator(req);
  if (!user.owner.startsWith("user:"))
    throw new DomainError("sign_in_required");
  await rate(req, "media-write", 30, user.owner);
  const data = postSchema.parse(await json(req));
  if (["reserve", "confirm"].includes(data.action))
    return reply({ error: "coming_soon" }, 409);

  if (data.action === "reserve") {
    const check = validateMediaRequest(data.kind, data.mimeType, data.byteSize);
    if (!check.ok) throw new DomainError(check.code);
    if (data.headerBase64) {
      const bytes = Buffer.from(data.headerBase64, "base64");
      if (!hasValidMagicBytes(data.mimeType, bytes)) {
        throw new DomainError("invalid_input");
      }
    }
    if (!objectStorage.enabled) {
      throw new DomainError("not_configured");
    }
    const objectKey = buildOpaqueObjectKey(
      sha(user.owner),
      data.letterId,
      randomUUID(),
      check.ext,
    );
    const reserved = await media.reserveUpload({
      owner: user.owner,
      letterId: data.letterId,
      kind: data.kind,
      mimeType: data.mimeType.toLowerCase(),
      byteSize: data.byteSize,
      objectKey,
    });
    const signed = objectStorage.signUpload({
      objectKey: reserved.objectKey,
      mimeType: data.mimeType.toLowerCase(),
      byteSize: data.byteSize,
      expiresSeconds: 300,
    });
    return reply({ ...reserved, ...signed }, 201);
  }

  if (data.action === "confirm") {
    return reply(
      await media.confirmUpload(user.owner, data.assetId, data.sha256Hex),
    );
  }

  const deleted = await media.deleteAsset(user.owner, data.assetId);
  await objectStorage.deleteObject(deleted.objectKey);
  return reply({ ok: true });
});
