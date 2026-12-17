import type { ProductDefinition } from '../../core/types';
import panels from './panels.generated.json';
import type { PanelDef } from '../../core/types';

const p = panels as unknown as Record<string, PanelDef[]>;
const base = import.meta.env.BASE_URL;

export const tentProduct: ProductDefinition = {
  id: 'canopy-tent',
  title: 'Custom Logo Canopy Tent',
  modelOption: 'size',
  models: {
    '5x5': { url: `${base}models/tent-5.glb`, panels: p['tent-5'] },
    '6.5x6.5': { url: `${base}models/tent-6-5.glb`, panels: p['tent-6-5'] },
    '8x8': { url: `${base}models/tent-8.glb`, panels: p['tent-8'] },
  },
  binding: {
    printableMaterial: 'fabric_Mat',
    innerMaterial: 'Inner_fabric',
    frameMaterials: ['Metal_mat'],
    planePanels: {
      wall: { heightRatio: 1, offset: 0.005 },
      'half-wall': { heightRatio: 0.5, offset: 0.02 },
    },
  },
  options: [
    {
      id: 'size',
      label: 'Size',
      default: '5x5',
      choices: [
        { id: '5x5', label: "5' x 5' Canopy" },
        { id: '6.5x6.5', label: "6.5' x 6.5' Canopy" },
        { id: '8x8', label: "8' x 8' Canopy" },
      ],
    },
    {
      id: 'package',
      label: 'Package',
      default: 'frame',
      choices: [
        { id: 'frame', label: 'Canopy with Frame' },
        { id: 'canopy-only', label: 'Canopy Only (No Frame)' },
        { id: 'light-frame', label: 'Canopy with Light Up Frame' },
      ],
    },
    {
      id: 'sideWalls',
      label: 'Side Walls',
      default: 'none',
      choices: [
        { id: 'none', label: 'None' },
        { id: '1-single', label: '(1) Side Wall: Single Sided Print' },
        { id: '3-single', label: '(3) Side Walls: Single Sided Print' },
        { id: '1-double', label: '(1) Side Wall: Double Sided Print' },
        { id: '3-double', label: '(3) Side Walls: Double Sided Print' },
      ],
    },
    {
      id: 'halfWalls',
      label: 'Half Walls (Set of 2)',
      default: 'none',
      choices: [
        { id: 'none', label: 'None' },
        { id: 'single', label: 'Half Walls (Set of 2): Single Sided Print' },
        { id: 'double', label: 'Half Walls (Set of 2): Double Sided Print' },
      ],
    },
  ],
  designSpace: 1000,
  textureSize: 2048,
  defaultPanelId: 'front-peak',
  panelGroups: [
    { id: 'all', label: 'All Parts (Entire Canopy)', matches: () => true },
    { id: 'valances', label: 'Valance (All 4 Sides)', matches: (x) => x.kind === 'valance' },
    { id: 'peaks', label: 'Peaks (All 4 Sides)', matches: (x) => x.kind === 'peak' },
    { id: 'walls', label: 'Side & Half Walls', matches: (x) => x.kind === 'wall' || x.kind === 'half-wall' },
  ],
  // One side wall hangs at the back; three cover back, left and right. Half walls come as a left/right set.
  isPanelActive: (panel, o) => {
    if (panel.kind === 'wall') return o.sideWalls.startsWith('3') || (o.sideWalls.startsWith('1') && panel.side === 'back');
    if (panel.kind === 'half-wall') return o.halfWalls !== 'none';
    return true;
  },
  swatches: [
    { id: 'gold', name: 'MVP Gold', hex: '#f1b241' },
    { id: 'white', name: 'White', hex: '#ffffff' },
    { id: 'royal-blue', name: 'Royal Blue', hex: '#1d4ed8' },
    { id: 'forest-green', name: 'Forest Green', hex: '#166534' },
    { id: 'red', name: 'Red Shift', hex: '#dc2626' },
    { id: 'black', name: 'Pitch Black', hex: '#111111' },
    { id: 'orange', name: 'Vibrant Orange', hex: '#f97316' },
    { id: 'yellow', name: 'Bright Yellow', hex: '#facc15' },
    { id: 'pink', name: 'Hot Pink', hex: '#ec4899' },
  ],
  fonts: [
    { family: 'Outfit', label: 'Outfit (Geometric)' },
    { family: 'Inter', label: 'Inter (Sans-serif)' },
    { family: 'Montserrat', label: 'Montserrat (Modern Sans)' },
    { family: 'Playfair Display', label: 'Playfair Display (Elegant Serif)' },
    { family: 'Oswald', label: 'Oswald (Condensed)' },
    { family: 'Lobster', label: 'Lobster (Playful Script)' },
    { family: 'Pacifico', label: 'Pacifico (Fun Brush)' },
    { family: 'Anton', label: 'Anton (Bold Poster)' },
    { family: 'Bebas Neue', label: 'Bebas Neue (Clean Caps)' },
    { family: 'Great Vibes', label: 'Great Vibes (Calligraphy)' },
    { family: 'Cinzel', label: 'Cinzel (Classical Roman)' },
    { family: 'Arial', label: 'Arial (Standard)' },
    { family: 'Courier New', label: 'Courier (Monospace)' },
    { family: 'Georgia', label: 'Georgia (Serif)' },
  ],
  limits: {
    maxUploadBytes: 10 * 1024 * 1024,
    maxLayers: 40,
    allowedMime: ['image/jpeg', 'image/png', 'image/svg+xml'],
  },
  shopify: {
    // Mock variant ids: one Shopify variant per size/package combination.
    variantFor: (o) => `gid://shopify/ProductVariant/${o.size}-${o.package}`,
  },
};
