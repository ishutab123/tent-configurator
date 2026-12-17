import { describe, expect, it } from 'vitest';
import { tentProduct } from '../products/tent/definition';
import { toTransportConfig } from '../services/shopify/types';
import { panelsOf, parseConfiguration } from './configuration';
import { createDesignStore } from './store';

const setup = () => createDesignStore(tentProduct);
const panelIds = (s: ReturnType<typeof setup>) => panelsOf(tentProduct, s.getState().config).map((p) => p.id);

describe('design store', () => {
  it('undoes and redoes a layer addition', () => {
    const s = setup();
    s.getState().addText();
    expect(s.getState().config.layers).toHaveLength(1);
    s.getState().undo();
    expect(s.getState().config.layers).toHaveLength(0);
    s.getState().redo();
    expect(s.getState().config.layers).toHaveLength(1);
  });

  it('ignores unknown options (e.g. from a host page message)', () => {
    const s = setup();
    const before = s.getState().config;
    s.getState().setOption('size', '99x99');
    s.getState().setOption('nope', 'x');
    expect(s.getState().config).toBe(before);
  });

  it('adds wall panels with the wall option and drops their layers when removed', () => {
    const s = setup();
    expect(panelIds(s)).not.toContain('wall-back');
    s.getState().setOption('sideWalls', '1-single');
    expect(panelIds(s)).toContain('wall-back');
    expect(panelIds(s)).not.toContain('wall-left');

    s.getState().setActivePanel('wall-back');
    s.getState().addText();
    expect(s.getState().config.layers[0].panelId).toBe('wall-back');

    s.getState().setOption('sideWalls', 'none');
    expect(s.getState().config.layers).toHaveLength(0);
    expect(s.getState().activePanelId).toBe(tentProduct.defaultPanelId);
    s.getState().undo();
    expect(s.getState().config.layers).toHaveLength(1);
  });
});

describe('parseConfiguration', () => {
  it('round-trips a saved configuration', () => {
    const s = setup();
    s.getState().addText();
    const saved = JSON.stringify(toTransportConfig(s.getState().config));
    expect(parseConfiguration(saved, tentProduct).layers).toHaveLength(1);
  });

  it('rejects layers on panels the options do not include', () => {
    const s = setup();
    s.getState().setOption('sideWalls', '3-single');
    s.getState().setActivePanel('wall-left');
    s.getState().addText();
    const config = { ...s.getState().config, options: { ...s.getState().config.options, sideWalls: 'none' } };
    expect(() => parseConfiguration(config, tentProduct)).toThrow(/bad layer/);
  });

  it('rejects other products and bad options', () => {
    const c = setup().getState().config;
    expect(() => parseConfiguration({ ...c, productId: 'mug' }, tentProduct)).toThrow();
    expect(() => parseConfiguration({ ...c, options: { ...c.options, size: '99x99' } }, tentProduct)).toThrow(/size/);
  });
});
