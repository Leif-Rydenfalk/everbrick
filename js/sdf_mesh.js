// Everbrick Blood WASM v3.0 SDF Mesh Baker, Compound Hulls, Mechanical Ports & Debug Overlays.
// Calls Blood WASM linear-memory ABI when v3.0 is loaded, with full procedural JS fallback for all 32 LEGO families.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { engine, wasmReady, wasmBuf } from './kernel.js';
import { COLORS, FQ, centre, makeStudGeo } from './parts.js';
import { resolveCatalogPart } from './catalog_db.js';
import { PL } from './util.js';

// Tint codes returned by Blood WASM eb_bake_part_mesh:
// 0=main ABS, 1=dark trim/rubber, 2=translucent polycarbonate, 3=metal, 4=glow
const TINT_DARK  = new THREE.Color(0x2b3035);
const TINT_TRANS = new THREE.Color(0x9ad8f0);
const TINT_METAL = new THREE.Color(0xb9bfc4);
const TINT_GLOW  = new THREE.Color(0xffe8a6);

// Lazy palette cache (avoids touching COLORS during circular module init)
let _colObjs = null;
function colorObj(idx) {
  if (!_colObjs) _colObjs = COLORS.map(c => new THREE.Color(c[1]));
  const i = ((idx | 0) % _colObjs.length + _colObjs.length) % _colObjs.length;
  return _colObjs[i];
}
function colorMeta(idx) {
  const i = ((idx | 0) % COLORS.length + COLORS.length) % COLORS.length;
  return COLORS[i];
}

// Lazy shared stud geometry for JS fallback mesh baking
let _studGeo = null;
function studGeo() {
  if (!_studGeo) {
    const g = makeStudGeo(10);
    _studGeo = g.index ? g.toNonIndexed() : g;
  }
  return _studGeo;
}

// Simple LRU cache backed by Map insertion order
class LRUCache {
  constructor(limit = 256) {
    this.limit = limit;
    this.map = new Map();
  }
  get(key) {
    if (!this.map.has(key)) return undefined;
    const val = this.map.get(key);
    this.map.delete(key);
    this.map.set(key, val);
    return val;
  }
  set(key, val) {
    if (this.map.has(key)) this.map.delete(key);
    else if (this.map.size >= this.limit) {
      const oldest = this.map.keys().next().value;
      this.map.delete(oldest);
    }
    this.map.set(key, val);
    return val;
  }
}

const meshCache = new LRUCache(256);
const hullCache = new LRUCache(512);
const portCache = new LRUCache(512);

// Normalize spec from resolveCatalogPart, raw ABI object, or Workbench part
export function normalizeSpec(spec) {
  if (!spec) return { kind: 0, w: 2, h: 3, l: 2, p0: 0, p1: 0 };
  const s = spec.s;
  return {
    kind: Math.max(0, Math.min(31, (spec.kind ?? 0) | 0)),
    w: Math.max(1, (spec.w ?? (s ? s[0] : 2)) | 0),
    h: Math.max(1, (spec.h_plates ?? spec.h ?? (s ? s[1] : 3)) | 0),
    l: Math.max(1, (spec.l ?? (s ? s[2] : 2)) | 0),
    p0: (spec.param0 ?? spec.p0 ?? 0) | 0,
    p1: (spec.param1 ?? spec.p1 ?? 0) | 0,
  };
}

const specKey = (ns, lod = null) =>
  lod === null
    ? `${ns.kind}|${ns.w}|${ns.h}|${ns.l}|${ns.p0}|${ns.p1}`
    : `${ns.kind}|${ns.w}|${ns.h}|${ns.l}|${ns.p0}|${ns.p1}|${lod}`;

// ---- Blood WASM v3.0 SDF point & normal queries ----
export function samplePartSdf(spec, px, py, pz) {
  const ns = normalizeSpec(spec);
  if (wasmReady && typeof engine.eb_part_sdf === 'function') {
    return engine.eb_part_sdf(ns.kind, ns.w, ns.h, ns.l, ns.p0, ns.p1, px, py, pz);
  }
  const hull = getPartHull(ns);
  let best = Infinity;
  for (const b of hull.boxes) {
    const dx = Math.abs(px - b.c[0]) - b.h[0];
    const dy = Math.abs(py - b.c[1]) - b.h[1];
    const dz = Math.abs(pz - b.c[2]) - b.h[2];
    const out = Math.hypot(Math.max(dx, 0), Math.max(dy, 0), Math.max(dz, 0));
    const ins = Math.min(Math.max(dx, dy, dz), 0);
    const d = out + ins;
    if (d < best) best = d;
  }
  return best;
}

export function samplePartSdfNormal(spec, px, py, pz) {
  const ns = normalizeSpec(spec);
  if (wasmReady && typeof engine.eb_part_sdf_normal === 'function') {
    const dnSlot = wasmBuf('sdf_dn', Float64Array, 4);
    engine.eb_part_sdf_normal(ns.kind, ns.w, ns.h, ns.l, ns.p0, ns.p1, px, py, pz, dnSlot.ptr, 4);
    const v = wasmBuf('sdf_dn', Float64Array, 4).view;
    return { d: v[0], n: [v[1], v[2], v[3]] };
  }
  const e = 1e-3;
  const d = samplePartSdf(ns, px, py, pz);
  const nx = samplePartSdf(ns, px + e, py, pz) - samplePartSdf(ns, px - e, py, pz);
  const ny = samplePartSdf(ns, px, py + e, pz) - samplePartSdf(ns, px, py - e, pz);
  const nz = samplePartSdf(ns, px, py, pz + e) - samplePartSdf(ns, px, py, pz - e);
  const len = Math.hypot(nx, ny, nz) || 1;
  return { d, n: [nx / len, ny / len, nz / len] };
}

// ---- Compound Collision Hulls (Blood WASM eb_part_bounds_hull + JS fallback) ----
export function getPartHull(spec) {
  const ns = normalizeSpec(spec);
  const key = specKey(ns);
  const hit = hullCache.get(key);
  if (hit) return hit;

  if (wasmReady && typeof engine.eb_part_bounds_hull === 'function') {
    const aabbSlot = wasmBuf('hull_aabb', Float64Array, 6);
    const boxesSlot = wasmBuf('hull_boxes', Float64Array, 56);
    const count = engine.eb_part_bounds_hull(
      ns.kind, ns.w, ns.h, ns.l, ns.p0, ns.p1,
      aabbSlot.ptr, 6, boxesSlot.ptr, 56
    ) >>> 0;
    const aabbView = wasmBuf('hull_aabb', Float64Array, 6).view;
    const boxesView = wasmBuf('hull_boxes', Float64Array, 56).view;
    const nBoxes = Math.max(1, Math.min(8, count));
    const boxes = [];
    for (let i = 0; i < nBoxes; i++) {
      const o = i * 7;
      boxes.push({
        c: [boxesView[o], boxesView[o + 1], boxesView[o + 2]],
        h: [boxesView[o + 3], boxesView[o + 4], boxesView[o + 5]],
        flags: boxesView[o + 6] | 0,
      });
    }
    const res = {
      aabb: [aabbView[0], aabbView[1], aabbView[2], aabbView[3], aabbView[4], aabbView[5]],
      boxes,
    };
    return hullCache.set(key, res);
  }

  return hullCache.set(key, fallbackHull(ns));
}

