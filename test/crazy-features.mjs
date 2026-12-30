// Pure-Node verification suite for Everbrick's 10 Crazy Physics Features (js/crazy_features.js)
// Run: node test/crazy-features.mjs
// Zero browser required — uses real 'three' if installed, or an in-memory minimal Three.js mock.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { registerHooks } from 'node:module';
import { performance } from 'node:perf_hooks';

// ============================================================================
// 1. Minimal Zero-Dependency Three.js Mock Hook (if node_modules/three absent)
// ============================================================================
const THREE_MOCK_SRC = `
export const DynamicDrawUsage = 35048;
export const DoubleSide = 2;

export class Vector3 {
  constructor(x = 0, y = 0, z = 0) { this.x = x; this.y = y; this.z = z; }
  set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; }
  copy(v) { this.x = v.x; this.y = v.y; this.z = v.z; return this; }
  clone() { return new Vector3(this.x, this.y, this.z); }
  add(v) { this.x += v.x; this.y += v.y; this.z += v.z; return this; }
  sub(v) { this.x -= v.x; this.y -= v.y; this.z -= v.z; return this; }
  subVectors(a, b) { this.x = a.x - b.x; this.y = a.y - b.y; this.z = a.z - b.z; return this; }
  addScaledVector(v, s) { this.x += v.x * s; this.y += v.y * s; this.z += v.z * s; return this; }
  multiplyScalar(s) { this.x *= s; this.y *= s; this.z *= s; return this; }
  dot(v) { return this.x * v.x + this.y * v.y + this.z * v.z; }
  crossVectors(a, b) {
    const ax = a.x, ay = a.y, az = a.z, bx = b.x, by = b.y, bz = b.z;
    this.x = ay * bz - az * by;
    this.y = az * bx - ax * bz;
    this.z = ax * by - ay * bx;
    return this;
  }
  lengthSq() { return this.x * this.x + this.y * this.y + this.z * this.z; }
  length() { return Math.sqrt(this.lengthSq()); }
  normalize() {
    const l = this.length();
    if (l > 0) { this.x /= l; this.y /= l; this.z /= l; }
    return this;
  }
  distanceToSquared(v) {
    const dx = this.x - v.x, dy = this.y - v.y, dz = this.z - v.z;
    return dx * dx + dy * dy + dz * dz;
  }
  distanceTo(v) { return Math.sqrt(this.distanceToSquared(v)); }
}

export class Euler {
  constructor(x = 0, y = 0, z = 0) { this.x = x; this.y = y; this.z = z; }
  set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; }
}

export class Quaternion {
  constructor(x = 0, y = 0, z = 0, w = 1) { this.x = x; this.y = y; this.z = z; this.w = w; }
  copy(q) { this.x = q.x; this.y = q.y; this.z = q.z; this.w = q.w; return this; }
  identity() { this.x = 0; this.y = 0; this.z = 0; this.w = 1; return this; }
  setFromAxisAngle(axis, angle) {
    const h = angle * 0.5, s = Math.sin(h);
    this.x = axis.x * s; this.y = axis.y * s; this.z = axis.z * s; this.w = Math.cos(h);
    return this;
  }
  setFromUnitVectors(vFrom, vTo) {
    let r = vFrom.dot(vTo) + 1;
    if (r < 1e-6) {
      r = 0;
      if (Math.abs(vFrom.x) > Math.abs(vFrom.z)) {
        this.x = -vFrom.y; this.y = vFrom.x; this.z = 0; this.w = r;
      } else {
        this.x = 0; this.y = -vFrom.z; this.z = vFrom.y; this.w = r;
      }
    } else {
      this.x = vFrom.y * vTo.z - vFrom.z * vTo.y;
      this.y = vFrom.z * vTo.x - vFrom.x * vTo.z;
      this.z = vFrom.x * vTo.y - vFrom.y * vTo.x;
      this.w = r;
    }
    const l = Math.hypot(this.x, this.y, this.z, this.w) || 1;
    this.x /= l; this.y /= l; this.z /= l; this.w /= l;
    return this;
  }
  multiply(q) {
    const ax = this.x, ay = this.y, az = this.z, aw = this.w;
    const bx = q.x, by = q.y, bz = q.z, bw = q.w;
    this.x = ax * bw + aw * bx + ay * bz - az * by;
    this.y = ay * bw + aw * by + az * bx - ax * bz;
    this.z = az * bw + aw * bz + ax * by - ay * bx;
    this.w = aw * bw - ax * bx - ay * by - az * bz;
    return this;
  }
}

export class Matrix4 {
  constructor() {
    this.elements = new Float32Array(16);
    this.elements[0] = this.elements[5] = this.elements[10] = this.elements[15] = 1;
  }
  compose(pos, q, sc) {
    const e = this.elements;
    const x = q.x, y = q.y, z = q.z, w = q.w;
    const x2 = x + x, y2 = y + y, z2 = z + z;
    const xx = x * x2, xy = x * y2, xz = x * z2;
    const yy = y * y2, yz = y * z2, zz = z * z2;
    const wx = w * x2, wy = w * y2, wz = w * z2;
    e[0] = (1 - (yy + zz)) * sc.x; e[1] = (xy + wz) * sc.x; e[2] = (xz - wy) * sc.x; e[3] = 0;
    e[4] = (xy - wz) * sc.y; e[5] = (1 - (xx + zz)) * sc.y; e[6] = (yz + wx) * sc.y; e[7] = 0;
    e[8] = (xz + wy) * sc.z; e[9] = (yz - wx) * sc.z; e[10] = (1 - (xx + yy)) * sc.z; e[11] = 0;
    e[12] = pos.x; e[13] = pos.y; e[14] = pos.z; e[15] = 1;
    return this;
  }
}

export class Color {
  constructor(hex = 0xffffff) { this.setHex(hex); }
  setHex(hex) {
    this.r = ((hex >> 16) & 255) / 255;
    this.g = ((hex >> 8) & 255) / 255;
    this.b = (hex & 255) / 255;
    return this;
  }
}

export class BufferAttribute {
  constructor(array, itemSize) {
    this.array = array;
    this.itemSize = itemSize;
    this.count = Math.floor(array.length / itemSize);
    this.needsUpdate = false;
  }
  setUsage() { return this; }
}
export class InstancedBufferAttribute extends BufferAttribute {}

export class BufferGeometry {
  constructor() { this.disposed = false; }
  dispose() { this.disposed = true; }
}
export class BoxGeometry extends BufferGeometry {}
export class CylinderGeometry extends BufferGeometry {}
export class ConeGeometry extends BufferGeometry {}
export class TorusGeometry extends BufferGeometry {}

export class Material {
  constructor(p = {}) { Object.assign(this, p); this.disposed = false; }
  dispose() { this.disposed = true; }
}
export class MeshBasicMaterial extends Material {}
export class MeshStandardMaterial extends Material {}

export class Object3D {
  constructor() {
    this.children = [];
    this.parent = null;
    this.visible = true;
    this.name = '';
    this.position = new Vector3();
    this.rotation = new Euler();
    this.quaternion = new Quaternion();
    this.scale = new Vector3(1, 1, 1);
  }
  add(...objs) {
    for (const o of objs) {
      if (!o) continue;
      o.parent = this;
      this.children.push(o);
    }
    return this;
  }
  remove(o) {
    const i = this.children.indexOf(o);
    if (i >= 0) { this.children.splice(i, 1); o.parent = null; }
    return this;
  }
}
export class Group extends Object3D {}
export class Scene extends Object3D {}
export class Mesh extends Object3D {
  constructor(geometry, material) { super(); this.geometry = geometry; this.material = material; }
  dispose() {}
}
export class InstancedMesh extends Mesh {
  constructor(geometry, material, count) {
    super(geometry, material);
    this.count = count;
    this.frustumCulled = false;
    this.instanceMatrix = new BufferAttribute(new Float32Array(count * 16), 16);
    this.instanceColor = null;
  }
}
`;

