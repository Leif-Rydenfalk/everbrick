// Comprehensive Pure-Node + Blood WASM v3.0 Verification Suite for Everbrick Open-Source LEGO Sets & LDraw Importer.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { engine, wasmReady, wasmBuf } from '../js/kernel.js';
import { classifyVehicleModeDetailed } from '../js/flight_physics.js';
import {
  OPENSETS_CATEGORIES,
  parseLDrawModel,
  materializeSetParts,
  loadOpenSets,
  searchOpenSets,
  ldrawColorToEverbrick,
} from '../js/opensets.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

const VALID_PARTS = {
  brick: { dir: 0, den: 0.5, kind: 0, hint: 0 },
  plate: { dir: 0, den: 0.5, kind: 1, hint: 0 },
  slope: { dir: 0, den: 0.4, kind: 3, hint: 0 },
  tile:  { dir: 0, den: 0.45, kind: 2, hint: 0 },
  round: { dir: 0, den: 0.4, kind: 8, hint: 0 },
  arch:  { dir: 0, den: 0.29, kind: 7, hint: 0 },
  axle:  { dir: 1, den: 0.24, kind: 15, hint: 0 },
  gear:  { dir: 1, den: 0.5, kind: 17, hint: 0 },
  frame: { dir: 0, den: 0.24, kind: 23, hint: 0 },
  armor: { dir: 0, den: 1.1, kind: 28, hint: 0 },
  glass: { dir: 0, den: 0.25, kind: 24, hint: 0 },
  seat:  { dir: 0, den: 0.3, kind: 22, hint: 1 },
  tube:  { dir: 1, den: 0.5, kind: 8, hint: 3 },
  nozzle:{ dir: 1, den: 0.5, kind: 10, hint: 2 },
  tank:  { dir: 1, den: 0.4, kind: 8, hint: 4 },
  cone:  { dir: 1, den: 0.4, kind: 10, hint: 0 },
  screw: { dir: 1, den: 0.8, kind: 10, hint: 5 },
  wheel: { dir: 0, den: 0.5, kind: 25, hint: 0 },
  rotor: { dir: 0, den: 0.2, kind: 1, hint: 6 },
  wing:  { dir: 0, den: 0.3, kind: 6, hint: 7 },
  dish:  { dir: 1, den: 0.4, kind: 30, hint: 0 },
  orb:   { dir: 0, den: 0.5, kind: 11, hint: 0 },
  lamp:  { dir: 0, den: 0.2, kind: 9, hint: 8 },
  grille:{ dir: 1, den: 0.6, kind: 29, hint: 0 },
  crate: { dir: 0, den: 0.3, kind: 0, hint: 9 },
  rod:   { dir: 1, den: 0.2, kind: 27, hint: 0 },
  blade: { dir: 1, den: 0.5, kind: 6, hint: 10 },
  sail:  { dir: 0, den: 0.06, kind: 28, hint: 11 },
};

function dims(p) {
  const [w, h, l] = p.s;
  return p.f === 1 || p.f === 3 ? [l, h, w] : p.f > 3 ? [w, l * 3, Math.max(1, Math.round(h / 3))] : [w, h, l];
}

function overlap(a, b) {
  const d = dims(a), e = dims(b);
  return a.x < b.x + e[0] && b.x < a.x + d[0] && a.y < b.y + e[1] && b.y < a.y + d[1] && a.z < b.z + e[2] && b.z < a.z + d[2];
}

function touching(a, b) {
  const d = dims(a), e = dims(b);
  const o = (p, s, q, t) => Math.min(p + s, q + t) - Math.max(p, q);
  const x = o(a.x, d[0], b.x, e[0]), y = o(a.y, d[1], b.y, e[1]), z = o(a.z, d[2], b.z, e[2]);
  return x >= 0 && y >= 0 && z >= 0 && (x > 0) + (y > 0) + (z > 0) >= 2;
}

function connectedCount(parts) {
  if (!parts.length) return 0;
  const core = parts.find(p => p.id === 'seat') || parts[0];
  const seen = new Set([core]), st = [core];
  while (st.length) {
    const a = st.pop();
    for (const b of parts) if (!seen.has(b) && touching(a, b)) { seen.add(b); st.push(b); }
  }
  return seen.size;
}

