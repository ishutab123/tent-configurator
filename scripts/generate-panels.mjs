// Extracts printable canopy panels (UV islands grouped by side/kind) from the ORIGINAL tent GLBs.
// Usage: node scripts/generate-panels.mjs <glbDir> <out.json> [svgPreviewDir]
import fs from 'node:fs';
import path from 'node:path';

const [, , inputDir, outFile, previewDir] = process.argv;

const MODELS = {
  'tent-5': 'Tent_5_5.glb',
  'tent-6-5': 'Tent 6.5_6.5.glb',
  'tent-8': 'Tent_8_8.glb',
};

const COMP = { 5126: [4, 'readFloatLE'], 5123: [2, 'readUInt16LE'], 5125: [4, 'readUInt32LE'] };
const NUM = { SCALAR: 1, VEC2: 2, VEC3: 3 };

function readAccessor(j, bin, idx) {
  const a = j.accessors[idx];
  const bv = j.bufferViews[a.bufferView];
  const [size, fn] = COMP[a.componentType];
  const n = NUM[a.type];
  const stride = bv.byteStride || size * n;
  const out = [];
  for (let i = 0; i < a.count; i++) {
    const o = (bv.byteOffset || 0) + (a.byteOffset || 0) + i * stride;
    const v = [];
    for (let c = 0; c < n; c++) v.push(bin[fn](o + c * size));
    out.push(n === 1 ? v[0] : v);
  }
  return out;
}

function analyze(file) {
  const b = fs.readFileSync(file);
  const len = b.readUInt32LE(12);
  const j = JSON.parse(b.subarray(20, 20 + len).toString());
  const bin = b.subarray(20 + len + 8);
  const fabricMat = j.materials.findIndex((m) => m.name === 'fabric_Mat');
  const prim = j.meshes.flatMap((m) => m.primitives).find((p) => p.material === fabricMat);
  const P = readAccessor(j, bin, prim.attributes.POSITION);
  const U = readAccessor(j, bin, prim.attributes.TEXCOORD_0);
  const I = prim.indices !== undefined ? readAccessor(j, bin, prim.indices) : P.map((_, i) => i);

  const parent = P.map((_, i) => i);
  const find = (x) => (parent[x] === x ? x : (parent[x] = find(parent[x])));
  const tris = [];
  for (let i = 0; i < I.length; i += 3) {
    tris.push([I[i], I[i + 1], I[i + 2]]);
    parent[find(I[i])] = find(I[i + 1]);
    parent[find(I[i])] = find(I[i + 2]);
  }
  const groups = new Map();
  for (const t of tris) {
    const r = find(t[0]);
    if (!groups.has(r)) groups.set(r, []);
    groups.get(r).push(t);
  }
  const minY = Math.min(...P.map((p) => p[1]));
  const maxY = Math.max(...P.map((p) => p[1]));
  const islands = [...groups.values()].map((ts) => {
    const verts = [...new Set(ts.flat())];
    const c = [0, 1, 2].map((d) => verts.reduce((s, v) => s + P[v][d], 0) / verts.length);
    const f = (g) => g(...verts.map((v) => U[v][0]));
    const h = (g) => g(...verts.map((v) => U[v][1]));
    const y = (g) => g(...verts.map((v) => P[v][1]));
    return { ts, c, uMin: f(Math.min), uMax: f(Math.max), vMin: h(Math.min), vMax: h(Math.max), yMin: y(Math.min), yMax: y(Math.max), tris: ts.length };
  });
  const width = Math.max(...P.map((p) => p[0])) - Math.min(...P.map((p) => p[0]));
  return { U, islands, minY, maxY, width };
}

// Design space: 1000x1000 units == full UV square. glTF UV origin is top-left, so y = v * 1000.
const SPACE = 1000;

function hull(points) {
  const pts = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lower = [];
  for (const p of pts) {
    while (lower.length >= 2 && cross(lower.at(-2), lower.at(-1), p) <= 0) lower.pop();
    lower.push(p);
  }
  const upper = [];
  for (const p of pts.reverse()) {
    while (upper.length >= 2 && cross(upper.at(-2), upper.at(-1), p) <= 0) upper.pop();
    upper.push(p);
  }
  return [...lower.slice(0, -1), ...upper.slice(0, -1)];
}

function areaCentroid(poly) {
  let a = 0, cx = 0, cy = 0;
  for (let i = 0; i < poly.length; i++) {
    const [x0, y0] = poly[i];
    const [x1, y1] = poly[(i + 1) % poly.length];
    const f = x0 * y1 - x1 * y0;
    a += f;
    cx += (x0 + x1) * f;
    cy += (y0 + y1) * f;
  }
  a /= 2;
  return [cx / (6 * a), cy / (6 * a)];
}

const SIDES = {
  front: { label: 'Front', test: (c) => Math.abs(c[2]) >= Math.abs(c[0]) && c[2] > 0 },
  back: { label: 'Back', test: (c) => Math.abs(c[2]) >= Math.abs(c[0]) && c[2] < 0 },
  right: { label: 'Right', test: (c) => Math.abs(c[0]) > Math.abs(c[2]) && c[0] > 0 },
  left: { label: 'Left', test: (c) => Math.abs(c[0]) > Math.abs(c[2]) && c[0] < 0 },
};

const rect = (x, y, w, h) => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
const r1 = (n) => Math.round(n * 10) / 10;