let useMockThree = false;
try {
  await import('three');
} catch {
  useMockThree = true;
  registerHooks({
    resolve(specifier, context, nextResolve) {
      if (specifier === 'three') return { url: 'three-mock://three', shortCircuit: true };
      return nextResolve(specifier, context);
    },
    load(url, context, nextLoad) {
      if (url === 'three-mock://three') {
        return { format: 'module', source: THREE_MOCK_SRC, shortCircuit: true };
      }
      return nextLoad(url, context);
    },
  });
}

const THREE = await import('three');
const { CRAZY_FEATURES, CrazyFeaturesSystem } = await import('../js/crazy_features.js');
const { H, PL } = await import('../js/util.js');

// ============================================================================
// 2. Helper: Kid-Safe Check + Mock Everbrick Game World
// ============================================================================
function assertFiniteVec3(v, label) {
  assert.ok(Number.isFinite(v.x) && Number.isFinite(v.y) && Number.isFinite(v.z), `Non-finite Vector3 in ${label}: (${v.x}, ${v.y}, ${v.z})`);
}

function createMockGame() {
  const scene = new THREE.Scene();
  const floorLayer = 30; // groundSurfaceY = (30 + 1) * 1.2 = 37.2
  const floorY = (floorLayer + 1) * H;
  const events = {
    toasts: [],
    sfx: [],
    plumes: 0,
    explosions: 0,
    sparks: 0,
    assembledKits: [],
    bolts: [],
    monsterDmg: [],
  };

  const game = {
    creative: false,
    shake: 0,
    th: { g: 1.0 },
    view: { scene, isMobile: false },
    world: { topAt: () => floorLayer },
    inv: { bricks: 100, metal: 10, pellets: 5, crystal: 0 },
    input: { x: 0, z: 0, jump: 0, down: 0, run: 0, fire: 0 },
    dir: new THREE.Vector3(0, 0, 1),
    spaceFlight: { telemetry: { gravityG: 1.0 } },
    player: {
      pos: new THREE.Vector3(0, floorY, 0),
      vel: new THREE.Vector3(0, 0, 0),
      yaw: 0,
      pitch: 0,
      ground: true,
      dead: 0,
      rig: null,
    },
    rigs: [],
    loose: [],
    foes: [],
    monsters: {
      list: [],
      damage(m, dmg, dir) {
        events.monsterDmg.push({ m, dmg });
        m.hp -= dmg;
        if (dir) m.vel.addScaledVector(dir, 8);
      },
    },
    brickFx: {
      emitRocketPlume() { events.plumes++; },
      emitLegoExplosion() { events.explosions++; },
      emitCrashSparks() { events.sparks++; },
      emitDetachedBrick() {},
    },
    toast(t, b) { events.toasts.push([t, b]); },
    sfx(n) { events.sfx.push(n); },
    assemble(kit, pos) { events.assembledKits.push({ kit, pos: pos.clone() }); },
    bolt(p, d, dmg) { events.bolts.push({ p, d, dmg }); },
    knock(f, dmg) { f.hp -= dmg; },
    floorY,
    events,
  };

  // Helper to integrate mock world bodies cleanly each step
  game.stepMockPhysics = (dt) => {
    const gAcc = 24 * (game.spaceFlight.telemetry.gravityG ?? 1.0);
    const P = game.player;
    if (!P.ground) P.vel.y -= gAcc * dt;
    P.pos.addScaledVector(P.vel, dt);
    if (P.pos.y <= floorY) { P.pos.y = floorY; if (P.vel.y < 0) P.vel.y = 0; P.ground = true; }
    else P.ground = false;

    for (const r of game.rigs) {
      if (!r.alive) continue;
      r.body.v.y -= gAcc * dt;
      r.body.p.addScaledVector(r.body.v, dt);
      if (r.body.p.y < floorY + 1) { r.body.p.y = floorY + 1; if (r.body.v.y < 0) r.body.v.y = 0; }
    }
    for (const m of game.monsters.list) {
      if (m.hp <= 0) continue;
      m.vel.y -= gAcc * dt;
      m.pos.addScaledVector(m.vel, dt);
      if (m.pos.y < floorY) { m.pos.y = floorY; if (m.vel.y < 0) m.vel.y = 0; }
    }
    for (const l of game.loose) {
      if (l.got) continue;
      l.b.v.y -= gAcc * dt;
      l.b.p.addScaledVector(l.b.v, dt);
      if (l.b.p.y < floorY + 0.5) { l.b.p.y = floorY + 0.5; if (l.b.v.y < 0) l.b.v.y = 0; }
    }
  };

  return game;
}