function fallbackHull({ kind, w, h, l }) {
  const Hh = h * PL;
  const hw = w * 0.5, hh = Hh * 0.5, hl = l * 0.5;
  const aabb = [-hw, -hh, -hl, hw, hh, hl];
  const boxes = [];
  const push = (cx, cy, cz, hx, hy, hz, flags = 1) =>
    boxes.push({ c: [cx, cy, cz], h: [Math.max(0.04, hx), Math.max(0.04, hy), Math.max(0.04, hz)], flags });

  switch (kind) {
    case 3: { // Slope (2 stepped boxes: full base + upper back)
      push(0, -hh * 0.5, 0, hw - 0.015, hh * 0.5, hl - 0.015, 1);
      push(0, hh * 0.45, -hl * 0.45, hw - 0.015, hh * 0.5, hl * 0.52, 1);
      break;
    }
    case 4: { // Inverted Slope
      push(0, hh * 0.5, 0, hw - 0.015, hh * 0.5, hl - 0.015, 1);
      push(0, -hh * 0.45, -hl * 0.45, hw - 0.015, hh * 0.5, hl * 0.52, 1);
      break;
    }
    case 5: { // Curved Slope
      push(0, -hh * 0.55, 0, hw - 0.015, hh * 0.45, hl - 0.015, 1);
      push(0, hh * 0.15, -hl * 0.2, hw - 0.015, hh * 0.45, hl * 0.72, 1);
      push(0, hh * 0.65, -hl * 0.55, hw - 0.015, hh * 0.32, hl * 0.42, 1);
      break;
    }
    case 6: { // Wedge
      push(0, 0, -hl * 0.35, hw - 0.015, hh - 0.01, hl * 0.62, 1);
      push(-hw * 0.25, 0, hl * 0.45, hw * 0.68, hh - 0.01, hl * 0.52, 1);
      break;
    }
    case 7: { // Arch (left pillar, right pillar, top lintel)
      const pw = Math.min(0.45, hw * 0.35);
      const lh = Math.min(PL, hh * 0.45);
      push(-(hw - pw), -lh * 0.5, 0, pw, hh - lh * 0.5, hl - 0.015, 1);
      push(+(hw - pw), -lh * 0.5, 0, pw, hh - lh * 0.5, hl - 0.015, 1);
      push(0, hh - lh, 0, hw - 0.015, lh, hl - 0.015, 1);
      break;
    }
    case 10: { // Cone (base + tapered upper)
      push(0, -hh * 0.45, 0, hw * 0.92, hh * 0.52, hl * 0.92, 1);
      push(0, hh * 0.45, 0, hw * 0.52, hh * 0.5, hl * 0.52, 1);
      break;
    }
    case 11: { // Dome
      push(0, -hh * 0.35, 0, hw * 0.95, hh * 0.62, hl * 0.95, 1);
      push(0, hh * 0.45, 0, hw * 0.72, hh * 0.48, hl * 0.72, 1);
      break;
    }
    case 12: { // Corner L (2 orthogonal legs)
      push(0, 0, -hl + 0.5, hw - 0.015, hh - 0.01, 0.485, 1);
      push(-hw + 0.5, 0, 0.5, 0.485, hh - 0.01, Math.max(0.25, hl - 0.5), 1);
      break;
    }
    case 15: { // Technic Axle
      push(0, 0, 0, 0.28, 0.28, hl - 0.015, 2);
      break;
    }
    case 16: { // Technic Pin
      push(0, 0, 0, 0.30, 0.30, hl - 0.015, 2);
      break;
    }
    case 17: { // Technic Gear (core disc + 2 crossed OBBs approximating circle)
      const r = Math.min(hw, hh) * 0.92;
      push(0, 0, 0, r * 0.78, r, Math.min(hl, 0.35), 4);
      push(0, 0, 0, r, r * 0.78, Math.min(hl, 0.35), 4);
      break;
    }
    case 21: { // SNOT Bracket (plate base + vertical front face)
      push(0, hh - PL * 0.5, 0, hw - 0.015, PL * 0.5, hl - 0.015, 1);
      push(0, -PL * 0.5, hl - 0.14, hw - 0.015, Math.max(PL * 0.5, hh - PL * 0.5), 0.14, 1);
      break;
    }
    case 23: { // Window Frame (4 rails)
      const t = 0.18;
      push(0, hh - t, 0, hw - 0.015, t, hl - 0.015, 1);
      push(0, -hh + t, 0, hw - 0.015, t, hl - 0.015, 1);
      push(-hw + t, 0, 0, t, hh - t * 2, hl - 0.015, 1);
      push(hw - t, 0, 0, t, hh - t * 2, hl - 0.015, 1);
      break;
    }
    case 24: { // Canopy (base rim + sloped transparent shell)
      push(0, -hh + PL * 0.4, 0, hw - 0.02, PL * 0.4, hl - 0.02, 1);
      push(0, PL * 0.3, -hl * 0.12, hw * 0.9, hh - PL * 0.4, hl * 0.82, 8);
      break;
    }
    case 25:
    case 26: { // Wheel / Tire (octagonal pair of boxes along X axle)
      const r = Math.min(hh, hl) * 0.96;
      push(0, 0, 0, hw * 0.92, r * 0.76, r, 4);
      push(0, 0, 0, hw * 0.92, r, r * 0.76, 4);
      break;
    }
    case 28: { // Panel (thin perimeter walls + base plate)
      push(0, -hh + PL * 0.4, 0, hw - 0.015, PL * 0.4, hl - 0.015, 1);
      push(0, 0, -hl + 0.12, hw - 0.015, hh - 0.01, 0.12, 1);
      break;
    }
    case 30: { // Dish
      push(0, -hh * 0.35, 0, hw * 0.95, hh * 0.45, hl * 0.95, 1);
      push(0, hh * 0.35, 0, hw * 0.62, hh * 0.45, hl * 0.62, 1);
      break;
    }
    default: {
      push(0, 0, 0, hw - 0.015, hh - 0.01, hl - 0.015, 1);
      break;
    }
  }
  return { aabb, boxes };
}

// ---- Mechanical Connection Ports (Blood WASM eb_part_ports + JS fallback) ----
// Port types: 0:Stud, 1:Anti-Stud, 2:SNOT Stud, 3:Pin Hole, 4:Pin Peg,
//             5:Cross Axle, 6:Gear Mesh, 7:Hinge, 8:Ball Joint, 9:Turntable, 10:Bar/Clip
export function getPartPorts(spec) {
  const ns = normalizeSpec(spec);
  const key = specKey(ns);
  const hit = portCache.get(key);
  if (hit) return hit;

  if (wasmReady && typeof engine.eb_part_ports === 'function') {
    const portsSlot = wasmBuf('part_ports', Float64Array, 512);
    const count = engine.eb_part_ports(
      ns.kind, ns.w, ns.h, ns.l, ns.p0, ns.p1,
      portsSlot.ptr, 512
    ) >>> 0;
    const v = wasmBuf('part_ports', Float64Array, 512).view;
    const nPorts = Math.min(64, count);
    const ports = [];
    for (let i = 0; i < nPorts; i++) {
      const o = i * 8;
      ports.push({
        p: [v[o], v[o + 1], v[o + 2]],
        d: [v[o + 3], v[o + 4], v[o + 5]],
        type: v[o + 6] | 0,
        param: v[o + 7],
      });
    }
    return portCache.set(key, ports);
  }

  return portCache.set(key, fallbackPorts(ns));
}

