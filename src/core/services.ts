import { createContext, useContext } from 'react';
import type { AssetStorage } from '../services/assets/storage';
import type { PricingService } from '../services/pricing/types';
import type { EmbedParams } from '../services/shopify/embedBridge';
import type { CartService } from '../services/shopify/types';

/** Everything that talks to the outside world, injected so it can be swapped or mocked. */
export interface Services {
  pricing: PricingService;
  cart: CartService;
  storage: AssetStorage;
  embed: EmbedParams;
}

export const ServicesContext = createContext<Services | null>(null);

export function useServices(): Services {
  const s = useContext(ServicesContext);
  if (!s) throw new Error('ServicesContext missing');
  return s;
}
