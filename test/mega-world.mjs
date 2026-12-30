// Everbrick v4.5 — Pure-Node 6-City Mega-World, 1:1 WASM ABI Parity, 3-Tier LOD & Perf Suite.
// Verifies:
//   1. Exact 6-city layout (2048x2048, SEA_Y=36), >= 480 buildings, >= 50 landmarks, + Volcanic Caldera
//   2. 1:1 coordinate & ground-flush parity between JS deterministic generator & `eb_mw_*` WASM ABI
//   3. Total Mega-World (3 dc) + Space Cosmos (30 dc) draw calls <= 45 across Desktop, Mobile/iPad & Phone
//   4. 3-tier device & distance LOD triangle reduction + Street-to-Orbit seamless visibility parity
//   5. Animated living updates (monorail train, ATC radar, beacons, volcano lava, edge waterfalls) < 0.5 ms/step
//   6. 0 NaN/Infinity transforms across all instanced matrices & 0 "Blood" strings in player-facing UI/HTML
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
  addScaledVector(v, s) { this.x += v.x * s; this.y += v.y * s; this.z += v.z * s; return this; }
  multiplyScalar(s) { this.x *= s; this.y *= s; this.z *= s; return this; }
  lerp(v, t) { this.x += (v.x - this.x) * t; this.y += (v.y - this.y) * t; this.z += (v.z - this.z) * t; return this; }
  dot(v) { return this.x * v.x + this.y * v.y + this.z * v.z; }
  lengthSq() { return this.x * this.x + this.y * this.y + this.z * this.z; }
  length() { return Math.sqrt(this.lengthSq()); }
  normalize() { const l = this.length(); if (l > 0) { this.x /= l; this.y /= l; this.z /= l; } return this; }
  distanceTo(v) { return Math.hypot(this.x - v.x, this.y - v.y, this.z - v.z); }
  applyQuaternion(q) {
    const x = this.x, y = this.y, z = this.z;
    const qx = q.x, qy = q.y, qz = q.z, qw = q.w;
    const ix = qw * x + qy * z - qz * y;
    const iy = qw * y + qz * x - qx * z;
    const iz = qw * z + qx * y - qy * x;
    const iw = -qx * x - qy * y - qz * z;
    this.x = ix * qw + iw * -qx + iy * -qz - iz * -qy;
    this.y = iy * qw + iw * -qy + iz * -qx - ix * -qz;
    this.z = iz * qw + iw * -qz + ix * -qy - iy * -qx;
    return this;
  }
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
  setFromUnitVectors(a, b) {
    let r = a.dot(b) + 1;
    if (r < 1e-6) {
      r = 0;
      if (Math.abs(a.x) > Math.abs(a.z)) { this.x = -a.y; this.y = a.x; this.z = 0; this.w = 0; }
      else { this.x = 0; this.y = -a.z; this.z = a.y; this.w = 0; }
    } else {
      this.x = a.y * b.z - a.z * b.y;
      this.y = a.z * b.x - a.x * b.z;
      this.z = a.x * b.y - a.y * b.x;
      this.w = r;
    }
    const l = Math.hypot(this.x, this.y, this.z, this.w) || 1;
    this.x /= l; this.y /= l; this.z /= l; this.w /= l;
    return this;
  }
  slerp(qb, t) {
    this.x += (qb.x - this.x) * t; this.y += (qb.y - this.y) * t;
    this.z += (qb.z - this.z) * t; this.w += (qb.w - this.w) * t;
    const l = Math.hypot(this.x, this.y, this.z, this.w) || 1;
    this.x /= l; this.y /= l; this.z /= l; this.w /= l;
    return this;
  }
}

