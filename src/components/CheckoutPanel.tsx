import { useState } from 'react';
import { useConfigurator, useDesign } from '../core/context';
import { useServices } from '../core/services';
import { downloadBlob } from '../services/assets/storage';
import type { PricingState } from '../hooks/usePricing';
import { postToParent } from '../services/shopify/embedBridge';
import { buildCartLine, type CartLinePayload } from '../services/shopify/types';
import { Icon } from './Icons';

const money = (n: number, cur: string) => new Intl.NumberFormat('en-US', { style: 'currency', currency: cur }).format(n);
const VIEWS = [
  ['orbit', '3D perspective'],
  ['front', 'Front'],
  ['back', 'Back'],
  ['left', 'Left'],
] as const;

export default function CheckoutPanel({ pricing, quantity, setQuantity }: { pricing: PricingState; quantity: number; setQuantity: (n: number) => void }) {
  const { product, bridge, viewer } = useConfigurator();
  const config = useDesign((s) => s.config);
  const { cart, storage, embed } = useServices();
  const [busy, setBusy] = useState<'cart' | 'pdf' | null>(null);
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);
  const [payload, setPayload] = useState<CartLinePayload | null>(null);
  const { quote } = pricing;

  const makePdf = async () => {
    if (!quote) throw new Error('No quote');
    // jsPDF (+ html2canvas) is ~400 kB: load it only when a PDF is actually needed.
    const { buildProductionPdf } = await import('../services/pdf/productionPdf');
    bridge.flush();
    const views = viewer.current?.capture(VIEWS.map((v) => v[0])) ?? [];
    return buildProductionPdf({
      product,
      config,
      quote,
      textureCanvas: bridge.canvas,
      views,
      viewLabels: VIEWS.map((v) => v[1]),
    });
  };

  const downloadPdf = async () => {
    setBusy('pdf');
    try {
      downloadBlob(await makePdf(), `production-summary-${config.configId}.pdf`);
    } catch (e) {
      setStatus({ ok: false, text: (e as Error).message });
    } finally {
      setBusy(null);
    }
  };

  const addToCart = async () => {
    if (!quote) return;
    setBusy('cart');
    setStatus(null);
    try {
      // The PDF is a convenience for the order; the configuration itself travels in the line, so a
      // failed upload must not block the sale.
      const pdfUrl = await makePdf()
        .then((pdf) => storage.uploadArtifact(pdf, `production-summary-${config.configId}.pdf`))
        .then((a) => a.url)
        .catch(() => undefined);
      const line = buildCartLine(product, config, quote, { pdfUrl });
      const result = await cart.addToCart(line);
      setPayload(line);
      setStatus({ ok: result.ok, text: result.ok ? `Added to cart (${cart.name})` : (result.message ?? 'Could not add to cart') });
      postToParent(embed, 'add-to-cart:done', { ok: result.ok, configId: config.configId });
    } catch (e) {
      setStatus({ ok: false, text: (e as Error).message });
    } finally {
      setBusy(null);
    }
  };

  return (
    <section className="checkout">
      <div className="quote">
        <div className="lines">
          {quote?.lineItems.map((l) => (
            <div key={l.code} className={`line ${l.kind}`}>
              <span>{l.label}</span>
              <span>{money(l.amount, quote.currency)}</span>
            </div>
          ))}
          {!quote && <div className="line"><span>Calculating price...</span></div>}
        </div>
        <div className="total">
          <label className="qty">
            Qty
            <input type="number" min={1} max={99} value={quantity} onChange={(e) => setQuantity(Math.max(1, Math.min(99, +e.target.value || 1)))} />
          </label>
          <div className={`amount ${pricing.loading ? 'stale' : ''}`}>
            {quote ? money(quote.total, quote.currency) : '--'}
            {pricing.error && <small className="error">{pricing.error}</small>}
          </div>
        </div>
      </div>
      <div className="buttons">
        <button className="btn" disabled={!quote || !!busy} onClick={downloadPdf}>
          <Icon name="pdf" /> {busy === 'pdf' ? 'Building...' : 'Production PDF'}
        </button>
        <button className="btn primary" disabled={!quote || !!busy || pricing.loading} onClick={addToCart}>
          <Icon name="cart" /> {busy === 'cart' ? 'Adding...' : 'Add to cart'}
        </button>
      </div>
      {status && <p className={status.ok ? 'ok' : 'error'}>{status.text}</p>}
      {payload && (
        <details className="payload">
          <summary>Cart payload sent to Shopify</summary>
          <pre>{JSON.stringify({ ...payload, properties: { ...payload.properties, _configuration: '{...config json...}' } }, null, 2)}</pre>
        </details>
      )}
    </section>
  );
}