function makeMockRig(x, y, z, name = 'Test Car', team = 'folk') {
  return {
    name,
    team,
    alive: true,
    rad: 3.0,
    vehicleMode: 'ground',
    kin: null,
    parts: [1, 2, 3, 4],
    body: {
      p: new THREE.Vector3(x, y, z),
      v: new THREE.Vector3(0, 0, 0),
      w: new THREE.Vector3(0, 0, 0),
      q: new THREE.Quaternion(),
      asleep: false,
      still: 0,
    },
    hurt() { this.hurtCalls = (this.hurtCalls || 0) + 1; },
  };
}

function makeMockMonster(x, y, z, name = 'Brick Rex') {
  return {
    name,
    hp: 150,
    maxHp: 150,
    rad: 2.4,
    h: 5.5,
    dying: 0,
    pos: new THREE.Vector3(x, y, z),
    vel: new THREE.Vector3(0, 0, 0),
    vis: { root: new THREE.Group() },
  };
}

function makeMockLoose(x, y, z) {
  return {
    got: 0,
    b: {
      p: new THREE.Vector3(x, y, z),
      v: new THREE.Vector3(0, 0, 0),
      w: new THREE.Vector3(0, 0, 0),
      asleep: false,
      still: 0,
    },
  };
}

// ============================================================================
// 3. Static Content & Kid-Safety Check
// ============================================================================
const srcText = fs.readFileSync(new URL('../js/crazy_features.js', import.meta.url), 'utf8');
assert.equal(/b\u006cood/i.test(srcText), false, 'crazy_features.js MUST be 100% kid-safe (zero forbidden word occurrences)');