function fallbackPorts({ kind, w, h, l, p0 }) {
  const ports = [];
  const Hh = h * PL;
  const hh = Hh * 0.5;
  const add = (px, py, pz, dx, dy, dz, type, param = 0) => {
    if (ports.length < 64) ports.push({ p: [px, py, pz], d: [dx, dy, dz], type, param });
  };
  const addTopGrid = (maxW = w, maxL = l, skipRound = false) => {
    const stepX = maxW > 6 ? Math.ceil(maxW / 4) : 1;
    const stepZ = maxL > 6 ? Math.ceil(maxL / 4) : 1;
    for (let ix = 0; ix < maxW; ix += stepX) {
      for (let iz = 0; iz < maxL; iz += stepZ) {
        const x = ix - w * 0.5 + 0.5;
        const z = iz - l * 0.5 + 0.5;
        if (skipRound && Math.hypot(x, z) + 0.25 > Math.min(w, l) * 0.5) continue;
        add(x, hh, z, 0, 1, 0, 0, 0);
      }
    }
  };
  const addBottomGrid = (maxW = w, maxL = l, skipRound = false) => {
    const stepX = maxW > 4 ? Math.ceil(maxW / 3) : 1;
    const stepZ = maxL > 4 ? Math.ceil(maxL / 3) : 1;
    for (let ix = 0; ix < maxW; ix += stepX) {
      for (let iz = 0; iz < maxL; iz += stepZ) {
        const x = ix - w * 0.5 + 0.5;
        const z = iz - l * 0.5 + 0.5;
        if (skipRound && Math.hypot(x, z) + 0.25 > Math.min(w, l) * 0.5) continue;
        add(x, -hh, z, 0, -1, 0, 1, 0);
      }
    }
  };

  switch (kind) {
    case 0: // Brick
    case 1: // Plate
    case 7: // Arch
    case 23: // Window Frame
    case 31: // Baseplate
      addTopGrid();
      if (kind !== 31) addBottomGrid();
      break;
    case 2: // Tile
    case 29: // Grille
      addBottomGrid();
      break;
    case 3: // Slope (top studs only on back row)
      for (let ix = 0; ix < w; ix++) add(ix - w * 0.5 + 0.5, hh, -l * 0.5 + 0.5, 0, 1, 0, 0, 0);
      addBottomGrid();
      break;
    case 4: // Inverted Slope
      addTopGrid();
      for (let ix = 0; ix < w; ix++) add(ix - w * 0.5 + 0.5, -hh, -l * 0.5 + 0.5, 0, -1, 0, 1, 0);
      break;
    case 5: // Curved Slope
    case 6: // Wedge
    case 24: // Canopy
    case 28: // Panel
      addBottomGrid();
      if (kind === 6) addTopGrid();
      break;
    case 8: // Round Brick
    case 9: // Round Plate
      addTopGrid(w, l, true);
      addBottomGrid(w, l, true);
      break;
    case 10: // Cone
      add(0, hh, 0, 0, 1, 0, 0, 0);
      addBottomGrid(w, l, true);
      break;
    case 11: // Dome
    case 30: // Dish
      add(0, -hh, 0, 0, -1, 0, 1, 0);
      if (kind === 30) add(0, hh, 0, 0, 1, 0, 0, 0);
      break;
    case 12: // Corner L
      for (let ix = 0; ix < w; ix++) {
        for (let iz = 0; iz < l; iz++) {
          if (ix > 0 && iz > 0) continue;
          const x = ix - w * 0.5 + 0.5, z = iz - l * 0.5 + 0.5;
          add(x, hh, z, 0, 1, 0, 0, 0);
          add(x, -hh, z, 0, -1, 0, 1, 0);
        }
      }
      break;
    case 13: { // Technic Brick (top studs + side pin holes)
      addTopGrid();
      const holes = Math.max(1, l - 1);
      for (let i = 0; i < holes; i++) {
        const z = i - (holes - 1) * 0.5;
        add(w * 0.5, 0.04, z, 1, 0, 0, 3, 0);
        add(-w * 0.5, 0.04, z, -1, 0, 0, 3, 0);
      }
      addBottomGrid();
      break;
    }
    case 14: { // Technic Liftarm (beam of pin/axle holes)
      const holes = Math.max(2, l);
      for (let i = 0; i < holes; i++) {
        const z = i - (holes - 1) * 0.5;
        const isAxleEnd = p0 > 0 && (i === 0 || i === holes - 1);
        add(w * 0.5, 0, z, 1, 0, 0, isAxleEnd ? 5 : 3, 0);
        add(-w * 0.5, 0, z, -1, 0, 0, isAxleEnd ? 5 : 3, 0);
      }
      break;
    }
    case 15: // Technic Axle
      add(0, 0, l * 0.5, 0, 0, 1, 5, l);
      add(0, 0, -l * 0.5, 0, 0, -1, 5, l);
      add(0, 0, 0, 0, 0, 1, 5, l);
      break;
    case 16: // Technic Pin
      add(0, 0, l * 0.5, 0, 0, 1, 4, p0 || 1);
      add(0, 0, -l * 0.5, 0, 0, -1, 4, p0 || 1);
      break;
    case 17: { // Technic Gear
      const teeth = p0 || Math.max(8, w * 8);
      const pitchR = Math.max(0.5, teeth / 16);
      add(0, 0, 0, 0, 0, 1, 5, teeth);
      add(pitchR, 0, 0, 1, 0, 0, 6, teeth);
      add(-pitchR, 0, 0, -1, 0, 0, 6, teeth);
      add(0, pitchR, 0, 0, 1, 0, 6, teeth);
      add(0, -pitchR, 0, 0, -1, 0, 6, teeth);
      break;
    }
    case 18: // Hinge
      add(0, hh * 0.6, l * 0.5, 1, 0, 0, 7, 180);
      addBottomGrid();
      break;
    case 19: // Turntable
      add(0, hh, 0, 0, 1, 0, 9, 360);
      addBottomGrid();
      break;
    case 20: // Ball Joint
      add(0, 0, l * 0.5 + 0.25, 0, 0, 1, 8, p0 || 1);
      addTopGrid(w, Math.max(1, l - 1));
      addBottomGrid(w, Math.max(1, l - 1));
      break;
    case 21: { // SNOT Bracket
      addTopGrid();
      addBottomGrid();
      const sides = p0 || 1;
      add(0, 0, l * 0.5, 0, 0, 1, 2, 0);
      if (sides >= 2) add(0, 0, -l * 0.5, 0, 0, -1, 2, 0);
      if (sides >= 4) {
        add(w * 0.5, 0, 0, 1, 0, 0, 2, 0);
        add(-w * 0.5, 0, 0, -1, 0, 0, 2, 0);
      }
      break;
    }
    case 22: // Jumper Plate (centered half-stud offset)
      add(0, hh, 0, 0, 1, 0, 0, 1);
      addBottomGrid();
      break;
    case 25: // Wheel
      add(w * 0.5, 0, 0, 1, 0, 0, 5, 0);
      add(-w * 0.5, 0, 0, -1, 0, 0, 5, 0);
      break;
    case 26: // Tire
      add(0, 0, 0, 1, 0, 0, 3, 0);
      break;
    case 27: // Clip & Bar
      add(0, 0, l * 0.5, 0, 0, 1, 10, p0 || 0);
      if (p0 !== 1) addBottomGrid();
      break;
    default:
      addTopGrid();
      addBottomGrid();
  }
  return ports;
}