// Run Blood WASM v3.0 eb_imagine_assembly in pure Survival mode (CTX_GROUND = 4, intent = 0)
const STRIDE = 16;
function evalBloodImagine(parts, worldCtx = 4) {
  const n = Math.min(parts.length, 4096);
  const pSlot = wasmBuf('os_im_p', Int32Array, Math.max(64, n) * STRIDE);
  const rSlot = wasmBuf('os_im_r', Int32Array, Math.max(64, n) * 2);
  const pwSlot = wasmBuf('os_im_pow', Float64Array, Math.max(64, n));
  const sumSlot = wasmBuf('os_im_sum', Float64Array, 32);

  let maxY = 0;
  for (let i = 0; i < n; i++) {
    const d = dims(parts[i]);
    maxY = Math.max(maxY, (parts[i].y | 0) + (d[1] | 0));
  }
  const buf = pSlot.view;
  for (let i = 0; i < n; i++) {
    const p = parts[i], d = dims(p), meta = VALID_PARTS[p.id] || VALID_PARTS.brick;
    const o = i * STRIDE;
    const elevated = maxY >= 6 && (p.y + d[1] * 0.5) >= maxY * 0.72;
    const kind = p.cat?.kind ?? meta.kind;
    const hint = p.cat ? 0 : meta.hint;
    buf[o] = p.x | 0; buf[o + 1] = p.y | 0; buf[o + 2] = p.z | 0;
    buf[o + 3] = d[0] | 0; buf[o + 4] = d[1] | 0; buf[o + 5] = d[2] | 0;
    buf[o + 6] = p.s[0] | 0; buf[o + 7] = p.s[1] | 0; buf[o + 8] = p.s[2] | 0;
    buf[o + 9] = p.f | 0;
    buf[o + 10] = kind;
    buf[o + 11] = p.c | 0;
    buf[o + 12] = -1; // strictly auto-imagine
    buf[o + 13] = p.cat?.param0 ?? (kind === 17 ? p.s[0] * 8 : 0);
    buf[o + 14] = Math.round(meta.den * 100);
    buf[o + 15] = (elevated ? 2 : 0) | ((hint & 15) << 8);
  }
  const ok = engine.eb_imagine_assembly(
    pSlot.ptr, n * STRIDE, n, 0, worldCtx,
    rSlot.ptr, n * 2, pwSlot.ptr, n, sumSlot.ptr, 32
  );
  assert.equal(ok, 1, 'Blood eb_imagine_assembly must return 1');
  const sum = wasmBuf('os_im_sum', Float64Array, 32).view;
  const roles = wasmBuf('os_im_r', Int32Array, Math.max(64, n) * 2).view;
  const roleSet = new Set();
  for (let i = 0; i < n; i++) roleSet.add(roles[i * 2]);
  return {
    scaleTier: Math.round(sum[0]),
    imagMult: sum[1],
    mass: sum[2],
    thrust: sum[7],
    lift: sum[8],
    wingLift: sum[9],
    dps: sum[10],
    o2: sum[15],
    archetype: Math.round(sum[28]),
    roles: roleSet,
  };
}

function validateParts(parts, label, { allowAabbOverlap = false } = {}) {
  assert.ok(Array.isArray(parts) && parts.length > 0, `${label}: parts must be non-empty`);
  for (let i = 0; i < parts.length; i++) {
    const p = parts[i];
    assert.ok(Object.hasOwn(VALID_PARTS, p.id), `${label}[${i}]: invalid part id "${p.id}"`);
    assert.ok(Number.isInteger(p.x) && Number.isInteger(p.y) && Number.isInteger(p.z), `${label}[${i}]: coords must be finite integers`);
    assert.ok(p.y >= 0, `${label}[${i}]: y must be >= 0, got ${p.y}`);
    assert.ok(Array.isArray(p.s) && p.s.length === 3 && p.s.every(v => Number.isInteger(v) && v >= 1), `${label}[${i}]: invalid size ${JSON.stringify(p.s)}`);
    assert.ok(Number.isInteger(p.c) && p.c >= 0 && p.c <= 17, `${label}[${i}]: color out of bounds ${p.c}`);
    assert.ok(Number.isInteger(p.f) && p.f >= 0 && p.f <= 5, `${label}[${i}]: facing out of bounds ${p.f}`);
    if (p.q !== undefined) {
      assert.ok(Array.isArray(p.q) && p.q.length === 4 && p.q.every(Number.isFinite), `${label}[${i}]: invalid quaternion ${JSON.stringify(p.q)}`);
    }
    assert.equal(p.imagineRole, undefined, `${label}[${i}]: HONESTY VIOLATION — imagineRole must not be embedded`);
  }
  // Zero overlapping bricks on procedural & crisp synthetic models
  // (Real LDraw OMR .mpd files intentionally nest tires over rims, Technic pins inside beams, and SNOT hinges!)
  if (!allowAabbOverlap) {
    for (let i = 0; i < parts.length; i++) {
      for (let j = i + 1; j < parts.length; j++) {
        assert.equal(overlap(parts[i], parts[j]), false, `${label}: overlap between #${i}(${parts[i].id}) and #${j}(${parts[j].id})`);
      }
    }
  }
  // 100% structurally connected
  const conn = connectedCount(parts);
  assert.equal(conn, parts.length, `${label}: expected 100% connected (${parts.length}), got ${conn}`);
}

