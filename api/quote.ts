import { computeQuote } from '../src/services/pricing/mockEngine.js';

// Vercel serverless function: POST /api/quote
export default function handler(req: any, res: any) {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Use POST' });
    return;
  }
  const body = typeof req.body === 'string' ? JSON.parse(req.body) : req.body;
  if (!body?.options) {
    res.status(400).json({ error: 'Missing options' });
    return;
  }
  res.status(200).json(computeQuote(body));
}