const EXPECTED_IDS = [
  'magnet_beam', 'jetpack', 'ufo_abduct', 'black_hole', 'stunt_loop',
  'slow_mo', 'freeze_ray', 'parachute', 'friendly_mech', 'orbital_drop',
];
assert.equal(CRAZY_FEATURES.length, 10, 'Must export exactly 10 CRAZY_FEATURES');
assert.deepEqual(CRAZY_FEATURES.map(f => f.id), EXPECTED_IDS, 'Feature IDs must match contract');
console.log(`PASS [0/11] Catalog metadata (10 features) & 100% kid-safe check (${useMockThree ? 'mock-three' : 'real-three'})`);

// ============================================================================
// 4. Feature 1: Magnet Crane & Tractor Beam
// ============================================================================
{
  const g = createMockGame();
  const crazy = new CrazyFeaturesSystem(g);
  const car = makeMockRig(0, g.floorY + 1, 18, 'Magnet Target Car');
  g.rigs.push(car);

  const lock = crazy.trigger('magnet_beam', new THREE.Vector3(0, g.floorY + 2, 0), new THREE.Vector3(0, 0, 1));
  assert.equal(lock.ok, true);
  assert.equal(lock.active, true);
  assert.equal(lock.targetKind, 'rig');

  for (let i = 0; i < 30; i++) {
    crazy.step(1 / 60);
    g.stepMockPhysics(1 / 60);
    assertFiniteVec3(car.body.p, 'magnet car pos');
    assertFiniteVec3(car.body.v, 'magnet car vel');
  }
  // Car should be suspended off the ground by the spring-damper beam
  assert.ok(car.body.p.y > g.floorY + 1.5, `Magnet beam should lift car, got y=${car.body.p.y}`);

  // Second trigger releases & violently flings it forward!
  const fling = crazy.trigger('magnet_beam', new THREE.Vector3(0, g.floorY + 2, 0), new THREE.Vector3(0, 0.2, 1));
  assert.equal(fling.active, false);
  assert.equal(fling.action, 'flung');
  assert.ok(car.body.v.length() > 40, `Expected violent magnet fling > 40, got ${car.body.v.length()}`);
  crazy.dispose();
  console.log('PASS [1/11] Magnet Crane & Tractor Beam (spring-damper hold + violent fling)');
}

// ============================================================================
// 5. Feature 2: Minifig Jetpack & Orbital EVA Suit (1G, 0.16G Lunar, 0G EVA)
// ============================================================================
{
  const g = createMockGame();
  const crazy = new CrazyFeaturesSystem(g);
  const res = crazy.trigger('jetpack');
  assert.equal(res.active, true);

  // Regime A: 1G Earth climb
  g.input.jump = 1;
  for (let i = 0; i < 30; i++) {
    crazy.step(1 / 60);
    g.stepMockPhysics(1 / 60);
    assertFiniteVec3(g.player.vel, 'jetpack 1G vel');
  }
  assert.ok(g.player.pos.y > g.floorY + 2, '1G Jetpack must lift player upward');
  assert.ok(g.events.plumes > 0, 'Jetpack must emit 1x1 stop-motion flame studs via g.brickFx');

  // Regime B: 0.16G Lunar hop
  g.spaceFlight.telemetry.gravityG = 0.16;
  const stLunar = crazy.step(1 / 60);
  assert.equal(stLunar.jetpackMode, 'LUNAR-0.16G');

  // Regime C: 6-DOF Zero-G Orbital EVA
  g.spaceFlight.telemetry.gravityG = 0.04;
  g.player.pitch = 0.4;
  g.input.jump = 0;
  g.input.z = 1;
  const stEva = crazy.step(1 / 60);
  assert.equal(stEva.jetpackMode, '0G-EVA');
  assertFiniteVec3(g.player.vel, 'jetpack 0G EVA vel');

  const off = crazy.trigger('jetpack');
  assert.equal(off.active, false);
  crazy.dispose();
  console.log('PASS [2/11] Minifig Jetpack & Orbital EVA Suit (1G + 0.16G Lunar + 6-DOF 0G + brickFx plumes)');
}

