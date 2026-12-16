export interface StoredAsset {
  id: string;
  url: string;
}

/** Where customer artwork and PDFs are stored. Replace with S3 or Shopify Files. */
export interface AssetStorage {
  uploadImage(file: File): Promise<StoredAsset>;
  uploadArtifact(blob: Blob, filename: string): Promise<StoredAsset>;
}

/** Browser-only stand-in: object URLs live for the page session. */
export class LocalAssetStorage implements AssetStorage {
  async uploadImage(file: File) {
    return { id: `asset_${Math.random().toString(36).slice(2, 10)}`, url: URL.createObjectURL(file) };
  }
  async uploadArtifact(blob: Blob, filename: string) {
    return { id: filename, url: URL.createObjectURL(blob) };
  }
}
