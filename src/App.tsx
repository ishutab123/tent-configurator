import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import CheckoutPanel from './components/CheckoutPanel';
import { Icon } from './components/Icons';
import { BackgroundPanel, OptionsPanel, TextPanel, UploadsPanel } from './components/Panels';
import { parseConfiguration } from './core/configuration';
import { ConfiguratorContext, useConfigurator, useDesign, type Configurator, type ViewPreset } from './core/context';
import { ServicesContext, type Services } from './core/services';
import type { Tool } from './core/store';
import Editor2D from './editor/Editor2D';
import { usePricing } from './hooks/usePricing';
import { downloadBlob } from './services/assets/storage';
import { onParentMessage, postToParent } from './services/shopify/embedBridge';
import { toTransportConfig } from './services/shopify/types';

const Viewer3D = lazy(() => import('./viewer/Viewer3D'));

const TOOLS: { id: Exclude<Tool, null>; label: string; icon: string; title: string }[] = [
  { id: 'uploads', label: 'Uploads', icon: 'upload', title: 'Uploads Configuration' },
  { id: 'text', label: 'Text', icon: 'text', title: 'Text Configuration' },
  { id: 'background', label: 'Background', icon: 'palette', title: 'Background Configuration' },
  { id: 'options', label: 'Options', icon: 'options', title: 'Product Options' },
];
const PRESETS: ViewPreset[] = ['orbit', 'front', 'back', 'left', 'right', 'top'];