// ============================================================================
// 6. Feature 3: Alien LEGO UFO Abduction Saucer
// ============================================================================
{
  const g = createMockGame();
  const crazy = new CrazyFeaturesSystem(g);
  const car = makeMockRig(0, g.floorY + 1, 16, 'Abducted Sedan');
  const mon = makeMockMonster(2, g.floorY, 16, 'Abducted Spider');
  const brk = makeMockLoose(-2, g.floorY + 0.5, 16);
  g.rigs.push(car);
  g.monsters.list.push(mon);
  g.loose.push(brk);

  const r = crazy.trigger('ufo_abduct', new THREE.Vector3(0, g.floorY + 2, 0), new THREE.Vector3(0, 0, 1));
  assert.equal(r.ok, true);

  // Step 3 seconds -> UFO should physically lift car, monster, and loose brick high into the sky!
  for (let i = 0; i < 180; i++) {
    crazy.step(1 / 60);
    g.stepMockPhysics(1 / 60);
  }
  assert.ok(car.body.p.y > g.floorY + 8, `UFO must lift car upward, got y=${car.body.p.y}`);
  assert.ok(mon.pos.y > g.floorY + 8, `UFO must lift monster upward, got y=${mon.pos.y}`);
  assert.ok(brk.b.p.y > g.floorY + 8, `UFO must lift loose brick upward, got y=${brk.b.p.y}`);

  // Step remaining 10 seconds -> beam drops them and UFO departs cleanly!
  let status;
  for (let i = 0; i < 600; i++) {
    status = crazy.step(1 / 60);
    g.stepMockPhysics(1 / 60);
  }
  assert.equal(status.ufoCount, 0, 'UFO must depart and clean up after duration');
  crazy.dispose();
  console.log('PASS [3/11] Alien LEGO UFO Abduction Saucer (lifts cars/monsters/bricks + drops + cleanup)');
}

// ============================================================================
// 7. Feature 4: Newtonian LEGO Black Hole (10s Spiral -> Hawking Pop)
// ============================================================================
{
  const g = createMockGame();
  const crazy = new CrazyFeaturesSystem(g);
  const car = makeMockRig(12, g.floorY + 1, 20, 'Orbiting Van');
  const brkAtCore = makeMockLoose(0, g.floorY + 8.5, 20); // directly at singularity (r ~ 0 NaN test!)
  g.rigs.push(car);
  g.loose.push(brkAtCore);

  const res = crazy.trigger('black_hole', new THREE.Vector3(0, g.floorY + 2, 0), new THREE.Vector3(0, 0, 1));
  assert.equal(res.ok, true);
  const bhPos = res.pos;
  const startDist = car.body.p.distanceTo(bhPos);

  // Pull & swirl for 2.5 seconds
  for (let i = 0; i < 150; i++) {
    crazy.step(1 / 60);
    g.stepMockPhysics(1 / 60);
    assertFiniteVec3(car.body.p, 'blackhole car pos');
    assertFiniteVec3(brkAtCore.b.p, 'blackhole core brick pos');
  }
  const pulledDist = car.body.p.distanceTo(bhPos);
  assert.ok(pulledDist < startDist, `Black hole must pull car inward (${pulledDist.toFixed(1)} < ${startDist.toFixed(1)})`);

  // Step past 10s -> Hawking Pop!
  let st;
  for (let i = 0; i < 480; i++) {
    st = crazy.step(1 / 60);
    g.stepMockPhysics(1 / 60);
  }
  assert.equal(st.blackHoleCount, 0, 'Black hole must Hawking-pop and deactivate after 10s');
  assert.ok(g.events.explosions >= 1, 'Hawking Pop must emit explosion & 1x1 brick burst');
  crazy.dispose();
  console.log('PASS [4/11] Newtonian LEGO Black Hole (inverse-square pull + r=0 finite guard + 10s Hawking Pop)');
}

