import { computeQuote } from './mockEngine';
import type { PricingRequest, PricingResponse, PricingService } from './types';

/** Simulates a network round-trip to the pricing API. */
export class MockPricingService implements PricingService {
  private latencyMs: number;
  constructor(latencyMs = 250) {
    this.latencyMs = latencyMs;
  }

  quote(request: PricingRequest, signal?: AbortSignal): Promise<PricingResponse> {
    return new Promise((resolve, reject) => {
      const t = setTimeout(() => resolve(computeQuote(request)), this.latencyMs);
      signal?.addEventListener('abort', () => {
        clearTimeout(t);
        reject(new DOMException('Aborted', 'AbortError'));
      });
    });
  }
}

/** Talks to a real backend: POST {baseUrl}/quote with a PricingRequest, expects a PricingResponse. */
export class HttpPricingService implements PricingService {
  private baseUrl: string;
  private headers: Record<string, string>;
  constructor(baseUrl: string, headers: Record<string, string> = {}) {
    this.baseUrl = baseUrl;
    this.headers = headers;
  }

  async quote(request: PricingRequest, signal?: AbortSignal): Promise<PricingResponse> {
    const res = await fetch(`${this.baseUrl}/quote`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...this.headers },
      body: JSON.stringify(request),
      signal,
    });
    if (!res.ok) throw new Error(`Pricing API ${res.status}`);
    return (await res.json()) as PricingResponse;
  }
}

/** Selected by env: set VITE_PRICING_API_URL to use a real API, otherwise the mock is used. */
export function createPricingService(): PricingService {
  const url = import.meta.env.VITE_PRICING_API_URL as string | undefined;
  return url ? new HttpPricingService(url) : new MockPricingService();
}
