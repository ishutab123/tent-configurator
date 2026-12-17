# 3D Tent Configurator

**Live demo:** https://tent-configurator-one.vercel.app · **Embed demo:** https://tent-configurator-one.vercel.app/embed-demo.html

Interactive product configurator for a printed canopy tent: edit the print in 2D (text, images, colors) on every canopy panel and on the side/half walls, preview it live on the 3D model, get a price quote from a pricing service, add to cart (Shopify) and export a production PDF. React + TypeScript + Vite, three.js (react-three-fiber) and Konva.

```bash
npm install
npm run dev      # http://localhost:5173  (embed demo: /embed-demo.html)
npm test         # vitest
npm run build
```

## Architecture

```
src/core        product-agnostic engine: types, store (zustand), composer, texture bridge, config validation
src/products    product definitions (tent/definition.ts + generated panel geometry)
src/editor      2D editor (react-konva)
src/viewer      3D preview (react-three-fiber), lazy-loaded
src/services    pricing, shopify cart, embed bridge, asset storage, production PDF
src/components  UI panels
api/            Vercel functions: quote, upload
```

**Single source of truth.** The `DesignConfiguration` (JSON, versioned) holds the options, per-panel background colors and a list of layers (text/image). Nothing else owns design state.

**Single renderer = guaranteed 2D/3D sync.** `composeTexture(config)` paints the whole UV layout to one 2048px canvas. The Konva stage shows that canvas, and the three.js `CanvasTexture` samples the very same canvas. Store change -> rAF -> recompose -> texture update. Konva only adds interaction (hit boxes, transformer); edits flow back into the store.

**Panels from the real model.** `scripts/generate-panels.mjs` reads the original GLBs, finds UV islands and groups them into 8 canopy panels (front/back/left/right x peak/valance). Side and half walls are not in the model, so the script gives them print areas in the unused corners of the UV square, sized to each wall's real aspect ratio. The viewer draws each wall as a plane whose UVs point at that rectangle, so walls go through the same texture and editor as the canopy. `isPanelActive` in the product definition shows a wall panel only when the chosen option includes that wall.
`node scripts/generate-panels.mjs <glbDir> <out.json> [svgPreviewDir]`

**Reuse for a new product.** Add a `ProductDefinition` (model files, option groups, swatches, fonts, panel geometry, which panels are active for which options, Shopify variant mapping) and pass it in `src/main.tsx`. The engine, editor, viewer and services do not reference the tent.

**Performance.** The initial bundle holds React, Konva and the 2D editor (~190 kB gzip). three.js loads with the lazy 3D viewer, jsPDF only when a PDF is built. Rendering is on demand (`frameloop="demand"`), and the texture recomposes at most once per frame. Models in `public/models` are resized and WebP/meshopt-compressed (~0.6 MB each, from ~10 MB).

**Sizes.** The reference product is a 10x10 tent; the models provided for this test are 5x5, 6.5x6.5 and 8x8. A 10x10 is one more GLB, one generator run and one `models` entry; no code changes.

## Configuration data

`DesignConfiguration`: `{ schemaVersion, configId, productId, options: {size, package, sideWalls, halfWalls}, notes, background: { base, panels: {panelId: color} }, layers: [{id, type: 'text'|'image', panelId, x, y, rotation, ...}] }`. Layer coordinates are offsets from the panel center in the panel's own frame, in a 1000x1000 design space. See `src/core/types.ts`.

Anything coming from outside (a Save & Exit file, a host page message, a Shopify line property) goes through `parseConfiguration`, which checks the schema version, product, every option value, colours, and that each layer sits on a panel the options include. Option changes from anywhere go through `setOption`, which ignores unknown values.

## Pricing

`PricingService` interface; `MockPricingService` (pure `computeQuote`: catalog price by size/package/walls, per-layer print fees scaled by size, Pantone matching, quantity discounts, simulated latency) is the default. Set `VITE_PRICING_API_URL` to use `HttpPricingService` (`POST {url}/quote`). The client sends options plus a customization summary and never decides the price.