// ---- Blood WASM eb_bake_part_mesh + LRU-cached Raw Mesh Baker ----
function bakePartData(spec, lod = 1) {
  const ns = normalizeSpec(spec);
  const key = specKey(ns, lod);
  const hit = meshCache.get(key);
  if (hit) return hit;

  if (wasmReady && typeof engine.eb_bake_part_mesh === 'function') {
    let maxVerts = lod <= 0 ? 32768 : lod === 1 ? 16384 : 8192;
    for (let attempt = 0; attempt < 2; attempt++) {
      const posSlot = wasmBuf('bake_pos', Float32Array, maxVerts * 3);
      const nrmSlot = wasmBuf('bake_nrm', Float32Array, maxVerts * 3);
      const tintSlot = wasmBuf('bake_tint', Uint8Array, maxVerts);
      const cntSlot = wasmBuf('bake_cnt', Uint32Array, 3);
      // Re-fetch pointers after all 4 allocations so none are stale
      const pPtr = wasmBuf('bake_pos', Float32Array, maxVerts * 3).ptr;
      const nPtr = wasmBuf('bake_nrm', Float32Array, maxVerts * 3).ptr;
      const tPtr = wasmBuf('bake_tint', Uint8Array, maxVerts).ptr;
      const cPtr = wasmBuf('bake_cnt', Uint32Array, 3).ptr;

      engine.eb_bake_part_mesh(
        ns.kind, ns.w, ns.h, ns.l, ns.p0, ns.p1, lod | 0,
        pPtr, maxVerts * 3, nPtr, maxVerts * 3, tPtr, maxVerts, cPtr, 3
      );

      const cnt = wasmBuf('bake_cnt', Uint32Array, 3).view;
      const vertCount = cnt[0] >>> 0;
      const triCount = cnt[1] >>> 0;
      const overflow = cnt[2] >>> 0;

      if (overflow && attempt === 0 && maxVerts < 65536) {
        maxVerts = 65536;
        continue;
      }
      if (vertCount > 0 && vertCount <= maxVerts) {
        const pos = wasmBuf('bake_pos', Float32Array, maxVerts * 3).view.slice(0, vertCount * 3);
        const nrm = wasmBuf('bake_nrm', Float32Array, maxVerts * 3).view.slice(0, vertCount * 3);
        const tint = wasmBuf('bake_tint', Uint8Array, maxVerts).view.slice(0, vertCount);
        return meshCache.set(key, { pos, nrm, tint, vertCount, triCount: triCount || (vertCount / 3 | 0) });
      }
      break;
    }
  }

  return meshCache.set(key, fallbackBakePart(ns, lod));
}