function modelExtents(parts) {
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (const p of parts) {
    const d = dims(p);
    x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x + d[0]);
    y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y + d[1]);
    z0 = Math.min(z0, p.z); z1 = Math.max(z1, p.z + d[2]);
  }
  return {
    W: x1 - x0,
    H: +((y1 - y0) * 0.4).toFixed(2), // plates * 0.4 = studs height (3 plates = 1.2 studs)
    HPlates: y1 - y0,
    L: z1 - z0,
    minY: y0,
  };
}

// ============================================================================
// 1. Check dataset files, size limits, and >= 2,500 real sets across 10 categories
// ============================================================================
assert.equal(wasmReady, true, 'Blood WASM v3.0 must be active for opensets test suite');

const setsPath = path.join(ROOT, 'data/opensource-sets.json');
const omrPath = path.join(ROOT, 'data/omr-models.json');
assert.ok(fs.existsSync(setsPath), 'data/opensource-sets.json must exist');
assert.ok(fs.existsSync(omrPath), 'data/omr-models.json must exist');

const setsBytes = fs.statSync(setsPath).size;
const omrBytes = fs.statSync(omrPath).size;
assert.ok(setsBytes < 2.5 * 1024 * 1024, `opensource-sets.json (${setsBytes}B) must be < 2.5 MB`);

const ds = await loadOpenSets();
assert.ok(ds.total >= 2500, `Expected >= 2,500 real open-source LEGO sets, got ${ds.total}`);
assert.ok(ds.omrCount >= 15, `Expected >= 15 real LDraw OMR models, got ${ds.omrCount}`);

for (const cat of OPENSETS_CATEGORIES) {
  const n = ds.categoryCounts[cat.id] || 0;
  assert.ok(n >= 15, `Category "${cat.id}" must have >= 15 real sets, got ${n}`);
}

// ============================================================================
// 2. Test LDraw .mpd / .ldr parser (synthetic multi-submodel + all real OMR models)
// ============================================================================
assert.equal(ldrawColorToEverbrick(4), 0, 'LDraw Red (4) -> Tomato (0)');
assert.equal(ldrawColorToEverbrick(14), 2, 'LDraw Yellow (14) -> Sunflower (2)');
assert.equal(ldrawColorToEverbrick(15), 8, 'LDraw White (15) -> Chalk (8)');
assert.equal(ldrawColorToEverbrick(33), 14, 'LDraw Trans-Dark Blue (33) -> Glow Cyan (14)');
assert.equal(ldrawColorToEverbrick(16, 5), 5, 'LDraw Main Color (16) inherits parent color');

