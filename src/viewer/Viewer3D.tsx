import { OrbitControls, useContextBridge, useGLTF } from '@react-three/drei';
import { Canvas, useThree } from '@react-three/fiber';
import { Suspense, useEffect, useMemo, useRef } from 'react';
import {
  Box3,
  Color,
  DoubleSide,
  Mesh,
  MeshStandardMaterial,
  PMREMGenerator,
  Vector3,
  type Group,
  type Object3D,
} from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import { ConfiguratorContext, useConfigurator, useDesign, type ViewPreset } from '../core/context';

const DIRECTIONS: Record<ViewPreset, [number, number, number]> = {
  orbit: [1, 0.55, 1.15],
  front: [0, 0.25, 1],
  back: [0, 0.25, -1],
  left: [-1, 0.25, 0],
  right: [1, 0.25, 0],
  top: [0, 1, 0.001],
};

function Environment() {
  const { gl, scene } = useThree();
  useEffect(() => {
    const pmrem = new PMREMGenerator(gl);
    const env = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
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

function Walls({ box }: { box: Box3 }) {
  const sideWalls = useDesign((s) => s.config.options.sideWalls);
  const halfWalls = useDesign((s) => s.config.options.halfWalls);
  const base = useDesign((s) => s.config.background.base.hex);
  const eave = box.min.y;
  const half = (box.max.x - box.min.x) / 2;
  const color = useMemo(() => new Color(base), [base]);

  const count = sideWalls.startsWith('3') ? 3 : sideWalls.startsWith('1') ? 1 : 0;
  const sides: ('back' | 'left' | 'right')[] = count === 3 ? ['back', 'left', 'right'] : count === 1 ? ['back'] : [];
  const halves = halfWalls !== 'none' ? (['left', 'right'] as const) : [];

  const wall = (key: string, side: 'back' | 'left' | 'right', height: number, offset: number) => {
    const sx = side === 'left' ? -1 : side === 'right' ? 1 : 0;
    const pos: [number, number, number] = side === 'back' ? [0, height / 2, -(half + offset)] : [sx * (half + offset), height / 2, 0];
    return (
      <mesh key={key} position={pos} rotation={[0, side === 'back' ? 0 : Math.PI / 2, 0]}>
        <planeGeometry args={[half * 2, height]} />
        <meshStandardMaterial color={color} side={DoubleSide} roughness={0.8} />
      </mesh>
    );
  };

  return (
    <>
      {sides.map((s) => wall(`full-${s}`, s, eave, 0.005))}
      {halves.map((s) => wall(`half-${s}`, s, eave * 0.5, 0.02))}
    </>
  );
}

function TentModel({ url }: { url: string }) {
  const { product, bridge } = useConfigurator();
  const { invalidate } = useThree();
  const gltf = useGLTF(url, false, true);
  const pkg = useDesign((s) => s.config.options.package);
  const base = useDesign((s) => s.config.background.base.hex);

  const { scene, materials, box } = useMemo(() => {
    const root = gltf.scene.clone(true) as Group;
    const mats: Record<string, MeshStandardMaterial[]> = {};
    root.traverse((o: Object3D) => {
      const mesh = o as Mesh;
      if (!mesh.isMesh) return;
      const m = (mesh.material as MeshStandardMaterial).clone();
      mesh.material = m;
      (mats[m.name] ??= []).push(m);
    });
    return { scene: root, materials: mats, box: new Box3().setFromObject(root) };
  }, [gltf]);

  const fabricBox = useMemo(() => {
    const b = new Box3();
    scene.traverse((o) => {
      const mesh = o as Mesh;
      if (mesh.isMesh && (mesh.material as MeshStandardMaterial).name === product.binding.printableMaterial) b.expandByObject(mesh);
    });
    return b;
  }, [scene, product]);

  useEffect(() => {
    for (const m of materials[product.binding.printableMaterial] ?? []) {
      m.map = bridge.texture;
      m.color.set('#ffffff');
      m.needsUpdate = true;
    }
  }, [materials, bridge, product]);

  useEffect(() => {
    for (const m of materials[product.binding.innerMaterial] ?? []) m.color.set(base);
    invalidate();
  }, [materials, base, product, invalidate]);

  useEffect(() => {
    const lit = pkg === 'light-frame';
    for (const name of product.binding.frameMaterials)
      for (const m of materials[name] ?? []) {
        m.emissive.set(lit ? '#ffd27a' : '#000000');
        m.emissiveIntensity = lit ? 0.9 : 0;
      }
    invalidate();
  }, [materials, pkg, product, invalidate]);

  useEffect(() => {
    const off = bridge.subscribe(invalidate);
    return () => {
      off();
    };
  }, [bridge, invalidate]);

  useEffect(() => {
    scene.traverse((o) => {
      const mesh = o as Mesh;
      if (mesh.isMesh && product.binding.frameMaterials.includes((mesh.material as MeshStandardMaterial).name))
        mesh.visible = pkg !== 'canopy-only';
    });
    invalidate();
  }, [scene, pkg, product, invalidate]);

  return (
    <>
      <primitive object={scene} />
      <Walls box={fabricBox} />
      <Rig box={box} />
    </>
  );
}

/** Camera presets + capture API, bound to the model's bounding box. */
function Rig({ box }: { box: Box3 }) {
  const { camera, gl, scene, invalidate } = useThree();
  const controls = useRef<OrbitControlsImpl>(null);
  const { viewer } = useConfigurator();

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
    viewer.current = {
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
      viewer.current = null;
    };
  }, [camera, gl, scene, target, dist, viewer, invalidate]);

  return <OrbitControls ref={controls} makeDefault enableDamping={false} minDistance={dist * 0.4} maxDistance={dist * 2.2} maxPolarAngle={Math.PI * 0.52} target={target} />;
}

export default function Viewer3D() {
  const configurator = useConfigurator();
  const { product } = configurator;
  const Bridge = useContextBridge(ConfiguratorContext);
  const size = useDesign((s) => s.config.options[product.modelOption]);
  const url = product.models[size].url;

  return (
    <Canvas frameloop="demand" dpr={[1, 2]} camera={{ fov: 35, near: 0.05, far: 60 }} gl={{ antialias: true }}>
      <Bridge>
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
      </Bridge>
    </Canvas>
  );
}