// Procedural JS fallback mesh baker covering all 32 LEGO brick families with authentic silhouettes
function fallbackBakePart({ kind, w, h, l, p0 }, lod = 1) {
  const Hh = h * PL;
  const pieces = [];
  const seg = lod >= 2 ? 8 : lod === 1 ? 14 : 20;
  const flat = g => (g.index ? g.toNonIndexed() : g);
  const rbox = (bw, bh, bd, bev = 0.045) =>
    flat(new RoundedBoxGeometry(bw, bh, bd, lod >= 2 ? 1 : 2, Math.min(bev, bw * 0.3, bh * 0.3, bd * 0.3)));
  const cyl = (r1, r2, len, s = seg, open = false) =>
    flat(new THREE.CylinderGeometry(r1, r2, len, s, 1, open));
  const add = (g, tint = 0, x = 0, y = 0, z = 0) => {
    const fg = flat(g);
    if (x || y || z) fg.translate(x, y, z);
    if (!fg.attributes.normal) fg.computeVertexNormals();
    pieces.push([fg, tint]);
  };
  const addStuds = (maxW = w, maxL = l, yTop = Hh * 0.5 - 0.008, skipRound = false) => {
    const sg = studGeo();
    const skip = maxW * maxL > 64; // baseplates: keep vertex count fast
    const stepX = skip ? Math.max(1, Math.floor(maxW / 8)) : 1;
    const stepZ = skip ? Math.max(1, Math.floor(maxL / 8)) : 1;
    for (let ix = 0; ix < maxW; ix += stepX) {
      for (let iz = 0; iz < maxL; iz += stepZ) {
        const x = ix - w * 0.5 + 0.5;
        const z = iz - l * 0.5 + 0.5;
        if (skipRound && Math.hypot(x, z) + 0.28 > Math.min(w, l) * 0.5) continue;
        add(sg.clone(), 0, x, yTop, z);
      }
    }
  };

  switch (kind) {
    case 0: // Brick
    case 1: // Plate
    case 31: // Baseplate
      add(rbox(w - 0.025, Hh - 0.015, l - 0.025, 0.045));
      addStuds();
      break;
    case 2: // Tile (smooth top with micro-groove)
      add(rbox(w - 0.025, Hh - 0.015, l - 0.025, 0.04));
      break;
    case 3: { // Slope
      const s = new THREE.Shape([
        new THREE.Vector2(-l / 2 + 0.01, -Hh / 2 + 0.01),
        new THREE.Vector2(l / 2 - 0.01, -Hh / 2 + 0.01),
        new THREE.Vector2(l / 2 - 0.01, -Hh / 2 + 0.16),
        new THREE.Vector2(-l / 2 + Math.min(0.85, l * 0.45), Hh / 2 - 0.01),
        new THREE.Vector2(-l / 2 + 0.01, Hh / 2 - 0.01),
      ]);
      const g = new THREE.ExtrudeGeometry(s, { depth: w - 0.05, bevelEnabled: true, bevelThickness: 0.02, bevelSize: 0.02, bevelSegments: 1 });
      g.translate(0, 0, -(w - 0.05) * 0.5).rotateY(-Math.PI / 2);
      add(g);
      for (let ix = 0; ix < w; ix++) add(studGeo().clone(), 0, ix - w * 0.5 + 0.5, Hh * 0.5 - 0.01, -l * 0.5 + 0.5);
      break;
    }
    case 4: { // Inverted Slope
      const s = new THREE.Shape([
        new THREE.Vector2(-l / 2 + 0.01, Hh / 2 - 0.01),
        new THREE.Vector2(l / 2 - 0.01, Hh / 2 - 0.01),
        new THREE.Vector2(l / 2 - 0.01, Hh / 2 - 0.18),
        new THREE.Vector2(-l / 2 + Math.min(0.85, l * 0.45), -Hh / 2 + 0.01),
        new THREE.Vector2(-l / 2 + 0.01, -Hh / 2 + 0.01),
      ]);
      const g = new THREE.ExtrudeGeometry(s, { depth: w - 0.05, bevelEnabled: true, bevelThickness: 0.02, bevelSize: 0.02, bevelSegments: 1 });
      g.translate(0, 0, -(w - 0.05) * 0.5).rotateY(-Math.PI / 2);
      add(g);
      addStuds();
      break;
    }
    case 5: { // Curved Slope
      const s = new THREE.Shape();
      s.moveTo(-l / 2 + 0.01, -Hh / 2 + 0.01);
      s.lineTo(l / 2 - 0.01, -Hh / 2 + 0.01);
      s.lineTo(l / 2 - 0.01, -Hh / 2 + 0.14);
      s.quadraticCurveTo(l * 0.12, Hh * 0.48, -l / 2 + 0.01, Hh / 2 - 0.01);
      s.closePath();
      const g = new THREE.ExtrudeGeometry(s, { depth: w - 0.05, curveSegments: 8, bevelEnabled: true, bevelThickness: 0.02, bevelSize: 0.02, bevelSegments: 1 });
      g.translate(0, 0, -(w - 0.05) * 0.5).rotateY(-Math.PI / 2);
      add(g);
      break;
    }
    case 6: { // Wedge
      const s = new THREE.Shape([
        new THREE.Vector2(-w / 2 + 0.01, -l / 2 + 0.01),
        new THREE.Vector2(w / 2 - 0.01, -l / 2 + 0.01),
        new THREE.Vector2(w / 2 - 0.01, l * 0.05),
        new THREE.Vector2(-w * 0.15, l / 2 - 0.01),
        new THREE.Vector2(-w / 2 + 0.01, l / 2 - 0.01),
      ]);
      const g = new THREE.ExtrudeGeometry(s, { depth: Hh - 0.04, bevelEnabled: true, bevelThickness: 0.015, bevelSize: 0.015, bevelSegments: 1 });
      g.rotateX(Math.PI / 2).translate(0, Hh * 0.5 - 0.02, 0);
      add(g);
      break;
    }
    case 7: { // Arch
      const aw = w / 2 - 0.02, ah = Hh / 2 - 0.01, ir = Math.max(0.25, aw - 0.55);
      const path = new THREE.Shape();
      path.moveTo(-aw, -ah);
      path.lineTo(-ir, -ah);
      path.bezierCurveTo(-ir, ah * 0.85, ir, ah * 0.85, ir, -ah);
      path.lineTo(aw, -ah);
      path.lineTo(aw, ah);
      path.lineTo(-aw, ah);
      path.closePath();
      const g = new THREE.ExtrudeGeometry(path, { depth: l - 0.04, curveSegments: 10, bevelEnabled: true, bevelThickness: 0.02, bevelSize: 0.02, bevelSegments: 1 });
      g.translate(0, 0, -(l - 0.04) * 0.5);
      add(g);
      addStuds();
      break;
    }
    case 8: // Round Brick
    case 9: // Round Plate
      add(cyl(w * 0.485, w * 0.485, Hh - 0.015, seg));
      addStuds(w, l, Hh * 0.5 - 0.008, true);
      break;
    case 10: // Cone
      add(cyl(w * 0.24, w * 0.48, Hh - 0.02, seg));
      add(studGeo().clone(), 0, 0, Hh * 0.5 - 0.01, 0);
      break;
    case 11: { // Dome
      const sp = new THREE.SphereGeometry(w * 0.485, seg, Math.max(6, seg >> 1), 0, Math.PI * 2, 0, Math.PI * 0.5);
      sp.scale(1, (Hh - 0.02) / (w * 0.485), l / w);
      add(sp, 0, 0, -Hh * 0.5 + 0.01, 0);
      add(cyl(w * 0.485, w * 0.485, Math.min(0.18, Hh * 0.25), seg), 0, 0, -Hh * 0.5 + Math.min(0.09, Hh * 0.125), 0);
      break;
    }
    case 12: { // Corner L
      add(rbox(w - 0.025, Hh - 0.015, 0.975, 0.04), 0, 0, 0, -l * 0.5 + 0.5);
      if (l > 1) add(rbox(0.975, Hh - 0.015, l - 1.025, 0.04), 0, -w * 0.5 + 0.5, 0, 0.5);
      for (let ix = 0; ix < w; ix++) for (let iz = 0; iz < l; iz++) {
        if (ix > 0 && iz > 0) continue;
        add(studGeo().clone(), 0, ix - w * 0.5 + 0.5, Hh * 0.5 - 0.01, iz - l * 0.5 + 0.5);
      }
      break;
    }
    case 13: { // Technic Brick (brick + dark recessed pin hole rims)
      add(rbox(w - 0.025, Hh - 0.015, l - 0.025, 0.045));
      addStuds();
      const holes = Math.max(1, l - 1);
      for (let i = 0; i < holes; i++) {
        const z = i - (holes - 1) * 0.5;
        const rim = cyl(0.31, 0.31, w + 0.01, 10).rotateZ(Math.PI / 2);
        add(rim, 1, 0, 0.04, z);
      }
      break;
    }
    case 14: { // Technic Liftarm (rounded beam with pinhole rings)
      add(rbox(w - 0.06, Hh - 0.04, Math.max(0.4, l - 1), 0.06));
      add(cyl(Hh * 0.48, Hh * 0.48, w - 0.06, 12).rotateZ(Math.PI / 2), 0, 0, 0, (l - 1) * 0.5);
      add(cyl(Hh * 0.48, Hh * 0.48, w - 0.06, 12).rotateZ(Math.PI / 2), 0, 0, 0, -(l - 1) * 0.5);
      for (let i = 0; i < l; i++) {
        const z = i - (l - 1) * 0.5;
        add(cyl(0.28, 0.28, w - 0.01, 10).rotateZ(Math.PI / 2), 1, 0, 0, z);
      }
      break;
    }
    case 15: // Technic Cross Axle
      add(rbox(0.56, 0.19, l - 0.02, 0.025), 1);
      add(rbox(0.19, 0.56, l - 0.02, 0.025), 1);
      break;
    case 16: // Technic Pin
      add(cyl(0.28, 0.28, l - 0.02, 12).rotateX(Math.PI / 2), 0);
      add(cyl(0.35, 0.35, 0.16, 12).rotateX(Math.PI / 2), 1);
      break;
    case 17: { // Technic Gear
      const teeth = p0 || Math.max(8, w * 8);
      const r = Math.min(w, Hh) * 0.48;
      const thick = Math.min(l * 0.62, 0.55);
      add(cyl(Math.max(0.22, r - 0.14), Math.max(0.22, r - 0.14), thick, Math.min(32, teeth)).rotateX(Math.PI / 2), 0);
      add(cyl(Math.max(0.14, r * 0.32), Math.max(0.14, r * 0.32), thick + 0.04, 10).rotateX(Math.PI / 2), 1);
      const nTeeth = Math.min(40, Math.max(8, teeth));
      for (let i = 0; i < nTeeth; i++) {
        const a = (i * Math.PI * 2) / nTeeth;
        const tooth = rbox(0.14, 0.20, thick * 0.9, 0.02).rotateZ(a);
        add(tooth, 0, -Math.sin(a) * (r - 0.08), Math.cos(a) * (r - 0.08), 0);
      }
      break;
    }
    case 18: // Hinge
      add(rbox(w - 0.03, Hh * 0.72, l - 0.03, 0.04), 0, 0, -Hh * 0.14, 0);
      add(cyl(0.26, 0.26, w - 0.06, 10).rotateZ(Math.PI / 2), 1, 0, Hh * 0.22, l * 0.35);
      break;
    case 19: // Turntable
      add(rbox(w - 0.03, Hh * 0.45, l - 0.03, 0.03), 1, 0, -Hh * 0.27, 0);
      add(cyl(w * 0.46, w * 0.46, Hh * 0.5, seg), 0, 0, Hh * 0.22, 0);
      break;
    case 20: // Ball Joint
      add(rbox(w - 0.03, Hh - 0.02, Math.max(0.8, l - 0.4), 0.03), 0, 0, 0, -0.2);
      add(cyl(0.14, 0.14, 0.42, 8).rotateX(Math.PI / 2), 3, 0, 0, l * 0.35);
      add(new THREE.SphereGeometry(0.28, 12, 8), 3, 0, 0, l * 0.5);
      break;
    case 21: // SNOT Bracket
      add(rbox(w - 0.025, Hh - 0.015, l - 0.025, 0.04));
      addStuds();
      add(studGeo().clone().rotateX(Math.PI / 2), 0, 0, 0, l * 0.5 - 0.01);
      if ((p0 || 1) >= 4) {
        add(studGeo().clone().rotateX(-Math.PI / 2), 0, 0, 0, -l * 0.5 + 0.01);
        add(studGeo().clone().rotateZ(-Math.PI / 2), 0, w * 0.5 - 0.01, 0, 0);
        add(studGeo().clone().rotateZ(Math.PI / 2), 0, -w * 0.5 + 0.01, 0, 0);
      }
      break;
    case 22: // Jumper Plate (centered stud)
      add(rbox(w - 0.025, Hh - 0.015, l - 0.025, 0.035));
      add(studGeo().clone(), 0, 0, Hh * 0.5 - 0.01, 0);
      break;
    case 23: { // Window Frame
      const t = 0.24;
      add(rbox(w - 0.025, t, l - 0.025, 0.03), 0, 0, Hh * 0.5 - t * 0.5, 0);
      add(rbox(w - 0.025, t, l - 0.025, 0.03), 0, 0, -Hh * 0.5 + t * 0.5, 0);
      add(rbox(t, Hh - t * 2, l - 0.025, 0.03), 0, -w * 0.5 + t * 0.5, 0, 0);
      add(rbox(t, Hh - t * 2, l - 0.025, 0.03), 0, w * 0.5 - t * 0.5, 0, 0);
      add(rbox(w - t * 2.1, Hh - t * 2.1, 0.08, 0.01), 2);
      addStuds();
      break;
    }
    case 24: { // Canopy
      const g = new THREE.SphereGeometry(0.5, seg, 8, 0, Math.PI * 2, 0, Math.PI * 0.5);
      g.scale(w * 0.96, Hh * 1.65, l * 0.96);
      add(g, 2, 0, -Hh * 0.36, 0);
      add(rbox(w - 0.04, Hh * 0.18, l - 0.04, 0.03), 1, 0, -Hh * 0.42, 0);
      break;
    }
    case 25: // Wheel Rim
      add(cyl(Math.min(Hh, l) * 0.48, Math.min(Hh, l) * 0.48, w * 0.9, seg).rotateZ(Math.PI / 2), 3);
      add(cyl(Math.min(Hh, l) * 0.22, Math.min(Hh, l) * 0.22, w * 0.96, 10).rotateZ(Math.PI / 2), 1);
      break;
    case 26: { // Rubber Tire
      const r = Math.min(Hh, l) * 0.48;
      add(cyl(r, r, w * 0.92, seg).rotateZ(Math.PI / 2), 1);
      add(cyl(r * 0.58, r * 0.58, w * 0.96, 12).rotateZ(Math.PI / 2), 3);
      for (let i = 0; i < 10; i++) {
        const a = (i * Math.PI * 2) / 10;
        const lug = rbox(w * 0.94, 0.11, 0.24, 0.02).rotateX(a);
        add(lug, 1, 0, Math.sin(a) * r, Math.cos(a) * r);
      }
      break;
    }
    case 27: // Clip & Bar
      if (p0 === 1) {
        add(cyl(0.16, 0.16, l - 0.02, 10).rotateX(Math.PI / 2), 0);
      } else {
        add(rbox(w - 0.03, Hh - 0.02, l - 0.03, 0.03));
        add(rbox(0.45, 0.12, 0.36, 0.02), 0, 0, 0.14, l * 0.5 + 0.15);
        add(rbox(0.45, 0.12, 0.36, 0.02), 0, 0, -0.14, l * 0.5 + 0.15);
      }
      break;
    case 28: // Panel
      add(rbox(w - 0.03, PL * 0.8, l - 0.03, 0.03), 0, 0, -Hh * 0.5 + PL * 0.4, 0);
      add(rbox(w - 0.03, Hh - 0.02, 0.22, 0.03), 0, 0, 0, -l * 0.5 + 0.12);
      break;
    case 29: { // Grille
      add(rbox(w - 0.03, Hh * 0.55, l - 0.03, 0.02), 0, 0, -Hh * 0.22, 0);
      const bars = Math.max(3, Math.round(l * 2));
      for (let i = 0; i < bars; i++) {
        const z = -l * 0.42 + (i / Math.max(1, bars - 1)) * l * 0.84;
        add(rbox(w - 0.08, Hh * 0.48, 0.12, 0.015), 0, 0, Hh * 0.24, z);
      }
      break;
    }
    case 30: // Dish
      add(cyl(w * 0.22, w * 0.49, Hh - 0.02, seg), 0);
      add(studGeo().clone(), 0, 0, Hh * 0.5 - 0.01, 0);
      break;
    default:
      add(rbox(w - 0.025, Hh - 0.015, l - 0.025, 0.045));
      addStuds();
  }

  let totalVerts = 0;
  for (const [g] of pieces) totalVerts += g.attributes.position.count;
  const pos = new Float32Array(totalVerts * 3);
  const nrm = new Float32Array(totalVerts * 3);
  const tint = new Uint8Array(totalVerts);
  let vOff = 0;
  for (const [g, t] of pieces) {
    const pArr = g.attributes.position.array;
    const nArr = g.attributes.normal.array;
    const cnt = g.attributes.position.count;
    pos.set(pArr, vOff * 3);
    nrm.set(nArr, vOff * 3);
    tint.fill(t, vOff, vOff + cnt);
    vOff += cnt;
    g.dispose();
  }
  return { pos, nrm, tint, vertCount: totalVerts, triCount: (totalVerts / 3) | 0 };
}

