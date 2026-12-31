import { describe, expect, it } from "vitest";
import {
  buildOpaqueObjectKey,
  hasValidMagicBytes,
  renderKeepsakeHtml,
  validateMediaRequest,
} from "@/modules/media/public";
import { createR2StorageProvider } from "@/modules/media/infrastructure/r2";

describe("media security, R2 presigning & keepsakes", () => {
  it("enforces strict MIME allowlist and 2MB image size cap", () => {
    expect(validateMediaRequest("image", "image/jpeg", 1024 * 1024)).toEqual({
      ok: true,
      ext: "jpg",
    });
    expect(
      validateMediaRequest("image", "image/jpeg", 2 * 1024 * 1024 + 1),
    ).toEqual({ ok: false, code: "payload_too_large" });
    // SVG (XSS risk) and HTML rejected.
    expect(validateMediaRequest("image", "image/svg+xml", 500)).toEqual({
      ok: false,
      code: "invalid_input",
    });
    expect(validateMediaRequest("video", "video/mp4", 16 * 1024 * 1024)).toEqual(
      { ok: false, code: "payload_too_large" },
    );
  });

  it("verifies magic bytes and rejects spoofed headers", () => {
    const pngHeader = new Uint8Array([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0,
    ]);
    const htmlSpoof = new TextEncoder().encode("<html><script>alert(1)</script>");
    expect(hasValidMagicBytes("image/png", pngHeader)).toBe(true);
    expect(hasValidMagicBytes("image/png", htmlSpoof)).toBe(false);
  });

  it("builds opaque object keys without user filenames", () => {
    const key = buildOpaqueObjectKey("abcdef1234567890", "letter-1", "uuid-1", "webp");
    expect(key).toBe("media/abcdef1234567890/letter-1/uuid-1.webp");
  });

  it("signs Cloudflare R2 S3v4 PUT URLs with locked Content-Length & Content-Type, plus signed CDN reads", () => {
    const r2 = createR2StorageProvider({
      accountId: "acct123",
      accessKeyId: "ak_test",
      secretAccessKey: "sk_test_secret",
      bucket: "dearly-media",
      cdnBaseUrl: "https://cdn.dearly.example/",
      cdnSigningSecret: "cdn-secret-32-chars-minimum-length",
    });
    expect(r2.enabled).toBe(true);
    expect(r2.cdnConfigured).toBe(true);

    const put = r2.signUpload({
      objectKey: "media/abc/l1/u1.webp",
      mimeType: "image/webp",
      byteSize: 12345,
    });
    expect(put.uploadUrl).toContain(
      "https://acct123.r2.cloudflarestorage.com/dearly-media/media/abc/l1/u1.webp",
    );
    expect(put.uploadUrl).toContain("X-Amz-Algorithm=AWS4-HMAC-SHA256");
    expect(put.uploadUrl).toContain("content-length%3Bcontent-type%3Bhost");
    expect(put.headers["content-length"]).toBe("12345");
    expect(put.headers["x-content-type-options"]).toBe("nosniff");

    const readUrl = r2.signRead("media/abc/l1/u1.webp", 300);
    expect(readUrl).toMatch(
      /^https:\/\/cdn\.dearly\.example\/media\/abc\/l1\/u1\.webp\?exp=\d+&sig=/,
    );
  });

  it("escapes keepsake HTML safely", () => {
    const html = renderKeepsakeHtml({
      recipient_name: "Ada <script>alert(1)</script>",
      sender_name: "Sam",
      occasion: "gratitude",
      message_text: "Thank you!",
      signoff: "Warmly,",
      published_at: null,
    });
    expect(html).not.toContain("<script>");
    expect(html).toContain("&lt;script&gt;alert(1)&lt;/script&gt;");
  });
});