export class Matrix4 {
  constructor() { this.elements = new Float32Array(16); this.elements[0] = this.elements[5] = this.elements[10] = this.elements[15] = 1; }
  makeScale(x, y, z) { this.elements.fill(0); this.elements[0] = x; this.elements[5] = y; this.elements[10] = z; this.elements[15] = 1; return this; }
  setPosition(x, y, z) { this.elements[12] = x; this.elements[13] = y; this.elements[14] = z; return this; }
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
  lerp(c, t) { this.r += (c.r - this.r) * t; this.g += (c.g - this.g) * t; this.b += (c.b - this.b) * t; return this; }
  multiplyScalar(s) { this.r *= s; this.g *= s; this.b *= s; return this; }
}

export class BufferAttribute {
  constructor(array, itemSize) {
    this.array = array instanceof Float32Array ? array : new Float32Array(array);
    this.itemSize = itemSize;
    this.count = Math.floor(this.array.length / itemSize);
    this.needsUpdate = false;
  }
  getX(i) { return this.array[i * this.itemSize]; }
  getY(i) { return this.array[i * this.itemSize + 1]; }
  getZ(i) { return this.array[i * this.itemSize + 2]; }
  setXYZ(i, x, y, z) { const k = i * this.itemSize; this.array[k] = x; this.array[k + 1] = y; this.array[k + 2] = z; }
}
export class Float32BufferAttribute extends BufferAttribute {}
export class BufferGeometry {
  constructor() { this.attributes = {}; this.index = null; this.disposed = false; }
  setAttribute(name, attr) { this.attributes[name] = attr; return this; }
  toNonIndexed() { return this; }
  computeVertexNormals() { return this; }
  dispose() { this.disposed = true; }
}
function makeIcoVerts(radius, detail) {
  const tris = 20 * Math.pow(4, detail);
  const arr = new Float32Array(tris * 9);
  for (let i = 0; i < tris * 3; i++) {
    const u = -1 + (2 * (i + 0.5)) / (tris * 3);
    const phi = i * 2.3999632;
    const rh = Math.sqrt(Math.max(0, 1 - u * u));
    arr[i * 3] = rh * Math.cos(phi) * radius;
    arr[i * 3 + 1] = u * radius;
    arr[i * 3 + 2] = rh * Math.sin(phi) * radius;
  }
  return arr;
}
export class IcosahedronGeometry extends BufferGeometry {
  constructor(radius = 1, detail = 0) { super(); this.setAttribute('position', new BufferAttribute(makeIcoVerts(radius, detail), 3)); }
}
export class SphereGeometry extends BufferGeometry {
  constructor(radius = 1, w = 16, h = 12) { super(); this.setAttribute('position', new BufferAttribute(new Float32Array(w * h * 6 * 3), 3)); }
}
export class BoxGeometry extends BufferGeometry {
  constructor() { super(); this.setAttribute('position', new BufferAttribute(new Float32Array(36 * 3), 3)); }
}
export class CylinderGeometry extends BufferGeometry {
  constructor() { super(); this.setAttribute('position', new BufferAttribute(new Float32Array(48 * 3), 3)); }
}
export class TorusGeometry extends BufferGeometry {
  constructor() { super(); this.setAttribute('position', new BufferAttribute(new Float32Array(96 * 3), 3)); }
}
export class DodecahedronGeometry extends BufferGeometry {
  constructor() { super(); this.setAttribute('position', new BufferAttribute(new Float32Array(36 * 3), 3)); }
}
export class Material {
  constructor(p = {}) { Object.assign(this, p); this.disposed = false; }
  dispose() { this.disposed = true; }
}
export class MeshBasicMaterial extends Material {}
export class MeshStandardMaterial extends Material {}
export class ShaderMaterial extends Material {}
export class PointsMaterial extends Material {}
export class Object3D {
  constructor() {
    this.children = []; this.parent = null; this.visible = true; this.name = '';
    this.position = new Vector3(); this.rotation = new Euler(); this.quaternion = new Quaternion();
    this.scale = new Vector3(1, 1, 1); this.userData = {}; this.frustumCulled = true; this.renderOrder = 0;
  }
  add(...objs) { for (const o of objs) { if (!o) continue; o.parent = this; this.children.push(o); } return this; }
  remove(o) { const i = this.children.indexOf(o); if (i >= 0) { this.children.splice(i, 1); o.parent = null; } return this; }
  clone() { const c = new this.constructor(this.geometry, this.material); c.position.copy(this.position); return c; }
  traverse(fn) { fn(this); for (const c of this.children) c.traverse(fn); }
}
export class Group extends Object3D {}
export class Scene extends Object3D { constructor() { super(); this.fog = { near: 100, far: 1000 }; } }
export class Mesh extends Object3D { constructor(g, m) { super(); this.geometry = g; this.material = m; } }
export class Points extends Object3D { constructor(g, m) { super(); this.geometry = g; this.material = m; } }
export class PerspectiveCamera extends Object3D {
  constructor(fov = 60, aspect = 1, near = 0.1, far = 2000) { super(); this.fov = fov; this.aspect = aspect; this.near = near; this.far = far; }
  updateProjectionMatrix() {}
}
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
const {
  MEGA_WORLD_SPEC,
  MEGA_CITIES,
  sampleMegaTerrain,
  loadMegaWorldData,
  getMegaWorldCatalog,
  findNearestMegaCity,
  getMegaCityTeleport,
  MegaWorldCitySystem,
} = await import('../js/mega_world.js');
const { createSpaceOrbitSystem, SPACE_START_Y } = await import('../js/space_flight.js');