// Exact official LDraw top-origin coordinates (y = 0 at TOP face, +Y goes DOWN):
// 3020.dat (2x4 plate, h=8 LDU) at y=0 occupies [0..8] -> Everbrick y=0..1
// 3001.dat (2x4 brick, h=24 LDU) at y=-24 occupies [-24..0] -> Everbrick y=1..4 (flush on top of plate!)
// 2437.dat (3x4 windscreen, h=32 LDU) at y=-56 occupies [-56..-24] -> Everbrick y=4..8 (flush on top of brick!)
// 4868.dat (2x2x5p jet engine, h=40 LDU) at y=-32, z=-40 spans [-32..+8] (flush bottom with plate & rear face of brick!)
// 41769.dat (2x4 wedge plate, 4 studs along local Z) rotated 90deg around Y spans ±40 LDU in X, so at x=±80 it touches 3020.dat flush at x=±40 LDU!
const sampleMpd = `
0 FILE main.ldr
0 Test Multi-Submodel Jet
0 Author: Everbrick Test
1 4 0 0 0 1 0 0 0 1 0 0 0 1 fuselage.ldr
1 15 80 0 0 0 0 1 0 1 0 -1 0 0 wing.ldr
1 15 -80 0 0 0 0 -1 0 1 0 1 0 0 wing.ldr
0 FILE fuselage.ldr
1 16 0 0 0 1 0 0 0 1 0 0 0 1 3020.dat
1 16 0 -24 0 1 0 0 0 1 0 0 0 1 3001.dat
1 33 0 -56 0 1 0 0 0 1 0 0 0 1 2437.dat
1 72 0 -32 -40 -1 0 0 0 1 0 0 0 -1 4868.dat
0 FILE wing.ldr
1 16 0 0 0 1 0 0 0 1 0 0 0 1 41769.dat
`;
const parsedSynthetic = parseLDrawModel(sampleMpd, { alignHint: 'plane' });
assert.equal(parsedSynthetic.submodels, 3, 'Should detect 3 MPD submodels');
assert.equal(parsedSynthetic.parts.length, 6, 'Should materialize all 6 submodel bricks without dropping or duplicating');
validateParts(parsedSynthetic.parts, 'synthetic-mpd', { allowAabbOverlap: false });
const synthExt = modelExtents(parsedSynthetic.parts);
assert.equal(synthExt.HPlates, 8, `Top-origin LDraw stack must be exact 1+3+4=8 plates tall, got ${synthExt.HPlates}`);
assert.ok(synthExt.W >= 8, `Synthetic jet wingspan should be >= 8 studs, got ${synthExt.W}`);

// Verify EVERY real parsed OMR .mpd model in data/omr-models.json (exact un-mangled geometry!)
let omrTotalBricks = 0;
let omrQuatCount = 0;
for (const [id, model] of ds.omrById) {
  validateParts(model.parts, `OMR:${id}`, { allowAabbOverlap: true });
  omrTotalBricks += model.parts.length;
  for (const p of model.parts) if (p.q) omrQuatCount++;
}
assert.ok(omrQuatCount >= 300, `Expected >= 300 non-axis-aligned LDraw quaternions preserved across OMR models, got ${omrQuatCount}`);

// Verify exact un-mangled LDraw silhouette & aspect ratios across iconic OMR models (ZERO pillar-stacking!)
const OMR_SILHOUETTE_CHECKS = [
  { id: '10226-1', label: 'Sopwith Camel',     check: e => e.W > e.L && e.L > e.H && e.W >= 55 && e.H < 26 },
  { id: '10124-1', label: 'Wright Flyer',      check: e => e.W > e.L && e.L > e.H && e.W >= 60 && e.H < 28 },
  { id: '5935-1',  label: 'Island Hopper',     check: e => e.W > e.L && e.L > e.H && e.W >= 36 && e.H < 14 },
  { id: '613-1',   label: 'Biplane',           check: e => e.W > e.L && e.L > e.H && e.W >= 14 && e.H <= 8 },
  { id: '7140-1',  label: 'X-Wing Fighter',    check: e => e.W >= 25 && e.L >= 28 && e.H < 14 },
  { id: '7236-1',  label: 'Police Car',        check: e => e.L > e.W && e.L > e.H && e.W <= 8 && e.L >= 11 && e.H <= 9 },
  { id: '6509-1',  label: 'Red Devil Racer',   check: e => e.L > e.W && e.L > e.H && e.W <= 6 && e.H <= 6 },
  { id: '6526-1',  label: 'Red Line Racer',    check: e => e.L > e.W && e.L > e.H && e.W <= 8 && e.L >= 14 && e.H <= 7 },
  { id: '9396-1',  label: 'Rescue Helicopter', check: e => e.L > e.H && e.W > e.H && e.L >= 70 && e.W >= 55 && e.H < 32 },
  { id: '5891-1',  label: 'Apple Tree House',  check: e => e.W >= 28 && e.L >= 28 && e.H >= 15 && e.H <= 24 },
  { id: '310-3',   label: 'Tugboat',           check: e => e.L > e.W && e.L > e.H && e.W <= 10 && e.L >= 20 },
];
const omrSilhouettes = {};
for (const sc of OMR_SILHOUETTE_CHECKS) {
  const m = ds.omrById.get(sc.id);
  assert.ok(m, `Expected OMR model ${sc.id} (${sc.label}) to be present`);
  const ext = modelExtents(m.parts);
  omrSilhouettes[sc.id] = { label: sc.label, parts: m.parts.length, W: ext.W, H: ext.H, L: ext.L };
  assert.ok(
    sc.check(ext),
    `OMR ${sc.id} (${sc.label}) silhouette distorted! Got W=${ext.W}, H=${ext.H}, L=${ext.L}`
  );
}
// Verify Sopwith Camel & Biplane nose propellers are forward plane thrusters (NOT vertical helicopter rotors!)
assert.equal(ds.omrById.get('10226-1').parts.filter(p => p.id === 'rotor').length, 0, 'Sopwith Camel nose prop must not be a helicopter rotor');
assert.equal(ds.omrById.get('613-1').parts.filter(p => p.id === 'rotor').length, 0, 'Biplane nose prop must not be a helicopter rotor');
assert.ok(ds.omrById.get('4017-1').parts.filter(p => p.id === 'rotor').length >= 1, 'Sea Helicopter 4017-1 must keep horizontal main rotor');
assert.ok(ds.omrById.get('9396-1').parts.filter(p => p.id === 'rotor').length >= 2, 'Rescue Helicopter 9396-1 must keep main rotor blades');

