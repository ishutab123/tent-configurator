import { put } from '@vercel/blob';

// Vercel serverless function: POST /api/upload?filename=name.pdf, raw file body sent as
// application/octet-stream with the real MIME type in `X-File-Type`.
// Needs a Vercel Blob store (public access) connected to the project. @vercel/blob authenticates with
// BLOB_READ_WRITE_TOKEN, or with BLOB_STORE_ID + the deployment's automatic OIDC token.
const ALLOWED = ['application/pdf', 'image/png', 'image/jpeg', 'image/svg+xml'];
const MAX_BYTES = 4_500_000; // Vercel's request body limit

async function readStream(req: AsyncIterable<Buffer>): Promise<Buffer> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(chunk);
  return Buffer.concat(chunks);
}

export default async function handler(req: any, res: any) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Use POST' });
  if (!process.env.BLOB_READ_WRITE_TOKEN && !process.env.BLOB_STORE_ID) return res.status(501).json({ error: 'Storage not configured' });
  const type = String(req.headers['x-file-type'] ?? '');
  if (!ALLOWED.includes(type)) return res.status(415).json({ error: `Unsupported type "${type}"` });

  // Vercel's helpers expose octet-stream bodies as a Buffer; fall back to the raw stream elsewhere.
  const body: Buffer = Buffer.isBuffer(req.body) ? req.body : await readStream(req);
  if (!body.length) return res.status(400).json({ error: 'Empty body' });
  if (body.length > MAX_BYTES) return res.status(413).json({ error: 'File too large' });

  const name = String(req.query?.filename ?? 'upload').replace(/[^\w.-]/g, '_').slice(0, 100);
  try {
    const blob = await put(`configurator/${name}`, body, { access: 'public', contentType: type, addRandomSuffix: true });
    res.status(200).json({ url: blob.url });
  } catch (e) {
    // e.g. a private store (needs public access) or bad credentials: report it instead of crashing.
    res.status(502).json({ error: `Storage error: ${(e as Error).message}` });
  }
}
