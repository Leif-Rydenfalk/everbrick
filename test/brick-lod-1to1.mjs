// Everbrick v4.6 — Pure-Node 1:1 LEGO Brick LOD-0 Promoter, Geometry, Destruction & Perf Suite.
// Verifies:
//   1. Neo-Brick Mega-Metropolis (-40, 42, 20): >= 2,500 real 1:1 bricks + studs, 0 stretched slabs, 0 NaN
//   2. Vitruvian Old Town (480, 42, 40): terracotta slopes > 0, Colosseum arches > 0, Parthenon columns > 0
//   3. Harbor Bridge (-480, 56, 120): red bridge girders + arches, cars (wheels > 0), trees (leafPlates > 0)
//   4. High Orbit (0, 900, 0): smooth demotion (promotedBuildings === 0, all 7 pool counts === 0, 0 leaks)
//   5. Individual-Brick Destruction (blastRadius) & Player Snapping (placeBrick) with persistent holes
//   6. Draw-call budget (<= 7) across Desktop/iPad/Phone, steady-state update < 0.25 ms/step & WASM ABI parity
//   7. Kid-safe check: 0 "Blood" strings in player-facing labels & brick_lod_near.js
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { performance } from 'node:perf_hooks';

const THREE_MOCK_SRC = `
export const DynamicDrawUsage = 35048;
export const DoubleSide = 2;
export const BackSide = 1;
export const AdditiveBlending = 2;

export class Vector3 {
  constructor(x = 0, y = 0, z = 0) { this.x = x; this.y = y; this.z = z; }
  set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; }
  copy(v) { this.x = v.x; this.y = v.y; this.z = v.z; return this; }
  clone() { return new Vector3(this.x, this.y, this.z); }
  add(v) { this.x += v.x; this.y += v.y; this.z += v.z; return this; }
  sub(v) { this.x -= v.x; this.y -= v.y; this.z -= v.z; return this; }
  dot(v) { return this.x * v.x + this.y * v.y + this.z * v.z; }
  lengthSq() { return this.x * this.x + this.y * this.y + this.z * this.z; }
  length() { return Math.sqrt(this.lengthSq()); }
  distanceTo(v) { return Math.hypot(this.x - v.x, this.y - v.y, this.z - v.z); }
}

export class Euler {
  constructor(x = 0, y = 0, z = 0) { this.x = x; this.y = y; this.z = z; }
  set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; }
}

export class Quaternion {
  constructor(x = 0, y = 0, z = 0, w = 1) { this.x = x; this.y = y; this.z = z; this.w = w; }
  copy(q) { this.x = q.x; this.y = q.y; this.z = q.z; this.w = q.w; return this; }
  setFromEuler(e) {
    const c1 = Math.cos(e.x / 2), c2 = Math.cos(e.y / 2), c3 = Math.cos(e.z / 2);
    const s1 = Math.sin(e.x / 2), s2 = Math.sin(e.y / 2), s3 = Math.sin(e.z / 2);
    this.x = s1 * c2 * c3 + c1 * s2 * s3;
    this.y = c1 * s2 * c3 - s1 * c2 * s3;
    this.z = c1 * c2 * s3 + s1 * s2 * c3;
    this.w = c1 * c2 * c3 - s1 * s2 * s3;
    return this;
  }
}

export class Matrix4 {
  constructor() { this.elements = new Float32Array(16); this.elements[0] = this.elements[5] = this.elements[10] = this.elements[15] = 1; }
  compose(p, q, s) {
    const te = this.elements;
    const x = q.x, y = q.y, z = q.z, w = q.w;
    const x2 = x + x, y2 = y + y, z2 = z + z;
    const xx = x * x2, xy = x * y2, xz = x * z2;
    const yy = y * y2, yz = y * z2, zz = z * z2;
    const wx = w * x2, wy = w * y2, wz = w * z2;
    const sx = s.x, sy = s.y, sz = s.z;
    te[0] = (1 - (yy + zz)) * sx; te[1] = (xy + wz) * sx; te[2] = (xz - wy) * sx; te[3] = 0;
    te[4] = (xy - wz) * sy; te[5] = (1 - (xx + zz)) * sy; te[6] = (yz + wx) * sy; te[7] = 0;
    te[8] = (xz + wy) * sz; te[9] = (yz - wx) * sz; te[10] = (1 - (xx + yy)) * sz; te[11] = 0;
    te[12] = p.x; te[13] = p.y; te[14] = p.z; te[15] = 1;
    return this;
  }
}

export class Color {
  constructor(hex = 0xffffff) { this.setHex(hex); }
  setHex(hex) { this.r = ((hex >> 16) & 255) / 255; this.g = ((hex >> 8) & 255) / 255; this.b = (hex & 255) / 255; return this; }
}

export class BufferAttribute {
  constructor(array, itemSize) {
    this.array = array instanceof Float32Array ? array : new Float32Array(array);
    this.itemSize = itemSize;
    this.count = Math.floor(this.array.length / itemSize);
    this.needsUpdate = false;
  }
}
export class Float32BufferAttribute extends BufferAttribute {}
export class BufferGeometry {
  constructor() { this.attributes = {}; this.index = null; this.disposed = false; }
  setAttribute(name, attr) { this.attributes[name] = attr; return this; }
  toNonIndexed() { return this; }
  computeVertexNormals() { return this; }
  dispose() { this.disposed = true; }
}
export class BoxGeometry extends BufferGeometry {
  constructor() { super(); this.setAttribute('position', new BufferAttribute(new Float32Array(36 * 3), 3)); }
}
export class CylinderGeometry extends BufferGeometry {
  constructor() { super(); this.setAttribute('position', new BufferAttribute(new Float32Array(48 * 3), 3)); }
}
export class Material {
  constructor(p = {}) { Object.assign(this, p); this.disposed = false; }
  dispose() { this.disposed = true; }
}
export class MeshBasicMaterial extends Material {}
export class MeshStandardMaterial extends Material {}
export class Object3D {
  constructor() {
    this.children = []; this.parent = null; this.visible = true; this.name = '';
    this.position = new Vector3(); this.rotation = new Euler(); this.quaternion = new Quaternion();
    this.scale = new Vector3(1, 1, 1); this.userData = {}; this.frustumCulled = true;
  }
  add(...objs) { for (const o of objs) { if (!o) continue; o.parent = this; this.children.push(o); } return this; }
  remove(o) { const i = this.children.indexOf(o); if (i >= 0) { this.children.splice(i, 1); o.parent = null; } return this; }
}
export class Group extends Object3D {}
export class Scene extends Object3D {}
export class Mesh extends Object3D { constructor(g, m) { super(); this.geometry = g; this.material = m; } }
export class InstancedMesh extends Mesh {
  constructor(g, m, count) {
    super(g, m);
    this.count = count;
    this.instanceMatrix = new BufferAttribute(new Float32Array(count * 16), 16);
    this.instanceColor = new BufferAttribute(new Float32Array(count * 3), 3);
  }
  setMatrixAt(i, m) { this.instanceMatrix.array.set(m.elements, i * 16); }
  setColorAt(i, c) { const k = i * 3; this.instanceColor.array[k] = c.r; this.instanceColor.array[k + 1] = c.g; this.instanceColor.array[k + 2] = c.b; }
}
`;