// ============================================================================
// 3. Test Search & Pagination API
// ============================================================================
const allRes = searchOpenSets('', 'all', 0, 20);
assert.equal(allRes.total, ds.total);
assert.equal(allRes.items.length, 20);

const omrRes = searchOpenSets('', 'omr', 0, 50);
assert.ok(omrRes.total >= 15, `Expected >= 15 OMR search hits, got ${omrRes.total}`);

const planeSearch = searchOpenSets('plane', 'plane', 0, 25);
assert.ok(planeSearch.total > 0, 'Should find planes matching "plane"');
assert.ok(planeSearch.items.every(s => s.category === 'plane'), 'Category filter must be exact');

// ============================================================================
// 4. Stratified 500-Set Pure-Parts Materialization + Blood WASM Classification Test
// ============================================================================
const byCat = new Map(OPENSETS_CATEGORIES.map(c => [c.id, []]));
for (const s of ds.sets) {
  if (!ds.omrById.has(s.id)) byCat.get(s.category)?.push(s);
}

// Pick 50 non-OMR sets per category (or all if <50) + fill remainder up to 500
const sample = [];
const pickedIds = new Set();
for (const cat of OPENSETS_CATEGORIES) {
  const list = byCat.get(cat.id) || [];
  const take = Math.min(50, list.length);
  const step = list.length / Math.max(1, take);
  for (let i = 0; i < take; i++) {
    const s = list[Math.floor(i * step)];
    if (s && !pickedIds.has(s.id)) { sample.push(s); pickedIds.add(s.id); }
  }
}
for (const s of ds.sets) {
  if (sample.length >= 500) break;
  if (!pickedIds.has(s.id) && !ds.omrById.has(s.id)) {
    sample.push(s);
    pickedIds.add(s.id);
  }
}
assert.ok(sample.length >= 500, `Stratified sample must cover >= 500 sets, got ${sample.length}`);

const bloodStats = {};
for (const cat of OPENSETS_CATEGORIES) bloodStats[cat.id] = { tested: 0, valid: 0, imagineMatch: 0 };

