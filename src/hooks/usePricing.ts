import { useEffect, useMemo, useState } from 'react';
import { useConfigurator, useDesign } from '../core/context';
import type { PricingRequest, PricingResponse, PricingService } from '../services/pricing/types';
import { summarizeCustomization } from '../services/pricing/types';

export interface PricingState {
  quote: PricingResponse | null;
  loading: boolean;
  error: string | null;
  request: PricingRequest;
}

/** Re-quotes (debounced, cancellable) whenever anything price-relevant in the configuration changes. */
export function usePricing(service: PricingService, quantity: number): PricingState {
  const { product } = useConfigurator();
  const config = useDesign((s) => s.config);

  // Position/colour-only edits don't change the request, so they never trigger a re-quote.
  const summary = useMemo(() => summarizeCustomization(config), [config]);
  const summaryKey = JSON.stringify(summary);
  const optionsKey = JSON.stringify(config.options);

  const request = useMemo<PricingRequest>(
    () => ({
      productId: product.id,
      variantId: product.shopify.variantFor(JSON.parse(optionsKey)),
      options: JSON.parse(optionsKey),
      customization: JSON.parse(summaryKey),
      quantity,
    }),
    [product, optionsKey, summaryKey, quantity],
  );

  const [state, setState] = useState<Omit<PricingState, 'request'>>({ quote: null, loading: true, error: null });

  useEffect(() => {
    const ctrl = new AbortController();
    setState((s) => ({ ...s, loading: true, error: null }));
    const t = setTimeout(() => {
      service
        .quote(request, ctrl.signal)
        .then((quote) => setState({ quote, loading: false, error: null }))
        .catch((e: unknown) => {
          if ((e as Error).name !== 'AbortError') setState((s) => ({ ...s, loading: false, error: 'Could not load price' }));
        });
    }, 250);
    return () => {
      clearTimeout(t);
      ctrl.abort();
    };
  }, [service, request]);

  return { ...state, request };
}
