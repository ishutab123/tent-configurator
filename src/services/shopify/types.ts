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

const isPublicUrl = (u?: string) => !!u && /^https?:\/\//.test(u);

/**
 * Replaces browser-only blob:/data: image sources with a stable reference: the uploaded file's
 * public URL when remote storage is configured, otherwise an `asset://<id>` placeholder.
 */
export function toTransportConfig(config: DesignConfiguration): DesignConfiguration {
  return {
    ...config,
    layers: config.layers.map((l) =>
      l.type === 'image' && /^(blob|data):/.test(l.src) ? { ...l, src: isPublicUrl(l.assetId) ? l.assetId : `asset://${l.assetId}` } : l,
    ),
  };
}

export function buildCartLine(
  product: ProductDefinition,
  config: DesignConfiguration,
  quote: PricingResponse,
  artifacts: { pdfUrl?: string },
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
      // The quoted price travels with the line. Shopify ignores client prices, so the backend re-prices
      // `_configuration` (POST /api/quote { configuration }) and applies the result via a Cart Transform.
      _quote_id: quote.quoteId,
      _quote_unit_price: quote.unitPrice.toFixed(2),
      _quote_total: quote.total.toFixed(2),
      _quote_currency: quote.currency,
      _quote_expires_at: quote.expiresAt,
      // Only a URL that works outside this browser is useful on an order (not a local blob: URL).
      ...(isPublicUrl(artifacts.pdfUrl) ? { _configuration_pdf: artifacts.pdfUrl! } : {}),
    },
    quote: { quoteId: quote.quoteId, currency: quote.currency, unitPrice: quote.unitPrice, total: quote.total },
  };
}
