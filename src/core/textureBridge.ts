import { CanvasTexture, SRGBColorSpace } from 'three';
import { composeTexture, fontsReady, setImageLoadListener } from './composer';
import { panelsOf } from './configuration';
import type { createDesignStore } from './store';
import type { ProductDefinition } from './types';

type DesignStore = ReturnType<typeof createDesignStore>;

/**
 * Owns the one shared texture canvas. The store drives it; both the Konva editor (as an image)
 * and the three.js material (as a CanvasTexture) read the same pixels, so 2D and 3D cannot drift.
 */
export function createTextureBridge(store: DesignStore, product: ProductDefinition) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = product.textureSize;
  const texture = new CanvasTexture(canvas);
  texture.flipY = false; // glTF UV origin is top-left, same as canvas
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 8;

  let version = 0;
  let raf = 0;
  const listeners = new Set<() => void>();

  const render = () => {
    raf = 0;
    const { config } = store.getState();
    composeTexture(canvas, config, product, panelsOf(product, config));
    texture.needsUpdate = true;
    version++;
    listeners.forEach((l) => l());
  };
  const schedule = () => {
    if (!raf) raf = requestAnimationFrame(render);
  };

  let lastConfig = store.getState().config;
  store.subscribe((s) => {
    if (s.config !== lastConfig) {
      lastConfig = s.config;
      schedule();
    }
  });
  setImageLoadListener(schedule);
  document.fonts.addEventListener('loadingdone', schedule);
  void fontsReady(product.fonts.map((f) => f.family)).then(schedule);
  schedule();

  return {
    canvas,
    texture,
    getVersion: () => version,
    subscribe(cb: () => void) {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    /** Force a synchronous render (used before exporting to PDF). */
    flush() {
      if (raf) cancelAnimationFrame(raf);
      render();
    },
  };
}

export type TextureBridge = ReturnType<typeof createTextureBridge>;
