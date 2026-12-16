import type { CartLinePayload, CartResult, CartService } from './types';

/**
 * Iframe <-> host-page protocol. Messages are namespaced and always posted to an explicit
 * origin (never "*"); inbound messages are accepted only from that same origin.
 *
 *   iframe -> host : ready | change | save-exit | add-to-cart
 *   host   -> iframe: set-options | add-to-cart:result
 */
const NS = 'tent-configurator';

export interface EmbedParams {
  embedded: boolean;
  parentOrigin: string | null;
  size: string | null;
  variantId: string | null;
}

export function readEmbedParams(): EmbedParams {
  const q = new URLSearchParams(window.location.search);
  const parentOrigin = q.get('parent_origin');
  return {
    embedded: window.parent !== window && !!parentOrigin,
    parentOrigin,
    size: q.get('size'),
    variantId: q.get('variant_id'),
  };
}

export function postToParent(params: EmbedParams, type: string, data?: unknown) {
  if (!params.embedded || !params.parentOrigin) return;
  window.parent.postMessage({ ns: NS, type, data }, params.parentOrigin);
}

export function onParentMessage(params: EmbedParams, handler: (type: string, data: unknown) => void) {
  if (!params.embedded) return () => {};
  const listener = (e: MessageEvent) => {
    if (e.origin !== params.parentOrigin || e.data?.ns !== NS) return;
    handler(e.data.type, e.data.data);
  };
  window.addEventListener('message', listener);
  return () => window.removeEventListener('message', listener);
}

/**
 * Inside an iframe the storefront cart lives on a different origin, so the iframe cannot call
 * /cart/add.js itself. It hands the line to the host theme, which performs the real cart call.
 */
export class ParentWindowCartService implements CartService {
  readonly name = 'parent-window';
  private params: EmbedParams;
  constructor(params: EmbedParams) {
    this.params = params;
  }

  addToCart(line: CartLinePayload): Promise<CartResult> {
    return new Promise((resolve) => {
      const off = onParentMessage(this.params, (type, data) => {
        if (type !== 'add-to-cart:result') return;
        off();
        clearTimeout(timer);
        resolve(data as CartResult);
      });
      const timer = setTimeout(() => {
        off();
        resolve({ ok: false, message: 'Host page did not respond' });
      }, 15000);
      postToParent(this.params, 'add-to-cart', line);
    });
  }
}