// ============================================================================
// 8. Feature 5: Mega Stunt Ramp, Loop-the-Loop & Turbo Boost Pads
// ============================================================================
{
  const g = createMockGame();
  const crazy = new CrazyFeaturesSystem(g);
  const res = crazy.trigger('stunt_loop', new THREE.Vector3(0, g.floorY + 2, 0), new THREE.Vector3(0, 0, 1));
  assert.equal(res.ok, true);

  // Test A: Turbo Boost Pad accelerates a stationary car forward
  const car = makeMockRig(0, g.floorY + 1, 14, 'Stunt Racer'); // s = 4 (on boost pads [0..12])
  g.rigs.push(car);
  for (let i = 0; i < 20; i++) crazy.step(1 / 60);
  assert.ok(car.body.v.z > 15, `Boost pads must accelerate car forward, got vz=${car.body.v.z}`);

  // Test B: Curved Stunt Ramp launches car tangentially upward
  car.body.p.set(0, g.floorY + 5.5, 34); // s = 24 (near top of curved ramp)
  car.body.v.set(0, 0, 35);
  crazy.step(1 / 60);
  assert.ok(car.body.v.y > 10, `Curved ramp must impart upward tangential velocity, got vy=${car.body.v.y}`);

  // Test C: Real Centripetal Loop-the-Loop (fast car clears loop; slow car cannot!)
  const slowCar = makeMockRig(0, g.floorY + 1.2, 46, 'Slow Car'); // at loop entry
  slowCar.body.v.set(0, 0, 5); // v^2/R = 25/11 = 2.27 << g = 24
  g.rigs.push(slowCar);
  for (let i = 0; i < 60; i++) crazy.step(1 / 60);
  assert.equal(crazy.stuntStats.loopsCleared, 0, 'Slow car (v^2/R < g) must NOT clear loop');

  const fastCar = makeMockRig(0, g.floorY + 1.2, 46, 'Turbo Loop Car');
  fastCar.body.v.set(0, 0, 42); // v^2/R = 1764/11 = 160 >> g = 24!
  g.rigs.push(fastCar);
  for (let i = 0; i < 220; i++) crazy.step(1 / 60);
  assert.ok(crazy.stuntStats.loopsCleared >= 1, `Fast car (v^2/R > g) must clear 360-deg loop, got ${crazy.stuntStats.loopsCleared}`);
  crazy.dispose();
  console.log('PASS [5/11] Mega Stunt Ramp, Loop-the-Loop & Turbo Boost Pads (boost + ramp launch + real v²/R > g loop)');
}

// ============================================================================
// 9. Feature 6: Cinematic Stop-Motion Bullet-Time (0.25x Time Scale)
// ============================================================================
{
  const g = createMockGame();
  const crazy = new CrazyFeaturesSystem(g);
  assert.equal(crazy.timeScale, 1.0);
  const on = crazy.trigger('slow_mo');
  assert.equal(on.active, true);
  for (let i = 0; i < 60; i++) crazy.step(1 / 60);
  assert.ok(Math.abs(crazy.timeScale - 0.25) < 0.01, `Expected slow-mo timeScale ~ 0.25, got ${crazy.timeScale}`);
  assert.ok(Math.abs(crazy.scaledDt(0.04) - 0.01) < 0.001, 'scaledDt must scale by 0.25x');

  const off = crazy.trigger('slow_mo');
  assert.equal(off.active, false);
  for (let i = 0; i < 60; i++) crazy.step(1 / 60);
  assert.ok(Math.abs(crazy.timeScale - 1.0) < 0.01, `Expected restored timeScale ~ 1.0, got ${crazy.timeScale}`);
  crazy.dispose();
  console.log('PASS [6/11] Cinematic Stop-Motion Bullet-Time (smooth 0.25x <-> 1.0x timeScale)');
}

// ============================================================================
// 10. Feature 7: LEGO Ice Freeze Ray (6s Encasement + Brittle Ice Shatter)
// ============================================================================
{
  const g = createMockGame();
  const crazy = new CrazyFeaturesSystem(g);
  const mon = makeMockMonster(0, g.floorY, 20, 'Chilly Golem');
  mon.vel.set(5, 0, -4);
  g.monsters.list.push(mon);

  const hit = crazy.trigger('freeze_ray', new THREE.Vector3(0, g.floorY + 2.5, 0), new THREE.Vector3(0, 0, 1));
  assert.equal(hit.ok, true);
  assert.equal(hit.hit, true);
  assert.equal(mon.frozenT, 6.0);
  assert.equal(mon.vel.length(), 0, 'Frozen monster must have zero velocity');

  // Step 1s -> remains frozen and immobilized
  for (let i = 0; i < 60; i++) crazy.step(1 / 60);
  assert.ok(mon.frozenT > 4.8 && mon.frozenT < 5.2, `Expected ~5s remaining freeze, got ${mon.frozenT}`);

  // Hit frozen target -> shatters into 1x1 cyan ice studs + deals brittle damage!
  const hpBefore = mon.hp;
  const shattered = crazy.onHitTarget(mon, new THREE.Vector3(0, 0, 1));
  assert.equal(shattered, true);
  assert.equal(mon.frozenT, 0);
  assert.ok(mon.hp < hpBefore, 'Shattering frozen monster must deal bonus brittle damage');
  assert.ok(crazy.shatterCount >= 1);
  assert.ok(crazy.studPool.activeCount >= 20, 'Shatter must spawn 1x1 cyan ice studs');
  crazy.dispose();
  console.log('PASS [7/11] LEGO Ice Freeze Ray (6s ice encasement + brittle 1x1 cyan ice stud shatter)');
}

