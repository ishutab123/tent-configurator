import { computeQuote } from '../src/services/pricing/mockEngine.js';
import { summarizeCustomization } from '../src/services/pricing/types.js';

// Vercel serverless function: POST /api/quote
//   { options, customization, quantity, ... }  -> quote for the configurator UI
//   { configuration, quantity }                -> re-price a saved configuration server-side, e.g. the
//      `_configuration` line-item property, so an order/Cart Transform never trusts a client-sent price.
export default function handler(req: any, res: any) {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Use POST' });
    return;
  }
  let body;
  try {
    body = typeof req.body === 'string' ? JSON.parse(req.body) : req.body;
    if (body?.configuration) {
      const c = typeof body.configuration === 'string' ? JSON.parse(body.configuration) : body.configuration;
      body = { productId: c.productId, variantId: '', options: c.options, customization: summarizeCustomization(c), quantity: body.quantity ?? 1 };
    }
  } catch {
    // Untrusted input: malformed JSON or a configuration missing fields is a 400, never a crash.
    res.status(400).json({ error: 'Invalid request or configuration' });
    return;
  }
  if (!body?.options || !body.customization || !(Number.isInteger(body.quantity) && body.quantity > 0)) {
    res.status(400).json({ error: 'Missing options, customization or quantity' });
    return;
  }
  res.status(200).json(computeQuote(body));
}
