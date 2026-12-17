import type { DesignConfiguration, ProductDefinition } from './types';

export const newId = (prefix: string) => `${prefix}_${Math.random().toString(36).slice(2, 10)}`;

export function createConfiguration(product: ProductDefinition, options?: Record<string, string>): DesignConfiguration {
  const now = new Date().toISOString();
  return {
    schemaVersion: 1,
    productId: product.id,
    configId: newId('cfg'),
    createdAt: now,
    updatedAt: now,
    options: { ...Object.fromEntries(product.options.map((o) => [o.id, o.default])), ...options },
    notes: '',
    background: { base: { hex: product.swatches[0].hex, name: product.swatches[0].name }, panels: {} },
    layers: [],
  };
}

/** Printable panels for the current options: the selected model's panels minus inactive ones. */
export const panelsOf = (product: ProductDefinition, config: DesignConfiguration) =>
  product.models[config.options[product.modelOption]].panels.filter((p) => product.isPanelActive?.(p, config.options) ?? true);

/** True when `value` is one of the choices of option group `groupId`. */
export const isValidOption = (product: ProductDefinition, groupId: string, value: unknown) =>
  product.options.some((g) => g.id === groupId && g.choices.some((c) => c.id === value));

const HEX = /^#[0-9a-f]{6}$/i;
const num = (v: unknown) => typeof v === 'number' && Number.isFinite(v);
const str = (v: unknown) => typeof v === 'string';
const isColor = (c: unknown) => !!c && typeof c === 'object' && HEX.test((c as { hex?: string }).hex ?? '');

/**
 * Parse + validate an externally supplied configuration (a Save & Exit file, a host page message,
 * or Shopify line-item properties). Throws with a readable reason; never returns a half-valid config.
 */
export function parseConfiguration(input: string | unknown, product: ProductDefinition): DesignConfiguration {
  const c = (typeof input === 'string' ? JSON.parse(input) : input) as DesignConfiguration;
  const fail = (why: string): never => {
    throw new Error(`Invalid configuration: ${why}`);
  };
  if (!c || typeof c !== 'object') fail('not an object');
  if (c.schemaVersion !== 1) fail(`unsupported schemaVersion ${String(c.schemaVersion)}`);
  if (c.productId !== product.id) fail(`made for product "${c.productId}"`);
  if (!str(c.configId)) fail('missing configId');
  for (const g of product.options) if (!isValidOption(product, g.id, c.options?.[g.id])) fail(`bad option ${g.id}`);
  if (!isColor(c.background?.base) || !Object.values(c.background.panels ?? {}).every(isColor)) fail('bad background colour');
  if (!Array.isArray(c.layers)) fail('layers must be an array');

  const panelIds = new Set(panelsOf(product, c).map((p) => p.id));
  for (const l of c.layers) {
    if (l?.type !== 'text' && l?.type !== 'image') fail(`unknown layer type on ${String((l as { id?: unknown } | null)?.id)}`);
    if (!str(l.id) || !panelIds.has(l.panelId) || ![l.x, l.y, l.rotation].every(num)) fail(`bad layer ${String(l?.id)}`);
    if (l.type === 'text' && !(str(l.text) && str(l.fontFamily) && num(l.fontSize) && HEX.test(l.color))) fail(`bad text layer ${l.id}`);
    if (l.type === 'image' && !(str(l.src) && str(l.assetId) && num(l.width) && num(l.height))) fail(`bad image layer ${l.id}`);
  }
  return { ...c, notes: str(c.notes) ? c.notes : '', background: { base: c.background.base, panels: c.background.panels ?? {} } };
}