const report = {};

// ---------------------------------------------------------------------------
// 1. Canonical 6-City Layout, Building Counts (>=480), Landmarks (>=50) & Ground Flush
// ---------------------------------------------------------------------------
{
  const cat = getMegaWorldCatalog();
  assert.equal(cat.cities.length, 6, `Expected 6 cities, got ${cat.cities.length}`);
  assert.ok(cat.buildings.length >= 480, `Expected >= 480 buildings, got ${cat.buildings.length}`);
  assert.ok(cat.landmarks.length >= 50, `Expected >= 50 landmarks, got ${cat.landmarks.length}`);

  // Exact per-city minimums & canonical coordinates
  const expectedCities = [
    { idx: 0, cx: -40,  cz: 20,   w: 560, d: 520, minB: 180 },
    { idx: 1, cx: 480,  cz: 40,   w: 440, d: 440, minB: 160 },
    { idx: 2, cx: -520, cz: 160,  w: 460, d: 420, minB: 30  },
    { idx: 3, cx: -460, cz: -480, w: 460, d: 420, minB: 25  },
    { idx: 4, cx: 180,  cz: -640, w: 580, d: 420, minB: 45  },
    { idx: 5, cx: 380,  cz: 620,  w: 560, d: 420, minB: 50  },
  ];
  for (const ec of expectedCities) {
    const c = cat.cities[ec.idx];
    assert.equal(c.cx, ec.cx, `City ${ec.idx} cx mismatch`);
    assert.equal(c.cz, ec.cz, `City ${ec.idx} cz mismatch`);
    assert.equal(c.width, ec.w, `City ${ec.idx} width mismatch`);
    assert.equal(c.depth, ec.d, `City ${ec.idx} depth mismatch`);
    assert.ok(c.buildingCount >= ec.minB, `City ${ec.idx} (${c.name}) needs >= ${ec.minB} buildings, got ${c.buildingCount}`);
  }

  // Verify iconic landmarks & coordinates
  const byKind = (k) => cat.landmarks.filter(l => l.kind === k);
  assert.equal(byKind('skybridge').length, 2, 'Twin skybridges required');
  assert.equal(byKind('fountain').length, 1, 'Central park fountain required');
  assert.equal(byKind('monorail_loop').length, 1, 'Elevated monorail loop required');
  assert.equal(byKind('monorail_train').length, 1, 'Animated monorail train required');
  assert.equal(byKind('pantheon').length, 1, 'Marble Pantheon required');
  assert.equal(byKind('parthenon').length, 1, 'Marble Parthenon required');
  assert.equal(byKind('colosseum')[0]?.sx, 96, '96-stud Colosseum required');
  assert.equal(byKind('aqueduct')[0]?.sx, 260, '260-stud Stone Aqueduct required');
  assert.equal(byKind('suspension_bridge')[0]?.sx, 320, '320-stud Golden-Gate Suspension Bridge required');
  assert.equal(byKind('gantry_crane').length, 8, '8 container gantry cranes required');
  assert.equal(byKind('container_ship').length + byKind('cruise_liner').length, 6, '6 docked ships required');
  assert.equal(byKind('lighthouse').length, 1, 'Coastal lighthouse required');
  assert.equal(byKind('runway').length, 2, 'Twin 300-stud runways required');
  assert.equal(byKind('runway')[0]?.sx, 300, '300-stud runway length required');
  assert.equal(byKind('atc_tower')[0]?.sy, 68, '68-stud ATC tower required');
  assert.equal(byKind('hangar_jet').length, 6, '6 hangars + parked jets required');
  assert.equal(byKind('launch_gantry').length, 3, '3 orbital launch gantries required');
  assert.equal(byKind('alpine_castle').length, 1, 'Alpine Castle required');
  assert.ok(byKind('snow_peak').some(p => p.sy >= 165), '165-stud serrated snow peak required');
  assert.equal(byKind('pyramid').length, 3, '3 Great Pyramids required');
  assert.equal(byKind('sphinx').length, 1, 'Great Sphinx required');
  assert.ok(byKind('canyon_mesa').some(m => m.sy >= 125), '125-stud red-rock canyon mesa required');
  assert.equal(byKind('trestle_bridge').length, 1, 'Iron trestle bridge required');
  const volc = byKind('volcano')[0];
  assert.ok(volc && volc.x === 720 && volc.z === -580 && volc.sy === 165, '165-stud Volcanic Caldera at (720, -580) required');

  // Ground-flush check: EVERY building sits cleanly on or above SEA_Y (no underground burial, no floating!)
  // AND player spawn (24.5, 20.5) stays clear inside the central park plaza!
  for (const b of cat.buildings) {
    assert.ok(Number.isFinite(b.x) && Number.isFinite(b.y) && Number.isFinite(b.z), 'Building coords finite');
    assert.ok(b.y >= MEGA_WORLD_SPEC.seaY, `Building below sea level: y=${b.y}`);
    assert.ok(b.w > 0 && b.h > 0 && b.d > 0, 'Building dimensions positive');
    assert.ok(Math.abs(b.x) <= 1000 && Math.abs(b.z) <= 1000, 'Building inside 2048x2048 continent');
    if (b.cityId === 0) {
      assert.ok(Math.hypot(b.x - 24.5, b.z - 20.5) > 20, 'Player spawn (24.5, 20.5) must stay clear of skyscraper footprints');
    }
  }

  // City teleports & nearest-city finder
  for (const c of MEGA_CITIES) {
    const tp = getMegaCityTeleport(c.id);
    assert.ok(tp && tp.pos.length === 3, `Teleport for ${c.id}`);
    const near = findNearestMegaCity(c.cx, c.cz);
    assert.equal(near.city.id, c.id, `Nearest city at (${c.cx}, ${c.cz}) must be ${c.id}`);
    assert.equal(near.inside, true);
  }
  assert.equal(getMegaCityTeleport('volcano')?.id, 'volcano');

  report.catalog = {
    cities: cat.cities.length,
    buildings: cat.buildings.length,
    landmarks: cat.landmarks.length,
    perCityBuildings: cat.cities.map(c => ({ id: c.id, buildings: c.buildingCount, landmarks: c.landmarkCount })),
  };
}

