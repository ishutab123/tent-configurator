import { createContext, useContext, useMemo, useSyncExternalStore } from 'react';
import { panelsOf } from './configuration';
import type { StoreApi, UseBoundStore } from 'zustand';
import { useStore } from 'zustand';
import type { createDesignStore } from './store';
import type { TextureBridge } from './textureBridge';
import type { ProductDefinition } from './types';

export type DesignStore = ReturnType<typeof createDesignStore>;
type StoreState = DesignStore extends UseBoundStore<StoreApi<infer S>> ? S : never;

export interface ViewerHandle {
  setPreset(name: ViewPreset): void;
  /** Renders the given presets offscreen-style and returns JPEG data URLs (used for the PDF). */
  capture(presets: ViewPreset[]): string[];
}
export type ViewPreset = 'orbit' | 'front' | 'back' | 'left' | 'right' | 'top';

export interface Configurator {
  product: ProductDefinition;
  store: DesignStore;
  bridge: TextureBridge;
  viewer: { current: ViewerHandle | null };
}

export const ConfiguratorContext = createContext<Configurator | null>(null);

export function useConfigurator(): Configurator {
  const c = useContext(ConfiguratorContext);
  if (!c) throw new Error('ConfiguratorContext missing');
  return c;
}

export function useDesign<T>(selector: (s: StoreState) => T): T {
  return useStore(useConfigurator().store, selector);
}

/** Active panels for the current options (memoized, since panelsOf builds a new array). */
export function usePanels() {
  const { product } = useConfigurator();
  const config = useDesign((s) => s.config);
  return useMemo(() => panelsOf(product, config), [product, config]);
}

/** Re-renders whenever the shared texture canvas has been redrawn. */
export function useTextureVersion(): number {
  const { bridge } = useConfigurator();
  return useSyncExternalStore(bridge.subscribe, bridge.getVersion);
}