for (const s of sample) {
  // HONESTY CHECK: strip category/name/theme before passing to materializeSetParts!
  const blindSet = { id: s.id, numParts: s.numParts, colors: s.colors, partProfile: s.partProfile };
  const parts = materializeSetParts(blindSet, new Map());
  validateParts(parts, `set:${s.id}(${s.category})`);

  const im = evalBloodImagine(parts, 4); // Pure Survival CTX_GROUND
  const st = bloodStats[s.category];
  st.tested++;
  st.valid++;

  // Check whether Blood WASM v3.0 Imagination Engine recognizes the authentic build behavior!
  let okMatch = false;
  switch (s.category) {
    case 'plane':
      okMatch = im.archetype === 3 && im.wingLift > 0 && im.thrust > 0;
      break;
    case 'helicopter':
      okMatch = im.archetype === 3 && im.lift > im.mass * 20;
      break;
    case 'car':
      okMatch = im.archetype === 2 && im.roles.has(10);
      break;
    case 'tank_mech':
      okMatch = im.archetype === 2 && im.dps > 0;
      break;
    case 'boat':
      okMatch = im.archetype === 4 && !im.roles.has(10);
      break;
    case 'submarine':
      okMatch = im.o2 > 0 && !im.roles.has(10) && !im.roles.has(9) && im.thrust > 0;
      break;
    case 'spaceship': {
      const imSpace = evalBloodImagine(parts, 1); // CTX_SPACE
      okMatch = (imSpace.archetype === 5 || imSpace.archetype === 6) && !im.roles.has(10) && im.o2 > 0;
      break;
    }
    case 'building':
      okMatch = (im.archetype === 7 || im.archetype === 8) && !im.roles.has(10) && !im.roles.has(9);
      break;
    case 'technic':
      okMatch = im.archetype === 9;
      break;
    case 'micro':
      okMatch = im.scaleTier === 0 && im.imagMult >= 1.8;
      break;
  }
  if (okMatch) st.imagineMatch++;
}

// Verify procedural plane builds ALSO classify 100% as 'plane' in flight_physics.js!
const planeSamples = sample.filter(s => s.category === 'plane');
let planePhysicsPass = 0;
for (const s of planeSamples) {
  const blindSet = { id: s.id, numParts: s.numParts, colors: s.colors, partProfile: s.partProfile };
  const parts = materializeSetParts(blindSet, new Map());
  const im = evalBloodImagine(parts, 4);
  const wingCount = parts.filter(p => p.id === 'wing').length;
  const wheelCount = parts.filter(p => p.id === 'wheel').length;
  const engineCount = parts.filter(p => p.id === 'nozzle').length;
  const cl = classifyVehicleModeDetailed(
    { mass: im.mass, vol: im.mass * 2, wheels: wheelCount, n: { wing: wingCount, wheel: wheelCount, engine: engineCount }, engines: parts.filter(p => p.id === 'nozzle').map(p => ({ p })) },
    { count: parts.length, scaleTier: im.scaleTier, mass: im.mass, thrust: im.thrust, lift: im.lift, wingLift: im.wingLift, o2LifeSupport: im.o2, archetypeId: im.archetype, worldCtx: 4, roleCounts: { wing: wingCount, wheel: wheelCount, engine: engineCount } }
  );
  if (cl.mode === 'plane') planePhysicsPass++;
}
assert.equal(planePhysicsPass, planeSamples.length, `100% of procedural plane builds must classify as flight_physics 'plane', got ${planePhysicsPass}/${planeSamples.length}`);

// Verify overall blind-materialization + Blood WASM honesty accuracy!
let totalTested = 0, totalMatched = 0;
for (const st of Object.values(bloodStats)) {
  totalTested += st.tested;
  totalMatched += st.imagineMatch;
}
const overallPct = +(totalMatched / totalTested * 100).toFixed(1);
assert.ok(overallPct >= 85, `Expected >= 85% blind pure-parts Blood WASM classification accuracy, got ${overallPct}%`);

console.log(JSON.stringify({
  status: 'PASS',
  totalOpenSourceSets: ds.total,
  categoryCounts: ds.categoryCounts,
  omrModelsParsed: ds.omrCount,
  omrTotalBricks,
  omrQuaternionsPreserved: omrQuatCount,
  omrSilhouettes,
  proceduralPlanePhysicsMatch: `${planePhysicsPass}/${planeSamples.length}`,
  files: {
    opensourceSetsMB: +(setsBytes / 1048576).toFixed(3),
    omrModelsKB: +(omrBytes / 1024).toFixed(1),
  },
  stratifiedSample500: {
    tested: totalTested,
    valid100Pct: totalTested,
    zeroNaNs: true,
    zeroOverlaps: true,
    connected100Pct: true,
    blindHonestBloodWasmMatchPct: overallPct,
    byCategory: bloodStats,
  },
}, null, 2));
