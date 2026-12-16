/**
 * MOCK BACKEND. This file (catalog + engine) is the only place that knows prices.
 * It is written as a pure function so it can be lifted unchanged into a serverless
 * function / Shopify app proxy; the browser only ever sees the PricingService interface.
 */
import type { PriceLineItem, PricingRequest, PricingResponse } from './types';

const CATALOG = {
  currency: 'USD',
  base: { '5x5': 389, '6.5x6.5': 549, '8x8': 849 } as Record<string, number>,
  package: { frame: 0, 'canopy-only': -120, 'light-frame': 140 } as Record<string, number>,
  sideWalls: { none: 0, '1-single': 79, '3-single': 209, '1-double': 119, '3-double': 319 } as Record<string, number>,
  halfWalls: { none: 0, single: 99, double: 149 } as Record<string, number>,
  customization: {
    perImageLayer: 7.5,
    perTextLayer: 3,
    perRecoloredPanel: 4,
    perPantoneColor: 12,
    rushDesignReview: 15,
  },
  // Wider sizes cost more to print; multiplier applied to per-layer fees.
  sizeComplexity: { '5x5': 1, '6.5x6.5': 1.15, '8x8': 1.4 } as Record<string, number>,
  quantityDiscounts: [
    { min: 10, rate: 0.12 },
    { min: 5, rate: 0.08 },
    { min: 2, rate: 0.04 },
  ],
};

const round = (n: number) => Math.round(n * 100) / 100;

export function computeQuote(req: PricingRequest): PricingResponse {
  const o = req.options;
  const c = req.customization;
  const lines: PriceLineItem[] = [];
  const add = (code: string, label: string, kind: PriceLineItem['kind'], amount: number) => {
    if (amount !== 0) lines.push({ code, label, kind, amount: round(amount) });
  };

  add(`size:${o.size}`, `Canopy ${o.size.replace('x', ' x ')}`, 'base', CATALOG.base[o.size] ?? 0);
  add(`package:${o.package}`, 'Package', 'option', CATALOG.package[o.package] ?? 0);
  add(`sideWalls:${o.sideWalls}`, 'Side walls', 'option', CATALOG.sideWalls[o.sideWalls] ?? 0);
  add(`halfWalls:${o.halfWalls}`, 'Half walls', 'option', CATALOG.halfWalls[o.halfWalls] ?? 0);

  const k = CATALOG.sizeComplexity[o.size] ?? 1;
  const f = CATALOG.customization;
  add('custom:image', `Logo / image prints (${c.imageLayers})`, 'customization', c.imageLayers * f.perImageLayer * k);
  add('custom:text', `Text prints (${c.textLayers})`, 'customization', c.textLayers * f.perTextLayer * k);
  add('custom:color', `Custom panel colours (${c.recoloredPanels})`, 'customization', c.recoloredPanels * f.perRecoloredPanel);
  add('custom:pantone', `Pantone colour matching (${c.pantoneColors})`, 'customization', c.pantoneColors * f.perPantoneColor);
  add('custom:review', 'Design notes review', 'customization', c.hasNotes ? f.rushDesignReview : 0);

  const unitPrice = round(lines.reduce((sum, l) => sum + l.amount, 0));
  const tier = CATALOG.quantityDiscounts.find((d) => req.quantity >= d.min);
  const discount = tier ? round(unitPrice * req.quantity * tier.rate) : 0;
  const result: PriceLineItem[] = [...lines];
  if (discount) result.push({ code: 'discount:qty', label: `Quantity discount (${tier!.rate * 100}%)`, kind: 'discount', amount: -discount });

  return {
    quoteId: `q_${Date.now().toString(36)}`,
    currency: CATALOG.currency,
    lineItems: result,
    unitPrice,
    quantity: req.quantity,
    total: round(unitPrice * req.quantity - discount),
    expiresAt: new Date(Date.now() + 15 * 60_000).toISOString(),
  };
}
