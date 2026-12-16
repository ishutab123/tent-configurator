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

export const panelsOf = (product: ProductDefinition, config: DesignConfiguration) =>
  product.models[config.options[product.modelOption]].panels;

/** Parse + validate an externally supplied configuration (e.g. restored from Shopify line-item properties). */
export function parseConfiguration(json: string, product: ProductDefinition): DesignConfiguration {
  const c = JSON.parse(json) as DesignConfiguration;
  if (c.schemaVersion !== 1 || c.productId !== product.id) throw new Error('Unsupported configuration');
  return c;
}