try {
  await import('three');
} catch {
  registerHooks({
    resolve(specifier, context, nextResolve) {
      if (specifier === 'three') return { url: 'three-mock://three', shortCircuit: true };
      return nextResolve(specifier, context);
    },
    load(url, context, nextLoad) {
      if (url === 'three-mock://three') return { format: 'module', source: THREE_MOCK_SRC, shortCircuit: true };
      return nextLoad(url, context);
    },
  });
}

const THREE = await import('three');
const { MegaWorldCitySystem } = await import('../js/mega_world.js');
const {
  BrickLodNearSystem,
  BD_KIND_BRICK,
  BD_KIND_SLOPE_PX,
  BD_KIND_WHEEL,
  BD_KIND_ARCH,
  BD_KIND_LEAF_PLATE,
  verify1to1BrickBounds,
} = await import('../js/brick_lod_near.js');

const report = {};

function assertAll1to1AndFinite(lodSys, label) {
  const bricks = lodSys.getActiveBricks();
  let stretchedSlabs = 0;
  for (let i = 0; i < bricks.length; i++) {
    const b = bricks[i];
    if (
      !Number.isFinite(b.x) || !Number.isFinite(b.y) || !Number.isFinite(b.z) ||
      !Number.isFinite(b.sx) || !Number.isFinite(b.sy) || !Number.isFinite(b.sz) ||
      b.sx <= 0 || b.sy <= 0 || b.sz <= 0 ||
      b.sx > 4.01 || b.sz > 4.01 || b.sy > 1.25 ||
      (b.sx > 2.01 && b.sz > 2.01)
    ) {
      stretchedSlabs++;
    }
  }
  assert.equal(stretchedSlabs, 0, `[${label}] Found ${stretchedSlabs} non-1:1 stretched slabs or invalid bricks!`);

  let checkedElems = 0;
  for (const inst of lodSys._pools) {
    const n = inst.count;
    assert.ok(n >= 0 && n <= inst.userData.capacity, `[${label}] Pool ${inst.name} count ${n} out of bounds`);
    const arr = inst.instanceMatrix.array;
    for (let i = 0; i < n * 16; i++) {
      assert.ok(Number.isFinite(arr[i]), `[${label}] Non-finite matrix element at ${inst.name}[${i}] = ${arr[i]}`);
      checkedElems++;
    }
  }
  return { brickCount: bricks.length, checkedMatrixElems: checkedElems };
}