// ============================================================================
// 11. Feature 8: Deployable LEGO Parachute & Wingsuit (Quadratic Air Drag)
// ============================================================================
{
  const g = createMockGame();
  const crazy = new CrazyFeaturesSystem(g);
  g.player.pos.set(0, g.floorY + 120, 0);
  g.player.vel.set(0, -48, 0); // plummeting fast from skyscraper / orbit!
  g.player.ground = false;
  g.input.z = 1; // steer forward

  const dep = crazy.trigger('parachute');
  assert.equal(dep.active, true);

  for (let i = 0; i < 90; i++) {
    crazy.step(1 / 60);
    g.stepMockPhysics(1 / 60);
    assertFiniteVec3(g.player.vel, 'parachute vel');
  }
  assert.ok(g.player.vel.y > -7.0, `Quadratic drag must brake descent to safe speed, got vy=${g.player.vel.y}`);
  assert.ok(Math.hypot(g.player.vel.x, g.player.vel.z) > 6.0, 'Parachute wingsuit must provide steerable forward glide');
  assert.ok(crazy.parachute.dragForce > 0, 'Quadratic drag force must be positive');

  // Touchdown auto-stows cleanly
  g.player.pos.y = g.floorY;
  g.player.ground = true;
  const stLand = crazy.step(1 / 60);
  assert.equal(stLand.parachute, false, 'Parachute must auto-stow on touchdown');
  crazy.dispose();
  console.log('PASS [8/11] Deployable LEGO Parachute & Wingsuit (quadratic drag braking + steerable glide + auto-stow)');
}

// ============================================================================
// 12. Feature 9: Autonomous Friendly LEGO Defender Mech
// ============================================================================
{
  const g = createMockGame();
  const crazy = new CrazyFeaturesSystem(g);
  const foeMon = makeMockMonster(0, g.floorY, 26, 'Hostile Mech Target');
  g.monsters.list.push(foeMon);

  const sp = crazy.trigger('friendly_mech', new THREE.Vector3(0, g.floorY + 2, 0), new THREE.Vector3(0, 0, 1));
  assert.equal(sp.ok, true);

  // Step 3 seconds -> mech tracks monster, fires plasma bolts, and damages it!
  for (let i = 0; i < 180; i++) crazy.step(1 / 60);
  assert.ok(crazy.mechs[0].shotsFired >= 2, `Defender mech must fire plasma bolts, got ${crazy.mechs[0].shotsFired}`);
  assert.ok(foeMon.hp < foeMon.maxHp, `Defender mech bolts must damage hostile monster (${foeMon.hp} < ${foeMon.maxHp})`);
  crazy.dispose();
  console.log('PASS [9/11] Autonomous Friendly Defender Mech (patrol + threat tracking + plasma bolts)');
}

// ============================================================================
// 13. Feature 10: LEGO Fireworks & Orbital Supply Drop
// ============================================================================
{
  const g = createMockGame();
  const crazy = new CrazyFeaturesSystem(g);
  const bricksBefore = g.inv.bricks;
  const metalBefore = g.inv.metal;

  const od = crazy.trigger('orbital_drop', new THREE.Vector3(0, g.floorY + 2, 0), new THREE.Vector3(0, 0, 1));
  assert.equal(od.ok, true);
  assert.equal(od.fireworksLaunched, 5);

  // Step 7 seconds -> all 5 fireworks burst in 1x1 constellations AND golden supply crate lands & opens!
  for (let i = 0; i < 420; i++) crazy.step(1 / 60);
  assert.equal(crazy.supplyStats.fireworksBurst, 5, 'All 5 whistling firework rockets must burst');
  assert.equal(crazy.supplyStats.cratesOpened, 1, 'Parachuting golden supply crate must land and burst open');
  assert.equal(g.inv.bricks, bricksBefore + 120, 'Crate must award +120 bricks');
  assert.equal(g.inv.metal, metalBefore + 25, 'Crate must award +25 metal');
  assert.equal(g.events.assembledKits.length, 1, 'Crate must deploy a random bonus LEGO vehicle kit');
  crazy.dispose();
  console.log('PASS [10/11] LEGO Fireworks & Orbital Supply Drop (5 constellation bursts + golden crate + bonus resources & kit)');
}