function Shell({ services }: { services: Services }) {
  const { product, store, viewer } = useConfigurator();
  const view = useDesign((s) => s.view);
  const tool = useDesign((s) => s.tool);
  const canUndo = useDesign((s) => s.past.length > 0);
  const canRedo = useDesign((s) => s.future.length > 0);
  const zoomed = useDesign((s) => s.zoomed);
  const config = useDesign((s) => s.config);
  const [quantity, setQuantity] = useState(1);
  const [preset, setPreset] = useState<ViewPreset>('orbit');
  const pricing = usePricing(services.pricing, quantity);
  const { embed } = services;

  // Host-page integration: tell the parent what changed, accept option changes and saved designs from it.
  useEffect(() => {
    postToParent(embed, 'ready', { productId: product.id });
    return onParentMessage(embed, (type, data) => {
      if (type === 'set-options' && data && typeof data === 'object')
        for (const [k, v] of Object.entries(data)) store.getState().setOption(k, String(v)); // setOption ignores unknown values
      if (type === 'load-config') {
        try {
          store.getState().load(parseConfiguration(data, product));
          postToParent(embed, 'load-config:result', { ok: true });
        } catch (e) {
          postToParent(embed, 'load-config:result', { ok: false, message: (e as Error).message });
        }
      }
    });
  }, [embed, product, store]);

  useEffect(() => {
    const t = setTimeout(
      () => postToParent(embed, 'change', { configId: config.configId, options: config.options, total: pricing.quote?.total, currency: pricing.quote?.currency }),
      300,
    );
    return () => clearTimeout(t);
  }, [embed, config, pricing.quote]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (/INPUT|TEXTAREA|SELECT/.test((e.target as HTMLElement).tagName)) return;
      const s = store.getState();
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) s.redo();
        else s.undo();
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && s.selectedLayerId) s.removeLayer(s.selectedLayerId);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [store]);

  const saveExit = () => {
    const data = { configuration: toTransportConfig(store.getState().config), quote: pricing.quote };
    if (embed.embedded) return postToParent(embed, 'save-exit', data);
    downloadBlob(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }), `configuration-${config.configId}.json`);
  };

  // Standalone counterpart of 'load-config': reopen a file written by Save & Exit.
  const fileInput = useRef<HTMLInputElement>(null);
  const openFile = async (file?: File) => {
    if (!file) return;
    try {
      const json = JSON.parse(await file.text());
      store.getState().load(parseConfiguration(json.configuration ?? json, product));
    } catch (e) {
      alert(`Could not open ${file.name}. ${(e as Error).message}`);
    } finally {
      if (fileInput.current) fileInput.current.value = '';
    }
  };

  const toolDef = TOOLS.find((t) => t.id === tool);

  return (
    <div className="app">
      <header className="topbar">
        <div className="segment" role="tablist">
          <button className={view === '3d' ? 'on' : ''} onClick={() => store.getState().setView('3d')}>3D</button>
          <button className={view === '2d' ? 'on' : ''} onClick={() => store.getState().setView('2d')}>2D</button>
        </div>
        <h1>Customize in 2D <span>|</span> Preview in 3D</h1>
        <div className="actions">
          {!embed.embedded && (
            <>
              <button className="btn" onClick={() => fileInput.current?.click()}>Open</button>
              <input ref={fileInput} type="file" hidden accept="application/json,.json" onChange={(e) => openFile(e.target.files?.[0])} />
            </>
          )}
          <button className="btn dark" onClick={saveExit}>Save &amp; Exit</button>
        </div>
      </header>

      <div className="workspace">
        <nav className="rail">
          {TOOLS.map((t) => (
            <button key={t.id} className={tool === t.id ? 'on' : ''} onClick={() => store.getState().setTool(t.id)}>
              <Icon name={t.icon} />
              {t.label}
            </button>
          ))}
        </nav>

        {toolDef && (
          <aside className="panel">
            <div className="panel-head">
              <span>{toolDef.title}</span>
              <button className="icon-btn" aria-label="Close panel" onClick={() => store.getState().setTool(null)}><Icon name="close" size={16} /></button>
            </div>
            <div className="panel-body">
              {tool === 'uploads' && <UploadsPanel />}
              {tool === 'text' && <TextPanel />}
              {tool === 'background' && <BackgroundPanel />}
              {tool === 'options' && <OptionsPanel />}
            </div>
          </aside>
        )}

        <main className={`stage view-${view}`}>
          <div className="layer-2d"><Editor2D /></div>
          <div className="layer-3d" onClick={() => view === '2d' && store.getState().setView('3d')}>
            <Suspense fallback={<div className="loading">Loading 3D...</div>}>
              <Viewer3D />
            </Suspense>
            {view === '2d' && <span className="badge3d"><Icon name="cube" size={16} /> 3D</span>}
          </div>

          {view === '3d' && (
            <>
              <div className="presets">
                {PRESETS.map((p) => (
                  <button key={p} className={preset === p ? 'on' : ''} onClick={() => { setPreset(p); viewer.current?.setPreset(p); }}>
                    {p[0].toUpperCase() + p.slice(1)}
                  </button>
                ))}
              </div>
              <div className="hintbar">Left-Click &amp; Drag to Rotate | Scroll to Zoom | Right-Click &amp; Drag to Pan</div>
            </>
          )}
          {view === '2d' && (
            <div className="hintbar tools">
              <button disabled={!canUndo} onClick={() => store.getState().undo()} aria-label="Undo"><Icon name="undo" /></button>
              <button disabled={!canRedo} onClick={() => store.getState().redo()} aria-label="Redo"><Icon name="redo" /></button>
              <button className={zoomed ? 'on' : ''} aria-pressed={zoomed} onClick={() => store.getState().setZoomed(!zoomed)} title="Zoom to the selected panel" aria-label="Zoom to selected panel"><Icon name="zoom" /></button>
            </div>
          )}
        </main>

        <CheckoutPanel pricing={pricing} quantity={quantity} setQuantity={setQuantity} />
      </div>
    </div>
  );
}

export default function App({ services, configurator }: { services: Services; configurator: Configurator }) {
  return (
    <ServicesContext.Provider value={services}>
      <ConfiguratorContext.Provider value={configurator}>
        <Shell services={services} />
      </ConfiguratorContext.Provider>
    </ServicesContext.Provider>
  );
}
