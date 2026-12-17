import { describe, expect, it } from 'vitest';
import handler from '../../../api/quote';

const call = (body: unknown) => {
  const res = { code: 0, body: undefined as any, status(c: number) { this.code = c; return this; }, json(b: unknown) { this.body = b; } };
  handler({ method: 'POST', body }, res);
  return res;
};

describe('POST /api/quote', () => {
  it('re-prices a saved configuration server-side (the line-item `_configuration`)', () => {
    const configuration = {
      schemaVersion: 1,
      productId: 'canopy-tent',
      options: { size: '8x8', package: 'frame', sideWalls: '1-single', halfWalls: 'none' },
      notes: '',
      background: { base: { hex: '#ffffff' }, panels: {} },
      layers: [{ id: 't', type: 'text', panelId: 'wall-back' }],
    };
    const res = call({ configuration: JSON.stringify(configuration), quantity: 2 });
    expect(res.code).toBe(200);
    expect(res.body.unitPrice).toBe(849 + 79 + 3 * 1.4);
    expect(res.body.quantity).toBe(2);
  });

  it('rejects incomplete requests', () => {
    expect(call({ options: {} }).code).toBe(400);
    expect(call({ configuration: { options: {} } }).code).toBe(400);
    expect(call({ configuration: '{not json' }).code).toBe(400);
    expect(call('{not json').code).toBe(400);
  });
});
