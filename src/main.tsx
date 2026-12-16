import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './styles.css';
import App from './App';
import type { Configurator } from './core/context';
import type { Services } from './core/services';
import { createDesignStore } from './core/store';
import { createTextureBridge } from './core/textureBridge';
import { tentProduct } from './products/tent/definition';
import { LocalAssetStorage } from './services/assets/storage';
import { createPricingService } from './services/pricing/services';
import { createCartService } from './services/shopify/createCartService';
import { readEmbedParams } from './services/shopify/embedBridge';

// Composition root: swap the product definition or any service here to reuse the configurator.
const product = tentProduct;
const embed = readEmbedParams();
const services: Services = { pricing: createPricingService(), cart: createCartService(embed), storage: new LocalAssetStorage(), embed };

const store = createDesignStore(product);
const requestedSize = embed.size ?? new URLSearchParams(location.search).get('size');
if (requestedSize && product.options.find((o) => o.id === product.modelOption)?.choices.some((c) => c.id === requestedSize)) {
  store.getState().setOption(product.modelOption, requestedSize);
}
const configurator: Configurator = { product, store, bridge: createTextureBridge(store, product), viewer: { current: null } };

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App services={services} configurator={configurator} />
  </StrictMode>,
);