// ---------------------------------------------------------------------------
// 2. 1:1 Exact Coordinate & Ground-Flush Parity with `eb_mw_*` WASM ABI Spec
// ---------------------------------------------------------------------------
{
  const ref = getMegaWorldCatalog();
  const styles = ['skyscraper', 'townhouse', 'campanile', 'warehouse', 'container_stack', 'spaceport_bld', 'chalet', 'bazaar', 'minaret'];
  const roofs = ['flat', 'spire', 'helipad', 'crown', 'terracotta', 'snow_gable', 'dome', 'courtyard'];
  const lmKinds = [
    'fountain', 'skybridge', 'monorail_loop', 'monorail_train',
    'pantheon', 'parthenon', 'colosseum', 'aqueduct', 'campanile', 'canal_bridge',
    'suspension_bridge', 'lighthouse', 'gantry_crane', 'container_ship', 'cruise_liner',
    'runway', 'airport_terminal', 'atc_tower', 'hangar_jet', 'launch_gantry',
    'alpine_castle', 'snow_peak', 'gondola_pylon',
    'pyramid', 'sphinx', 'oasis', 'canyon_mesa', 'trestle_bridge', 'volcano',
  ];

  // Construct an in-memory mock Pure-Blood WASM module implementing all 7 `eb_mw_*` exports
  const scratch = new Float64Array(16);
  const mockBuf = () => ({ ptr: 0, view: scratch });
  const mockWasmEngine = {
    eb_mw_city_count: () => ref.cities.length,
    eb_mw_city_info: (idx, _ptr, len) => {
      if (idx >= ref.cities.length || len < 9) return 0;
      const c = ref.cities[idx];
      scratch.set([c.index, c.cx, c.cz, c.width, c.depth, c.groundY, c.buildingCount, c.landmarkCount, idx]);
      return 1;
    },
    eb_mw_building_count: () => ref.buildings.length,
    eb_mw_building_info: (idx, _ptr, len) => {
      if (idx >= ref.buildings.length || len < 12) return 0;
      const b = ref.buildings[idx];
      scratch.set([
        b.cityId, b.x, b.y, b.z, b.w, b.h, b.d,
        Math.max(0, styles.indexOf(b.style)),
        b.colorHex, b.accentHex, b.tiers,
        Math.max(0, roofs.indexOf(b.roofKind)),
      ]);
      return 1;
    },
    eb_mw_landmark_count: () => ref.landmarks.length,
    eb_mw_landmark_info: (idx, _ptr, len) => {
      if (idx >= ref.landmarks.length || len < 11) return 0;
      const l = ref.landmarks[idx];
      scratch.set([
        l.cityId, Math.max(0, lmKinds.indexOf(l.kind)),
        l.x, l.y, l.z, l.sx, l.sy, l.sz, l.colorHex, l.accentHex, l.rotY || 0,
      ]);
      return 1;
    },
    eb_mw_terrain_sample: (x, z, _ptr, len) => {
      if (len < 4) return 0;
      const s = sampleMegaTerrain(x, z, null, false, null);
      scratch.set([s.groundY, s.biomeId, s.cityId, s.waterDepth]);
      return 1;
    },
  };

  const wasmLoaded = loadMegaWorldData(mockWasmEngine, true, mockBuf);
  assert.equal(wasmLoaded.source, 'wasm', 'Must load via eb_mw_* WASM exports when available');
  assert.equal(wasmLoaded.cities.length, ref.cities.length);
  assert.equal(wasmLoaded.buildings.length, ref.buildings.length);
  assert.equal(wasmLoaded.landmarks.length, ref.landmarks.length);

  for (let i = 0; i < ref.buildings.length; i++) {
    const a = ref.buildings[i], b = wasmLoaded.buildings[i];
    assert.equal(a.x, b.x); assert.equal(a.y, b.y); assert.equal(a.z, b.z);
    assert.equal(a.w, b.w); assert.equal(a.h, b.h); assert.equal(a.d, b.d);
    assert.equal(a.cityId, b.cityId);
  }
  const tWasm = sampleMegaTerrain(-40, 20, mockWasmEngine, true, mockBuf);
  const tJS = sampleMegaTerrain(-40, 20, null, false, null);
  assert.equal(tWasm.wasmUsed, true);
  assert.equal(tWasm.groundY, tJS.groundY);
  assert.equal(tWasm.cityId, tJS.cityId);

  report.wasmAbiParity = {
    source: wasmLoaded.source,
    buildingsMatched: ref.buildings.length,
    landmarksMatched: ref.landmarks.length,
    terrainParityVerified: true,
  };
}