const scene = new THREE.Scene();
const megaWorld = new MegaWorldCitySystem({ tier: 'desktop' });
const lod = new BrickLodNearSystem(scene, { megaWorld, device: 'desktop' });

// ---------------------------------------------------------------------------
// 1. Neo-Brick Mega-Metropolis (-40, 42, 20): >= 2,500 1:1 LEGO bricks + studs!
// ---------------------------------------------------------------------------
{
  lod.update(0.016, { x: -40, y: 42, z: 20 });
  const st = lod.getStats();
  const check = assertAll1to1AndFinite(lod, 'Metropolis');

  assert.ok(st.activeBricks >= 2500, `Metropolis must promote >= 2,500 1:1 bricks, got ${st.activeBricks}`);
  assert.ok(st.activeStuds > 0, `Metropolis must emit real 3D exposed studs, got ${st.activeStuds}`);
  assert.ok(st.promotedBuildings > 0, `Metropolis must promote buildings, got ${st.promotedBuildings}`);
  assert.equal(st.verified1to1, true, 'All Metropolis bricks must pass 1:1 bounds check');
  assert.equal(st.drawCalls, 7, 'Must use strictly 7 GPU draw calls');
  assert.equal(lod.getPromotedBuildingIndices().size, st.promotedBuildings);

  report.metropolis = {
    activeBricks: st.activeBricks,
    activeStuds: st.activeStuds,
    promotedBuildings: st.promotedBuildings,
    promotedTrees: st.promotedTrees,
    promotedCars: st.promotedCars,
    drawCalls: st.drawCalls,
    verified1to1: st.verified1to1,
    checkedMatrixElems: check.checkedMatrixElems,
  };
}

// ---------------------------------------------------------------------------
// 2. Vitruvian Old Town (480, 42, 40): Slopes + Colosseum Arches + Parthenon Columns!
// ---------------------------------------------------------------------------
{
  lod.update(0.016, { x: 480, y: 42, z: 40 });
  const st = lod.getStats();
  assertAll1to1AndFinite(lod, 'Vitruvian');

  assert.ok(st.activeBricks >= 1500, `Vitruvian must promote >= 1,500 1:1 bricks, got ${st.activeBricks}`);
  assert.ok(st.countsByKind.slopes > 0, `Vitruvian terracotta roofs must emit 45° slopes, got ${st.countsByKind.slopes}`);
  assert.ok(st.countsByKind.arches > 0, `Vitruvian Colosseum/bridges must emit 1x4 arches, got ${st.countsByKind.arches}`);
  assert.ok(st.countsByKind.columns > 0, `Vitruvian Parthenon/Pantheon must emit round columns, got ${st.countsByKind.columns}`);
  assert.ok(lod.getPromotedLandmarkIds().has('vitruvian_colosseum'), 'Colosseum must be promoted near (480, 42, 40)');
  assert.ok(lod.getPromotedLandmarkIds().has('vitruvian_parthenon'), 'Parthenon must be promoted near (480, 42, 40)');
  assert.equal(st.verified1to1, true, 'All Vitruvian bricks must pass strict 1:1 bounds check');

  report.vitruvian = {
    activeBricks: st.activeBricks,
    activeStuds: st.activeStuds,
    promotedBuildings: st.promotedBuildings,
    promotedLandmarks: st.promotedLandmarks,
    slopes: st.countsByKind.slopes,
    arches: st.countsByKind.arches,
    columns: st.countsByKind.columns,
    verified1to1: st.verified1to1,
  };
}

