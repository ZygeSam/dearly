export type SignedUpload = {
  uploadUrl: string;
  method: "PUT";
  headers: Record<string, string>;
  expiresInSeconds: number;
};

/**
 * Storage provider port for private media uploads & signed CDN delivery
 * (implemented by Cloudflare R2 + Cloudflare CDN).
 */
export interface ObjectStorageProvider {
  readonly enabled: boolean;
  readonly cdnConfigured: boolean;
  signUpload(params: {
    objectKey: string;
    mimeType: string;
    byteSize: number;
    expiresSeconds?: number;
  }): SignedUpload;
  signRead(objectKey: string, expiresSeconds?: number): string;
  deleteObject(objectKey: string): Promise<void>;
}