/**
 * Side/half walls are flat planes added by the viewer (not in the GLB). They get printable areas in
 * the unused corners of the UV square, sized to the wall's real aspect ratio, so they share the
 * single design texture with the canopy. The viewer maps each wall plane's UVs onto its rectangle.
 */
function wallPanels(canopy, wallWidth, eave) {
  const GAP = 8;
  const boxes = canopy.map((p) => {
    const xs = p.polygon.map((q) => q[0]), ys = p.polygon.map((q) => q[1]);
    return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
  });
  // Largest corner square clear of every canopy panel, measured from each of the four corners.
  const corner = (dist) => Math.min(...boxes.map((b) => Math.max(...dist(b))));
  const s = Math.min(
    corner(([x0, y0]) => [x0, y0]),
    corner(([, y0, x1]) => [SPACE - x1, y0]),
    corner(([x0, , , y1]) => [x0, SPACE - y1]),
    corner(([, , x1, y1]) => [SPACE - x1, SPACE - y1]),
  ) - 2 * GAP;
  const w = Math.floor(s);
  const h = Math.floor((s * eave) / wallWidth);
  const hh = Math.floor(h / 2);
  const far = SPACE - GAP - w;
  const defs = [
    ['back', 'wall', 'Back Wall', rect(GAP, GAP, w, h)],
    ['right', 'wall', 'Right Wall', rect(far, GAP, w, h)],
    ['left', 'wall', 'Left Wall', rect(GAP, SPACE - GAP - h, w, h)],
    ['left', 'half-wall', 'Left Half Wall', rect(far, SPACE - GAP - 2 * hh - GAP / 2, w, hh)],
    ['right', 'half-wall', 'Right Half Wall', rect(far, SPACE - GAP - hh, w, hh)],
  ];
  return defs.map(([side, kind, label, polygon]) => ({
    id: `${kind}-${side}`,
    side,
    kind,
    label,
    polygon,
    center: [r1(polygon[0][0] + w / 2), r1(polygon[0][1] + (polygon[2][1] - polygon[0][1]) / 2)],
    rotation: 0,
    width: w,
    height: polygon[2][1] - polygon[0][1],
  }));
}

function buildPanels(file) {
  const { U, islands, minY, width } = analyze(file);
  const radius = (s) => Math.hypot(s.c[0], s.c[2]);
  const maxR = Math.max(...islands.map(radius));
  const panels = [];
  for (const [side, def] of Object.entries(SIDES)) {
    for (const kind of ['peak', 'valance']) {
      const group = islands.filter((s) => def.test(s.c) && (radius(s) < maxR * 0.8) === (kind === 'peak'));
      const verts = group.flatMap((s) => s.ts.flat());
      const pts = [...new Set(verts)].map((v) => [U[v][0] * SPACE, U[v][1] * SPACE]);
      const polygon = hull(pts).map((p) => p.map((n) => Math.round(n * 10) / 10));
      const center = areaCentroid(polygon).map((n) => Math.round(n * 10) / 10);
      // Local "up" points toward the tent centre of the UV square (eave at the bottom, apex at the top).
      const dx = SPACE / 2 - center[0];
      const dy = SPACE / 2 - center[1];
      const rotation = Math.round((Math.atan2(dx, -dy) * 180) / Math.PI / 90) * 90;
      const rad = (-rotation * Math.PI) / 180;
      const local = polygon.map(([x, y]) => {
        const px = x - center[0], py = y - center[1];
        return [px * Math.cos(rad) - py * Math.sin(rad), px * Math.sin(rad) + py * Math.cos(rad)];
      });
      const xs = local.map((p) => p[0]), ys = local.map((p) => p[1]);
      panels.push({
        id: `${side}-${kind}`,
        side,
        kind,
        label: `${def.label} ${kind === 'peak' ? 'Peak' : 'Valance'}`,
        polygon,
        center,
        rotation,
        width: Math.round(Math.max(...xs) - Math.min(...xs)),
        height: Math.round(Math.max(...ys) - Math.min(...ys)),
      });
    }
  }
  return [...panels, ...wallPanels(panels, width, minY)];
}

const result = {};
for (const [id, name] of Object.entries(MODELS)) {
  result[id] = buildPanels(path.join(inputDir, name));
  console.log(id, result[id].map((p) => `${p.id}[${p.width}x${p.height} r${p.rotation}]`).join(' '));
}

if (outFile) fs.writeFileSync(outFile, JSON.stringify(result, null, 1) + '\n');

if (previewDir) {
  fs.mkdirSync(previewDir, { recursive: true });
  const colors = ['#e74c3c', '#3498db', '#2ecc71', '#f1c40f', '#9b59b6', '#e67e22', '#1abc9c', '#34495e'];
  for (const [id, panels] of Object.entries(result)) {
    let svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${SPACE} ${SPACE}" width="800" height="800"><rect width="${SPACE}" height="${SPACE}" fill="#fff"/>`;
    panels.forEach((p, k) => {
      svg += `<polygon points="${p.polygon.map((q) => q.join(',')).join(' ')}" fill="${colors[k]}" fill-opacity="0.5" stroke="#000"/>`;
      svg += `<text transform="translate(${p.center.join(' ')}) rotate(${p.rotation})" font-size="22" text-anchor="middle">${p.id}</text>`;
    });
    fs.writeFileSync(path.join(previewDir, `${id}.svg`), svg + '</svg>');
  }
}
