import type { DesignConfiguration, Layer, PanelDef, ProductDefinition, TextLayer } from './types';

/** Loaded-image cache shared by the composer. `onLoad` triggers a recompose once pixels are available. */
const images = new Map<string, HTMLImageElement | 'loading' | 'error'>();
let onImageLoad: (() => void) | undefined;

export function setImageLoadListener(cb: () => void) {
  onImageLoad = cb;
}

function getImage(src: string): HTMLImageElement | null {
  const hit = images.get(src);
  if (hit instanceof HTMLImageElement) return hit;
  if (hit) return null;
  images.set(src, 'loading');
  const img = new Image();
  img.crossOrigin = 'anonymous'; // remote artwork (restored designs) must not taint the shared canvas
  img.onload = () => {
    images.set(src, img);
    onImageLoad?.();
  };
  img.onerror = () => images.set(src, 'error');
  img.src = src;
  return null;
}

let measureCtx: CanvasRenderingContext2D | null = null;

export function fontString(l: Pick<TextLayer, 'italic' | 'bold' | 'fontSize' | 'fontFamily'>) {
  return `${l.italic ? 'italic ' : ''}${l.bold ? '700 ' : '400 '}${l.fontSize}px "${l.fontFamily}"`;
}

export function measureText(l: TextLayer): { width: number; height: number; lines: string[] } {
  measureCtx ??= document.createElement('canvas').getContext('2d')!;
  measureCtx.font = fontString(l);
  const lines = (l.text || ' ').split('\n');
  const width = Math.max(...lines.map((line) => measureCtx!.measureText(line).width), l.fontSize * 0.5);
  return { width, height: lines.length * l.fontSize * 1.15, lines };
}

/** Size (in design units) of a layer's bounding box before rotation. */
export function layerSize(l: Layer): { width: number; height: number } {
  return l.type === 'image' ? { width: l.width, height: l.height } : measureText(l);
}

function drawLayer(ctx: CanvasRenderingContext2D, l: Layer) {
  ctx.save();
  ctx.translate(l.x, l.y);
  ctx.rotate((l.rotation * Math.PI) / 180);
  if (l.type === 'image') {
    const img = getImage(l.src);
    if (img) ctx.drawImage(img, -l.width / 2, -l.height / 2, l.width, l.height);
  } else {
    const { lines, height } = measureText(l);
    ctx.font = fontString(l);
    ctx.fillStyle = l.color;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const lh = l.fontSize * 1.15;
    lines.forEach((line, i) => ctx.fillText(line, 0, -height / 2 + lh * (i + 0.5)));
  }
  ctx.restore();
}

export function panelPath(ctx: CanvasRenderingContext2D, panel: PanelDef) {
  ctx.beginPath();
  panel.polygon.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  ctx.closePath();
}

/** Renders the whole UV texture from a configuration. The 2D editor, the 3D model and the PDF all use this canvas. */
export function composeTexture(
  canvas: HTMLCanvasElement,
  config: DesignConfiguration,
  product: ProductDefinition,
  panels: PanelDef[],
) {
  const ctx = canvas.getContext('2d')!;
  const s = canvas.width / product.designSpace;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  // Base fill also covers hem slivers and seams between islands so no bleed shows in 3D.
  ctx.fillStyle = config.background.base.hex;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.setTransform(s, 0, 0, s, 0, 0);

  for (const panel of panels) {
    ctx.save();
    panelPath(ctx, panel);
    ctx.clip();
    ctx.fillStyle = (config.background.panels[panel.id] ?? config.background.base).hex;
    ctx.fill();
    ctx.translate(panel.center[0], panel.center[1]);
    ctx.rotate((panel.rotation * Math.PI) / 180);
    for (const layer of config.layers) if (layer.panelId === panel.id) drawLayer(ctx, layer);
    ctx.restore();
  }
}

export function fontsReady(families: string[]): Promise<unknown> {
  return Promise.all(families.flatMap((f) => [document.fonts.load(`400 32px "${f}"`), document.fonts.load(`700 32px "${f}"`)]));
}