// Resolve RGB + [glow, metal] for a vertex tint code and ABS color index
function tintProps(tintCode, baseCol, baseGlow, baseMetal) {
  switch (tintCode) {
    case 1: return [TINT_DARK.r,  TINT_DARK.g,  TINT_DARK.b,  0.0, 0.05];
    case 2: return [TINT_TRANS.r, TINT_TRANS.g, TINT_TRANS.b, 0.18, 0.05];
    case 3: return [TINT_METAL.r, TINT_METAL.g, TINT_METAL.b, 0.0, 0.88];
    case 4: return [TINT_GLOW.r,  TINT_GLOW.g,  TINT_GLOW.b,  1.25, 0.0];
    default: return [baseCol.r, baseCol.g, baseCol.b, baseGlow, baseMetal];
  }
}

// ---- Public API: THREE.BufferGeometry matching partMat in render.js ----
export function getPartGeometry(spec, colorIdx = 0, lod = 1) {
  const baked = bakePartData(spec, lod);
  const { pos, nrm, tint, vertCount } = baked;
  const base = colorObj(colorIdx);
  const meta = colorMeta(colorIdx);
  const baseGlow = meta[2] ? 0.95 : 0.0;
  const baseMetal = (colorIdx === 9 || colorIdx === 10) ? 0.55 : 0.0;

  const col = new Float32Array(vertCount * 3);
  const aX = new Float32Array(vertCount * 2);
  for (let i = 0; i < vertCount; i++) {
    const [r, g, b, gl, mt] = tintProps(tint[i], base, baseGlow, baseMetal);
    const i3 = i * 3, i2 = i * 2;
    col[i3] = r; col[i3 + 1] = g; col[i3 + 2] = b;
    aX[i2] = gl; aX[i2 + 1] = mt;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.setAttribute('aX', new THREE.BufferAttribute(aX, 2));
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

// ---- Public API: Octree 2x2x2 Compound Collision Hull from Arbitrary LDraw Geometries ----
export function fitCompoundHullFromGeometry(geometries) {
  const list = Array.isArray(geometries) ? geometries : geometries ? [geometries] : [];
  let minX = Infinity, minY = Infinity, minZ = Infinity;
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;

  for (const g of list) {
    const p = g?.attributes?.position;
    if (!p) continue;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) continue;
      if (x < minX) minX = x; if (x > maxX) maxX = x;
      if (y < minY) minY = y; if (y > maxY) maxY = y;
      if (z < minZ) minZ = z; if (z > maxZ) maxZ = z;
    }
  }

  if (!Number.isFinite(minX)) {
    return {
      aabb: [-0.5, -0.6, -0.5, 0.5, 0.6, 0.5],
      boxes: [{ c: [0, 0, 0], h: [0.5, 0.6, 0.5], flags: 1 }],
    };
  }

  const aabb = [minX, minY, minZ, maxX, maxY, maxZ];
  const midX = (minX + maxX) * 0.5;
  const midY = (minY + maxY) * 0.5;
  const midZ = (minZ + maxZ) * 0.5;

  // 8 octants (2x2x2)
  const oct = Array.from({ length: 8 }, () => ({
    n: 0,
    minX: Infinity, minY: Infinity, minZ: Infinity,
    maxX: -Infinity, maxY: -Infinity, maxZ: -Infinity,
  }));

  const addSample = (x, y, z) => {
    const idx = (x >= midX ? 1 : 0) | (y >= midY ? 2 : 0) | (z >= midZ ? 4 : 0);
    const o = oct[idx];
    o.n++;
    if (x < o.minX) o.minX = x; if (x > o.maxX) o.maxX = x;
    if (y < o.minY) o.minY = y; if (y > o.maxY) o.maxY = y;
    if (z < o.minZ) o.minZ = z; if (z > o.maxZ) o.maxZ = z;
  };

  for (const g of list) {
    const p = g?.attributes?.position;
    if (!p) continue;
    const idxAttr = g.index;
    const triCount = idxAttr ? (idxAttr.count / 3) | 0 : (p.count / 3) | 0;
    for (let t = 0; t < triCount; t++) {
      const i0 = idxAttr ? idxAttr.getX(t * 3) : t * 3;
      const i1 = idxAttr ? idxAttr.getX(t * 3 + 1) : t * 3 + 1;
      const i2 = idxAttr ? idxAttr.getX(t * 3 + 2) : t * 3 + 2;
      const x0 = p.getX(i0), y0 = p.getY(i0), z0 = p.getZ(i0);
      const x1 = p.getX(i1), y1 = p.getY(i1), z1 = p.getZ(i1);
      const x2 = p.getX(i2), y2 = p.getY(i2), z2 = p.getZ(i2);
      if (!Number.isFinite(x0 + y0 + z0 + x1 + y1 + z1 + x2 + y2 + z2)) continue;
      addSample(x0, y0, z0);
      addSample(x1, y1, z1);
      addSample(x2, y2, z2);
      // Sample triangle centroid + edge midpoints so long thin LDraw faces register in spanned octants
      addSample((x0 + x1 + x2) / 3, (y0 + y1 + y2) / 3, (z0 + z1 + z2) / 3);
      addSample((x0 + x1) * 0.5, (y0 + y1) * 0.5, (z0 + z1) * 0.5);
      addSample((x1 + x2) * 0.5, (y1 + y2) * 0.5, (z1 + z2) * 0.5);
      addSample((x2 + x0) * 0.5, (y2 + y0) * 0.5, (z2 + z0) * 0.5);
    }
  }

  const boxes = [];
  let subVol = 0;
  for (let i = 0; i < 8; i++) {
    const o = oct[i];
    if (!o.n) continue;
    const hx = Math.max(0.02, (o.maxX - o.minX) * 0.5);
    const hy = Math.max(0.02, (o.maxY - o.minY) * 0.5);
    const hz = Math.max(0.02, (o.maxZ - o.minZ) * 0.5);
    boxes.push({
      c: [(o.minX + o.maxX) * 0.5, (o.minY + o.maxY) * 0.5, (o.minZ + o.maxZ) * 0.5],
      h: [hx, hy, hz],
      flags: 1,
    });
    subVol += 8 * hx * hy * hz;
  }

  const fullHx = Math.max(0.02, (maxX - minX) * 0.5);
  const fullHy = Math.max(0.02, (maxY - minY) * 0.5);
  const fullHz = Math.max(0.02, (maxZ - minZ) * 0.5);
  const fullVol = 8 * fullHx * fullHy * fullHz;

  // Collapse to 1 tight AABB if geometry is nearly solid/convex across all octants
  if (!boxes.length || (boxes.length === 8 && fullVol > 0 && subVol / fullVol >= 0.93)) {
    return {
      aabb,
      boxes: [{ c: [midX, midY, midZ], h: [fullHx, fullHy, fullHz], flags: 1 }],
    };
  }
  return { aabb, boxes };
}

