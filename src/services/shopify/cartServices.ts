import type { CartLinePayload, CartResult, CartService } from './types';

export const MOCK_CART_KEY = 'mock-shopify-cart';

export function readMockCart(): CartLinePayload[] {
  try {
    return JSON.parse(localStorage.getItem(MOCK_CART_KEY) ?? '[]');
  } catch {
    return [];
  }
}

/** Stand-in for Shopify: persists the exact payload a real cart call would receive. */
export class MockCartService implements CartService {
  readonly name = 'mock';
  async addToCart(line: CartLinePayload): Promise<CartResult> {
    await new Promise((r) => setTimeout(r, 300));
    localStorage.setItem(MOCK_CART_KEY, JSON.stringify([...readMockCart(), line]));
    return { ok: true, message: 'Added to mock cart', cartUrl: '#cart' };
  }
}

/** Use when the configurator is rendered ON the storefront domain (theme section / app embed). */
export class ShopifyAjaxCartService implements CartService {
  readonly name = 'shopify-ajax';
  async addToCart(line: CartLinePayload): Promise<CartResult> {
    const id = Number(line.variantId.split('/').pop());
    const res = await fetch('/cart/add.js', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ items: [{ id, quantity: line.quantity, properties: line.properties }] }),
    });
    return { ok: res.ok, cartUrl: '/cart', message: res.ok ? undefined : `Shopify responded ${res.status}` };
  }
}

/** Headless usage with the Storefront API (cartCreate with line-item attributes). */
export class StorefrontCartService implements CartService {
  readonly name = 'storefront-api';
  private domain: string;
  private token: string;
  private apiVersion: string;
  constructor(domain: string, token: string, apiVersion = '2025-01') {
    this.domain = domain;
    this.token = token;
    this.apiVersion = apiVersion;
  }

  async addToCart(line: CartLinePayload): Promise<CartResult> {
    const query = `mutation($lines:[CartLineInput!]!){cartCreate(input:{lines:$lines}){cart{checkoutUrl}userErrors{message}}}`;
    const lines = [
      {
        merchandiseId: line.variantId,
        quantity: line.quantity,
        attributes: Object.entries(line.properties).map(([key, value]) => ({ key, value })),
      },
    ];
    const res = await fetch(`https://${this.domain}/api/${this.apiVersion}/graphql.json`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Shopify-Storefront-Access-Token': this.token },
      body: JSON.stringify({ query, variables: { lines } }),
    });
    const json = await res.json();
    const errors = json?.data?.cartCreate?.userErrors ?? [];
    if (!res.ok || errors.length) return { ok: false, message: errors[0]?.message ?? `HTTP ${res.status}` };
    return { ok: true, cartUrl: json.data.cartCreate.cart.checkoutUrl };
  }
}
