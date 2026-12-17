import { useRef, useState } from 'react';
import { parseColorInput } from '../core/color';
import { useConfigurator, useDesign, usePanels } from '../core/context';
import { useServices } from '../core/services';
import type { TextLayer } from '../core/types';
import { Icon } from './Icons';

function LayerList({ type }: { type: 'image' | 'text' }) {
  const { store } = useConfigurator();
  const layers = useDesign((s) => s.config.layers).filter((l) => l.type === type);
  const selected = useDesign((s) => s.selectedLayerId);
  const panels = usePanels();
  if (!layers.length) return null;
  return (
    <ul className="layer-list">
      {layers.map((l) => (
        <li key={l.id} className={l.id === selected ? 'on' : ''} onClick={() => store.getState().selectLayer(l.id)}>
          <span>{l.type === 'text' ? l.text || '(empty)' : l.name}</span>
          <small>{panels.find((p) => p.id === l.panelId)?.label}</small>
        </li>
      ))}
    </ul>
  );
}

function ActivePanelHint() {
  const { store } = useConfigurator();
  const panels = usePanels();
  const id = useDesign((s) => s.activePanelId);
  return (
    <div className="controls">
      <label>
        Target panel
        <select value={id} onChange={(e) => store.getState().setActivePanel(e.target.value)}>
          {panels.map((p) => (
            <option key={p.id} value={p.id}>{p.label}</option>
          ))}
        </select>
        <span className="hint">Or click a panel in the 2D view.</span>
      </label>
    </div>
  );
}

export function UploadsPanel() {
  const { store, product } = useConfigurator();
  const { storage } = useServices();
  const input = useRef<HTMLInputElement>(null);
  const selected = useDesign((s) => s.config.layers.find((l) => l.id === s.selectedLayerId));
  const [error, setError] = useState('');

  const onFiles = async (files: FileList | null) => {
    setError('');
    for (const file of Array.from(files ?? [])) {
      if (!product.limits.allowedMime.includes(file.type)) return setError('Only JPG, PNG or SVG files are supported.');
      if (file.size > product.limits.maxUploadBytes) return setError('File is larger than 10MB.');
      const asset = await storage.uploadImage(file).catch((e: Error) => setError(`${file.name}: ${e.message}`));
      if (!asset) return;
      const dims = await new Promise<{ w: number; h: number }>((resolve) => {
        const img = new Image();
        img.onload = () => resolve({ w: img.naturalWidth || 400, h: img.naturalHeight || 400 });
        img.onerror = () => resolve({ w: 0, h: 0 });
        img.src = asset.url;
      });
      if (!dims.w) return setError('Could not read that image.');
      store.getState().addImage({ assetId: asset.id, src: asset.url, name: file.name, naturalWidth: dims.w, naturalHeight: dims.h });
    }
    if (input.current) input.current.value = '';
  };

  return (
    <>
      <button className="btn primary wide" onClick={() => input.current?.click()}>
        <Icon name="upload" /> ADD IMAGES
      </button>
      <input ref={input} type="file" hidden multiple accept={product.limits.allowedMime.join(',')} onChange={(e) => onFiles(e.target.files)} />
      <p className="hint center">Supports JPG, PNG, SVG formats · max 10MB</p>
      {error && <p className="error">{error}</p>}
      <ActivePanelHint />
      <LayerList type="image" />
      {selected?.type === 'image' ? <LayerActions id={selected.id} /> : <p className="hint center">Select an image layer on the canvas to configure arrangement depth or delete it.</p>}
    </>
  );
}

function LayerActions({ id }: { id: string }) {
  const { store } = useConfigurator();
  return (
    <div className="row-actions">
      <button className="btn icon" title="Bring to front" onClick={() => store.getState().bringToFront(id)}>
        <Icon name="layers" />
      </button>
      <button className="btn danger" onClick={() => store.getState().removeLayer(id)}>
        <Icon name="trash" /> Delete Layer
      </button>
    </div>
  );
}

