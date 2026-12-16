import type { DesignConfiguration, ProductDefinition } from '../../core/types';
import type { PricingResponse } from '../pricing/types';

export interface CartLinePayload {
  variantId: string;
  quantity: number;
  /** Shopify line-item properties. Keys starting with "_" are hidden from the customer at checkout. */
  properties: Record<string, string>;
  /** Pricing quote the line was built from, so the backend can verify it server-side. */
  quote: { quoteId: string; currency: string; unitPrice: number; total: number };
}

export interface CartResult {
  ok: boolean;
  message?: string;
  cartUrl?: string;
}

export interface CartService {
  readonly name: string;
  addToCart(line: CartLinePayload): Promise<CartResult>;
}

/** Replaces transient blob:/data: image sources with stable asset references. */
export function toTransportConfig(config: DesignConfiguration): DesignConfiguration {
  return {
    ...config,
    layers: config.layers.map((l) =>
      l.type === 'image' && /^(blob|data):/.test(l.src) ? { ...l, src: `asset://${l.assetId}` } : l,
    ),
  };
}

export function buildCartLine(
  product: ProductDefinition,
  config: DesignConfiguration,
  quote: PricingResponse,
  artifacts: { pdfUrl?: string; previewUrl?: string },
): CartLinePayload {
  const optionProps = Object.fromEntries(
    product.options.map((g) => [g.label, g.choices.find((c) => c.id === config.options[g.id])?.label ?? config.options[g.id]]),
  );
  return {
    variantId: product.shopify.variantFor(config.options),
    quantity: quote.quantity,
    properties: {
      ...optionProps,
      ...(config.notes.trim() ? { 'Design Notes': config.notes.trim() } : {}),
      _configuration_id: config.configId,
      _configuration: JSON.stringify(toTransportConfig(config)),
      _quote_id: quote.quoteId,
      ...(artifacts.pdfUrl ? { _configuration_pdf: artifacts.pdfUrl } : {}),
      ...(artifacts.previewUrl ? { _preview_image: artifacts.previewUrl } : {}),
    },
    quote: { quoteId: quote.quoteId, currency: quote.currency, unitPrice: quote.unitPrice, total: quote.total },
  };
}
