export interface StoredAsset {
  /** Stable reference. For remote storage this is the public URL the order/production team can open. */
  id: string;
  /** URL to display in this browser session (may be a local object URL). */
  url: string;
}

/** Where customer artwork and PDFs are stored. */
export interface AssetStorage {
  uploadImage(file: File): Promise<StoredAsset>;
  uploadArtifact(blob: Blob, filename: string): Promise<StoredAsset>;
}

/** Browser-only stand-in: object URLs live for the page session, nothing leaves the browser. */
export class LocalAssetStorage implements AssetStorage {
  async uploadImage(file: File) {
    return { id: `asset_${Math.random().toString(36).slice(2, 10)}`, url: URL.createObjectURL(file) };
  }
  async uploadArtifact(blob: Blob, filename: string) {
    return { id: filename, url: URL.createObjectURL(blob) };
  }
}

/**
 * Uploads to `POST {baseUrl}/upload?filename=...` (raw body), which answers `{ url }`.
 * `api/upload.ts` implements it on Vercel Blob; S3 presigned URLs or Shopify Files fit the same seam.
 */
export class HttpAssetStorage implements AssetStorage {
  private baseUrl: string;
  constructor(baseUrl: string) {
    this.baseUrl = baseUrl;
  }

  private async upload(body: Blob, filename: string): Promise<string> {
    const res = await fetch(`${this.baseUrl}/upload?filename=${encodeURIComponent(filename)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/octet-stream', 'X-File-Type': body.type },
      body,
    });
    if (!res.ok) throw new Error(`Upload failed (${res.status})`);
    return ((await res.json()) as { url: string }).url;
  }

  // Artwork is drawn from a local object URL (no cross-origin canvas tainting); the remote URL is the reference.
  // A storage outage must not stop the customer designing: fall back to a browser-only asset.
  async uploadImage(file: File) {
    const id = await this.upload(file, file.name).catch(() => `asset_${Math.random().toString(36).slice(2, 10)}`);
    return { id, url: URL.createObjectURL(file) };
  }
  async uploadArtifact(blob: Blob, filename: string) {
    const url = await this.upload(blob, filename);
    return { id: url, url };
  }
}

/** Set VITE_ASSET_API_URL (e.g. /api) to store remotely; otherwise assets stay in the browser. */
export function createAssetStorage(): AssetStorage {
  const url = import.meta.env.VITE_ASSET_API_URL as string | undefined;
  return url ? new HttpAssetStorage(url) : new LocalAssetStorage();
}

/** Triggers a browser download and releases the object URL afterwards. */
export function downloadBlob(blob: Blob, filename: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 30_000); // revoking at once can cancel the download in Firefox
}