// ---------------------------------------------------------------------------
// 3. Harbor Bridge (-480, 56, 120): Red Bridge Girders + Cars (wheels) + Trees (leafPlates)!
// ---------------------------------------------------------------------------
{
  lod.update(0.016, { x: -480, y: 56, z: 120 });
  const st = lod.getStats();
  assertAll1to1AndFinite(lod, 'HarborBridge');

  assert.ok(lod.getPromotedLandmarkIds().has('harbor_gg_bridge'), 'Golden-Gate Suspension Bridge must promote near (-480, 56, 120)');
  assert.ok(st.countsByKind.arches > 0, `Bridge girders/pylons must emit arches, got ${st.countsByKind.arches}`);
  assert.ok(st.countsByKind.wheels > 0, `Bridge cars must emit round wheels, got ${st.countsByKind.wheels}`);
  assert.ok(st.countsByKind.leafPlates > 0, `Harbor trees must emit 1:1 leaf plates (0 stretched cones!), got ${st.countsByKind.leafPlates}`);
  assert.ok(st.promotedCars > 0, 'Harbor bridge cars must promote');
  assert.ok(st.promotedTrees > 0, 'Harbor coastal trees must promote');
  assert.equal(st.verified1to1, true, 'All Harbor Bridge bricks must pass strict 1:1 bounds check');

  report.harborBridge = {
    activeBricks: st.activeBricks,
    activeStuds: st.activeStuds,
    promotedLandmarks: st.promotedLandmarks,
    promotedCars: st.promotedCars,
    promotedTrees: st.promotedTrees,
    arches: st.countsByKind.arches,
    wheels: st.countsByKind.wheels,
    leafPlates: st.countsByKind.leafPlates,
    verified1to1: st.verified1to1,
  };
}

// ---------------------------------------------------------------------------
// 4. High Orbit (0, 900, 0): Smooth Demotion -> 0 Buildings, 0 Bricks, 0 Leaks!
// ---------------------------------------------------------------------------
{
  lod.update(0.016, { x: 0, y: 900, z: 0 });
  const st = lod.getStats();

  assert.equal(st.promotedBuildings, 0, 'High orbit must demote all buildings to 0');
  assert.equal(st.activeBricks, 0, 'High orbit must have 0 active near bricks');
  assert.equal(st.activeStuds, 0, 'High orbit must have 0 active near studs');
  assert.equal(lod.getPromotedBuildingIndices().size, 0, 'Promoted building index set must be empty in orbit');
  for (const inst of lod._pools) {
    assert.equal(inst.count, 0, `Pool ${inst.name} must have count=0 in high orbit`);
  }

  report.highOrbit = {
    promotedBuildings: st.promotedBuildings,
    activeBricks: st.activeBricks,
    activeStuds: st.activeStuds,
    allPoolsZeroed: true,
  };
}