// ============================================================================
// 14. Combined Stress Benchmark (< 0.5 ms/step), 1x1 Grid Invariant & NaN Fuzz
// ============================================================================
{
  const g = createMockGame();
  g.creative = true;
  const crazy = new CrazyFeaturesSystem(g);

  // Populate rich scene with vehicles, monsters & loose bricks
  for (let i = 0; i < 6; i++) g.rigs.push(makeMockRig((i - 3) * 6, g.floorY + 1, 18 + (i % 3) * 6, `Car ${i}`));
  for (let i = 0; i < 5; i++) g.monsters.list.push(makeMockMonster((i - 2) * 7, g.floorY, 22, `Mon ${i}`));
  for (let i = 0; i < 20; i++) g.loose.push(makeMockLoose((i % 5) * 3 - 6, g.floorY + 1, 15 + Math.floor(i / 5) * 3));

  // Trigger ALL 10 features simultaneously!
  const orig = new THREE.Vector3(0, g.floorY + 2, 0);
  const aim = new THREE.Vector3(0, 0, 1);
  for (const id of EXPECTED_IDS) crazy.trigger(id, orig, aim);

  // Fuzz bad inputs (NaN origin, zero aimDir, extreme/NaN dt) — must NEVER throw or emit NaN!
  crazy.trigger('black_hole', { x: NaN, y: Infinity, z: -Infinity }, { x: 0, y: 0, z: 0 });
  crazy.step(NaN);
  crazy.step(-5);
  crazy.step(99);

  // Warm up 20 frames, then benchmark 200 frames with ALL 10 features running simultaneously!
  for (let i = 0; i < 20; i++) {
    crazy.step(1 / 60);
    g.stepMockPhysics(1 / 60);
  }
  const t0 = performance.now();
  let lastHud = null;
  for (let i = 0; i < 200; i++) {
    lastHud = crazy.step(1 / 60);
    g.stepMockPhysics(1 / 60);
  }
  const avgMs = (performance.now() - t0) / 200;

  assert.ok(avgMs < 0.5, `Expected < 0.5 ms/step with all 10 features active, got ${avgMs.toFixed(4)} ms/step`);
  assert.ok(Number.isFinite(lastHud.timeScale), 'HUD timeScale must be finite');
  assertFiniteVec3(g.player.pos, 'stress player pos');
  assertFiniteVec3(g.player.vel, 'stress player vel');
  for (const r of g.rigs) { assertFiniteVec3(r.body.p, 'stress rig pos'); assertFiniteVec3(r.body.v, 'stress rig vel'); }
  for (const m of g.monsters.list) { assertFiniteVec3(m.pos, 'stress mon pos'); assertFiniteVec3(m.vel, 'stress mon vel'); }
  for (const l of g.loose) { assertFiniteVec3(l.b.p, 'stress loose pos'); assertFiniteVec3(l.b.v, 'stress loose vel'); }

  // Verify 1x1 stop-motion stud invariant: fixed scale === 1.0 and stud/plate lattice alignment!
  const matArr = crazy.studPool.mesh.instanceMatrix.array;
  const studCount = crazy.studPool.mesh.count;
  assert.ok(studCount > 0, 'Expected active 1x1 stop-motion studs during combined stress test');
  for (let i = 0; i < studCount; i++) {
    const a = i * 16;
    const sx = Math.hypot(matArr[a], matArr[a + 1], matArr[a + 2]);
    const sy = Math.hypot(matArr[a + 4], matArr[a + 5], matArr[a + 6]);
    const sz = Math.hypot(matArr[a + 8], matArr[a + 9], matArr[a + 10]);
    assert.ok(Math.abs(sx - 1) < 1e-4 && Math.abs(sy - 1) < 1e-4 && Math.abs(sz - 1) < 1e-4, `1x1 stud scale must be 1.0, got (${sx},${sy},${sz})`);
    const gx = matArr[a + 12], gy = matArr[a + 13], gz = matArr[a + 14];
    assert.ok(Math.abs(gx - Math.round(gx)) < 1e-4 && Math.abs(gz - Math.round(gz)) < 1e-4, 'Stud X/Z must snap to integer 1x1 stud grid');
    assert.ok(Math.abs(gy / PL - Math.round(gy / PL)) < 1e-3, 'Stud Y must snap to discrete plate height PL');
  }

  // Cleanup check
  crazy.reset();
  const cleanHud = crazy.getHudStatus();
  assert.equal(cleanHud.ufoCount, 0);
  assert.equal(cleanHud.blackHoleCount, 0);
  assert.equal(cleanHud.rampCount, 0);
  assert.equal(cleanHud.frozenCount, 0);
  assert.equal(cleanHud.mechCount, 0);
  assert.equal(cleanHud.dropCount, 0);
  assert.equal(cleanHud.studParticles, 0);
  assert.equal(cleanHud.timeScale, 1.0);
  crazy.dispose();
  console.log(`PASS [11/11] Combined 10-feature stress + NaN fuzz + 1x1 grid check (${avgMs.toFixed(4)} ms/step < 0.5 ms!)`);
}

console.log('\nALL 11/11 EVERBRICK CRAZY FEATURES TESTS PASSED!');
