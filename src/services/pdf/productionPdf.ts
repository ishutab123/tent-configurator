import { jsPDF } from 'jspdf';
import { panelsOf } from '../../core/configuration';
import type { DesignConfiguration, ProductDefinition } from '../../core/types';
import type { PricingResponse } from '../pricing/types';

export interface PdfInput {
  product: ProductDefinition;
  config: DesignConfiguration;
  quote: PricingResponse;
  /** The composed 2D UV texture (what is physically printed). */
  textureCanvas: HTMLCanvasElement;
  /** JPEG data URLs of 3D views, in `viewLabels` order. */
  views: string[];
  viewLabels: string[];
}

const M = 14;
const fmt = (n: number, cur: string) => new Intl.NumberFormat('en-US', { style: 'currency', currency: cur }).format(n);

/**
 * Production summary. Layout is deterministic and keyed by configId, so the same file can be
 * uploaded to storage and referenced from the Shopify order (line-item property `_configuration_pdf`).
 */
export function buildProductionPdf({ product, config, quote, textureCanvas, views, viewLabels }: PdfInput): Blob {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const W = doc.internal.pageSize.getWidth();
  const H = doc.internal.pageSize.getHeight();
  let y = M;

  const heading = (text: string) => {
    if (y > H - 30) newPage();
    doc.setFont('helvetica', 'bold').setFontSize(11).setTextColor(17, 24, 39).text(text.toUpperCase(), M, y);
    doc.setDrawColor(209, 213, 219).line(M, y + 1.5, W - M, y + 1.5);
    y += 7;
  };
  const row = (a: string, b: string, bold = false) => {
    if (y > H - 15) newPage();
    doc.setFont('helvetica', bold ? 'bold' : 'normal').setFontSize(9.5).setTextColor(55, 65, 81);
    doc.text(a, M, y);
    doc.text(b, W - M, y, { align: 'right' });
    y += 5.5;
  };
  const newPage = () => {
    doc.addPage();
    y = M;
  };

  doc.setFillColor(17, 24, 39).rect(0, 0, W, 24, 'F');
  doc.setTextColor(255).setFont('helvetica', 'bold').setFontSize(16).text('Production Summary', M, 15);
  doc.setFont('helvetica', 'normal').setFontSize(9).text(product.title, W - M, 11, { align: 'right' });
  doc.text(`Config ${config.configId}`, W - M, 17, { align: 'right' });
  y = 33;

  heading('Order reference');
  row('Configuration ID', config.configId);
  row('Pricing quote', quote.quoteId);
  row('Created', new Date(config.createdAt).toLocaleString());
  row('Shopify variant', product.shopify.variantFor(config.options));
  row('Quantity', String(quote.quantity));
  y += 3;

  heading('Selections');
  for (const g of product.options) row(g.label, g.choices.find((c) => c.id === config.options[g.id])?.label ?? '-');
  row('Base colour', `${config.background.base.name ?? config.background.base.hex} (${config.background.base.hex}${config.background.base.pantone ? ', ' + config.background.base.pantone : ''})`);
  if (config.notes.trim()) {
    doc.setFont('helvetica', 'normal').setFontSize(9.5);
    const lines = doc.splitTextToSize(`Design notes: ${config.notes.trim()}`, W - 2 * M) as string[];
    lines.forEach((l) => {
      doc.text(l, M, y);
      y += 5;
    });
  }
  y += 3;

  const panels = panelsOf(product, config);
  heading('Panels & customization');
  for (const p of panels) {
    const bg = config.background.panels[p.id] ?? config.background.base;
    const layers = config.layers.filter((l) => l.panelId === p.id);
    row(p.label, `${bg.hex}${bg.pantone ? ' / ' + bg.pantone : ''}  -  ${layers.length} layer${layers.length === 1 ? '' : 's'}`, true);
    for (const l of layers) {
      const detail =
        l.type === 'text'
          ? `Text "${l.text.replace(/\n/g, ' ')}"  ${l.fontFamily} ${Math.round(l.fontSize)}u ${l.color}${l.bold ? ' bold' : ''}${l.italic ? ' italic' : ''}`
          : `Image ${l.name}  ${Math.round(l.width)}x${Math.round(l.height)}u`;
      row(`   ${detail}`, `x ${Math.round(l.x)}, y ${Math.round(l.y)}, rot ${Math.round(l.rotation)}`);
    }
  }
  y += 3;

  heading('Price');
  for (const li of quote.lineItems) row(li.label, fmt(li.amount, quote.currency));
  row('Unit price', fmt(quote.unitPrice, quote.currency));
  row(`Total (x${quote.quantity})`, fmt(quote.total, quote.currency), true);

  // Previews on their own page.
  newPage();
  heading('Print artwork (2D layout - flat UV)');
  const art = Math.min(W - 2 * M, 120);
  doc.addImage(textureCanvas.toDataURL('image/jpeg', 0.92), 'JPEG', M, y, art, art);
  y += art + 8;

  heading('3D preview');
  const cols = 2;
  const cw = (W - 2 * M - 6) / cols;
  const ch = cw * 0.75;
  views.forEach((v, i) => {
    const cx = M + (i % cols) * (cw + 6);
    const cy = y + Math.floor(i / cols) * (ch + 9);
    doc.addImage(v, 'JPEG', cx, cy, cw, ch);
    doc.setFont('helvetica', 'normal').setFontSize(8).setTextColor(107, 114, 128).text(viewLabels[i] ?? '', cx, cy + ch + 4);
  });

  const pageCount = doc.getNumberOfPages();
  for (let i = 1; i <= pageCount; i++) {
    doc.setPage(i);
    doc.setFont('helvetica', 'normal').setFontSize(8).setTextColor(156, 163, 175);
    doc.text(`${config.configId}  -  page ${i}/${pageCount}`, W / 2, H - 6, { align: 'center' });
  }
  return doc.output('blob');
}
