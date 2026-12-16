import { describe, expect, it } from 'vitest';
import { computeQuote } from './mockEngine';
import type { PricingRequest } from './types';

const request = (over: Partial<PricingRequest> = {}): PricingRequest => ({
  productId: 'canopy-tent',
  variantId: 'v1',
  options: { size: '5x5', package: 'frame', sideWalls: 'none', halfWalls: 'none' },
  customization: { imageLayers: 0, textLayers: 0, printedPanels: 0, recoloredPanels: 0, pantoneColors: 0, hasNotes: false },
  quantity: 1,
  ...over,
});

describe('computeQuote', () => {
  it('prices the base size only when nothing is customized', () => {
    const q = computeQuote(request());
    expect(q.total).toBe(389);
    expect(q.lineItems).toHaveLength(1);
  });

  it('adds option prices and a size-based print fee', () => {
    const q = computeQuote(
      request({
        options: { size: '8x8', package: 'canopy-only', sideWalls: '1-single', halfWalls: 'none' },
        customization: { imageLayers: 1, textLayers: 0, printedPanels: 1, recoloredPanels: 0, pantoneColors: 0, hasNotes: false },
      }),
    );
    expect(q.unitPrice).toBe(849 - 120 + 79 + 10.5);
  });

  it('applies quantity discounts to the whole order', () => {
    const q = computeQuote(request({ quantity: 5 }));
    expect(q.total).toBe(389 * 5 * 0.92);
    expect(q.lineItems.at(-1)?.kind).toBe('discount');
  });
});
