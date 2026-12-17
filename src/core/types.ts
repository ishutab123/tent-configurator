/** Generic, product-agnostic types. Everything product specific lives in `src/products/*`. */

export type Vec2 = [number, number];

/** A printable region of the product, expressed in 2D design space (see ProductDefinition.designSpace). */
export interface PanelDef {
  id: string;
  side: string;
  kind: string;
  label: string;
  /** Outline in design space (== UV space * designSpace). */
  polygon: Vec2[];
  center: Vec2;
  /** Rotation (deg) that makes the panel's "up" point upright when viewed on the 3D product. */
  rotation: number;
  /** Panel size in its own rotated frame. */
  width: number;
  height: number;
}

export interface OptionChoice {
  id: string;
  label: string;
}

/** Choices carry no prices on purpose: prices always come from the pricing service. */
export interface OptionGroup {
  id: string;
  label: string;
  choices: OptionChoice[];
  default: string;
}

export interface Swatch {
  id: string;
  name: string;
  hex: string;
}

export interface ModelDef {
  url: string;
  panels: PanelDef[];
}

export interface ModelBinding {
  /** Material that receives the composed 2D design as its base-colour map. */
  printableMaterial: string;
  /** Material for the unprinted underside (follows the base colour). */
  innerMaterial: string;
  /** Materials that make up the (optional) frame. */
  frameMaterials: string[];
  /**
   * Panel kinds that are not part of the model but rendered as flat printable planes hanging from
   * the printable mesh's lower edge on the panel's side (front/back/left/right).
   * heightRatio is relative to that edge's height above the ground; offset pushes the plane outward.
   */
  planePanels?: Record<string, { heightRatio: number; offset: number }>;
}

export interface PanelGroup {
  id: string;
  label: string;
  matches: (panel: PanelDef) => boolean;
}

export interface ProductDefinition {
  id: string;
  title: string;
  /** Option group whose choice selects the 3D model / panel layout. */
  modelOption: string;
  models: Record<string, ModelDef>;
  binding: ModelBinding;
  options: OptionGroup[];
  /** Square 2D design space; 1000 units == the full UV square. */
  designSpace: number;
  textureSize: number;
  defaultPanelId: string;
  panelGroups: PanelGroup[];
  /** Hides panels the current options don't include (e.g. side walls). Default: every panel is active. */
  isPanelActive?(panel: PanelDef, options: Record<string, string>): boolean;
  swatches: Swatch[];
  fonts: { family: string; label: string }[];
  limits: { maxUploadBytes: number; maxLayers: number; allowedMime: string[] };
  shopify: {
    /** Maps selected options to a Shopify variant id (mock ids here). */
    variantFor(options: Record<string, string>): string;
  };
}

export interface ColorSpec {
  hex: string;
  name?: string;
  pantone?: string;
}

interface LayerBase {
  id: string;
  panelId: string;
  /** Offset of the layer centre from the panel centre, in the panel's own (rotated) frame. */
  x: number;
  y: number;
  rotation: number;
}

export interface ImageLayer extends LayerBase {
  type: 'image';
  assetId: string;
  src: string;
  name: string;
  width: number;
  height: number;
}

export interface TextLayer extends LayerBase {
  type: 'text';
  text: string;
  fontFamily: string;
  fontSize: number;
  color: string;
  bold: boolean;
  italic: boolean;
}

export type Layer = ImageLayer | TextLayer;

/** Single source of truth: the 2D editor, 3D preview, pricing, PDF and cart payload all derive from it. */
export interface DesignConfiguration {
  schemaVersion: 1;
  productId: string;
  configId: string;
  createdAt: string;
  updatedAt: string;
  options: Record<string, string>;
  notes: string;
  background: {
    base: ColorSpec;
    panels: Record<string, ColorSpec>;
  };
  /** Array order == z-order (last is on top). */
  layers: Layer[];
}
