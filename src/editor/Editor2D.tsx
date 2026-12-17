import Konva from 'konva';
import { useEffect, useRef, useState } from 'react';
import { Group, Image as KImage, Layer, Line, Rect, Stage, Transformer } from 'react-konva';
import { layerSize } from '../core/composer';
import { useConfigurator, useDesign, usePanels, useTextureVersion } from '../core/context';
import type { Layer as DesignLayer } from '../core/types';

const MIN_SIZE = 12;

export default function Editor2D() {
  const { product, bridge, store } = useConfigurator();
  const version = useTextureVersion();
  const config = useDesign((s) => s.config);
  const selectedId = useDesign((s) => s.selectedLayerId);
  const activePanelId = useDesign((s) => s.activePanelId);
  const panels = usePanels();
  const zoomed = useDesign((s) => s.zoomed);

  const wrap = useRef<HTMLDivElement>(null);
  const [side, setSide] = useState(600);
  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setSide(Math.max(200, Math.floor(Math.min(e.contentRect.width, e.contentRect.height)))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  // Zoomed: fit the active panel (walls are small in the UV layout); otherwise show the whole layout.
  const focus = zoomed ? panels.find((p) => p.id === activePanelId) : undefined;
  let scale = side / product.designSpace;
  let origin = { x: 0, y: 0 };
  if (focus) {
    const xs = focus.polygon.map((q) => q[0]);
    const ys = focus.polygon.map((q) => q[1]);
    const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    scale = side / (Math.max(x1 - x0, y1 - y0) * 1.15);
    origin = { x: side / 2 - ((x0 + x1) / 2) * scale, y: side / 2 - ((y0 + y1) / 2) * scale };
  }

  const imageLayer = useRef<Konva.Layer>(null);
  useEffect(() => {
    imageLayer.current?.batchDraw();
  }, [version]);

  const trRef = useRef<Konva.Transformer>(null);
  const stageRef = useRef<Konva.Stage>(null);
  useEffect(() => {
    const node = selectedId ? stageRef.current?.findOne(`#${selectedId}`) : undefined;
    trRef.current?.nodes(node ? [node] : []);
    trRef.current?.getLayer()?.batchDraw();
  }, [selectedId, config.layers.length, version]);

  const { updateLayer, checkpoint, selectLayer, setActivePanel } = store.getState();

  const onTransform = (e: Konva.KonvaEventObject<Event>, layer: DesignLayer) => {
    const node = e.target;
    const sx = node.scaleX();
    const sy = node.scaleY();
    node.scale({ x: 1, y: 1 });
    const base = { x: node.x(), y: node.y(), rotation: node.rotation() };
    if (layer.type === 'text') updateLayer(layer.id, { ...base, fontSize: Math.max(6, layer.fontSize * sx) });
    else
      updateLayer(layer.id, {
        ...base,
        width: Math.max(MIN_SIZE, layer.width * sx),
        height: Math.max(MIN_SIZE, layer.height * sy),
      });
  };

  return (
    <div ref={wrap} className="editor2d">
      <Stage
        ref={stageRef}
        width={side}
        height={side}
        scale={{ x: scale, y: scale }}
        x={origin.x}
        y={origin.y}
        onMouseDown={(e) => {
          if (e.target === e.target.getStage()) selectLayer(null);
        }}
        onTouchStart={(e) => {
          if (e.target === e.target.getStage()) selectLayer(null);
        }}
      >
        <Layer ref={imageLayer} listening={false}>
          <KImage image={bridge.canvas} width={product.designSpace} height={product.designSpace} />
        </Layer>

        <Layer>
          {panels.map((p) => (
            <Line
              key={p.id}
              points={p.polygon.flat()}
              closed
              fill="rgba(0,0,0,0.001)"
              stroke={p.id === activePanelId ? '#2563eb' : 'rgba(55,65,81,0.55)'}
              strokeWidth={p.id === activePanelId ? 3.5 : 1.6}
              dash={p.id === activePanelId ? undefined : [8, 6]}
              strokeScaleEnabled={false}
              onMouseDown={() => setActivePanel(p.id)}
              onTouchStart={() => setActivePanel(p.id)}
            />
          ))}
        </Layer>

        <Layer>
          {panels.map((p) => (
            <Group key={p.id} x={p.center[0]} y={p.center[1]} rotation={p.rotation}>
              {config.layers
                .filter((l) => l.panelId === p.id)
                .map((l) => {
                  const { width, height } = layerSize(l);
                  return (
                    <Rect
                      key={l.id}
                      id={l.id}
                      x={l.x}
                      y={l.y}
                      width={width}
                      height={height}
                      offsetX={width / 2}
                      offsetY={height / 2}
                      rotation={l.rotation}
                      fill="rgba(37,99,235,0.001)"
                      draggable
                      onMouseDown={() => selectLayer(l.id)}
                      onTouchStart={() => selectLayer(l.id)}
                      onDragStart={() => {
                        selectLayer(l.id);
                        checkpoint();
                      }}
                      onDragMove={(e) => updateLayer(l.id, { x: e.target.x(), y: e.target.y() })}
                      onDragEnd={(e) => {
                        const cur = store.getState().config.layers.find((x) => x.id === l.id);
                        if (cur) e.target.position({ x: cur.x, y: cur.y });
                      }}
                      onTransformStart={() => checkpoint()}
                      onTransform={(e) => onTransform(e, l)}
                    />
                  );
                })}
            </Group>
          ))}
          <Transformer
            ref={trRef}
            keepRatio
            rotationSnaps={[0, 90, 180, 270]}
            anchorSize={10}
            anchorCornerRadius={5}
            borderStroke="#2563eb"
            anchorStroke="#2563eb"
            enabledAnchors={['top-left', 'top-right', 'bottom-left', 'bottom-right']}
            boundBoxFunc={(oldBox, newBox) => (newBox.width < 10 || newBox.height < 10 ? oldBox : newBox)}
          />
        </Layer>
      </Stage>
    </div>
  );
}
