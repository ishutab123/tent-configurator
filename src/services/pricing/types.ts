import type { DesignConfiguration } from '../../core/types';

/** What the pricing backend needs to know. Prices are NEVER computed in the UI. */
export interface PricingRequest {
  productId: string;
  variantId: string;
  options: Record<string, string>;
  customization: CustomizationSummary;
  quantity: number;
}

export interface CustomizationSummary {
  imageLayers: number;
  textLayers: number;
  /** Panels that carry at least one image/text layer. */
  printedPanels: number;
  /** Panels with a background colour different from the base colour. */
  recoloredPanels: number;
  pantoneColors: number;
  hasNotes: boolean;
}

export interface PriceLineItem {
  code: string;
  label: string;
  kind: 'base' | 'option' | 'customization' | 'discount';
  amount: number;
}

export interface PricingResponse {
  quoteId: string;
  currency: string;
  lineItems: PriceLineItem[];
  unitPrice: number;
  quantity: number;
  total: number;
  expiresAt: string;
}

export interface PricingService {
  quote(request: PricingRequest, signal?: AbortSignal): Promise<PricingResponse>;
}

export function summarizeCustomization(config: DesignConfiguration): CustomizationSummary {
  const printed = new Set(config.layers.map((l) => l.panelId));
  const colors = Object.values(config.background.panels);
  return {
    imageLayers: config.layers.filter((l) => l.type === 'image').length,
    textLayers: config.layers.filter((l) => l.type === 'text').length,
    printedPanels: printed.size,
    recoloredPanels: colors.filter((c) => c.hex !== config.background.base.hex).length,
    pantoneColors: [config.background.base, ...colors].filter((c) => c.pantone).length,
    hasNotes: config.notes.trim().length > 0,
  };
}
