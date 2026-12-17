import { OrbitControls, useGLTF } from '@react-three/drei';
import { Canvas, useThree } from '@react-three/fiber';
import { Suspense, useEffect, useMemo, useRef } from 'react';
import {
  Box3,
  CanvasTexture,
  DoubleSide,
  Mesh,
  MeshStandardMaterial,
  PlaneGeometry,
  PMREMGenerator,
  SRGBColorSpace,
  Vector3,
  type Group,
  type Object3D,
} from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import { ConfiguratorContext, useConfigurator, useDesign, usePanels, type ViewPreset } from '../core/context';
import type { TextureBridge } from '../core/textureBridge';
import type { PanelDef } from '../core/types';

const DIRECTIONS: Record<ViewPreset, [number, number, number]> = {
  orbit: [1, 0.55, 1.15],
  front: [0, 0.25, 1],
  back: [0, 0.25, -1],
  left: [-1, 0.25, 0],
  right: [1, 0.25, 0],
  top: [0, 1, 0.001],
};

/** One GPU texture per bridge canvas, shared by the model and every wall plane. Lives in the lazy 3D chunk. */
const textures = new WeakMap<TextureBridge, CanvasTexture>();
function textureFor(bridge: TextureBridge) {
  let t = textures.get(bridge);
  if (!t) {
    t = new CanvasTexture(bridge.canvas);
    t.flipY = false; // glTF UV origin is top-left, same as canvas
    t.colorSpace = SRGBColorSpace;
    t.anisotropy = 8;
    textures.set(bridge, t);
  }
  return t;
}

/** Calls fn for each (cloned) material in `scene` whose name is in `names`. */
function eachMaterial(scene: Object3D, names: string[], fn: (m: MeshStandardMaterial, mesh: Mesh) => void) {
  scene.traverse((o) => {
    const mesh = o as Mesh;
    if (mesh.isMesh && names.includes((mesh.material as MeshStandardMaterial).name)) fn(mesh.material as MeshStandardMaterial, mesh);
  });
}

function Environment() {
  const { gl, scene } = useThree();
  useEffect(() => {
    const pmrem = new PMREMGenerator(gl);
    const env = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    // Mutating the three.js scene in an effect is how R3F works; the React-compiler rule doesn't apply.
    // oxlint-disable-next-line react/immutability
    scene.environment = env;
    scene.environmentIntensity = 0.6;
    return () => {
      scene.environment = null;
      env.dispose();
      pmrem.dispose();
    };
  }, [gl, scene]);
  return null;
}

const SIDE_DIR: Record<string, { dir: [number, number]; rot: number }> = {
  front: { dir: [0, 1], rot: 0 },
  back: { dir: [0, -1], rot: Math.PI },
  left: { dir: [-1, 0], rot: -Math.PI / 2 },
  right: { dir: [1, 0], rot: Math.PI / 2 },
};

/**
 * A flat printable panel (side/half wall). Its UVs are remapped onto the panel's rectangle in the
 * shared design texture, so it is edited in 2D and shown in 3D exactly like the canopy panels.
 */