`api/quote.ts` is a Vercel function running the same `computeQuote` (`VITE_PRICING_API_URL=/api`). It also accepts `{ configuration, quantity }` and re-prices a saved configuration on the server. This is the check an order webhook or Cart Transform runs against `_configuration`, so the price sent by the browser is never trusted.

## Shopify cart

`CartService` implementations, chosen in `createCartService.ts`:

| Context | Service |
| --- | --- |
| Inside an iframe with `parent_origin` | `ParentWindowCartService` (postMessage to the host theme, which calls `/cart/add.js`) |
| `VITE_SHOPIFY_DOMAIN` + `VITE_SHOPIFY_STOREFRONT_TOKEN` | `StorefrontCartService` (Storefront API `cartCreate`) |
| `VITE_SHOPIFY_ON_STOREFRONT=true` | `ShopifyAjaxCartService` |
| otherwise | `MockCartService` (localStorage) |

The line carries the variant id, quantity, the readable selections and hidden properties: `_configuration_id`, `_configuration` (full JSON), `_quote_id`, `_quote_unit_price`, `_quote_total`, `_quote_currency`, `_quote_expires_at` and `_configuration_pdf` (only when the PDF has a public URL). Shopify does not accept client prices: in production the backend re-prices `_configuration` (above) and applies the result with a Cart Transform function (or a draft order).
The live demo uses the mock cart (no store credentials are included), with real `/api` pricing and Blob storage.

## Assets and the PDF on the order

`AssetStorage` stores artwork and the production PDF. `LocalAssetStorage` (default) keeps them in the browser. Set `VITE_ASSET_API_URL=/api` to use `HttpAssetStorage`, which uploads to `api/upload.ts` on Vercel Blob. The store must have **public** access (the order team opens the PDF link without a token; names get a random suffix) and be connected to the project's Production environment. That sets `BLOB_STORE_ID` (auth via the deployment's OIDC token) and/or `BLOB_READ_WRITE_TOKEN`; either works. The order then gets a public PDF URL (`_configuration_pdf`), and saved configurations reference uploaded artwork by URL. Uploaded artwork is still drawn from a local copy, so the shared canvas is never tainted by a cross-origin image.

Storage problems never block a sale: if an image upload fails it stays browser-only (an `asset://` placeholder in the saved configuration), and if the PDF upload fails the line goes to the cart without `_configuration_pdf`, since the configuration itself travels in the line. `api/upload.ts` answers 501 when no store is connected and 502 with the reason when the store rejects the upload (e.g. a private store).

## Iframe protocol

URL params: `?size=5x5&variant_id=...&parent_origin=https://shop.example`. Messages are `{ ns: 'tent-configurator', type, data }`, always posted to an explicit origin; inbound messages are origin-checked.

| Direction | Messages |
| --- | --- |
| iframe -> host | `ready`, `change` (options + total), `save-exit` (configuration + quote), `add-to-cart` (cart line), `add-to-cart:done`, `load-config:result` |
| host -> iframe | `set-options`, `load-config` (a saved configuration), `add-to-cart:result` |

Outside an iframe, Save & Exit downloads the configuration JSON and **Open** loads it back.

## Production PDF

`buildProductionPdf` (jsPDF) creates a summary with order reference (configuration id, quote id, variant), selections, per-panel colours and layers, price lines, the flat 2D print texture and four 3D views.

## Known limitations

- Wall print areas share the 2048px texture with the canopy, so wall previews are lower resolution than canopy panels (the zoom button in the 2D toolbar helps when editing). Production uses the layer data, not the preview pixels.
- With local storage, images in a reopened design show as missing (`asset://` placeholders); remote storage fixes this.
- Pantone lookup is a small approximate table; hex is exact.
- Prices are mock values.
- Text editing is via the side panel, not inline on the canvas.

## Deploy

Vercel: framework Vite, build `npm run build`, output `dist`. The `api/` functions deploy with it. Optional env: `VITE_PRICING_API_URL=/api`, `VITE_ASSET_API_URL=/api` (needs a public Blob store connected to the project). `VITE_*` values are baked in at build time, so redeploy after changing them.