// ---- Public API: Crisp Real-Time Collision Hull & Mechanical Port Debug Overlay ----
// Colors: gold=stud, cyan=pin hole/peg, orange=axle, magenta=gear pitch ring, lime=hinge/ball/turntable
const PORT_COLORS = [
  0xffd23f, // 0: Stud (gold)
  0xd99a26, // 1: Anti-Stud (warm gold)
  0xffe95e, // 2: SNOT Stud (bright gold)
  0x2be8ff, // 3: Pin Hole (cyan)
  0x00c2d1, // 4: Pin Peg (deep cyan)
  0xff7b29, // 5: Cross Axle (orange)
  0xff3bd4, // 6: Gear Mesh (magenta)
  0x8cff2e, // 7: Hinge (lime)
  0xa6ff4d, // 8: Ball Joint (bright lime)
  0x5cf26e, // 9: Turntable (lime-green)
  0x7ef9ff, // 10: Bar/Clip (ice cyan)
];

export function buildHullDebugOverlay(hull, ports = []) {
  const group = new THREE.Group();
  group.name = 'HullDebugOverlay';

  // 1. Compound collision sub-boxes (crisp neon-green wireframes)
  if (hull?.boxes?.length) {
    const wireMat = new THREE.LineBasicMaterial({ color: 0x34f57b, transparent: true, opacity: 0.92, depthTest: true });
    const fillMat = new THREE.MeshBasicMaterial({ color: 0x34f57b, transparent: true, opacity: 0.08, depthWrite: false, side: THREE.DoubleSide });
    for (const b of hull.boxes) {
      const bw = Math.max(0.02, b.h[0] * 2);
      const bh = Math.max(0.02, b.h[1] * 2);
      const bd = Math.max(0.02, b.h[2] * 2);
      const boxG = new THREE.BoxGeometry(bw, bh, bd);
      const wire = new THREE.LineSegments(new THREE.EdgesGeometry(boxG), wireMat);
      wire.position.set(b.c[0], b.c[1], b.c[2]);
      wire.renderOrder = 10;
      const fill = new THREE.Mesh(boxG, fillMat);
      fill.position.set(b.c[0], b.c[1], b.c[2]);
      fill.renderOrder = 9;
      group.add(wire, fill);
    }

    // Subtle outer AABB bounds when hull has multiple sub-boxes
    if (hull.boxes.length > 1 && hull.aabb?.length === 6) {
      const [x0, y0, z0, x1, y1, z1] = hull.aabb;
      const ab = new THREE.BoxGeometry(Math.max(0.02, x1 - x0), Math.max(0.02, y1 - y0), Math.max(0.02, z1 - z0));
      const aabbWire = new THREE.LineSegments(
        new THREE.EdgesGeometry(ab),
        new THREE.LineBasicMaterial({ color: 0x1a8f4a, transparent: true, opacity: 0.42 })
      );
      aabbWire.position.set((x0 + x1) * 0.5, (y0 + y1) * 0.5, (z0 + z1) * 0.5);
      ab.dispose();
      group.add(aabbWire);
    }
  }

  // 2. Color-coded connection port pins & gear pitch rings
  const up = new THREE.Vector3(0, 1, 0);
  const dir = new THREE.Vector3();
  const quat = new THREE.Quaternion();
  let gearRingAdded = false;

  for (const pt of ports || []) {
    const type = Math.max(0, Math.min(PORT_COLORS.length - 1, pt.type | 0));
    const col = PORT_COLORS[type];
    dir.set(pt.d[0], pt.d[1], pt.d[2]);
    if (dir.lengthSq() < 1e-6) dir.set(0, 1, 0);
    else dir.normalize();
    quat.setFromUnitVectors(up, dir);

    const pinMat = new THREE.MeshBasicMaterial({ color: col });
    const pinGroup = new THREE.Group();
    pinGroup.position.set(pt.p[0], pt.p[1], pt.p[2]);

    if (type === 6) {
      // Gear Mesh: crisp magenta pitch circle ring + mesh tooth indicator dot
      if (!gearRingAdded) {
        const pitchR = Math.max(0.42, Math.hypot(pt.p[0], pt.p[1], pt.p[2]) || ((pt.param || 16) / 16));
        const ringGeo = new THREE.TorusGeometry(pitchR, 0.032, 8, 36);
        const ring = new THREE.Mesh(ringGeo, pinMat);
        ring.renderOrder = 11;
        group.add(ring);
        gearRingAdded = true;
      }
      const dot = new THREE.Mesh(new THREE.SphereGeometry(0.075, 8, 6), pinMat);
      dot.renderOrder = 11;
      pinGroup.add(dot);
    } else if (type === 3 || type === 9) {
      // Pin Hole (cyan) / Turntable (lime): torus ring oriented around port normal + axis stem
      const ring = new THREE.Mesh(new THREE.TorusGeometry(type === 9 ? 0.42 : 0.22, 0.032, 8, 20), pinMat);
      ring.quaternion.copy(quat).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI / 2, 0, 0)));
      const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.34, 6), pinMat);
      stem.position.copy(dir).multiplyScalar(0.17);
      stem.quaternion.copy(quat);
      pinGroup.add(ring, stem);
    } else if (type === 8) {
      // Ball Joint (lime): sphere socket + directional stem
      const orb = new THREE.Mesh(new THREE.SphereGeometry(0.12, 10, 8), pinMat);
      const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.32, 6), pinMat);
      stem.position.copy(dir).multiplyScalar(0.16);
      stem.quaternion.copy(quat);
      pinGroup.add(orb, stem);
    } else {
      // Stud / Anti-Stud / SNOT / Pin Peg / Cross Axle / Hinge / Clip: pin stem + directional cone head
      const len = type === 5 ? 0.44 : type === 1 ? 0.22 : 0.32;
      const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, len, 6), pinMat);
      stem.position.copy(dir).multiplyScalar(len * 0.5);
      stem.quaternion.copy(quat);
      const head = new THREE.Mesh(new THREE.ConeGeometry(0.085, 0.14, 8), pinMat);
      head.position.copy(dir).multiplyScalar(len + 0.05);
      head.quaternion.copy(quat);
      pinGroup.add(stem, head);
    }

    pinGroup.renderOrder = 11;
    group.add(pinGroup);
  }

  return group;
}