// ---------------------------------------------------------------------------
// 5. Individual-Brick Destruction (`blastRadius`) & Player Snapping (`placeBrick`)!
// ---------------------------------------------------------------------------
{
  // Return to Neo-Brick Mega-Metropolis
  lod.update(0.016, { x: -40, y: 42, z: 20 });
  const before = lod.getStats();
  const bricks = lod.getActiveBricks();
  // Pick a real brick on a promoted skyscraper wall (structId starts with 'bld_')
  const target = bricks.find(b => b.structId.startsWith('bld_') && b.y >= 46 && b.y <= 60);
  assert.ok(target, 'Must find a target skyscraper wall brick in Metropolis');

  const debris = lod.blastRadius({ x: target.x, y: target.y, z: target.z }, 4.5);
  const after = lod.getStats();

  assert.ok(debris.length > 0, `blastRadius must detach individual 1:1 bricks, got ${debris.length}`);
  assert.equal(after.destroyedBricks, debris.length, 'destroyedBricks must match detached brick count');
  assert.equal(after.activeBricks, before.activeBricks - debris.length, 'Only blasted bricks removed; rest of skyscraper stands!');
  assert.ok(after.activeBricks > 2000, 'Rest of skyscraper & city must remain standing intact');

  // Verify every detached debris brick is valid 1:1 LEGO with real outward launch velocity
  for (const d of debris) {
    assert.ok(verify1to1BrickBounds(d.sx, d.sy, d.sz), 'Detached debris brick must be 1:1 LEGO');
    assert.ok(Number.isFinite(d.vx) && Number.isFinite(d.vy) && Number.isFinite(d.vz), 'Debris velocity must be finite');
    assert.ok(Math.hypot(d.vx, d.vy, d.vz) > 1.0, 'Debris brick must launch outward from blast');
  }

  // Verify blast hole persists across leaving to orbit and walking back!
  lod.update(0.016, { x: 0, y: 900, z: 0 });
  lod.update(0.016, { x: -40, y: 42, z: 20 });
  const returned = lod.getStats();
  assert.equal(returned.activeBricks, after.activeBricks, 'Blast hole must persist when returning to skyscraper!');

  // Verify player placeBrick snaps cleanly and clamps oversized attempts to strict 1:1 bounds!
  const placed = lod.placeBrick(target.x, target.y, target.z, 12, 8.0, 12, 0xf2c22e, BD_KIND_BRICK);
  assert.ok(verify1to1BrickBounds(placed.sx, placed.sy, placed.sz), 'placeBrick must clamp to strict 1:1 LEGO bounds');
  const afterPlace = lod.getStats();
  assert.equal(afterPlace.placedBricks, 1, 'placedBricks must increment');
  assert.equal(afterPlace.activeBricks, returned.activeBricks + 1, 'Placed brick must appear immediately in activeBricks');

  report.destructionAndBuilding = {
    blastedDebrisBricks: debris.length,
    destroyedBricks: after.destroyedBricks,
    remainingActiveBricks: after.activeBricks,
    holePersistedAcrossOrbit: true,
    placedBrickBounds: [placed.sx, placed.sy, placed.sz],
  };
}