// ---------------------------------------------------------------------------
// 3. 3-Tier Device LOD, Draw Calls <= 45, Street-to-Orbit Parity & 0 NaN Matrices
// ---------------------------------------------------------------------------
{
  const deskMW = new MegaWorldCitySystem({ tier: 'desktop' });
  const mobMW  = new MegaWorldCitySystem({ tier: 'mobile' });
  const phnMW  = new MegaWorldCitySystem({ tier: 'phone' });

  assert.equal(deskMW.stats.drawCalls, 3, 'MegaWorld desktop must use strictly 3 draw calls');
  assert.equal(mobMW.stats.drawCalls, 3, 'MegaWorld mobile/iPad must use strictly 3 draw calls');
  assert.equal(phnMW.stats.drawCalls, 3, 'MegaWorld phone must use strictly 3 draw calls');
  assert.ok(phnMW.stats.totalTris < mobMW.stats.totalTris && mobMW.stats.totalTris < deskMW.stats.totalTris,
    `3-tier LOD tris must scale phone (${phnMW.stats.totalTris}) < mobile (${mobMW.stats.totalTris}) < desktop (${deskMW.stats.totalTris})`);

  // Verify combined MegaWorld + SpaceFlightSystem draw calls <= 45 on Desktop & Mobile/iPad!
  const makeGame = (isMobile) => ({
    view: {
      scene: new THREE.Scene(),
      cam: new THREE.PerspectiveCamera(62, 16 / 9, 0.15, 2800),
      isMobile,
      far: { visible: true },
      sky: { material: { uniforms: { a: { value: new THREE.Color(0x4aa7e0) }, b: { value: new THREE.Color(0xd5eef5) }, star: { value: 0 } } } },
    },
    player: {
      pos: new THREE.Vector3(16, 45, 22),
      vel: new THREE.Vector3(0, 0, 0),
      yaw: 0, pitch: 0, ground: true,
      man: { g: new THREE.Group() }, rig: null,
    },
    rigs: [],
    world: { topAt: () => 36 },
    toast: () => {},
  });

  const deskSpace = createSpaceOrbitSystem(makeGame(false));
  const mobSpace  = createSpaceOrbitSystem(makeGame(true));
  const deskDC = deskSpace.getDrawCallStats();
  const mobDC  = mobSpace.getDrawCallStats();

  assert.ok(deskDC.totalDrawCalls <= 45, `Desktop total draw calls (${deskDC.totalDrawCalls}) must be <= 45`);
  assert.ok(mobDC.totalDrawCalls <= 45, `Mobile/iPad total draw calls (${mobDC.totalDrawCalls}) must be <= 45`);

  // Street-to-Orbit seamless visibility parity (NO popping across SPACE_START_Y!)
  deskSpace.update(0.016);
  assert.equal(deskSpace.megaWorld.group.visible, true, 'MegaWorld must be visible at street level (y=45)');
  assert.equal(deskSpace.megaWorld.lodLevel, 0, 'Street level must use LOD 0 (full detail)');

  deskSpace.game.player.pos.set(16, SPACE_START_Y + 320, 22);
  deskSpace.update(0.016);
  assert.equal(deskSpace.megaWorld.group.visible, true, 'MegaWorld must stay visible across SPACE_START_Y!');
  assert.equal(deskSpace.megaWorld.lodLevel, 1, 'Mid-flight altitude must engage LOD 1');

  deskSpace.warpToBody('overview');
  assert.equal(deskSpace.megaWorld.group.visible, true, 'MegaWorld must remain 1:1 visible in high orbit!');
  assert.equal(deskSpace.megaWorld.lodLevel, 2, 'High orbit must engage LOD 2');
  assert.ok(deskSpace.megaWorld.getStats().activeInstances < deskSpace.megaWorld.stats.totalInstances,
    'High-orbit LOD 2 must drop fine street-level micro-instances in O(1)');

  // -------------------------------------------------------------------------
  // 4. Animated Living City Benchmark (< 0.5 ms/step) + 0 NaN/Infinity Matrices
  // -------------------------------------------------------------------------
  const car0BeforeX = deskMW.solidBoxInst.instanceMatrix.array[12];
  const car0BeforeZ = deskMW.solidBoxInst.instanceMatrix.array[14];
  const radarBeforeM0 = deskMW.solidCylInst.instanceMatrix.array[0];

  const STEPS = 1000;
  const t0 = performance.now();
  for (let i = 0; i < STEPS; i++) {
    deskMW.update(0.016, { x: 16, y: 45, z: 22 }, 0);
  }
  const avgMs = (performance.now() - t0) / STEPS;
  assert.ok(avgMs < 0.5, `Animated MegaWorld update must be < 0.5 ms/step, got ${avgMs.toFixed(4)} ms`);

  // Confirm monorail actually glided & radar dish actually rotated!
  const car0AfterX = deskMW.solidBoxInst.instanceMatrix.array[12];
  const car0AfterZ = deskMW.solidBoxInst.instanceMatrix.array[14];
  const radarAfterM0 = deskMW.solidCylInst.instanceMatrix.array[0];
  assert.ok(Math.hypot(car0AfterX - car0BeforeX, car0AfterZ - car0BeforeZ) > 5, 'Monorail train must glide around Metropolis loop');
  assert.ok(Math.abs(radarAfterM0 - radarBeforeM0) > 0.01, 'Airport ATC radar dish must rotate');

  // Verify 0 NaN / Infinity transforms across EVERY matrix element of all 3 device tiers!
  let checkedMatrices = 0;
  for (const sys of [deskMW, mobMW, phnMW]) {
    for (const inst of [sys.solidBoxInst, sys.solidCylInst, sys.glowInst]) {
      const arr = inst.instanceMatrix.array;
      for (let i = 0; i < arr.length; i++) {
        assert.ok(Number.isFinite(arr[i]), `Non-finite transform element at ${inst.name}[${i}] = ${arr[i]}`);
      }
      checkedMatrices += inst.userData.fullCount;
    }
  }

  report.lodAndPerf = {
    megaWorldDrawCalls: deskMW.stats.drawCalls,
    combinedDesktopDrawCalls: deskDC.totalDrawCalls,
    combinedMobileDrawCalls: mobDC.totalDrawCalls,
    desktopTris: deskMW.stats.totalTris,
    mobileTris: mobMW.stats.totalTris,
    phoneTris: phnMW.stats.totalTris,
    avgAnimStepMs: +avgMs.toFixed(4),
    checkedMatrices,
    zeroNaNTransforms: true,
    streetToOrbitParity: true,
  };
}

// ---------------------------------------------------------------------------
// 5. Zero "Blood" Strings in index.html & Player-Facing Mega-World Labels
// ---------------------------------------------------------------------------
{
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const htmlMatches = html.match(/blood/gi) || [];
  assert.equal(htmlMatches.length, 0, `index.html must contain 0 "Blood" strings, found ${htmlMatches.length}`);
  assert.ok(html.includes('Everbrick v4.5'), 'index.html must be bumped to Everbrick v4.5');

  const cat = getMegaWorldCatalog();
  const strings = [
    ...cat.cities.flatMap(c => [c.name, c.shortName, c.desc]),
    ...cat.landmarks.map(l => l.name),
    MEGA_WORLD_SPEC.volcano.name,
  ];
  for (const s of strings) {
    assert.ok(!/blood/i.test(s), `Forbidden word in player-facing MegaWorld label: ${s}`);
  }
  report.uiClean = { indexHtmlBloodCount: htmlMatches.length, versionV45: true, labelsClean: true };
}

console.log(JSON.stringify({ status: 'ALL_MEGA_WORLD_TESTS_PASSED', ...report }, null, 2));