// ---- Public API: Drop a Blood SDF-Baked Catalog Part into parts.js Soup ----
const _vPos = new THREE.Vector3();
const _vNrm = new THREE.Vector3();
const _mat4 = new THREE.Matrix4();
const _nrm3 = new THREE.Matrix3();
const _one = new THREE.Vector3(1, 1, 1);

export function bakeCatalogIntoSoup(soup, p, ox = 0, oy = 0, oz = 0) {
  const spec = p.spec || p.catalogSpec || (p.dat ? resolveCatalogPart(p.dat) : null) || {
    kind: p.kind ?? 0,
    s: p.s ?? [2, 3, 2],
    param0: p.param0 ?? 0,
    param1: p.param1 ?? 0,
  };
  const partWithSize = p.s ? p : { ...p, s: spec.s };
  const baked = bakePartData(spec, p.lod ?? 1);
  const c = (p.x !== undefined && p.y !== undefined && p.z !== undefined)
    ? centre(partWithSize)
    : [0, 0, 0];
  const face = Math.max(0, Math.min(FQ.length - 1, (p.f ?? 0) | 0));
  const q = FQ[face];

  _mat4.compose(_vPos.set(c[0] - ox, c[1] - oy, c[2] - oz), q, _one);
  _nrm3.getNormalMatrix(_mat4);

  const colorIdx = p.c ?? spec.family?.defaultColor ?? 0;
  const base = colorObj(colorIdx);
  const meta = colorMeta(colorIdx);
  const baseGlow = meta[2] ? 0.95 : 0.0;
  const baseMetal = (colorIdx === 9 || colorIdx === 10) ? 0.55 : 0.0;

  const { pos, nrm, tint, vertCount } = baked;
  for (let i = 0; i < vertCount; i++) {
    const i3 = i * 3;
    _vPos.set(pos[i3], pos[i3 + 1], pos[i3 + 2]).applyMatrix4(_mat4);
    soup.p.push(_vPos.x, _vPos.y, _vPos.z);

    _vNrm.set(nrm[i3], nrm[i3 + 1], nrm[i3 + 2]).applyMatrix3(_nrm3).normalize();
    soup.n.push(_vNrm.x, _vNrm.y, _vNrm.z);

    const [r, g, b, gl, mt] = tintProps(tint[i], base, baseGlow, baseMetal);
    soup.c.push(r, g, b);
    soup.x.push(gl, mt);
  }
  return vertCount;
}