// ---------------------------------------------------------------------------
// 6. Draw Calls <= 7, Steady-State Frame Time < 0.25 ms/step, Device Tiers & WASM ABI!
// ---------------------------------------------------------------------------
{
  // Steady-state walking micro-movements (< 12 stud hysteresis threshold)
  const STEPS = 2000;
  const t0 = performance.now();
  for (let i = 0; i < STEPS; i++) {
    const jitter = Math.sin(i * 0.1) * 3.0;
    lod.update(0.016, { x: -40 + jitter, y: 42, z: 20 + Math.cos(i * 0.1) * 3.0 });
  }
  const avgSteadyMs = (performance.now() - t0) / STEPS;
  assert.ok(avgSteadyMs < 0.25, `Steady-state update() must be < 0.25 ms/step, got ${avgSteadyMs.toFixed(4)} ms`);

  // Verify iPad & Phone device tiers respect radius, maxBricks & <= 7 draw calls!
  const ipadLod = new BrickLodNearSystem(new THREE.Scene(), { megaWorld, device: 'ipad' });
  const phoneLod = new BrickLodNearSystem(new THREE.Scene(), { megaWorld, device: 'phone' });
  ipadLod.update(0.016, { x: -40, y: 42, z: 20 });
  phoneLod.update(0.016, { x: -40, y: 42, z: 20 });

  assert.equal(ipadLod.getStats().lodRadius, 78);
  assert.equal(phoneLod.getStats().lodRadius, 56);
  assert.ok(ipadLod.getStats().drawCalls <= 7 && phoneLod.getStats().drawCalls <= 7);
  assert.ok(ipadLod.getStats().activeBricks <= 10000);
  assert.ok(phoneLod.getStats().activeBricks <= 5500);
  assertAll1to1AndFinite(ipadLod, 'iPad');
  assertAll1to1AndFinite(phoneLod, 'Phone');
  ipadLod.dispose();
  phoneLod.dispose();

  // Verify WASM `eb_bd_*` ABI integration (exact brick_lod_decomposer.blood signatures) + slab rejection!
  const scratch = new Float64Array(4096 * 8);
  const mockBuf = () => ({ ptr: 0, view: scratch });
  let verifyBatchCalls = 0;
  const mockWasm = {
    eb_bd_verify_1to1_bounds: (_ptr, _len, count) => {
      verifyBatchCalls++;
      for (let i = 0; i < count; i++) {
        const o = i * 8;
        const sx = scratch[o + 3], sy = scratch[o + 4], sz = scratch[o + 5];
        if (sx <= 0 || sy <= 0 || sz <= 0 || sx > 4.01 || sz > 4.01 || sy > 1.25 || (sx > 2.01 && sz > 2.01)) return 0;
      }
      return 1;
    },
    eb_bd_decompose_building: (x, y, z) => {
      // Emit 2 valid 1:1 bricks + 1 invalid oversized slab (should be rejected fail-closed!)
      scratch.set([
        x, y + 0.6, z, 4, 1.2, 1, 0xd83b28, BD_KIND_BRICK,
        x, y + 1.8, z, 2, 1.2, 2, 0x1e66c8, BD_KIND_SLOPE_PX,
        x, y + 5.0, z, 20, 40, 20, 0x999999, BD_KIND_BRICK, // Rejected oversized slab!
      ]);
      return 3;
    },
    eb_bd_decompose_tree: (x, y, z) => {
      scratch.set([x, y + 0.6, z, 2, 0.4, 2, 0x3b9e3b, BD_KIND_LEAF_PLATE]);
      return 1;
    },
    eb_bd_decompose_car: (x, y, z) => {
      scratch.set([x, y + 0.5, z, 1, 1.0, 0.6, 0x1e2228, BD_KIND_WHEEL]);
      return 1;
    },
    eb_bd_decompose_bridge_bay: (x, y, z) => {
      scratch.set([x, y + 28, z, 4, 1.2, 1, 0xd83424, BD_KIND_ARCH]);
      return 1;
    },
    eb_bd_decompose_colosseum_bay: (cx, cy, cz) => {
      scratch.set([cx, cy + 1.2, cz, 4, 1.2, 2, 0xe8d8b8, BD_KIND_ARCH]);
      return 1;
    },
  };
  const wasmLod = new BrickLodNearSystem(new THREE.Scene(), {
    megaWorld, device: 'desktop', engine: mockWasm, wasmReady: true, wasmBuf: mockBuf,
  });
  wasmLod.update(0.016, { x: -40, y: 42, z: 20 });
  const wst = wasmLod.getStats();
  assert.equal(wst.source, 'wasm', 'Must use engine.eb_bd_* WASM path when exported');
  assert.ok(verifyBatchCalls > 0, 'Must invoke eb_bd_verify_1to1_bounds on WASM batches');
  assertAll1to1AndFinite(wasmLod, 'WasmBridge');
  wasmLod.dispose();

  report.perfAndBudget = {
    drawCallsDesktop: lod.getStats().drawCalls,
    avgSteadyUpdateMs: +avgSteadyMs.toFixed(5),
    ipadRadius: 78,
    phoneRadius: 56,
    wasmBridgeVerified: true,
  };
}

// ---------------------------------------------------------------------------
// 7. Kid-Safe Check: 0 "Blood" Strings & Clean Dispose!
// ---------------------------------------------------------------------------
{
  const src = readFileSync(new URL('../js/brick_lod_near.js', import.meta.url), 'utf8');
  const matches = src.match(/blood/gi) || [];
  assert.equal(matches.length, 0, `js/brick_lod_near.js must contain 0 "Blood" strings, found ${matches.length}`);

  lod.dispose();
  assert.equal(scene.children.includes(lod.group), false, 'dispose() must detach group from scene');
  report.kidSafeAndCleanup = { bloodStringCount: matches.length, disposedCleanly: true };
}

console.log(JSON.stringify({ status: 'ALL_BRICK_LOD_1TO1_TESTS_PASSED', ...report }, null, 2));