function PlanePanel({ panel, box, heightRatio, offset }: { panel: PanelDef; box: Box3; heightRatio: number; offset: number }) {
  const { product, bridge } = useConfigurator();
  const { dir, rot } = SIDE_DIR[panel.side] ?? SIDE_DIR.back;
  const width = dir[0] ? box.max.z - box.min.z : box.max.x - box.min.x;
  const height = box.min.y * heightRatio;
  const reach = (dir[0] ? box.max.x - box.min.x : box.max.z - box.min.z) / 2 + offset;

  const geometry = useMemo(() => {
    const g = new PlaneGeometry(width, height);
    const xs = panel.polygon.map((q) => q[0] / product.designSpace);
    const ys = panel.polygon.map((q) => q[1] / product.designSpace);
    const [u0, u1, v0, v1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    const uv = g.attributes.uv;
    // Plane UV v=1 is the top edge; the canvas (flipY=false) has y=0 at the top.
    for (let i = 0; i < uv.count; i++) uv.setXY(i, u0 + uv.getX(i) * (u1 - u0), v0 + (1 - uv.getY(i)) * (v1 - v0));
    return g;
  }, [panel, product, width, height]);
  useEffect(() => () => geometry.dispose(), [geometry]);

  return (
    <mesh geometry={geometry} position={[dir[0] * reach, height / 2, dir[1] * reach]} rotation={[0, rot, 0]}>
      <meshStandardMaterial map={textureFor(bridge)} side={DoubleSide} roughness={0.8} />
    </mesh>
  );
}

function TentModel({ url }: { url: string }) {
  const { product, bridge } = useConfigurator();
  const { invalidate } = useThree();
  const gltf = useGLTF(url, false, true);
  const pkg = useDesign((s) => s.config.options.package);
  const base = useDesign((s) => s.config.background.base.hex);
  const panels = usePanels();
  const { printableMaterial, innerMaterial, frameMaterials, planePanels = {} } = product.binding;

  const { scene, box, fabricBox } = useMemo(() => {
    const root = gltf.scene.clone(true) as Group;
    const fabric = new Box3();
    root.traverse((o: Object3D) => {
      const mesh = o as Mesh;
      if (!mesh.isMesh) return;
      mesh.material = (mesh.material as MeshStandardMaterial).clone(); // per-instance, safe to recolour
      if ((mesh.material as MeshStandardMaterial).name === printableMaterial) fabric.expandByObject(mesh);
    });
    return { scene: root, box: new Box3().setFromObject(root), fabricBox: fabric };
  }, [gltf, printableMaterial]);

  useEffect(() => {
    eachMaterial(scene, [printableMaterial], (m) => {
      m.map = textureFor(bridge);
      m.color.set('#ffffff');
      m.needsUpdate = true;
    });
  }, [scene, bridge, printableMaterial]);

  useEffect(() => {
    eachMaterial(scene, [innerMaterial], (m) => m.color.set(base));
    invalidate();
  }, [scene, base, innerMaterial, invalidate]);

  useEffect(() => {
    const lit = pkg === 'light-frame';
    eachMaterial(scene, frameMaterials, (m, mesh) => {
      m.emissive.set(lit ? '#ffd27a' : '#000000');
      m.emissiveIntensity = lit ? 0.9 : 0;
      mesh.visible = pkg !== 'canopy-only';
    });
    invalidate();
  }, [scene, pkg, frameMaterials, invalidate]);

  useEffect(
    () =>
      bridge.subscribe(() => {
        textureFor(bridge).needsUpdate = true;
        invalidate();
      }),
    [bridge, invalidate],
  );

  return (
    <>
      <primitive object={scene} />
      {panels
        .filter((p) => planePanels[p.kind])
        .map((p) => (
          <PlanePanel key={p.id} panel={p} box={fabricBox} {...planePanels[p.kind]} />
        ))}
      <Rig box={box} />
    </>
  );
}

/** Camera presets + capture API, bound to the model's bounding box. */
function Rig({ box }: { box: Box3 }) {
  const { camera, gl, scene, invalidate } = useThree();
  const controls = useRef<OrbitControlsImpl>(null);
  const { viewer: viewerRef } = useConfigurator();

  const size = useMemo(() => box.getSize(new Vector3()), [box]);
  const target = useMemo(() => new Vector3(0, size.y * 0.5, 0), [size]);
  const dist = Math.max(size.x, size.y) * 2.1;

  useEffect(() => {
    const place = (p: ViewPreset) => {
      const d = new Vector3(...DIRECTIONS[p]).normalize();
      camera.position.copy(target).addScaledVector(d, dist);
      camera.lookAt(target);
      controls.current?.target.copy(target);
      controls.current?.update();
      invalidate();
    };
    place('orbit');
    viewerRef.current = {
      setPreset: place,
      capture(presets) {
        const prevPos = camera.position.clone();
        const prevTarget = controls.current?.target.clone() ?? target.clone();
        const shots = presets.map((p) => {
          const d = new Vector3(...DIRECTIONS[p]).normalize();
          camera.position.copy(target).addScaledVector(d, dist);
          camera.lookAt(target);
          gl.render(scene, camera);
          return gl.domElement.toDataURL('image/jpeg', 0.9);
        });
        camera.position.copy(prevPos);
        controls.current?.target.copy(prevTarget);
        controls.current?.update();
        invalidate();
        return shots;
      },
    };
    return () => {
      viewerRef.current = null;
    };
  }, [camera, gl, scene, target, dist, viewerRef, invalidate]);

  return <OrbitControls ref={controls} makeDefault enableDamping={false} minDistance={dist * 0.4} maxDistance={dist * 2.2} maxPolarAngle={Math.PI * 0.52} target={target} />;
}

export default function Viewer3D() {
  const configurator = useConfigurator();
  const { product } = configurator;
  const size = useDesign((s) => s.config.options[product.modelOption]);
  const url = product.models[size].url;

  return (
    <Canvas frameloop="demand" dpr={[1, 2]} camera={{ fov: 35, near: 0.05, far: 60 }} gl={{ antialias: true }}>
      {/* The R3F reconciler is a separate React root: pass the configurator context in explicitly. */}
      <ConfiguratorContext.Provider value={configurator}>
        <color attach="background" args={['#eeeef0']} />
        <Environment />
        <hemisphereLight args={['#ffffff', '#b8b8c0', 0.25]} />
        <directionalLight position={[3, 5, 4]} intensity={0.8} />
        <Suspense fallback={null}>
          <TentModel key={url} url={url} />
        </Suspense>
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.002, 0]}>
          <circleGeometry args={[6, 48]} />
          <meshStandardMaterial color="#e2e2e6" roughness={1} />
        </mesh>
      </ConfiguratorContext.Provider>
    </Canvas>
  );
}
