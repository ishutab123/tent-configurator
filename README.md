# 3D Tent Configurator

Interactive product configurator for a printed canopy tent: edit the print in 2D (text, images, colors), preview it live on the 3D model, get a mock price quote, add to cart (Shopify) and export a production PDF. React + TypeScript + Vite, three.js (react-three-fiber) and Konva.

```bash
npm install
npm run dev      # http://localhost:5173
npm run build
```

Embed demo (simulated Shopify host page): `http://localhost:5173/embed-demo.html`

## Architecture

```
src/core        product-agnostic engine: types, store (zustand), composer, texture bridge
src/products    product definitions (tent/definition.ts + generated panel geometry)
src/editor      2D editor (react-konva)
src/viewer      3D preview (react-three-fiber)
src/services    pricing, shopify cart, embed bridge, asset storage, production PDF
src/components  UI panels
```

**Single source of truth.** The `DesignConfiguration` (JSON, versioned) holds the options, per-panel background colors and a list of layers (text/image). Nothing else owns design state.

**Single renderer = guaranteed 2D/3D sync.** `composeTexture(config)` paints the whole UV layout to one 2048px canvas. The Konva stage shows that canvas, and the three.js `CanvasTexture` samples the very same canvas. Store change -> rAF -> recompose -> texture update. Konva only adds interaction (hit boxes, transformer); edits flow back into the store.

**Panels from the real model.** `scripts/generate-panels.mjs` reads the GLB, finds UV islands, groups them into 8 panels (front/back/left/right x peak/valance), and writes their polygons, centers and rotations to `panels.generated.json`.
`node scripts/generate-panels.mjs <glbDir> <out.json> [svgPreviewDir]`

**Reuse for a new product.** Add a `ProductDefinition` (model files, option groups, swatches, fonts, panel geometry, Shopify variant mapping) and pass it in `src/main.tsx`. The engine, editor, viewer and services do not reference the tent.

Models in `public/models` are resized, WebP- and meshopt-compressed (~0.6 MB each, from ~10 MB).

## Configuration data

`DesignConfiguration`: `{ schemaVersion, configId, productId, options: {size, package, sideWalls, halfWalls}, backgrounds: {panelId: color}, layers: [{id, type: 'text'|'image', panelId, x, y, rotation, ...}] }`. Layer coordinates are offsets from the panel center in the panel's own frame, in a 1000x1000 design space. See `src/core/types.ts`.

## Pricing

`PricingService` interface; `MockPricingService` (pure `computeQuote`: catalog price by size/package/walls, per-layer print fees, quantity discounts, simulated latency) is the default. Set `VITE_PRICING_API_URL` to use `HttpPricingService` (`POST {url}/quote`). The client sends options plus a customization summary and never decides the price.

No backend of your own? `api/quote.ts` is a Vercel serverless function that runs the same `computeQuote`. On Vercel set `VITE_PRICING_API_URL=/api` and the app calls `POST /api/quote`.

## Shopify cart

`CartService` implementations, chosen in `createCartService.ts`:

| Context | Service |
| --- | --- |
| Inside an iframe with `parent_origin` | `ParentWindowCartService` (postMessage to the host theme, which calls `/cart/add.js`) |
| `VITE_SHOPIFY_DOMAIN` + `VITE_SHOPIFY_STOREFRONT_TOKEN` | `StorefrontCartService` (Storefront API `cartCreate`) |
| `VITE_SHOPIFY_ON_STOREFRONT=true` | `ShopifyAjaxCartService` |
| otherwise | `MockCartService` (localStorage) |

The line carries variant id, quantity and properties (`_configuration_id`, `_configuration`, `_quote_id`, `_configuration_pdf`). Shopify does not accept client-supplied prices; in production validate the quote server-side and apply it with a Cart Transform function (or draft orders).
The live demo uses the mock cart; no store credentials are included.

## Iframe protocol

URL params: `?size=5x5&variant_id=...&parent_origin=https://shop.example`. Messages are `{ ns: 'tent-configurator', type, data }`, always posted to an explicit origin; inbound messages are origin-checked.
iframe -> host: `ready`, `change`, `save-exit`, `add-to-cart`. host -> iframe: `set-options`, `add-to-cart:result`.

## Production PDF

`buildProductionPdf` (jsPDF) creates a summary with order reference, selections, per-panel layers, price lines, the flat 2D print texture and four 3D views.

## Known limitations

- Side/half walls are shown as simple planes without a separate printable area.
- Pantone lookup is a small approximate table; hex is exact.
- Prices are mock values. Uploaded images are stored as local object URLs (`AssetStorage` is the seam for a real upload service).
- Text editing is via the side panel, not inline on the canvas.

## Deploy

Static build (`dist/`), e.g. Vercel: framework Vite, build `npm run build`, output `dist`.
