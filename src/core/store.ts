import { create } from 'zustand';
import { newId, createConfiguration, panelsOf } from './configuration';
import type { ColorSpec, DesignConfiguration, ImageLayer, Layer, PanelDef, ProductDefinition, TextLayer } from './types';

export type ViewMode = '2d' | '3d';
export type Tool = 'uploads' | 'text' | 'background' | 'options' | null;

const HISTORY_LIMIT = 100;

interface State {
  product: ProductDefinition;
  config: DesignConfiguration;
  past: DesignConfiguration[];
  future: DesignConfiguration[];
  selectedLayerId: string | null;
  activePanelId: string;
  view: ViewMode;
  tool: Tool;

  setView(v: ViewMode): void;
  setTool(t: Tool): void;
  selectLayer(id: string | null): void;
  setActivePanel(id: string): void;

  /** Push the current configuration onto the undo stack (call once per gesture). */
  checkpoint(): void;
  setOption(groupId: string, value: string): void;
  setNotes(notes: string): void;
  addText(): void;
  addImage(img: { assetId: string; src: string; name: string; naturalWidth: number; naturalHeight: number }): void;
  updateLayer(id: string, patch: Partial<Layer>): void;
  removeLayer(id: string): void;
  bringToFront(id: string): void;
  setBackground(groupId: string, color: ColorSpec): void;
  load(config: DesignConfiguration): void;
  undo(): void;
  redo(): void;
}

const touch = (c: DesignConfiguration): DesignConfiguration => ({ ...c, updatedAt: new Date().toISOString() });

export function createDesignStore(product: ProductDefinition) {
  const panelById = (s: State, id: string): PanelDef | undefined => panelsOf(s.product, s.config).find((p) => p.id === id);

  return create<State>((set, get) => ({
    product,
    config: createConfiguration(product),
    past: [],
    future: [],
    selectedLayerId: null,
    activePanelId: product.defaultPanelId,
    view: '2d',
    tool: typeof window !== 'undefined' && window.innerWidth <= 720 ? null : 'uploads',

    setView: (view) => set({ view }),
    setTool: (tool) => set((s) => ({ tool: s.tool === tool ? null : tool })),
    selectLayer: (id) =>
      set((s) => {
        const layer = s.config.layers.find((l) => l.id === id);
        return { selectedLayerId: id, activePanelId: layer?.panelId ?? s.activePanelId };
      }),
    setActivePanel: (activePanelId) => set({ activePanelId, selectedLayerId: null }),

    checkpoint: () =>
      set((s) => ({ past: [...s.past, s.config].slice(-HISTORY_LIMIT), future: [] })),

    setOption: (groupId, value) =>
      set((s) => {
        if (s.config.options[groupId] === value) return s;
        const options = { ...s.config.options, [groupId]: value };
        const next = touch({ ...s.config, options });
        const panels = panelsOf(s.product, next);
        // A size change swaps the model; keep only layers whose panel still exists.
        const layers = next.layers.filter((l) => panels.some((p) => p.id === l.panelId));
        return { past: [...s.past, s.config].slice(-HISTORY_LIMIT), future: [], config: { ...next, layers } };
      }),

    setNotes: (notes) => set((s) => ({ config: touch({ ...s.config, notes }) })),

    addText: () => {
      const s = get();
      const panel = panelById(s, s.activePanelId);
      if (!panel || s.config.layers.length >= s.product.limits.maxLayers) return;
      const layer: TextLayer = {
        id: newId('txt'),
        type: 'text',
        panelId: panel.id,
        x: 0,
        y: 0,
        rotation: 0,
        text: 'Your text',
        fontFamily: s.product.fonts[0].family,
        fontSize: Math.round(Math.min(panel.height * 0.28, panel.width * 0.12)),
        color: '#18181b',
        bold: true,
        italic: false,
      };
      s.checkpoint();
      set((st) => ({ config: touch({ ...st.config, layers: [...st.config.layers, layer] }), selectedLayerId: layer.id }));
    },

    addImage: ({ assetId, src, name, naturalWidth, naturalHeight }) => {
      const s = get();
      const panel = panelById(s, s.activePanelId);
      if (!panel || s.config.layers.length >= s.product.limits.maxLayers) return;
      const fit = Math.min((panel.width * 0.6) / naturalWidth, (panel.height * 0.6) / naturalHeight);
      const layer: ImageLayer = {
        id: newId('img'),
        type: 'image',
        panelId: panel.id,
        x: 0,
        y: 0,
        rotation: 0,
        assetId,
        src,
        name,
        width: naturalWidth * fit,
        height: naturalHeight * fit,
      };
      s.checkpoint();
      set((st) => ({ config: touch({ ...st.config, layers: [...st.config.layers, layer] }), selectedLayerId: layer.id }));
    },

    updateLayer: (id, patch) =>
      set((s) => ({
        config: touch({
          ...s.config,
          layers: s.config.layers.map((l) => {
            if (l.id !== id) return l;
            const next = { ...l, ...patch } as Layer;
            const panel = panelById(s, next.panelId);
            if (panel) {
              // Keep the layer centre inside its panel's bounding box.
              next.x = Math.max(-panel.width / 2, Math.min(panel.width / 2, next.x));
              next.y = Math.max(-panel.height / 2, Math.min(panel.height / 2, next.y));
            }
            return next;
          }),
        }),
      })),

    removeLayer: (id) => {
      get().checkpoint();
      set((s) => ({
        config: touch({ ...s.config, layers: s.config.layers.filter((l) => l.id !== id) }),
        selectedLayerId: s.selectedLayerId === id ? null : s.selectedLayerId,
      }));
    },

    bringToFront: (id) => {
      get().checkpoint();
      set((s) => {
        const layer = s.config.layers.find((l) => l.id === id);
        if (!layer) return s;
        return { config: touch({ ...s.config, layers: [...s.config.layers.filter((l) => l.id !== id), layer] }) };
      });
    },

    setBackground: (groupId, color) => {
      const s = get();
      const group = s.product.panelGroups.find((g) => g.id === groupId);
      const panelsAll = panelsOf(s.product, s.config);
      s.checkpoint();
      set((st) => {
        // A panel id targets a single panel; a group id targets every panel in the group.
        const single = panelsAll.find((p) => p.id === groupId);
        const targets = single ? [single] : panelsAll.filter((p) => group?.matches(p));
        if (group?.id === 'all') {
          return { config: touch({ ...st.config, background: { base: color, panels: {} } }) };
        }
        const panels = { ...st.config.background.panels };
        targets.forEach((p) => (panels[p.id] = color));
        return { config: touch({ ...st.config, background: { ...st.config.background, panels } }) };
      });
    },

    load: (config) => set({ config, past: [], future: [], selectedLayerId: null }),

    undo: () =>
      set((s) => {
        const prev = s.past.at(-1);
        if (!prev) return s;
        return { config: prev, past: s.past.slice(0, -1), future: [s.config, ...s.future], selectedLayerId: null };
      }),
    redo: () =>
      set((s) => {
        const next = s.future[0];
        if (!next) return s;
        return { config: next, past: [...s.past, s.config], future: s.future.slice(1), selectedLayerId: null };
      }),
  }));
}