export function TextPanel() {
  const { store, product } = useConfigurator();
  const selected = useDesign((s) => s.config.layers.find((l) => l.id === s.selectedLayerId));
  const t = selected?.type === 'text' ? selected : null;
  const set = (patch: Partial<TextLayer>) => t && store.getState().updateLayer(t.id, patch);
  const [colorErr, setColorErr] = useState(false);

  return (
    <>
      <button className="btn primary wide" onClick={() => store.getState().addText()}>
        <Icon name="text" /> ADD NEW TEXT
      </button>
      <ActivePanelHint />
      <LayerList type="text" />
      {t ? (
        <div className="controls">
          <label>
            Text Value
            <textarea
              rows={2}
              value={t.text}
              placeholder="Type text..."
              onFocus={() => store.getState().checkpoint()}
              onChange={(e) => set({ text: e.target.value })}
            />
          </label>
          <label>
            Font family
            <select value={t.fontFamily} onChange={(e) => { store.getState().checkpoint(); set({ fontFamily: e.target.value }); }}>
              {product.fonts.map((f) => (
                <option key={f.family} value={f.family}>
                  {f.label}
                </option>
              ))}
            </select>
          </label>
          <label>
            <span className="between">Font Size <em>{Math.round(t.fontSize)}u</em></span>
            <input type="range" min={10} max={300} value={t.fontSize} onPointerDown={() => store.getState().checkpoint()} onChange={(e) => set({ fontSize: +e.target.value })} />
          </label>
          <label>
            Text Color
            <div className="color-row">
              <input type="color" value={t.color} onPointerDown={() => store.getState().checkpoint()} onChange={(e) => set({ color: e.target.value })} />
              <input
                className={colorErr ? 'bad' : ''}
                defaultValue={t.color}
                key={t.color}
                onBlur={(e) => {
                  const c = parseColorInput(e.target.value);
                  setColorErr(!c);
                  if (c) { store.getState().checkpoint(); set({ color: c.hex }); }
                }}
              />
            </div>
          </label>
          <div className="seg">
            <button className={t.bold ? 'on' : ''} onClick={() => { store.getState().checkpoint(); set({ bold: !t.bold }); }}><b>Bold</b></button>
            <button className={t.italic ? 'on' : ''} onClick={() => { store.getState().checkpoint(); set({ italic: !t.italic }); }}><i>Italic</i></button>
          </div>
          <LayerActions id={t.id} />
        </div>
      ) : (
        <p className="hint center">Select a text layer on the canvas to configure font properties, color, alignment, and formatting.</p>
      )}
    </>
  );
}

export function BackgroundPanel() {
  const { store, product } = useConfigurator();
  const panels = usePanels();
  const config = useDesign((s) => s.config);
  const active = useDesign((s) => s.activePanelId);
  const [target, setTarget] = useState('all');
  const [input, setInput] = useState('');
  const [err, setErr] = useState('');

  // Clicking a panel in 2D retargets the picker to that panel.
  const [lastActive, setLastActive] = useState(active);
  if (lastActive !== active) {
    setLastActive(active);
    setTarget(active);
  }

  const current = config.background.panels[target]?.hex ?? config.background.base.hex;
  const apply = (hex: string, name?: string, pantone?: string) => store.getState().setBackground(target, { hex, name, pantone });

  return (
    <div className="controls">
      <label>
        Select Tent Part to Color
        <select value={target} onChange={(e) => setTarget(e.target.value)}>
          {product.panelGroups.map((g) => (
            <option key={g.id} value={g.id}>{g.label}</option>
          ))}
          {panels.map((p) => (
            <option key={p.id} value={p.id}>{p.label}</option>
          ))}
        </select>
      </label>
      <div className="swatch-title">Canopy Base Swatches</div>
      <div className="swatches">
        {product.swatches.map((s) => (
          <button key={s.id} className={`swatch ${current.toLowerCase() === s.hex ? 'on' : ''}`} onClick={() => apply(s.hex, s.name)}>
            <i style={{ background: s.hex }} />
            <span>{s.name}</span>
          </button>
        ))}
      </div>
      <div className="color-row">
        <input type="color" value={current} onChange={(e) => apply(e.target.value)} />
        <span>Pantone / Hex:</span>
        <input
          placeholder="e.g. Pantone 185 C or #e4002b"
          value={input}
          className={err ? 'bad' : ''}
          onChange={(e) => { setInput(e.target.value); setErr(''); }}
          onKeyDown={(e) => {
            if (e.key !== 'Enter') return;
            const c = parseColorInput(input);
            if (!c) return setErr('Unknown colour');
            apply(c.hex, undefined, c.pantone);
          }}
        />
      </div>
      <p className="hint">{err || 'Paste a Pantone code (e.g. 185 C) or hex (#e4002b) and press Enter'}</p>
    </div>
  );
}

export function OptionsPanel() {
  const { store, product } = useConfigurator();
  const options = useDesign((s) => s.config.options);
  const notes = useDesign((s) => s.config.notes);
  return (
    <div className="controls">
      {product.options.map((g) => (
        <fieldset key={g.id}>
          <legend>{g.label}</legend>
          {g.choices.map((c) => (
            <label key={c.id} className="radio">
              <input type="radio" name={g.id} checked={options[g.id] === c.id} onChange={() => store.getState().setOption(g.id, c.id)} />
              {c.label}
            </label>
          ))}
        </fieldset>
      ))}
      <label>
        Design Notes (Optional)
        <textarea rows={3} value={notes} onChange={(e) => store.getState().setNotes(e.target.value)} />
      </label>
    </div>
  );
}
