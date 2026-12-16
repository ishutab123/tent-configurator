import { MockCartService, ShopifyAjaxCartService, StorefrontCartService } from './cartServices';
import { ParentWindowCartService, type EmbedParams } from './embedBridge';
import type { CartService } from './types';

/** Picks the cart integration from the runtime context; swapping is configuration, not code. */
export function createCartService(embed: EmbedParams): CartService {
  if (embed.embedded) return new ParentWindowCartService(embed);
  const domain = import.meta.env.VITE_SHOPIFY_DOMAIN as string | undefined;
  const token = import.meta.env.VITE_SHOPIFY_STOREFRONT_TOKEN as string | undefined;
  if (domain && token) return new StorefrontCartService(domain, token);
  if (import.meta.env.VITE_SHOPIFY_ON_STOREFRONT === 'true') return new ShopifyAjaxCartService();
  return new MockCartService();
}
