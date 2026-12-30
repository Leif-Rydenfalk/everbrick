// Everbrick — 10 Crazy Physics-Driven LEGO Gameplay Features
// Zero-GC pooled Three.js implementation designed for 60-120 FPS on phones, iPads & desktop.
// Authentic 1x1 grid-quantized stop-motion LEGO stud VFX (fixed 1:1 brick scale, 15 Hz cadence).
import * as THREE from 'three';
import { H, PL, clamp } from './util.js';

const STEP_HZ = 15;
const STEP_DT = 1 / STEP_HZ;
const BASE_GRAVITY = 24.0;
const COS90 = [1, 0, -1, 0];
const SIN90 = [0, 1, 0, -1];

// Pre-allocated module-level scratch math objects (ZERO per-frame GC allocations!)
const _v0 = new THREE.Vector3();
const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _v3 = new THREE.Vector3();
const _v4 = new THREE.Vector3();
const _v5 = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);
const _q0 = new THREE.Quaternion();
const _q1 = new THREE.Quaternion();
const _m0 = new THREE.Matrix4();
const _c0 = new THREE.Color();

const FIREWORK_PALETTES = [
  [0xff3b30, 0xffd84d, 0xffffff],
  [0x36c9ff, 0x5fe9ff, 0xffffff],
  [0x7bc52e, 0xd4ff4d, 0xfff3cf],
  [0xd94dff, 0xff6ec7, 0xffd84d],
  [0xff8200, 0xffd23f, 0xff451a],
];

const HAWKING_COLORS = [0x9b4dff, 0xffd84d, 0x5fe9ff, 0xff59c7, 0xffffff];
const ICE_COLORS = [0x5fe9ff, 0x8ef5ff, 0xcffaff, 0x26b6e8];

// Built-in bonus LEGO vehicle kits dropped by Orbital Supply Crates (exact kits.js schema)
const SUPPLY_VEHICLE_KITS = [
  {
    id: 'orbital_turbo_kart',
    name: 'Orbital Turbo Kart',
    kind: 'land',
    parts: [
      { id: 'plate',  x: -2, y: 2, z: 0,  s: [4, 1, 8], c: 2,  f: 0, fn: 'hull',   flip: 0 },
      { id: 'wheel',  x:  2, y: 0, z: 1,  s: [1, 5, 2], c: 11, f: 0, fn: 'wheel',  flip: 0 },
      { id: 'wheel',  x: -3, y: 0, z: 1,  s: [1, 5, 2], c: 11, f: 0, fn: 'wheel',  flip: 0 },
      { id: 'wheel',  x:  2, y: 0, z: 5,  s: [1, 5, 2], c: 11, f: 0, fn: 'wheel',  flip: 0 },
      { id: 'wheel',  x: -3, y: 0, z: 5,  s: [1, 5, 2], c: 11, f: 0, fn: 'wheel',  flip: 0 },
      { id: 'seat',   x: -1, y: 3, z: 3,  s: [2, 4, 2], c: 5,  f: 0, fn: 'seat',   flip: 0 },
      { id: 'slope',  x: -2, y: 3, z: 6,  s: [4, 3, 2], c: 0,  f: 0, fn: 'hull',   flip: 0 },
      { id: 'nozzle', x: -1, y: 3, z: -1, s: [2, 3, 1], c: 10, f: 2, fn: 'engine', flip: 0 },
      { id: 'orb',    x: -1, y: 3, z: 1,  s: [2, 3, 2], c: 14, f: 0, fn: 'power',  flip: 0 },
    ],
  },
  {
    id: 'orbital_sky_glider',
    name: 'Starlight Sky Glider',
    kind: 'air',
    parts: [
      { id: 'plate',  x: -1, y: 3, z: 0,  s: [2, 1, 9], c: 8,  f: 0, fn: 'hull',   flip: 0 },
      { id: 'seat',   x: -1, y: 4, z: 4,  s: [2, 4, 2], c: 4,  f: 0, fn: 'seat',   flip: 0 },
      { id: 'wing',   x:  1, y: 3, z: 2,  s: [6, 1, 4], c: 5,  f: 0, fn: 'wing',   flip: 0 },
      { id: 'wing',   x: -7, y: 3, z: 2,  s: [6, 1, 4], c: 5,  f: 0, fn: 'wing',   flip: 1 },
      { id: 'dish',   x: -1, y: 1, z: 3,  s: [2, 5, 1], c: 14, f: 5, fn: 'hover',  flip: 0 },
      { id: 'nozzle', x: -1, y: 4, z: -1, s: [2, 3, 2], c: 10, f: 2, fn: 'engine', flip: 0 },
      { id: 'tank',   x: -1, y: 4, z: 1,  s: [2, 3, 2], c: 2,  f: 0, fn: 'fuel',   flip: 0 },
    ],
  },
  {
    id: 'orbital_lunar_buggy',
    name: 'Golden Lunar Buggy',
    kind: 'land',
    parts: [
      { id: 'plate',  x: -2, y: 4, z: 0,  s: [4, 1, 9], c: 2,  f: 0, fn: 'hull',   flip: 0 },
      { id: 'wheel',  x:  2, y: 0, z: 0,  s: [2, 8, 3], c: 9,  f: 0, fn: 'wheel',  flip: 0 },
      { id: 'wheel',  x: -4, y: 0, z: 0,  s: [2, 8, 3], c: 9,  f: 0, fn: 'wheel',  flip: 0 },
      { id: 'wheel',  x:  2, y: 0, z: 6,  s: [2, 8, 3], c: 9,  f: 0, fn: 'wheel',  flip: 0 },
      { id: 'wheel',  x: -4, y: 0, z: 6,  s: [2, 8, 3], c: 9,  f: 0, fn: 'wheel',  flip: 0 },
      { id: 'seat',   x: -1, y: 5, z: 4,  s: [2, 4, 2], c: 11, f: 0, fn: 'seat',   flip: 0 },
      { id: 'tank',   x: -1, y: 5, z: 1,  s: [2, 5, 3], c: 14, f: 0, fn: 'oxygen', flip: 0 },
      { id: 'nozzle', x: -1, y: 5, z: -1, s: [2, 3, 1], c: 10, f: 2, fn: 'engine', flip: 0 },
    ],
  },
  {
    id: 'orbital_hover_skiff',
    name: 'Neon Hover Skiff',
    kind: 'air',
    parts: [
      { id: 'plate',  x: -2, y: 3, z: 0,  s: [4, 1, 8], c: 4,  f: 0, fn: 'hull',   flip: 0 },
      { id: 'seat',   x: -1, y: 4, z: 3,  s: [2, 4, 2], c: 2,  f: 0, fn: 'seat',   flip: 0 },
      { id: 'dish',   x: -1, y: 0, z: 1,  s: [2, 5, 1], c: 14, f: 5, fn: 'hover',  flip: 0 },
      { id: 'dish',   x: -1, y: 0, z: 5,  s: [2, 5, 1], c: 14, f: 5, fn: 'hover',  flip: 0 },
      { id: 'nozzle', x: -1, y: 4, z: -1, s: [2, 3, 1], c: 15, f: 2, fn: 'engine', flip: 0 },
      { id: 'lamp',   x: -1, y: 4, z: 7,  s: [2, 1, 1], c: 17, f: 0, fn: 'light',  flip: 0 },
    ],
  },
];

// ============================================================================
// Public Feature Catalog (100% Kid-Safe Metadata for HUD / Radial / Controls)
// ============================================================================
export const CRAZY_FEATURES = Object.freeze([
  Object.freeze({
    id: 'magnet_beam',
    icon: '🧲',
    name: 'Magnet Crane & Tractor Beam',
    shortName: 'Magnet Beam',
    category: 'gadget',
    toggle: true,
    cooldown: 0.25,
    accent: '#36c9ff',
    hotkey: '1',
    desc: 'Locks onto nearby cars, bricks, or monsters with spring-damper suspension and flings them on release!',
  }),
  Object.freeze({
    id: 'jetpack',
    icon: '🚀',
    name: 'Minifig Jetpack & Orbital EVA Suit',
    shortName: 'Jetpack EVA',
    category: 'mobility',
    toggle: true,
    cooldown: 0.15,
    accent: '#ff8200',
    hotkey: '2',
    desc: 'Twin-nozzle thruster pack for 1G flight, low-G lunar hops, and 6-DOF zero-G spacewalks with 1x1 flame studs!',
  }),
  Object.freeze({
    id: 'ufo_abduct',
    icon: '🛸',
    name: 'Alien LEGO UFO Abduction Saucer',
    shortName: 'Alien UFO',
    category: 'chaos',
    toggle: false,
    cooldown: 1.5,
    accent: '#7bc52e',
    hotkey: '3',
    desc: 'Summons a spinning LEGO UFO overhead with a glowing green tractor cone that lifts and drops cars, monsters & bricks!',
  }),
  Object.freeze({
    id: 'black_hole',
    icon: '🕳️',
    name: 'Newtonian LEGO Black Hole',
    shortName: 'Black Hole',
    category: 'chaos',
    toggle: false,
    cooldown: 2.0,
    accent: '#9b4dff',
    hotkey: '4',
    desc: 'Creates a swirling inverse-square gravity well for 10 seconds before Hawking-popping everything in a 1x1 brick burst!',
  }),
  Object.freeze({
    id: 'stunt_loop',
    icon: '🏎️',
    name: 'Mega Stunt Ramp, Loop & Boost Pads',
    shortName: 'Stunt Loop',
    category: 'build',
    toggle: false,
    cooldown: 1.2,
    accent: '#ffd23f',
    hotkey: '5',
    desc: 'Builds a curved LEGO stunt ramp, turbo boost pads, and a real centripetal loop-the-loop ahead of you!',
  }),
  Object.freeze({
    id: 'slow_mo',
    icon: '⏱️',
    name: 'Cinematic Stop-Motion Bullet-Time',
    shortName: 'Slow-Mo 0.25x',
    category: 'time',
    toggle: true,
    cooldown: 0.2,
    accent: '#5fe9ff',
    hotkey: '6',
    desc: 'Smoothly shifts physics into 0.25x epic slow-motion so crashes, explosions, and stunts play out frame by frame!',
  }),
  Object.freeze({
    id: 'freeze_ray',
    icon: '❄️',
    name: 'LEGO Ice Freeze Ray',
    shortName: 'Freeze Ray',
    category: 'gadget',
    toggle: false,
    cooldown: 0.4,
    accent: '#68e8ff',
    hotkey: '7',
    desc: 'Encases hit monsters, vehicles, and bricks in translucent cyan LEGO ice that shatters into 1x1 ice studs on impact!',
  }),
  Object.freeze({
    id: 'parachute',
    icon: '🪂',
    name: 'Deployable LEGO Parachute & Wingsuit',
    shortName: 'Parachute',
    category: 'mobility',
    toggle: true,
    cooldown: 0.15,
    accent: '#ff5c4d',
    hotkey: '8',
    desc: 'Opens a steerable LEGO canopy with real aerodynamic drag for safe skyscraper jumps and orbital reentries!',
  }),
  Object.freeze({
    id: 'friendly_mech',
    icon: '🤖',
    name: 'Autonomous Friendly Defender Mech',
    shortName: 'Defender Mech',
    category: 'ally',
    toggle: false,
    cooldown: 2.0,
    accent: '#2358b8',
    hotkey: '9',
    desc: 'Deploys an articulated brick-built ally mech that patrols beside you and fires plasma bolts at hostile monsters!',
  }),
  Object.freeze({
    id: 'orbital_drop',
    icon: '🎆',
    name: 'LEGO Fireworks & Orbital Supply Drop',
    shortName: 'Orbital Drop',
    category: 'celebrate',
    toggle: false,
    cooldown: 1.5,
    accent: '#ffc83d',
    hotkey: '0',
    desc: 'Launches whistling 1x1 stud fireworks and drops a parachuting golden supply crate with bonus bricks, metal & a vehicle kit!',
  }),
]);

export const CRAZY_FEATURE_MAP = Object.freeze(
  Object.fromEntries(CRAZY_FEATURES.map(f => [f.id, f]))
);

// ============================================================================
// Internal Helpers (Zero-GC, Strict Finite-Number Guards)
// ============================================================================
function isFiniteNum(v) {
  return typeof v === 'number' && Number.isFinite(v);
}

function sanitizeVec3(v, fx = 0, fy = 0, fz = 0) {
  if (!v) return;
  if (!Number.isFinite(v.x)) v.x = fx;
  if (!Number.isFinite(v.y)) v.y = fy;
  if (!Number.isFinite(v.z)) v.z = fz;
}

function clampSpeed(v, maxSpd) {
  sanitizeVec3(v, 0, 0, 0);
  const sq = v.x * v.x + v.y * v.y + v.z * v.z;
  if (sq > maxSpd * maxSpd) {
    const s = maxSpd / Math.sqrt(sq);
    v.x *= s; v.y *= s; v.z *= s;
  }
}

function groundSurfaceY(game, x, z, fallbackY = 0) {
  const w = game?.world;
  if (w?.topAt) {
    const top = w.topAt(x, z);
    if (Number.isFinite(top)) return (top + 1) * H;
  }
  if (typeof game?.terrainHeight === 'function') {
    const th = game.terrainHeight(x, z);
    if (Number.isFinite(th)) return th;
  }
  return Number.isFinite(fallbackY) ? fallbackY : 0;
}

function getLocalGravityG(game, posY) {
  const sf = game?.spaceFlight?.telemetry;
  if (sf && Number.isFinite(sf.gravityG)) {
    return clamp(sf.gravityG, 0.0, 2.5);
  }
  if (posY > 215) return 0.05;
  if (posY > 95) {
    const t = clamp((posY - 95) / 120, 0, 1);
    return 1.0 - t * 0.92;
  }
  const thG = game?.th?.g;
  return Number.isFinite(thG) ? clamp(thG, 0.0, 2.5) : 1.0;
}

function writeGridMatrix(arr, idx, x, y, z, qIdx) {
  const a = idx * 16;
  const c = COS90[qIdx & 3];
  const s = SIN90[qIdx & 3];
  arr[a]     = c;  arr[a + 1]  = 0; arr[a + 2]  = -s; arr[a + 3]  = 0;
  arr[a + 4] = 0;  arr[a + 5]  = 1; arr[a + 6]  = 0;  arr[a + 7]  = 0;
  arr[a + 8] = s;  arr[a + 9]  = 0; arr[a + 10] = c;  arr[a + 11] = 0;
  arr[a + 12] = x; arr[a + 13] = y; arr[a + 14] = z;  arr[a + 15] = 1;
}

function createSharedAssets() {
  const boxGeo = new THREE.BoxGeometry(1, 1, 1);
  const cylGeo = new THREE.CylinderGeometry(0.5, 0.5, 1, 12);
  const coneGeo = new THREE.ConeGeometry(1, 1, 14, 1, true);
  const studGeo = new THREE.CylinderGeometry(0.48, 0.48, PL, 10);
  const ringGeo = new THREE.TorusGeometry(1, 0.14, 8, 20);
  const boltGeo = new THREE.BoxGeometry(0.32, 0.32, 1.35);

  const mats = {
    beamCyan: new THREE.MeshBasicMaterial({ color: 0x5fe9ff, transparent: true, opacity: 0.48, depthWrite: false }),
    beamRing: new THREE.MeshBasicMaterial({ color: 0xffd84d, transparent: true, opacity: 0.78, depthWrite: false }),
    ufoMetal: new THREE.MeshStandardMaterial({ color: 0xbac4cf, roughness: 0.24, metalness: 0.45 }),
    ufoDark: new THREE.MeshStandardMaterial({ color: 0x2a313b, roughness: 0.32, metalness: 0.2 }),
    ufoDome: new THREE.MeshStandardMaterial({ color: 0x62f582, roughness: 0.15, transparent: true, opacity: 0.65, emissive: 0x1a7a2f }),
    ufoGlow: new THREE.MeshBasicMaterial({ color: 0x72ff59, transparent: true, opacity: 0.34, side: THREE.DoubleSide, depthWrite: false }),
    holeCore: new THREE.MeshBasicMaterial({ color: 0x06040b }),
    holeRing: new THREE.MeshBasicMaterial({ color: 0xa45cff, transparent: true, opacity: 0.78, side: THREE.DoubleSide }),
    holeInner: new THREE.MeshBasicMaterial({ color: 0xffd23f, transparent: true, opacity: 0.85, side: THREE.DoubleSide }),
    rampBody: new THREE.MeshStandardMaterial({ color: 0x2d3846, roughness: 0.34 }),
    rampYellow: new THREE.MeshStandardMaterial({ color: 0xf6b91c, roughness: 0.26 }),
    rampRed: new THREE.MeshStandardMaterial({ color: 0xd8402b, roughness: 0.26 }),
    boostPad: new THREE.MeshBasicMaterial({ color: 0xff7b1a }),
    iceBlock: new THREE.MeshStandardMaterial({ color: 0x73eeff, roughness: 0.1, metalness: 0.08, transparent: true, opacity: 0.56, emissive: 0x155c78 }),
    jetMetal: new THREE.MeshStandardMaterial({ color: 0xdce3eb, roughness: 0.26, metalness: 0.35 }),
    jetTrim: new THREE.MeshStandardMaterial({ color: 0xf0801f, roughness: 0.25 }),
    jetNozzle: new THREE.MeshStandardMaterial({ color: 0x2c323a, roughness: 0.3, metalness: 0.5 }),
    chuteRed: new THREE.MeshStandardMaterial({ color: 0xd8402b, roughness: 0.32 }),
    chuteWhite: new THREE.MeshStandardMaterial({ color: 0xf4f1ea, roughness: 0.32 }),
    chuteGold: new THREE.MeshStandardMaterial({ color: 0xffc83d, roughness: 0.24, metalness: 0.35 }),
    cordDark: new THREE.MeshBasicMaterial({ color: 0x30363d }),
    mechBlue: new THREE.MeshStandardMaterial({ color: 0x2358b8, roughness: 0.26, metalness: 0.12 }),
    mechYellow: new THREE.MeshStandardMaterial({ color: 0xf6b91c, roughness: 0.26 }),
    mechWhite: new THREE.MeshStandardMaterial({ color: 0xeef2f7, roughness: 0.28 }),
    mechGlow: new THREE.MeshBasicMaterial({ color: 0x5fe9ff }),
    crateGold: new THREE.MeshStandardMaterial({ color: 0xffc83d, roughness: 0.24, metalness: 0.42, emissive: 0x3d2400 }),
    crateTrim: new THREE.MeshStandardMaterial({ color: 0xf4f6f8, roughness: 0.25 }),
    beaconGold: new THREE.MeshBasicMaterial({ color: 0xffd84d, transparent: true, opacity: 0.22, side: THREE.DoubleSide, depthWrite: false }),
    boltCyan: new THREE.MeshBasicMaterial({ color: 0x62f2ff }),
    studMat: new THREE.MeshStandardMaterial({ roughness: 0.26, metalness: 0.08 }),
  };

  return { boxGeo, cylGeo, coneGeo, studGeo, ringGeo, boltGeo, mats };
}

function addBoxPart(parent, geo, mat, sx, sy, sz, x, y, z, rx = 0, ry = 0, rz = 0) {
  const m = new THREE.Mesh(geo, mat);
  m.scale.set(sx, sy, sz);
  m.position.set(x, y, z);
  if (rx || ry || rz) m.rotation.set(rx, ry, rz);
  parent.add(m);
  return m;
}

// ============================================================================
// Zero-GC 1x1 Grid-Quantized Stop-Motion Stud Emitter (1 Draw Call, Scale === 1)
// ============================================================================
class StopMotionStudPool {
  constructor(scene, geo, mat, cap) {
    this.cap = cap;
    this.activeCount = 0;
    this.acc = 0;
    this.tick = 0;
    this.x = new Float32Array(cap);
    this.y = new Float32Array(cap);
    this.z = new Float32Array(cap);
    this.vx = new Float32Array(cap);
    this.vy = new Float32Array(cap);
    this.vz = new Float32Array(cap);
    this.life = new Float32Array(cap);
    this.maxLife = new Float32Array(cap);
    this.grav = new Float32Array(cap);
    this.drag = new Float32Array(cap);
    this.r = new Float32Array(cap);
    this.g = new Float32Array(cap);
    this.b = new Float32Array(cap);
    this.rot = new Uint8Array(cap);

    this.mesh = new THREE.InstancedMesh(geo, mat, cap);
    this.mesh.name = 'crazy_1x1_studs';
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    this.mesh.visible = false;
    if (this.mesh.instanceMatrix?.setUsage) {
      this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    }
    this.colorArr = new Float32Array(cap * 3);
    this.mesh.instanceColor = new THREE.InstancedBufferAttribute(this.colorArr, 3);
    if (this.mesh.instanceColor.setUsage) {
      this.mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
    }
    scene?.add?.(this.mesh);
  }

  emit(x, y, z, vx, vy, vz, hexColor, life = 1.2, grav = 18, drag = 0.6) {
    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) return;
    let idx = this.activeCount;
    if (idx >= this.cap) {
      // Overwrite oldest slot cleanly without allocating
      idx = this.tick % this.cap;
    } else {
      this.activeCount++;
    }
    this.x[idx] = x; this.y[idx] = y; this.z[idx] = z;
    this.vx[idx] = Number.isFinite(vx) ? vx : 0;
    this.vy[idx] = Number.isFinite(vy) ? vy : 0;
    this.vz[idx] = Number.isFinite(vz) ? vz : 0;
    this.life[idx] = life;
    this.maxLife[idx] = Math.max(0.05, life);
    this.grav[idx] = grav;
    this.drag[idx] = drag;
    this.r[idx] = ((hexColor >> 16) & 255) / 255;
    this.g[idx] = ((hexColor >> 8) & 255) / 255;
    this.b[idx] = (hexColor & 255) / 255;
    this.rot[idx] = (idx + this.tick) & 3;
  }

  step(dt, game) {
    if (this.activeCount === 0) {
      this.mesh.count = 0;
      this.mesh.visible = false;
      return;
    }
    const n = this.activeCount;
    let write = 0;
    for (let i = 0; i < n; i++) {
      const rem = this.life[i] - dt;
      if (rem <= 0) continue;
      const damp = Math.exp(-this.drag[i] * dt);
      let vx = this.vx[i] * damp;
      let vy = (this.vy[i] - this.grav[i] * dt) * damp;
      let vz = this.vz[i] * damp;
      let x = this.x[i] + vx * dt;
      let y = this.y[i] + vy * dt;
      let z = this.z[i] + vz * dt;
      const floorY = groundSurfaceY(game, x, z, -1e6);
      if (y < floorY) {
        y = floorY;
        if (vy < 0) vy = -vy * 0.35;
        vx *= 0.65;
        vz *= 0.65;
      }
      if (write !== i) {
        this.x[write] = x; this.y[write] = y; this.z[write] = z;
        this.vx[write] = vx; this.vy[write] = vy; this.vz[write] = vz;
        this.life[write] = rem; this.maxLife[write] = this.maxLife[i];
        this.grav[write] = this.grav[i]; this.drag[write] = this.drag[i];
        this.r[write] = this.r[i]; this.g[write] = this.g[i]; this.b[write] = this.b[i];
        this.rot[write] = this.rot[i];
      } else {
        this.x[i] = x; this.y[i] = y; this.z[i] = z;
        this.vx[i] = vx; this.vy[i] = vy; this.vz[i] = vz;
        this.life[i] = rem;
      }
      write++;
    }
    this.activeCount = write;

    // 15 Hz discrete stop-motion exposure (fixed 1:1 brick scale on stud/plate lattice!)
    this.acc += dt;
    if (this.acc >= STEP_DT || write === 0) {
      while (this.acc >= STEP_DT) this.acc -= STEP_DT;
      this.tick++;
      const matArr = this.mesh.instanceMatrix.array;
      const colArr = this.colorArr;
      for (let i = 0; i < write; i++) {
        const gx = Math.round(this.x[i]);
        const gy = Math.round(this.y[i] / PL) * PL;
        const gz = Math.round(this.z[i]);
        const q = (this.rot[i] + (this.tick >> 1)) & 3;
        writeGridMatrix(matArr, i, gx, gy, gz, q);
        // Discrete stop-motion cooling to bright white/clear near end of life
        const u = 1 - this.life[i] / this.maxLife[i];
        const j = i * 3;
        if (u > 0.82) {
          colArr[j] = 0.94; colArr[j + 1] = 0.97; colArr[j + 2] = 1.0;
        } else {
          colArr[j] = this.r[i]; colArr[j + 1] = this.g[i]; colArr[j + 2] = this.b[i];
        }
      }
      this.mesh.count = write;
      this.mesh.visible = write > 0;
      if (write > 0) {
        this.mesh.instanceMatrix.needsUpdate = true;
        this.mesh.instanceColor.needsUpdate = true;
      }
    }
  }

  clear() {
    this.activeCount = 0;
    this.mesh.count = 0;
    this.mesh.visible = false;
  }

  dispose() {
    this.mesh.parent?.remove?.(this.mesh);
    this.mesh.dispose?.();
  }
}

// ============================================================================
// CrazyFeaturesSystem — All 10 Physically-Driven LEGO Features
// ============================================================================
export class CrazyFeaturesSystem {
  constructor(game, opts = {}) {
    this.game = game;
    this.scene = opts.scene || game?.view?.scene || null;
    this.isMobile = !!(opts.isMobile ?? game?.view?.isMobile);
    this.assets = createSharedAssets();
    this.root = new THREE.Group();
    this.root.name = 'everbrick_crazy_features';
    this.scene?.add?.(this.root);

    this.studPool = new StopMotionStudPool(
      this.root,
      this.assets.studGeo,
      this.assets.mats.studMat,
      this.isMobile ? 280 : 480
    );

    // Pooled friendly-mech plasma bolts (1 draw call, zero GC)
    this.maxBolts = 32;
    this.bolts = [];
    for (let i = 0; i < this.maxBolts; i++) {
      this.bolts.push({
        active: false,
        pos: new THREE.Vector3(),
        vel: new THREE.Vector3(),
        life: 0,
        dmg: 28,
      });
    }
    this.boltMesh = new THREE.InstancedMesh(this.assets.boltGeo, this.assets.mats.boltCyan, this.maxBolts);
    this.boltMesh.frustumCulled = false;
    this.boltMesh.count = 0;
    this.boltMesh.visible = false;
    this.root.add(this.boltMesh);

    this.time = 0;
    this.totalTriggers = 0;
    this.lastStepMs = 0;
    this.cooldowns = Object.create(null);

    // 1. Magnet Crane & Tractor Beam state
    this.magnet = this._initMagnet();

    // 2. Minifig Jetpack & Orbital EVA Suit state
    this.jetpack = this._initJetpack();

    // 3. Alien LEGO UFO Abduction Saucer pool
    this.ufos = [];
    for (let i = 0; i < 3; i++) this.ufos.push(this._createUfoSlot());

    // 4. Newtonian LEGO Black Hole pool
    this.blackHoles = [];
    for (let i = 0; i < 2; i++) this.blackHoles.push(this._createBlackHoleSlot());

    // 5. Mega Stunt Ramp, Loop-the-Loop & Boost Pads pool
    this.stuntTracks = [];
    for (let i = 0; i < 3; i++) this.stuntTracks.push(this._createStuntTrackSlot());
    this.stuntStats = { boosts: 0, jumps: 0, loopsCleared: 0 };

    // 6. Cinematic Stop-Motion Bullet-Time (0.25x)
    this.slowMo = {
      active: false,
      energy: 100,
      minScale: 0.25,
      intensity: 0,
    };
    this.timeScale = 1.0;
    this.targetTimeScale = 1.0;

    // 7. LEGO Ice Freeze Ray state & ice block pool
    this.freezeBeam = this._initFreezeBeam();
    this.frozenSlots = [];
    for (let i = 0; i < 12; i++) this.frozenSlots.push(this._createFrozenSlot());
    this.shatterCount = 0;

    // 8. Deployable LEGO Parachute & Wingsuit state
    this.parachute = this._initParachute();

    // 9. Autonomous Friendly LEGO Defender Mech pool
    this.mechs = [];
    for (let i = 0; i < 3; i++) this.mechs.push(this._createMechSlot());

    // 10. LEGO Fireworks & Orbital Supply Drop pools
    this.fireworks = [];
    for (let i = 0; i < 15; i++) {
      this.fireworks.push({
        active: false,
        pos: new THREE.Vector3(),
        vel: new THREE.Vector3(),
        fuse: 0,
        paletteIdx: 0,
        pattern: 0,
        sparkTimer: 0,
      });
    }
    this.supplyDrops = [];
    for (let i = 0; i < 3; i++) this.supplyDrops.push(this._createSupplyDropSlot());
    this.supplyStats = { cratesOpened: 0, kitsDropped: 0, fireworksBurst: 0 };

    // Reusable HUD status snapshot object (zero per-frame object allocation)
    this._hudStatus = {
      timeScale: 1.0,
      slowMo: false,
      slowMoEnergy: 100,
      jetpack: false,
      jetpackFuel: 100,
      jetpackMode: '1G',
      parachute: false,
      magnet: false,
      magnetTarget: '',
      ufoCount: 0,
      blackHoleCount: 0,
      rampCount: 0,
      frozenCount: 0,
      mechCount: 0,
      dropCount: 0,
      fireworkCount: 0,
      studParticles: 0,
      loopsCleared: 0,
      shatterCount: 0,
      cratesOpened: 0,
      lastStepMs: 0,
      totalTriggers: 0,
      activeBadges: [],
    };
  }

  // --------------------------------------------------------------------------
  // Pool Builders (Created Once at Startup -> Zero Runtime Allocation!)
  // --------------------------------------------------------------------------
  _initMagnet() {
    const grp = new THREE.Group();
    grp.visible = false;
    const beam = new THREE.Mesh(this.assets.cylGeo, this.assets.mats.beamCyan);
    grp.add(beam);
    const rings = [];
    for (let i = 0; i < 3; i++) {
      const r = new THREE.Mesh(this.assets.ringGeo, this.assets.mats.beamRing);
      r.rotation.x = Math.PI / 2;
      grp.add(r);
      rings.push(r);
    }
    this.root.add(grp);
    return {
      active: false,
      kind: null,       // 'rig' | 'monster' | 'foe' | 'loose'
      target: null,
      looseList: [],
      holdDist: 14,
      orbitPhase: 0,
      origin: new THREE.Vector3(),
      aimDir: new THREE.Vector3(0, 0, 1),
      anchor: new THREE.Vector3(),
      group: grp,
      beam,
      rings,
    };
  }

  _initJetpack() {
    const grp = new THREE.Group();
    grp.visible = false;
    const { boxGeo, cylGeo, mats } = this.assets;
    addBoxPart(grp, boxGeo, mats.jetMetal, 1.15, 1.35, 0.55, 0, 0, 0);
    addBoxPart(grp, boxGeo, mats.jetTrim, 1.25, 0.3, 0.62, 0, 0.32, 0);
    const nozL = addBoxPart(grp, cylGeo, mats.jetNozzle, 0.42, 0.9, 0.42, -0.44, -0.5, -0.05);
    const nozR = addBoxPart(grp, cylGeo, mats.jetNozzle, 0.42, 0.9, 0.42,  0.44, -0.5, -0.05);
    this.root.add(grp);
    return {
      active: false,
      fuel: 100,
      mode: '1G',
      thrusting: false,
      flameTimer: 0,
      group: grp,
      nozL,
      nozR,
    };
  }

  _createUfoSlot() {
    const grp = new THREE.Group();
    grp.visible = false;
    const { boxGeo, cylGeo, coneGeo, mats } = this.assets;
    // Classic stepped LEGO saucer hull + translucent green cockpit dome + tractor cone
    addBoxPart(grp, cylGeo, mats.ufoMetal, 9.6, 1.1, 9.6, 0, 0, 0);
    addBoxPart(grp, cylGeo, mats.ufoDark, 6.2, 1.0, 6.2, 0, 0.85, 0);
    addBoxPart(grp, cylGeo, mats.ufoDome, 4.0, 2.0, 4.0, 0, 1.9, 0);
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2;
      addBoxPart(grp, boxGeo, mats.beamRing, 0.9, 0.5, 0.9, Math.cos(a) * 4.4, 0.3, Math.sin(a) * 4.4);
    }
    const cone = new THREE.Mesh(coneGeo, mats.ufoGlow);
    cone.position.set(0, -11.5, 0);
    cone.scale.set(7.5, 22, 7.5);
    grp.add(cone);
    this.root.add(grp);
    return {
      active: false,
      pos: new THREE.Vector3(),
      vel: new THREE.Vector3(),
      center: new THREE.Vector3(),
      age: 0,
      duration: 12.0,
      beamOn: true,
      abductedCount: 0,
      group: grp,
      cone,
    };
  }

  _createBlackHoleSlot() {
    const grp = new THREE.Group();
    grp.visible = false;
    const { cylGeo, ringGeo, mats } = this.assets;
    const core = addBoxPart(grp, cylGeo, mats.holeCore, 3.6, 3.6, 3.6, 0, 0, 0);
    const outerRing = new THREE.Mesh(ringGeo, mats.holeRing);
    outerRing.scale.set(5.4, 5.4, 1.4);
    outerRing.rotation.x = Math.PI / 2.35;
    grp.add(outerRing);
    const innerRing = new THREE.Mesh(ringGeo, mats.holeInner);
    innerRing.scale.set(3.2, 3.2, 1.2);
    innerRing.rotation.x = Math.PI / 1.85;
    grp.add(innerRing);
    this.root.add(grp);
    return {
      active: false,
      pos: new THREE.Vector3(),
      age: 0,
      duration: 10.0,
      massGM: 4200,
      softEps: 6.25,
      radius: 46,
      popped: false,
      sparkTimer: 0,
      group: grp,
      core,
      outerRing,
      innerRing,
    };
  }

  _createStuntTrackSlot() {
    const grp = new THREE.Group();
    grp.visible = false;
    const { boxGeo, mats } = this.assets;
    const trackW = 8.4;

    // 1) Turbo Boost Approach Strip (s in [0, 12])
    addBoxPart(grp, boxGeo, mats.rampBody, trackW, 0.6, 12.0, 0, 0.3, 6.0);
    for (let k = 0; k < 4; k++) {
      addBoxPart(grp, boxGeo, mats.boostPad, trackW * 0.65, 0.2, 1.5, 0, 0.68, 1.8 + k * 2.8);
    }

    // 2) Curved Parabolic LEGO Launch Ramp (s in [12, 28], rising to h = 8.5)
    const rampSegs = 8;
    const rampLen = 16.0;
    const rampH = 8.5;
    for (let i = 0; i < rampSegs; i++) {
      const u0 = i / rampSegs;
      const u1 = (i + 1) / rampSegs;
      const um = (u0 + u1) * 0.5;
      const z0 = 12 + u0 * rampLen;
      const z1 = 12 + u1 * rampLen;
      const y0 = rampH * u0 * u0;
      const y1 = rampH * u1 * u1;
      const dz = z1 - z0;
      const dy = y1 - y0;
      const segLen = Math.hypot(dz, dy) + 0.2;
      const pitch = -Math.atan2(dy, dz);
      addBoxPart(
        grp, boxGeo, (i & 1) ? mats.rampYellow : mats.rampBody,
        trackW, 0.8, segLen,
        0, (y0 + y1) * 0.5 + 0.4, (z0 + z1) * 0.5,
        pitch, 0, 0
      );
      // Side brick curbs
      addBoxPart(grp, boxGeo, mats.rampRed, 0.5, 1.1, segLen, -trackW * 0.5, (y0 + y1) * 0.5 + 0.7, (z0 + z1) * 0.5, pitch, 0, 0);
      addBoxPart(grp, boxGeo, mats.rampRed, 0.5, 1.1, segLen,  trackW * 0.5, (y0 + y1) * 0.5 + 0.7, (z0 + z1) * 0.5, pitch, 0, 0);
      // Support pillar
      const supH = Math.max(0.6, um * um * rampH);
      if (i >= 3) {
        addBoxPart(grp, boxGeo, mats.rampBody, 1.1, supH, 1.1, -trackW * 0.4, supH * 0.5, 12 + um * rampLen);
        addBoxPart(grp, boxGeo, mats.rampBody, 1.1, supH, 1.1,  trackW * 0.4, supH * 0.5, 12 + um * rampLen);
      }
    }

    // 3) Giant Vertical LEGO Loop-the-Loop (centered at z = 44, y = R + 0.6, R = 11)
    const R = 11.0;
    const loopSegs = 16;
    const loopCenterZ = 44.0;
    const loopCenterY = R + 0.6;
    for (let i = 0; i < loopSegs; i++) {
      const a = -Math.PI / 2 + (i / loopSegs) * Math.PI * 2;
      const lx = ((i / loopSegs) - 0.5) * 3.0; // slight helical offset so entry & exit clear cleanly
      const ly = loopCenterY + Math.sin(a) * R;
      const lz = loopCenterZ + Math.cos(a) * R;
      const segArc = (2 * Math.PI * R / loopSegs) + 0.45;
      const pitch = -a - Math.PI / 2;
      addBoxPart(
        grp, boxGeo, (i % 3 === 0) ? mats.boostPad : ((i & 1) ? mats.rampYellow : mats.rampRed),
        trackW * 0.9, 0.7, segArc,
        lx, ly, lz,
        pitch, 0, 0
      );
    }

    this.root.add(grp);
    return {
      active: false,
      origin: new THREE.Vector3(),
      fwd: new THREE.Vector3(0, 0, 1),
      right: new THREE.Vector3(1, 0, 0),
      yaw: 0,
      age: 0,
      duration: 90.0,
      rampLen: 16.0,
      rampH: 8.5,
      loopRadius: R,
      loopCenterS: loopCenterZ,
      loopCenterH: loopCenterY,
      loopingBodies: new Map(), // body -> { angle, active }
      group: grp,
    };
  }

  _initFreezeBeam() {
    const beam = new THREE.Mesh(this.assets.cylGeo, this.assets.mats.beamCyan);
    beam.visible = false;
    this.root.add(beam);
    return { mesh: beam, timer: 0 };
  }

  _createFrozenSlot() {
    const block = new THREE.Mesh(this.assets.boxGeo, this.assets.mats.iceBlock);
    block.visible = false;
    this.root.add(block);
    return {
      active: false,
      kind: null, // 'monster' | 'rig' | 'foe' | 'loose'
      target: null,
      pos: new THREE.Vector3(),
      size: new THREE.Vector3(2.4, 3.2, 2.4),
      frozenT: 0,
      prevHp: 0,
      mesh: block,
    };
  }

  _initParachute() {
    const grp = new THREE.Group();
    grp.visible = false;
    const { boxGeo, cylGeo, mats } = this.assets;
    // Paneled brick LEGO parachute canopy (5 arched panels + 4 suspension lines)
    for (let i = -2; i <= 2; i++) {
      const ang = i * 0.24;
      const mat = Math.abs(i) === 1 ? mats.chuteWhite : (i === 0 ? mats.chuteGold : mats.chuteRed);
      addBoxPart(grp, boxGeo, mat, 1.85, 0.45, 3.6, Math.sin(ang) * 4.2, 4.8 + Math.cos(ang) * 1.4, 0, 0, 0, -ang);
    }
    const lineOffsets = [[-2.4, -1.2], [2.4, -1.2], [-2.4, 1.2], [2.4, 1.2]];
    for (const [lx, lz] of lineOffsets) {
      const line = addBoxPart(grp, cylGeo, mats.cordDark, 0.08, 4.8, 0.08, lx * 0.5, 3.2, lz * 0.5);
      line.rotation.z = lx > 0 ? 0.36 : -0.36;
      line.rotation.x = lz > 0 ? -0.18 : 0.18;
    }
    this.root.add(grp);
    return {
      active: false,
      autoDeploy: true,
      dragForce: 0,
      glideSpeed: 0,
      bank: 0,
      group: grp,
    };
  }

  _createMechSlot() {
    const grp = new THREE.Group();
    grp.visible = false;
    const { boxGeo, mats } = this.assets;
    const legL = addBoxPart(grp, boxGeo, mats.mechWhite, 1.0, 2.4, 1.2,  0.9, 1.2, 0);
    const legR = addBoxPart(grp, boxGeo, mats.mechWhite, 1.0, 2.4, 1.2, -0.9, 1.2, 0);
    const torso = addBoxPart(grp, boxGeo, mats.mechBlue, 2.8, 2.4, 2.0, 0, 3.5, 0);
    addBoxPart(grp, boxGeo, mats.mechGlow, 1.6, 0.7, 0.35, 0, 3.9, 1.05);
    addBoxPart(grp, boxGeo, mats.mechYellow, 1.8, 0.9, 1.6, 0, 5.1, 0);
    const armL = addBoxPart(grp, boxGeo, mats.mechYellow, 0.85, 1.0, 2.5,  1.95, 3.7, 0.8);
    const armR = addBoxPart(grp, boxGeo, mats.mechYellow, 0.85, 1.0, 2.5, -1.95, 3.7, 0.8);
    this.root.add(grp);
    return {
      active: false,
      pos: new THREE.Vector3(),
      vel: new THREE.Vector3(),
      yaw: 0,
      age: 0,
      duration: 45.0,
      fireCd: 0.4,
      orbitAngle: 0,
      shotsFired: 0,
      group: grp,
      parts: { legL, legR, torso, armL, armR },
    };
  }

  _createSupplyDropSlot() {
    const grp = new THREE.Group();
    grp.visible = false;
    const { boxGeo, cylGeo, mats } = this.assets;
    // Golden LEGO supply crate + parachute + sky beacon
    const crate = addBoxPart(grp, boxGeo, mats.crateGold, 3.0, 2.6, 3.0, 0, 1.3, 0);
    addBoxPart(grp, boxGeo, mats.crateTrim, 3.15, 0.45, 3.15, 0, 1.3, 0);
    addBoxPart(grp, boxGeo, mats.crateTrim, 0.5, 2.7, 3.15, 0, 1.3, 0);
    const chute = new THREE.Group();
    for (let i = -1; i <= 1; i++) {
      addBoxPart(chute, boxGeo, i === 0 ? mats.chuteGold : mats.chuteWhite, 2.1, 0.5, 3.4, i * 2.0, 7.2 - Math.abs(i) * 0.4, 0, 0, 0, -i * 0.28);
    }
    addBoxPart(chute, cylGeo, mats.cordDark, 0.08, 4.6, 0.08, -1.2, 4.6, 0, 0, 0, -0.22);
    addBoxPart(chute, cylGeo, mats.cordDark, 0.08, 4.6, 0.08,  1.2, 4.6, 0, 0, 0,  0.22);
    grp.add(chute);
    const beacon = new THREE.Mesh(cylGeo, mats.beaconGold);
    beacon.scale.set(1.2, 65, 1.2);
    beacon.position.set(0, 32, 0);
    grp.add(beacon);
    this.root.add(grp);
    return {
      active: false,
      pos: new THREE.Vector3(),
      vel: new THREE.Vector3(),
      age: 0,
      kitIdx: 0,
      swayPhase: 0,
      lastKit: null,
      group: grp,
      crate,
      chute,
      beacon,
    };
  }

  // --------------------------------------------------------------------------
  // Origin & Aim Helpers (Safe Default Resolution From Player / Rig / Camera)
  // --------------------------------------------------------------------------
  _resolveOriginAndAim(origin, aimDir, outOrigin, outAim) {
    const P = this.game?.player;
    if (origin && isFiniteNum(origin.x) && isFiniteNum(origin.y) && isFiniteNum(origin.z)) {
      outOrigin.set(origin.x, origin.y, origin.z);
    } else if (P?.rig?.body?.p) {
      outOrigin.copy(P.rig.body.p);
      outOrigin.y += 1.6;
    } else if (P?.pos) {
      outOrigin.copy(P.pos);
      outOrigin.y += 2.2;
    } else {
      outOrigin.set(0, 40, 0);
    }
    sanitizeVec3(outOrigin, 0, 40, 0);

    if (aimDir && isFiniteNum(aimDir.x) && isFiniteNum(aimDir.y) && isFiniteNum(aimDir.z)) {
      outAim.set(aimDir.x, aimDir.y, aimDir.z);
    } else if (this.game?.dir && isFiniteNum(this.game.dir.x)) {
      outAim.copy(this.game.dir);
    } else if (P) {
      const yaw = isFiniteNum(P.yaw) ? P.yaw : 0;
      const pitch = isFiniteNum(P.pitch) ? P.pitch : -0.08;
      const cp = Math.cos(pitch);
      outAim.set(Math.sin(yaw) * cp, Math.sin(pitch), Math.cos(yaw) * cp);
    } else {
      outAim.set(0, 0, 1);
    }
    const len = outAim.length();
    if (!Number.isFinite(len) || len < 1e-5) {
      outAim.set(0, 0, 1);
    } else {
      outAim.multiplyScalar(1 / len);
    }
  }

  _toast(title, body) {
    this.game?.toast?.(title, body);
  }

  _sfx(name, pos, level = 0.85) {
    this.game?.sfx?.(name, pos, level);
  }

  // --------------------------------------------------------------------------
  // Unified Public Trigger API: crazy.trigger(featureId, origin, aimDir)
  // --------------------------------------------------------------------------
  trigger(featureId, origin = null, aimDir = null) {
    const meta = CRAZY_FEATURE_MAP[featureId];
    if (!meta) {
      return { ok: false, id: String(featureId || ''), active: false, message: `Unknown crazy feature: ${featureId}` };
    }
    const cd = this.cooldowns[featureId] || 0;
    if (cd > 0 && !meta.toggle) {
      return { ok: false, id: featureId, active: false, cooldown: cd, message: `${meta.shortName} cooling down` };
    }

    this._resolveOriginAndAim(origin, aimDir, _v0, _v1);
    this.cooldowns[featureId] = meta.cooldown;
    this.totalTriggers++;

    switch (featureId) {
      case 'magnet_beam':   return this._triggerMagnet(_v0, _v1);
      case 'jetpack':       return this._triggerJetpack(_v0, _v1);
      case 'ufo_abduct':    return this._triggerUfo(_v0, _v1);
      case 'black_hole':    return this._triggerBlackHole(_v0, _v1);
      case 'stunt_loop':    return this._triggerStuntLoop(_v0, _v1);
      case 'slow_mo':       return this._triggerSlowMo();
      case 'freeze_ray':    return this._triggerFreezeRay(_v0, _v1);
      case 'parachute':     return this._triggerParachute(_v0);
      case 'friendly_mech': return this._triggerFriendlyMech(_v0, _v1);
      case 'orbital_drop':  return this._triggerOrbitalDrop(_v0, _v1);
      default:
        return { ok: false, id: featureId, active: false, message: 'Unhandled feature' };
    }
  }

  release(featureId) {
    if (featureId === 'magnet_beam' && this.magnet.active) {
      this._resolveOriginAndAim(null, null, _v0, _v1);
      return this._flingMagnetTarget(_v1);
    }
    if (featureId === 'jetpack' && this.jetpack.active) {
      this.jetpack.active = false;
      this.jetpack.group.visible = false;
      return { ok: true, id: 'jetpack', active: false, action: 'off' };
    }
    if (featureId === 'parachute' && this.parachute.active) {
      this.parachute.active = false;
      this.parachute.group.visible = false;
      return { ok: true, id: 'parachute', active: false, action: 'stowed' };
    }
    if (featureId === 'slow_mo' && this.slowMo.active) {
      this.slowMo.active = false;
      this.targetTimeScale = 1.0;
      return { ok: true, id: 'slow_mo', active: false, timeScale: this.timeScale };
    }
    return { ok: false, id: featureId, active: false };
  }

  // --------------------------------------------------------------------------
  // 1. Magnet Crane & Tractor Beam
  // --------------------------------------------------------------------------
  _triggerMagnet(origin, aimDir) {
    const M = this.magnet;
    M.origin.copy(origin);
    M.aimDir.copy(aimDir);
    if (M.active) {
      return this._flingMagnetTarget(aimDir);
    }

    const maxRange = 72;
    const playerRig = this.game?.player?.rig;
    let bestKind = null;
    let bestTarget = null;
    let bestScore = 1e9;
    let bestDist = 14;

    const consider = (kind, obj, pos, rad) => {
      if (!pos || !isFiniteNum(pos.x)) return;
      _v2.subVectors(pos, origin);
      const t = _v2.dot(aimDir);
      if (t < 1.5 || t > maxRange) return;
      _v3.copy(_v2).addScaledVector(aimDir, -t);
      const perp = _v3.length();
      const cone = Math.max(2.6, rad + 1.8 + t * 0.14);
      if (perp > cone) return;
      const score = perp * 2.4 + t * 0.35;
      if (score < bestScore) {
        bestScore = score;
        bestKind = kind;
        bestTarget = obj;
        bestDist = clamp(t, 7, 26);
      }
    };

    const rigs = this.game?.rigs;
    if (rigs) {
      for (let i = 0; i < rigs.length; i++) {
        const r = rigs[i];
        if (!r || !r.alive || r === playerRig || !r.body?.p || r.vehicleMode === 'structure') continue;
        consider('rig', r, r.body.p, r.rad || 3.0);
      }
    }
    const monsters = this.game?.monsters?.list;
    if (monsters) {
      for (let i = 0; i < monsters.length; i++) {
        const m = monsters[i];
        if (!m || m.hp <= 0 || m.dying > 0 || !m.pos) continue;
        _v4.set(m.pos.x, m.pos.y + (m.h || 3) * 0.5, m.pos.z);
        consider('monster', m, _v4, m.rad || 2.0);
      }
    }
    const foes = this.game?.foes;
    if (foes) {
      for (let i = 0; i < foes.length; i++) {
        const f = foes[i];
        if (!f || f.hp <= 0 || !f.pos) continue;
        consider('foe', f, f.pos, 1.4);
      }
    }
    const loose = this.game?.loose;
    if (!bestTarget && loose && loose.length) {
      for (let i = 0; i < loose.length; i++) {
        const l = loose[i];
        if (!l || l.got || !l.b?.p) continue;
        consider('loose', l, l.b.p, 1.2);
      }
    }

    if (!bestTarget) {
      this._sfx('no', origin, 0.5);
      return { ok: true, id: 'magnet_beam', active: false, action: 'miss', message: 'Aim at a vehicle, monster, or brick pile!' };
    }

    M.active = true;
    M.kind = bestKind;
    M.target = bestTarget;
    M.holdDist = bestDist;
    M.orbitPhase = 0;
    M.looseList.length = 0;

    if (bestKind === 'rig') {
      bestTarget.kin = null;
      bestTarget.body.asleep = false;
      bestTarget.body.still = 0;
    } else if (bestKind === 'loose') {
      // Scoop up to 12 loose bricks around the primary brick into one swirling magnetic ball!
      const bp = bestTarget.b.p;
      for (let i = 0; i < loose.length && M.looseList.length < 12; i++) {
        const l = loose[i];
        if (!l || l.got || !l.b?.p) continue;
        if (l.b.p.distanceToSquared(bp) <= 64) {
          l.b.asleep = false;
          l.b.still = 0;
          M.looseList.push(l);
        }
      }
    }

    M.group.visible = true;
    this._sfx('click', origin, 0.9);
    const label = bestKind === 'rig' ? (bestTarget.name || 'Vehicle')
      : bestKind === 'monster' ? (bestTarget.name || 'Monster')
      : bestKind === 'loose' ? `${M.looseList.length} Loose Bricks`
      : 'Raider';
    this._toast('🧲 Magnet Beam Locked!', `Holding ${label} — trigger again to FLING!`);
    return { ok: true, id: 'magnet_beam', active: true, action: 'locked', targetKind: bestKind, label };
  }

  _flingMagnetTarget(aimDir) {
    const M = this.magnet;
    const flingSpeed = 52;
    _v2.set(aimDir.x, aimDir.y + 0.22, aimDir.z).normalize();

    if (M.kind === 'rig' && M.target?.body) {
      const b = M.target.body;
      b.asleep = false;
      b.v.copy(_v2).multiplyScalar(flingSpeed);
      if (b.w) b.w.set((Math.random() - 0.5) * 6, 4.5, (Math.random() - 0.5) * 6);
      clampSpeed(b.v, 68);
      this.game?.brickFx?.emitCrashSparks?.(b.p, 24, 0.9);
    } else if ((M.kind === 'monster' || M.kind === 'foe') && M.target?.vel) {
      M.target.vel.copy(_v2).multiplyScalar(flingSpeed * 0.85);
      clampSpeed(M.target.vel, 62);
      if (M.target.frozenT > 0) this.onHitTarget(M.target, _v2);
    } else if (M.kind === 'loose') {
      for (let i = 0; i < M.looseList.length; i++) {
        const l = M.looseList[i];
        if (!l || l.got || !l.b) continue;
        l.b.asleep = false;
        const spread = 0.14;
        l.b.v.set(
          (_v2.x + (Math.random() - 0.5) * spread) * (flingSpeed + 6),
          (_v2.y + (Math.random() - 0.5) * spread) * (flingSpeed + 6),
          (_v2.z + (Math.random() - 0.5) * spread) * (flingSpeed + 6)
        );
        clampSpeed(l.b.v, 72);
      }
    }

    M.active = false;
    M.kind = null;
    M.target = null;
    M.looseList.length = 0;
    M.group.visible = false;
    this._sfx('boom', M.anchor, 0.85);
    return { ok: true, id: 'magnet_beam', active: false, action: 'flung', message: 'Magnet fling launched!' };
  }

  _stepMagnet(dt) {
    const M = this.magnet;
    if (!M.active) return;

    // Track live player origin & aim direction if available
    if (this.game?.player) {
      this._resolveOriginAndAim(null, null, M.origin, M.aimDir);
    }
    M.orbitPhase += dt * 2.6;

    // Desired suspension anchor in front of player with subtle lively orbit
    const ox = Math.cos(M.orbitPhase) * 0.75;
    const oy = Math.sin(M.orbitPhase * 1.4) * 0.55;
    M.anchor.copy(M.origin).addScaledVector(M.aimDir, M.holdDist);
    M.anchor.x += ox;
    M.anchor.y += oy;
    const minY = groundSurfaceY(this.game, M.anchor.x, M.anchor.z, -1e6) + 2.4;
    if (M.anchor.y < minY) M.anchor.y = minY;

    // Critically damped spring-damper parameters (zeta ~ 0.85)
    const kp = 28.0;
    const kd = 9.0;
    const gLocal = BASE_GRAVITY * getLocalGravityG(this.game, M.anchor.y);
    let targetPos = null;

    if (M.kind === 'rig') {
      const r = M.target;
      if (!r || !r.alive || !r.body?.p || r === this.game?.player?.rig) {
        M.active = false; M.group.visible = false; return;
      }
      r.kin = null;
      r.body.asleep = false;
      r.body.still = 0;
      const p = r.body.p, v = r.body.v;
      sanitizeVec3(p); sanitizeVec3(v);
      const ax = clamp(kp * (M.anchor.x - p.x) - kd * v.x, -120, 120);
      const ay = clamp(kp * (M.anchor.y - p.y) - kd * v.y + gLocal, -120, 140);
      const az = clamp(kp * (M.anchor.z - p.z) - kd * v.z, -120, 120);
      v.x += ax * dt; v.y += ay * dt; v.z += az * dt;
      clampSpeed(v, 54);
      targetPos = p;
    } else if (M.kind === 'monster' || M.kind === 'foe') {
      const m = M.target;
      if (!m || m.hp <= 0 || m.dying > 0 || !m.pos || !m.vel) {
        M.active = false; M.group.visible = false; return;
      }
      const p = m.pos, v = m.vel;
      sanitizeVec3(p); sanitizeVec3(v);
      const ax = clamp(kp * (M.anchor.x - p.x) - kd * v.x, -120, 120);
      const ay = clamp(kp * (M.anchor.y - p.y) - kd * v.y + gLocal, -120, 140);
      const az = clamp(kp * (M.anchor.z - p.z) - kd * v.z, -120, 120);
      v.x += ax * dt; v.y += ay * dt; v.z += az * dt;
      clampSpeed(v, 50);
      targetPos = p;
    } else if (M.kind === 'loose') {
      let aliveCount = 0;
      for (let i = 0; i < M.looseList.length; i++) {
        const l = M.looseList[i];
        if (!l || l.got || !l.b?.p) continue;
        aliveCount++;
        l.b.asleep = false;
        const ringA = M.orbitPhase * 1.5 + (i / Math.max(1, M.looseList.length)) * Math.PI * 2;
        const tx = M.anchor.x + Math.cos(ringA) * 1.8;
        const ty = M.anchor.y + Math.sin(ringA * 1.5) * 0.9;
        const tz = M.anchor.z + Math.sin(ringA) * 1.8;
        const p = l.b.p, v = l.b.v;
        sanitizeVec3(p); sanitizeVec3(v);
        v.x += clamp(kp * (tx - p.x) - kd * v.x, -120, 120) * dt;
        v.y += clamp(kp * (ty - p.y) - kd * v.y + gLocal, -120, 140) * dt;
        v.z += clamp(kp * (tz - p.z) - kd * v.z, -120, 120) * dt;
        clampSpeed(v, 52);
      }
      if (aliveCount === 0) {
        M.active = false; M.group.visible = false; return;
      }
      targetPos = M.anchor;
    }

    if (targetPos) {
      // Orient tractor beam & pulsing rings from origin -> targetPos
      _v2.subVectors(targetPos, M.origin);
      const dist = Math.max(0.5, _v2.length());
      _v3.copy(_v2).multiplyScalar(1 / dist);
      M.beam.position.copy(M.origin).addScaledVector(_v3, dist * 0.5);
      _q0.setFromUnitVectors(_up, _v3);
      M.beam.quaternion.copy(_q0);
      M.beam.scale.set(0.32, dist, 0.32);

      for (let i = 0; i < M.rings.length; i++) {
        const frac = ((M.orbitPhase * 0.35 + i / M.rings.length) % 1);
        const r = M.rings[i];
        r.position.copy(M.origin).addScaledVector(_v3, dist * frac);
        r.quaternion.copy(_q0);
        const sc = 0.55 + frac * 1.3;
        r.scale.set(sc, sc, 1);
      }
    }
  }

  // --------------------------------------------------------------------------
  // 2. Minifig Jetpack & Orbital EVA Suit
  // --------------------------------------------------------------------------
  _triggerJetpack(origin) {
    const J = this.jetpack;
    J.active = !J.active;
    J.group.visible = J.active;
    if (J.active) {
      J.fuel = Math.max(J.fuel, 35);
      this._sfx('win', origin, 0.85);
      this._toast('🚀 Minifig Jetpack & EVA Suit ON!', 'Jump to thrust · Works in 1G, 0.16G Lunar & 6-DOF Zero-G Space!');
    } else {
      this._sfx('click', origin, 0.7);
    }
    return { ok: true, id: 'jetpack', active: J.active, fuel: J.fuel, mode: J.mode };
  }

  _stepJetpack(dt) {
    const J = this.jetpack;
    const P = this.game?.player;
    if (!P || !P.pos || !P.vel || P.dead || P.rig) {
      J.group.visible = false;
      J.thrusting = false;
      return;
    }

    if (!J.active) {
      J.fuel = Math.min(100, J.fuel + dt * 26);
      J.group.visible = false;
      J.thrusting = false;
      return;
    }

    const I = this.game?.input || { x: 0, z: 0, jump: 0, down: 0, run: 0 };
    const gRatio = getLocalGravityG(this.game, P.pos.y);
    const localG = BASE_GRAVITY * gRatio;
    const yaw = isFiniteNum(P.yaw) ? P.yaw : 0;
    const pitch = isFiniteNum(P.pitch) ? P.pitch : 0;
    const sn = Math.sin(yaw), cs = Math.cos(yaw);

    if (gRatio <= 0.10) J.mode = '0G-EVA';
    else if (gRatio <= 0.45) J.mode = 'LUNAR-0.16G';
    else J.mode = '1G-JET';

    const unlimited = !!this.game?.creative;
    const hasFuel = unlimited || J.fuel > 0.5;
    let thrusting = false;

    if (hasFuel) {
      if (J.mode === '0G-EVA') {
        // 6-DOF Orbital EVA Suit: thrust along 3D camera forward, right, and local up/down
        const cp = Math.cos(pitch), sp = Math.sin(pitch);
        const fwdX = sn * cp, fwdY = sp, fwdZ = cs * cp;
        const rgtX = -cs, rgtZ = sn;
        const boost = I.run ? 1.55 : 1.0;
        const acc = 24 * boost;
        const iz = I.z || 0, ix = I.x || 0, iy = (I.jump ? 1 : 0) - (I.down ? 1 : 0);
        if (Math.abs(iz) > 0.05 || Math.abs(ix) > 0.05 || Math.abs(iy) > 0.05) {
          P.vel.x += (fwdX * iz + rgtX * ix) * acc * dt;
          P.vel.y += (fwdY * iz + iy) * acc * dt + localG * dt;
          P.vel.z += (fwdZ * iz + rgtZ * ix) * acc * dt;
          thrusting = true;
        } else {
          // Gentle EVA RCS stabilization in zero-G
          const damp = Math.exp(-1.2 * dt);
          P.vel.x *= damp;
          P.vel.y = P.vel.y * damp + localG * dt;
          P.vel.z *= damp;
        }
      } else if (J.mode === 'LUNAR-0.16G') {
        // Low-G Lunar Hopper: crisp vertical pulses + extended horizontal glide
        const boost = I.run ? 1.35 : 1.0;
        if (I.jump || I.run) {
          P.vel.y += (localG + 19 * boost) * dt;
          P.ground = false;
          thrusting = true;
        }
        if (Math.abs(I.x || 0) > 0.05 || Math.abs(I.z || 0) > 0.05) {
          const iz = I.z || 0, ix = I.x || 0;
          P.vel.x += (sn * iz - cs * ix) * 18 * boost * dt;
          P.vel.z += (cs * iz + sn * ix) * 18 * boost * dt;
          if (!P.ground) thrusting = true;
        }
      } else {
        // 1G Twin-Nozzle Minifig Jetpack: smooth hover, high-thrust climb & agile jet steering
        const boost = I.run ? 1.45 : 1.0;
        if (I.jump) {
          P.vel.y += (localG + 20 * boost) * dt;
          P.ground = false;
          thrusting = true;
        } else if (!P.ground && !I.down) {
          // Hover assist stabilizes descent into smooth jet-cruise
          const hoverErr = clamp(-P.vel.y, -10, 18);
          P.vel.y += (localG * 0.88 + hoverErr * 2.2) * dt;
          thrusting = true;
        }
        if (!P.ground && (Math.abs(I.x || 0) > 0.05 || Math.abs(I.z || 0) > 0.05)) {
          const iz = I.z || 0, ix = I.x || 0;
          P.vel.x += (sn * iz - cs * ix) * 20 * boost * dt;
          P.vel.z += (cs * iz + sn * ix) * 20 * boost * dt;
          thrusting = true;
        }
      }
      clampSpeed(P.vel, J.mode === '0G-EVA' ? 58 : 42);
    }

    if (thrusting && !unlimited) {
      J.fuel = Math.max(0, J.fuel - dt * (I.run ? 18 : 11));
    } else if (P.ground) {
      J.fuel = Math.min(100, J.fuel + dt * 42);
    } else {
      J.fuel = Math.min(100, J.fuel + dt * 4);
    }

    J.thrusting = thrusting;

    // Position twin-nozzle LEGO jetpack on minifig's back
    J.group.visible = true;
    J.group.position.set(P.pos.x - sn * 0.55, P.pos.y + 2.5, P.pos.z - cs * 0.55);
    J.group.rotation.set(0, yaw, 0);

    // Emit 1x1 grid stop-motion flame studs from twin nozzles via g.brickFx + studPool
    if (thrusting) {
      J.flameTimer += dt;
      if (J.flameTimer >= STEP_DT) {
        J.flameTimer -= STEP_DT;
        const floorY = groundSurfaceY(this.game, P.pos.x, P.pos.z, P.pos.y - 20);
        const groundDist = Math.max(0.5, P.pos.y - floorY);
        const rgtX = -cs, rgtZ = sn;
        for (let side = -1; side <= 1; side += 2) {
          _v0.set(
            J.group.position.x + rgtX * side * 0.44,
            J.group.position.y - 0.85,
            J.group.position.z + rgtZ * side * 0.44
          );
          _v1.set(0, 1, 0);
          this.game?.brickFx?.emitRocketPlume?.(_v0, _v1, P.vel, groundDist, 0.65, !!I.run);
          const col = J.mode === '0G-EVA' ? 0x5fe9ff : (side > 0 ? 0xffda28 : 0xff8200);
          this.studPool.emit(
            _v0.x, _v0.y, _v0.z,
            P.vel.x * 0.2 + (Math.random() - 0.5) * 2.5,
            -11 - Math.random() * 5,
            P.vel.z * 0.2 + (Math.random() - 0.5) * 2.5,
            col, 0.42, -2, 1.4
          );
        }
      }
    }
  }

  // --------------------------------------------------------------------------
  // 3. Alien LEGO UFO Abduction Saucer
  // --------------------------------------------------------------------------
  _triggerUfo(origin, aimDir) {
    let slot = this.ufos.find(u => !u.active);
    if (!slot) {
      // Recycle oldest active UFO cleanly
      slot = this.ufos.reduce((a, b) => (a.age > b.age ? a : b));
    }
    const spawnX = origin.x + aimDir.x * 16;
    const spawnZ = origin.z + aimDir.z * 16;
    const floorY = groundSurfaceY(this.game, spawnX, spawnZ, origin.y);
    slot.active = true;
    slot.age = 0;
    slot.duration = 12.0;
    slot.beamOn = true;
    slot.abductedCount = 0;
    slot.center.set(spawnX, floorY + 22, spawnZ);
    slot.pos.set(spawnX, floorY + 34, spawnZ);
    slot.vel.set(0, 0, 0);
    slot.group.position.copy(slot.pos);
    slot.group.visible = true;
    slot.cone.visible = true;

    this._sfx('win', slot.pos, 0.9);
    this._toast('🛸 Alien LEGO UFO Arrived!', 'Watch out — green tractor beam is lifting vehicles, monsters & bricks!');
    return { ok: true, id: 'ufo_abduct', active: true, pos: slot.pos.clone() };
  }

  _stepUfos(dt) {
    for (let i = 0; i < this.ufos.length; i++) {
      const u = this.ufos[i];
      if (!u.active) continue;
      u.age += dt;
      if (u.age >= u.duration) {
        u.active = false;
        u.group.visible = false;
        continue;
      }

      // Phase 1 (0..8.5s): Hover & patrol with tractor cone ON
      // Phase 2 (8.5..10.5s): Tractor cone cuts off -> drop everything!
      // Phase 3 (10.5..12.0s): Zip straight up into space!
      if (u.age < 8.5) {
        u.beamOn = true;
        const t = u.age;
        const desiredX = u.center.x + Math.sin(t * 0.85) * 10;
        const desiredZ = u.center.z + Math.cos(t * 0.65) * 10;
        const desiredY = groundSurfaceY(this.game, desiredX, desiredZ, u.center.y - 22) + 22 + Math.sin(t * 2.2) * 1.2;
        u.pos.x += (desiredX - u.pos.x) * Math.min(1, dt * 3.2);
        u.pos.y += (desiredY - u.pos.y) * Math.min(1, dt * 3.2);
        u.pos.z += (desiredZ - u.pos.z) * Math.min(1, dt * 3.2);
      } else if (u.age < 10.5) {
        u.beamOn = false;
        u.pos.y += Math.sin(u.age * 8) * 0.08;
      } else {
        u.beamOn = false;
        u.pos.y += 48 * dt;
      }

      u.group.position.copy(u.pos);
      u.group.rotation.y += dt * (u.beamOn ? 3.8 : 7.5);
      u.cone.visible = u.beamOn;
      if (u.beamOn) {
        const pulse = 1 + Math.sin(u.age * 9) * 0.08;
        u.cone.scale.set(7.5 * pulse, 22, 7.5 * pulse);
      }

      if (!u.beamOn) continue;

      const beamRad = 15.0;
      const topHoldY = u.pos.y - 3.8;
      let lifted = 0;

      const liftEntity = (p, v, body, rig) => {
        if (!p || !v || !isFiniteNum(p.x)) return;
        const dx = u.pos.x - p.x;
        const dz = u.pos.z - p.z;
        const d2 = dx * dx + dz * dz;
        if (d2 > beamRad * beamRad || p.y > u.pos.y + 1 || p.y < u.pos.y - 30) return;
        lifted++;
        if (rig?.kin) rig.kin = null;
        if (body) { body.asleep = false; body.still = 0; }
        sanitizeVec3(v);
        const pull = 1 - Math.sqrt(d2) / beamRad;
        // Pull toward center axis + swirl + steady upward levitation toward saucer belly
        const swirlX = -dz * 0.9;
        const swirlZ = dx * 0.9;
        v.x += clamp((dx * 2.6 + swirlX - v.x * 1.4) * (0.6 + pull), -45, 45) * dt;
        v.z += clamp((dz * 2.6 + swirlZ - v.z * 1.4) * (0.6 + pull), -45, 45) * dt;
        const wantVy = p.y < topHoldY ? (11 + pull * 10) : clamp((topHoldY - p.y) * 4, -4, 4);
        v.y += clamp((wantVy - v.y) * 5.2 + BASE_GRAVITY, -60, 85) * dt;
        clampSpeed(v, 36);
      };

      const rigs = this.game?.rigs;
      if (rigs) {
        for (let k = 0; k < rigs.length; k++) {
          const r = rigs[k];
          if (r?.alive && r.body && r.vehicleMode !== 'structure') liftEntity(r.body.p, r.body.v, r.body, r);
        }
      }
      const monsters = this.game?.monsters?.list;
      if (monsters) {
        for (let k = 0; k < monsters.length; k++) {
          const m = monsters[k];
          if (m && m.hp > 0 && !m.dying) liftEntity(m.pos, m.vel, null, null);
        }
      }
      const foes = this.game?.foes;
      if (foes) {
        for (let k = 0; k < foes.length; k++) {
          const f = foes[k];
          if (f && f.hp > 0) liftEntity(f.pos, f.vel, null, null);
        }
      }
      const loose = this.game?.loose;
      if (loose) {
        for (let k = 0; k < loose.length; k++) {
          const l = loose[k];
          if (l && !l.got && l.b) liftEntity(l.b.p, l.b.v, l.b, null);
        }
      }
      u.abductedCount = lifted;
    }
  }

  // --------------------------------------------------------------------------
  // 4. Newtonian LEGO Black Hole (10s Orbital Vortex -> Hawking Pop!)
  // --------------------------------------------------------------------------
  _triggerBlackHole(origin, aimDir) {
    let slot = this.blackHoles.find(b => !b.active);
    if (!slot) {
      slot = this.blackHoles.reduce((a, b) => (a.age > b.age ? a : b));
    }
    const bx = origin.x + aimDir.x * 20;
    const bz = origin.z + aimDir.z * 20;
    const floorY = groundSurfaceY(this.game, bx, bz, origin.y);
    const by = Math.max(floorY + 8.5, origin.y + aimDir.y * 12 + 4);

    slot.active = true;
    slot.age = 0;
    slot.duration = 10.0;
    slot.popped = false;
    slot.sparkTimer = 0;
    slot.pos.set(bx, by, bz);
    slot.group.position.copy(slot.pos);
    slot.group.visible = true;

    this._sfx('boom', slot.pos, 0.85);
    this._toast('🕳️ Newtonian Black Hole Opened!', '10-second orbital gravity well — brace for the Hawking Brick Pop!');
    return { ok: true, id: 'black_hole', active: true, pos: slot.pos.clone(), duration: slot.duration };
  }

  _stepBlackHoles(dt) {
    for (let i = 0; i < this.blackHoles.length; i++) {
      const bh = this.blackHoles[i];
      if (!bh.active) continue;
      bh.age += dt;

      // Spin accretion rings
      bh.outerRing.rotation.z += dt * 4.5;
      bh.innerRing.rotation.z -= dt * 7.2;
      const pulse = 1 + Math.sin(bh.age * 10) * 0.08 + (bh.age / bh.duration) * 0.35;
      bh.core.scale.set(3.6 * pulse, 3.6 * pulse, 3.6 * pulse);

      // Emit swirling accretion 1x1 studs
      bh.sparkTimer += dt;
      if (bh.sparkTimer >= STEP_DT * 2) {
        bh.sparkTimer = 0;
        const ang = bh.age * 5.2;
        const rad = 5.5 + (i * 1.1);
        this.studPool.emit(
          bh.pos.x + Math.cos(ang) * rad,
          bh.pos.y + Math.sin(ang * 2) * 1.2,
          bh.pos.z + Math.sin(ang) * rad,
          -Math.sin(ang) * 12, 2.0, Math.cos(ang) * 12,
          HAWKING_COLORS[(Math.floor(bh.age * 7)) % HAWKING_COLORS.length],
          0.55, 0, 0.4
        );
      }

      const R = bh.radius;
      const R2 = R * R;
      const GM = bh.massGM;
      const eps = bh.softEps;

      if (bh.age >= bh.duration) {
        // HAWKING POP! Blast all nearby bodies outward in a 1x1 LEGO brick burst!
        this._hawkingPop(bh);
        bh.active = false;
        bh.popped = true;
        bh.group.visible = false;
        continue;
      }

      const pullBody = (p, v, body, rig, massScale = 1.0) => {
        if (!p || !v || !isFiniteNum(p.x)) return;
        const dx = bh.pos.x - p.x;
        const dy = bh.pos.y - p.y;
        const dz = bh.pos.z - p.z;
        const r2 = dx * dx + dy * dy + dz * dz;
        if (r2 > R2) return;
        const r = Math.sqrt(r2);
        const invR = r > 1e-4 ? 1 / r : 0;
        if (rig?.kin) rig.kin = null;
        if (body) { body.asleep = false; body.still = 0; }
        sanitizeVec3(v);

        // Softened Newtonian inverse-square gravity: F/m = G*M / (r^2 + eps)
        const aGrav = Math.min(145, (GM / (r2 + eps)) * massScale);
        const nx = dx * invR, ny = dy * invR, nz = dz * invR;

        // Horizontal tangent for swirling orbital spiral (sub-circular so v_t^2/r < aGrav -> spirals INWARD!)
        const hLen = Math.hypot(dx, dz);
        const tx = hLen > 1e-4 ? -dz / hLen : 1;
        const tz = hLen > 1e-4 ?  dx / hLen : 0;

        // Radial pull + slight radial damping so bodies settle into a tight orbiting vortex (not escape slingshot)
        const vRad = v.x * nx + v.y * ny + v.z * nz;
        const vTan = v.x * tx + v.z * tz;
        const wantTan = Math.min(18, Math.sqrt(Math.max(0, aGrav * Math.max(r, 3.0))) * 0.62);
        const tanCorr = (wantTan - vTan) * Math.min(1, dt * 3.8);
        const radDamp = vRad < 0 ? -vRad * 2.4 : 0; // brake outward overshoot

        v.x += (nx * (aGrav + radDamp)) * dt + tx * tanCorr;
        v.y += (ny * (aGrav + radDamp) + BASE_GRAVITY * (1 - r / R)) * dt;
        v.z += (nz * (aGrav + radDamp)) * dt + tz * tanCorr;

        // Core orbital damping inside r < 6 keeps captured bricks swirling smoothly around the event horizon
        if (r < 6.0) {
          const coreDamp = Math.exp(-3.2 * dt);
          v.x *= coreDamp; v.y *= coreDamp; v.z *= coreDamp;
        }
        clampSpeed(v, 52);
      };

      const rigs = this.game?.rigs;
      if (rigs) {
        for (let k = 0; k < rigs.length; k++) {
          const r = rigs[k];
          if (r?.alive && r.body && r.vehicleMode !== 'structure') pullBody(r.body.p, r.body.v, r.body, r, 0.85);
        }
      }
      const monsters = this.game?.monsters?.list;
      if (monsters) {
        for (let k = 0; k < monsters.length; k++) {
          const m = monsters[k];
          if (m && m.hp > 0 && !m.dying) pullBody(m.pos, m.vel, null, null, 0.9);
        }
      }
      const foes = this.game?.foes;
      if (foes) {
        for (let k = 0; k < foes.length; k++) {
          const f = foes[k];
          if (f && f.hp > 0) pullBody(f.pos, f.vel, null, null, 0.9);
        }
      }
      const loose = this.game?.loose;
      if (loose) {
        for (let k = 0; k < loose.length; k++) {
          const l = loose[k];
          if (l && !l.got && l.b) pullBody(l.b.p, l.b.v, l.b, null, 1.15);
        }
      }
      const P = this.game?.player;
      if (P && !P.rig && !P.dead && P.pos && P.vel) {
        if (P.pos.distanceToSquared(bh.pos) < 28 * 28) {
          pullBody(P.pos, P.vel, null, null, 0.45);
        }
      }
    }
  }

  _hawkingPop(bh) {
    const popR = 32;
    const popR2 = popR * popR;
    const blast = (p, v, body) => {
      if (!p || !v || !isFiniteNum(p.x)) return;
      const dx = p.x - bh.pos.x, dy = p.y - bh.pos.y, dz = p.z - bh.pos.z;
      const d2 = dx * dx + dy * dy + dz * dz;
      if (d2 > popR2) return;
      const d = Math.sqrt(d2);
      const nx = d > 1e-4 ? dx / d : 0;
      const ny = d > 1e-4 ? dy / d : 1;
      const nz = d > 1e-4 ? dz / d : 0;
      const mag = (1 - d / popR) * 34 + 14;
      if (body) { body.asleep = false; body.still = 0; }
      v.x += nx * mag;
      v.y += Math.max(8, ny * mag + 10);
      v.z += nz * mag;
      clampSpeed(v, 64);
    };

    const rigs = this.game?.rigs;
    if (rigs) for (let k = 0; k < rigs.length; k++) if (rigs[k]?.alive && rigs[k].body && rigs[k].vehicleMode !== 'structure') blast(rigs[k].body.p, rigs[k].body.v, rigs[k].body);
    const monsters = this.game?.monsters?.list;
    if (monsters) {
      for (let k = 0; k < monsters.length; k++) {
        const m = monsters[k];
        if (m && m.hp > 0 && !m.dying) {
          blast(m.pos, m.vel, null);
          if (m.pos.distanceToSquared(bh.pos) < 18 * 18) {
            this.game?.monsters?.damage?.(m, 40, null);
          }
        }
      }
    }
    const foes = this.game?.foes;
    if (foes) for (let k = 0; k < foes.length; k++) if (foes[k]?.hp > 0) blast(foes[k].pos, foes[k].vel, null);
    const loose = this.game?.loose;
    if (loose) for (let k = 0; k < loose.length; k++) if (loose[k] && !loose[k].got && loose[k].b) blast(loose[k].b.p, loose[k].b.v, loose[k].b);

    // 48-stud 1x1 Hawking radiation LEGO brick burst!
    for (let k = 0; k < 48; k++) {
      const phi = Math.acos(1 - 2 * ((k + 0.5) / 48));
      const theta = k * 2.399963;
      const spd = 16 + (k % 5) * 4.5;
      this.studPool.emit(
        bh.pos.x, bh.pos.y, bh.pos.z,
        Math.sin(phi) * Math.cos(theta) * spd,
        Math.cos(phi) * spd + 6,
        Math.sin(phi) * Math.sin(theta) * spd,
        HAWKING_COLORS[k % HAWKING_COLORS.length],
        1.4 + (k % 4) * 0.2, 16, 0.5
      );
    }
    this.game?.brickFx?.emitLegoExplosion?.(bh.pos, 6.5, 1.1, HAWKING_COLORS);
    this._sfx('boom', bh.pos, 1.0);
    if (this.game && isFiniteNum(this.game.shake)) {
      this.game.shake = Math.max(this.game.shake, 0.65);
    }
  }

  // --------------------------------------------------------------------------
  // 5. Mega Stunt Ramp, Loop-the-Loop & Turbo Boost Pads
  // --------------------------------------------------------------------------
  _triggerStuntLoop(origin, aimDir) {
    let slot = this.stuntTracks.find(s => !s.active);
    if (!slot) {
      slot = this.stuntTracks.reduce((a, b) => (a.age > b.age ? a : b));
    }
    let fx = aimDir.x, fz = aimDir.z;
    const hLen = Math.hypot(fx, fz);
    if (hLen < 1e-4) { fx = 0; fz = 1; } else { fx /= hLen; fz /= hLen; }
    const yaw = Math.atan2(fx, fz);

    const sx = origin.x + fx * 10;
    const sz = origin.z + fz * 10;
    const sy = groundSurfaceY(this.game, sx, sz, origin.y - 2);

    slot.active = true;
    slot.age = 0;
    slot.origin.set(sx, sy, sz);
    slot.fwd.set(fx, 0, fz);
    slot.right.set(fz, 0, -fx); // right-hand horizontal perpendicular
    slot.yaw = yaw;
    slot.loopingBodies.clear();

    slot.group.position.set(sx, sy, sz);
    slot.group.rotation.set(0, yaw, 0);
    slot.group.visible = true;

    this._sfx('win', slot.origin, 0.9);
    this._toast('🏎️ Mega Stunt Ramp & Loop Built!', 'Hit the Turbo Boost Pads to clear the Loop-the-Loop (v²/R > g)!');
    return { ok: true, id: 'stunt_loop', active: true, origin: slot.origin.clone(), yaw };
  }

  _stepStuntTracks(dt) {
    const rigs = this.game?.rigs || [];
    const P = this.game?.player;

    for (let i = 0; i < this.stuntTracks.length; i++) {
      const tr = this.stuntTracks[i];
      if (!tr.active) continue;
      tr.age += dt;
      if (tr.age >= tr.duration) {
        tr.active = false;
        tr.loopingBodies.clear();
        tr.group.visible = false;
        continue;
      }

      const fx = tr.fwd.x, fz = tr.fwd.z;
      const rx = tr.right.x, rz = tr.right.z;
      const ox = tr.origin.x, oy = tr.origin.y, oz = tr.origin.z;
      const localG = BASE_GRAVITY * getLocalGravityG(this.game, oy);

      const processMover = (idKey, p, v, body, isRig) => {
        if (!p || !v || !isFiniteNum(p.x)) return;
        const dx = p.x - ox, dy = p.y - oy, dz = p.z - oz;
        const s = dx * fx + dz * fz; // forward along course
        const u = dx * rx + dz * rz; // lateral offset
        if (Math.abs(u) > 5.0 || s < -2 || s > 62) {
          tr.loopingBodies.delete(idKey);
          return;
        }
        sanitizeVec3(v);

        // Segment A: Turbo Boost Pads (s in [0, 12], low to track)
        if (s >= 0 && s <= 12 && dy >= -1.0 && dy <= 4.5) {
          if (body) { body.asleep = false; body.still = 0; }
          const vFwd = v.x * fx + v.z * fz;
          const targetSpd = isRig ? 52 : 34;
          if (vFwd < targetSpd) {
            const boostAcc = isRig ? 64 : 44;
            v.x += fx * boostAcc * dt;
            v.z += fz * boostAcc * dt;
            this.stuntStats.boosts++;
            if (Math.random() < 0.45) {
              this.studPool.emit(p.x, p.y + 0.4, p.z, -fx * 10, 4, -fz * 10, 0xff8200, 0.35, 6, 1.2);
            }
          }
          clampSpeed(v, 64);
          return;
        }

        // Segment B: Curved Parabolic Stunt Launch Ramp (s in [12, 28])
        if (s > 12 && s <= 28.5) {
          const uRamp = clamp((s - 12) / tr.rampLen, 0, 1);
          const rampY = oy + tr.rampH * uRamp * uRamp + 1.0;
          if (p.y >= rampY - 2.2 && p.y <= rampY + 2.8) {
            if (body) { body.asleep = false; body.still = 0; }
            const slope = (2 * tr.rampH * uRamp) / tr.rampLen; // dy/ds = tan(theta)
            const invHyp = 1 / Math.hypot(1, slope);
            const tFwd = invHyp;
            const tUp = slope * invHyp;
            const tx = fx * tFwd, ty = tUp, tz = fz * tFwd;

            // Project speed tangentially up the curved ramp + boost launch!
            const curSpd = Math.hypot(v.x, v.y, v.z);
            const launchSpd = clamp(Math.max(curSpd, isRig ? 30 : 20) + 18 * dt, 0, 62);
            p.y = Math.max(p.y, rampY);
            v.x = tx * launchSpd;
            v.y = ty * launchSpd;
            v.z = tz * launchSpd;
            if (uRamp > 0.88) this.stuntStats.jumps++;
            clampSpeed(v, 64);
          }
          return;
        }

        // Segment C: Giant Vertical Loop-the-Loop (real centripetal physics: v²/R > g!)
        const loopState = tr.loopingBodies.get(idKey);
        const R = tr.loopRadius;
        const nearEntry = !loopState && s >= tr.loopCenterS - R - 3 && s <= tr.loopCenterS + 4 && dy >= -1 && dy <= 5.5;
        if (nearEntry) {
          const vFwd = v.x * fx + v.z * fz;
          // Minimum speed to enter loop smoothly: v²/R > g
          if (vFwd * vFwd / R > localG * 0.95) {
            tr.loopingBodies.set(idKey, { angle: -Math.PI / 2, speed: Math.max(vFwd, Math.sqrt(localG * R) * 1.45), cleared: false });
          }
        }

        const st = tr.loopingBodies.get(idKey);
        if (st) {
          // Real centripetal check at current angle: required normal force >= 0 -> v²/R >= g * sin(angle)
          const sinA = Math.sin(st.angle);
          const cosA = Math.cos(st.angle);
          // Tangential acceleration along vertical circle: -g * cos(angle) + subtle track boost
          const aTan = -localG * cosA + 8.5;
          st.speed = clamp(st.speed + aTan * dt, 0, 64);
          const centripetal = (st.speed * st.speed) / R;
          const reqG = localG * Math.max(0, sinA);

          if (sinA > 0.35 && centripetal < reqG * 0.92) {
            // Too slow at the apex! Detach realistically and fall under gravity!
            tr.loopingBodies.delete(idKey);
            return;
          }

          st.angle += (st.speed / R) * dt;
          if (st.angle >= Math.PI * 1.5) {
            // Completed full 360-degree Loop-the-Loop!
            tr.loopingBodies.delete(idKey);
            this.stuntStats.loopsCleared++;
            v.set(fx * st.speed, 2.0, fz * st.speed);
            clampSpeed(v, 64);
            this._sfx('win', p, 0.9);
            return;
          }

          const localS = tr.loopCenterS + Math.cos(st.angle) * (R - 1.1);
          const localH = tr.loopCenterH + Math.sin(st.angle) * (R - 1.1);
          const helicalU = (((st.angle + Math.PI / 2) / (Math.PI * 2)) - 0.5) * 3.0;
          p.set(
            ox + fx * localS + rx * helicalU,
            oy + localH,
            oz + fz * localS + rz * helicalU
          );
          // Tangent velocity around loop
          const tS = -Math.sin(st.angle);
          const tH = Math.cos(st.angle);
          v.set(fx * tS * st.speed, tH * st.speed, fz * tS * st.speed);
          if (body?.q) {
            _q0.setFromAxisAngle(_up, tr.yaw);
            _q1.setFromAxisAngle(_v2.set(1, 0, 0), -(st.angle + Math.PI / 2));
            body.q.copy(_q0).multiply(_q1);
          }
          clampSpeed(v, 64);
        }
      };

      for (let k = 0; k < rigs.length; k++) {
        const r = rigs[k];
        if (r?.alive && r.body && r.vehicleMode !== 'structure') {
          processMover(r, r.body.p, r.body.v, r.body, true);
        }
      }
      if (P && !P.rig && !P.dead && P.pos && P.vel) {
        processMover(P, P.pos, P.vel, null, false);
      }
    }
  }

  // --------------------------------------------------------------------------
  // 6. Cinematic Stop-Motion Bullet-Time (0.25x Time Scale)
  // --------------------------------------------------------------------------
  _triggerSlowMo() {
    const S = this.slowMo;
    S.active = !S.active;
    this.targetTimeScale = S.active ? S.minScale : 1.0;
    this._sfx(S.active ? 'click' : 'win', this.game?.player?.pos, 0.8);
    this._toast(
      S.active ? '⏱️ Bullet-Time Slow-Mo (0.25x)!' : '⏱️ Normal Time Restored (1.0x)',
      S.active ? 'Watch explosions, crashes & gears play out in epic stop-motion!' : 'Physics running at full speed.'
    );
    return { ok: true, id: 'slow_mo', active: S.active, timeScale: this.timeScale, targetTimeScale: this.targetTimeScale };
  }

  _stepSlowMo(dt) {
    const S = this.slowMo;
    const unlimited = !!this.game?.creative;
    if (S.active && !unlimited) {
      S.energy = Math.max(0, S.energy - dt * 8.5);
      if (S.energy <= 0) {
        S.active = false;
        this.targetTimeScale = 1.0;
      }
    } else if (!S.active) {
      S.energy = Math.min(100, S.energy + dt * 16);
    }

    const blend = 1 - Math.exp(-dt * 12);
    this.timeScale = clamp(this.timeScale + (this.targetTimeScale - this.timeScale) * blend, S.minScale, 1.0);
    if (Math.abs(this.timeScale - this.targetTimeScale) < 0.002) {
      this.timeScale = this.targetTimeScale;
    }
    S.intensity = clamp((1.0 - this.timeScale) / (1.0 - S.minScale), 0, 1);
  }

  scaledDt(rawDt) {
    const dt = isFiniteNum(rawDt) ? clamp(rawDt, 0, 0.1) : 0;
    return dt * this.timeScale;
  }

  // --------------------------------------------------------------------------
  // 7. LEGO Ice Freeze Ray (6s Encasement + Brittle 1x1 Ice Stud Shatter!)
  // --------------------------------------------------------------------------
  _triggerFreezeRay(origin, aimDir) {
    const maxDist = 68;
    const playerRig = this.game?.player?.rig;
    let bestKind = null, bestTarget = null, bestT = maxDist;
    let hitPos = _v4.copy(origin).addScaledVector(aimDir, 36);

    const testHit = (kind, obj, pos, rad) => {
      if (!pos || !isFiniteNum(pos.x)) return;
      _v2.subVectors(pos, origin);
      const t = _v2.dot(aimDir);
      if (t <= 0.5 || t > bestT) return;
      _v3.copy(_v2).addScaledVector(aimDir, -t);
      if (_v3.length() <= rad + 1.6) {
        bestT = t;
        bestKind = kind;
        bestTarget = obj;
        hitPos.copy(pos);
      }
    };

    const monsters = this.game?.monsters?.list;
    if (monsters) {
      for (let i = 0; i < monsters.length; i++) {
        const m = monsters[i];
        if (!m || m.hp <= 0 || m.dying > 0 || !m.pos) continue;
        _v5.set(m.pos.x, m.pos.y + (m.h || 3) * 0.5, m.pos.z);
        testHit('monster', m, _v5, m.rad || 2.0);
      }
    }
    const rigs = this.game?.rigs;
    if (rigs) {
      for (let i = 0; i < rigs.length; i++) {
        const r = rigs[i];
        if (!r || !r.alive || r === playerRig || !r.body?.p || r.vehicleMode === 'structure') continue;
        testHit('rig', r, r.body.p, r.rad || 3.0);
      }
    }
    const foes = this.game?.foes;
    if (foes) {
      for (let i = 0; i < foes.length; i++) {
        const f = foes[i];
        if (f && f.hp > 0 && f.pos) testHit('foe', f, f.pos, 1.5);
      }
    }
    const loose = this.game?.loose;
    if (!bestTarget && loose) {
      for (let i = 0; i < loose.length; i++) {
        const l = loose[i];
        if (l && !l.got && l.b?.p) testHit('loose', l, l.b.p, 1.2);
      }
    }

    // Show crisp glowing cyan freeze beam
    const beamDist = bestTarget ? bestT : 42;
    this.freezeBeam.timer = 0.28;
    this.freezeBeam.mesh.visible = true;
    this.freezeBeam.mesh.position.copy(origin).addScaledVector(aimDir, beamDist * 0.5);
    _q0.setFromUnitVectors(_up, aimDir);
    this.freezeBeam.mesh.quaternion.copy(_q0);
    this.freezeBeam.mesh.scale.set(0.36, beamDist, 0.36);

    // Emit frost 1x1 studs along beam
    for (let k = 0; k < 10; k++) {
      const f = (k + 1) / 11;
      this.studPool.emit(
        origin.x + aimDir.x * beamDist * f,
        origin.y + aimDir.y * beamDist * f,
        origin.z + aimDir.z * beamDist * f,
        (Math.random() - 0.5) * 4, 2 + Math.random() * 3, (Math.random() - 0.5) * 4,
        ICE_COLORS[k % ICE_COLORS.length], 0.55, 8, 1.2
      );
    }

    if (!bestTarget) {
      this._sfx('shot', origin, 0.75);
      return { ok: true, id: 'freeze_ray', active: false, hit: false, message: 'Ice beam fired!' };
    }

    // If target is ALREADY frozen, hitting it again shatters it immediately!
    if (bestTarget.frozenT > 0) {
      this.onHitTarget(bestTarget, aimDir);
      return { ok: true, id: 'freeze_ray', active: false, hit: true, shattered: true, message: 'Frozen target SHATTERED!' };
    }

    const slot = this._freezeEntity(bestKind, bestTarget);
    this._sfx('snap', hitPos, 0.9);
    this._toast('❄️ Frozen Solid!', 'Target encased in LEGO ice for 6s — hit it to SHATTER into 1x1 ice studs!');
    return { ok: true, id: 'freeze_ray', active: true, hit: true, frozenT: slot ? slot.frozenT : 6.0, targetKind: bestKind };
  }

  _freezeEntity(kind, target) {
    let slot = this.frozenSlots.find(s => s.active && s.target === target);
    if (!slot) slot = this.frozenSlots.find(s => !s.active);
    if (!slot) slot = this.frozenSlots.reduce((a, b) => (a.frozenT < b.frozenT ? a : b));

    slot.active = true;
    slot.kind = kind;
    slot.target = target;
    slot.frozenT = 6.0;
    target.frozenT = 6.0;
    target.brittle = true;

    if (kind === 'monster') {
      slot.pos.copy(target.pos);
      slot.prevHp = target.hp;
      target.vel.set(0, 0, 0);
      const r = (target.rad || 2.0) * 2.1;
      slot.size.set(r, (target.h || 4.5) + 0.8, r);
      slot.mesh.position.set(slot.pos.x, slot.pos.y + slot.size.y * 0.5, slot.pos.z);
    } else if (kind === 'rig') {
      slot.pos.copy(target.body.p);
      slot.prevHp = target.parts?.length || 1;
      target.body.v.set(0, 0, 0);
      if (target.body.w) target.body.w.set(0, 0, 0);
      target.kin = null;
      const d = (target.rad || 3.0) * 2.0;
      slot.size.set(d, d * 0.9, d);
      slot.mesh.position.copy(slot.pos);
    } else if (kind === 'foe') {
      slot.pos.copy(target.pos);
      slot.prevHp = target.hp;
      target.vel.set(0, 0, 0);
      slot.size.set(2.2, 4.6, 2.2);
      slot.mesh.position.set(slot.pos.x, slot.pos.y + 2.2, slot.pos.z);
    } else if (kind === 'loose') {
      slot.pos.copy(target.b.p);
      slot.prevHp = 1;
      target.b.v.set(0, 0, 0);
      if (target.b.w) target.b.w.set(0, 0, 0);
      slot.size.set(1.6, 1.6, 1.6);
      slot.mesh.position.copy(slot.pos);
    }

    slot.mesh.scale.copy(slot.size);
    slot.mesh.visible = true;
    return slot;
  }

  onHitTarget(target, impulseDir = null) {
    const slot = this.frozenSlots.find(s => s.active && s.target === target);
    if (!slot) return false;
    this._shatterFrozenSlot(slot, impulseDir);
    return true;
  }

  _shatterFrozenSlot(slot, impulseDir = null) {
    const t = slot.target;
    const center = slot.mesh.position;
    slot.active = false;
    slot.mesh.visible = false;
    if (t) {
      t.frozenT = 0;
      t.brittle = false;
    }
    this.shatterCount++;

    // Shatter into 24 bouncing 1x1 translucent cyan LEGO ice studs!
    for (let k = 0; k < 24; k++) {
      const a = k * 2.399963;
      const spd = 7 + (k % 5) * 3.4;
      this.studPool.emit(
        center.x + (Math.random() - 0.5) * slot.size.x * 0.5,
        center.y + (Math.random() - 0.5) * slot.size.y * 0.4,
        center.z + (Math.random() - 0.5) * slot.size.z * 0.5,
        Math.cos(a) * spd + (impulseDir ? impulseDir.x * 8 : 0),
        6 + Math.random() * 10,
        Math.sin(a) * spd + (impulseDir ? impulseDir.z * 8 : 0),
        ICE_COLORS[k % ICE_COLORS.length],
        1.1 + (k % 3) * 0.25, 22, 0.4
      );
    }

    if (slot.kind === 'monster' && t && t.hp > 0) {
      this.game?.monsters?.damage?.(t, 55, impulseDir);
    } else if (slot.kind === 'rig' && t?.alive && t.body) {
      t.body.asleep = false;
      const dx = impulseDir ? impulseDir.x : 0, dz = impulseDir ? impulseDir.z : 1;
      t.body.v.set(dx * 22, 12, dz * 22);
      t.hurt?.(center, 35, 3.0, this.game?.player);
    } else if (slot.kind === 'foe' && t && t.hp > 0) {
      this.game?.knock?.(t, 40, impulseDir || _v2.set(0, 0.4, 1), this.game?.player);
    }
    this.game?.brickFx?.emitCrashSparks?.(center, 20, 0.9);
    this._sfx('boom', center, 0.9);
    slot.target = null;
  }

  _stepFreeze(dt) {
    if (this.freezeBeam.timer > 0) {
      this.freezeBeam.timer = Math.max(0, this.freezeBeam.timer - dt);
      if (this.freezeBeam.timer <= 0) this.freezeBeam.mesh.visible = false;
    }

    for (let i = 0; i < this.frozenSlots.length; i++) {
      const s = this.frozenSlots[i];
      if (!s.active) continue;
      const t = s.target;
      if (!t || (s.kind === 'monster' && (t.hp <= 0 || t.dying > 0)) ||
          (s.kind === 'rig' && !t.alive) ||
          (s.kind === 'foe' && t.hp <= 0) ||
          (s.kind === 'loose' && t.got)) {
        this._shatterFrozenSlot(s, null);
        continue;
      }

      // Check brittle shatter trigger: took damage OR received a strong external velocity impact!
      let hit = false;
      if (s.kind === 'monster' || s.kind === 'foe') {
        if (t.hp < s.prevHp - 0.1 || t.vel.lengthSq() > 25) hit = true;
      } else if (s.kind === 'rig') {
        const curParts = t.parts?.length || 1;
        if (curParts < s.prevHp || t.body.v.lengthSq() > 36) hit = true;
      } else if (s.kind === 'loose') {
        if (t.b.v.lengthSq() > 36) hit = true;
      }

      // Also shatter if player rams into the frozen block!
      const P = this.game?.player;
      if (!hit && P && !P.dead) {
        const pp = P.rig?.body?.p || P.pos;
        const pv = P.rig?.body?.v || P.vel;
        if (pp && pv && pp.distanceToSquared(s.mesh.position) < 16 && pv.lengthSq() > 64) {
          hit = true;
        }
      }

      if (hit) {
        this._shatterFrozenSlot(s, null);
        continue;
      }

      s.frozenT -= dt;
      t.frozenT = Math.max(0, s.frozenT);

      if (s.frozenT <= 0) {
        // Gentle melt!
        s.active = false;
        s.mesh.visible = false;
        t.frozenT = 0;
        t.brittle = false;
        for (let k = 0; k < 6; k++) {
          this.studPool.emit(
            s.mesh.position.x + (Math.random() - 0.5) * 1.4,
            s.mesh.position.y,
            s.mesh.position.z + (Math.random() - 0.5) * 1.4,
            (Math.random() - 0.5) * 3, 2.5, (Math.random() - 0.5) * 3,
            ICE_COLORS[k % ICE_COLORS.length], 0.5, 16, 0.8
          );
        }
        s.target = null;
        continue;
      }

      // Keep frozen target strictly immobilized
      if (s.kind === 'monster' || s.kind === 'foe') {
        t.pos.copy(s.pos);
        t.vel.set(0, 0, 0);
        if (t.vis?.root) t.vis.root.position.copy(s.pos);
      } else if (s.kind === 'rig' && t.body) {
        t.body.p.copy(s.pos);
        t.body.v.set(0, 0, 0);
        if (t.body.w) t.body.w.set(0, 0, 0);
      } else if (s.kind === 'loose' && t.b) {
        t.b.p.copy(s.pos);
        t.b.v.set(0, 0, 0);
      }
    }
  }

  // --------------------------------------------------------------------------
  // 8. Deployable LEGO Parachute & Wingsuit (Quadratic Drag + Steerable Glide)
  // --------------------------------------------------------------------------
  _triggerParachute(origin) {
    const C = this.parachute;
    C.active = !C.active;
    C.group.visible = C.active;
    if (C.active) {
      this._sfx('click', origin, 0.9);
      this._toast('🪂 LEGO Parachute & Wingsuit Deployed!', 'Quadratic air drag active — steer smoothly as you glide!');
    } else {
      this._sfx('click', origin, 0.6);
    }
    return { ok: true, id: 'parachute', active: C.active };
  }

  _stepParachute(dt) {
    const C = this.parachute;
    const P = this.game?.player;
    if (!P || !P.pos || !P.vel || P.dead || P.rig) {
      C.active = false;
      C.group.visible = false;
      C.dragForce = 0;
      return;
    }

    const floorY = groundSurfaceY(this.game, P.pos.x, P.pos.z, -1e6);
    const heightAGL = P.pos.y - floorY;

    // Auto-deploy safety canopy during high-speed falls from skyscrapers or orbit!
    if (!C.active && C.autoDeploy && !P.ground && P.vel.y < -22 && heightAGL > 14 && !this.jetpack.active) {
      C.active = true;
      C.group.visible = true;
      this._sfx('click', P.pos, 0.9);
    }

    // Auto-stow cleanly on touchdown
    if (C.active && (P.ground || heightAGL < 0.35)) {
      C.active = false;
      C.group.visible = false;
      C.dragForce = 0;
      return;
    }

    if (!C.active) {
      C.group.visible = false;
      C.dragForce = 0;
      return;
    }

    const I = this.game?.input || { x: 0, z: 0, run: 0 };
    const yaw = isFiniteNum(P.yaw) ? P.yaw : 0;
    const sn = Math.sin(yaw), cs = Math.cos(yaw);

    // Real aerodynamic quadratic drag: F_drag = 0.5 * rho * Cd * A * v^2
    // Atmospheric density smoothly tapers at space altitude (y > 36)
    const rho = 1.225 * Math.exp(-Math.max(0, P.pos.y - 36) / 65);
    const diving = !!I.run;
    const Cd = diving ? 0.95 : 1.55;
    const area = diving ? 9.5 : 18.0;
    const mass = 75.0;
    const speed = P.vel.length();
    const kDrag = (0.5 * rho * Cd * area) / mass;
    C.dragForce = 0.5 * rho * Cd * area * speed * speed;

    // Unconditionally stable implicit quadratic drag integration on vertical descent
    if (P.vel.y < 0) {
      const vyAbs = -P.vel.y;
      const newVyAbs = vyAbs / (1 + kDrag * vyAbs * dt * 8.0);
      // Terminal canopy descent cap in dense atmosphere
      const maxSink = rho > 0.2 ? (diving ? 10.5 : 5.8) : 28.0;
      P.vel.y = -Math.min(newVyAbs, maxSink);
    }

    // Steerable wingsuit glide: forward glide velocity aligned with player yaw + input
    const glideFwd = (diving ? 18.0 : 11.5) * (0.45 + Math.max(0, I.z || 0) * 0.75);
    const steerLat = -(I.x || 0) * 8.0;
    const wantVx = sn * glideFwd + cs * steerLat;
    const wantVz = cs * glideFwd - sn * steerLat;
    const blend = 1 - Math.exp(-dt * 3.8);
    P.vel.x += (wantVx - P.vel.x) * blend;
    P.vel.z += (wantVz - P.vel.z) * blend;
    clampSpeed(P.vel, 36);
    C.glideSpeed = Math.hypot(P.vel.x, P.vel.z);

    // Position & bank LEGO canopy smoothly above player
    C.bank += ((-(I.x || 0) * 0.28) - C.bank) * Math.min(1, dt * 8);
    C.group.visible = true;
    C.group.position.set(P.pos.x, P.pos.y + 1.4, P.pos.z);
    C.group.rotation.set(diving ? 0.22 : 0.06, yaw, C.bank);
  }

  // --------------------------------------------------------------------------
  // 9. Autonomous Friendly LEGO Defender Mech
  // --------------------------------------------------------------------------
  _triggerFriendlyMech(origin, aimDir) {
    let slot = this.mechs.find(m => !m.active);
    if (!slot) {
      slot = this.mechs.reduce((a, b) => (a.age > b.age ? a : b));
    }
    const rgtX = -aimDir.z, rgtZ = aimDir.x;
    const rLen = Math.hypot(rgtX, rgtZ) || 1;
    const mx = origin.x + (rgtX / rLen) * 6 + aimDir.x * 4;
    const mz = origin.z + (rgtZ / rLen) * 6 + aimDir.z * 4;
    const my = groundSurfaceY(this.game, mx, mz, origin.y);

    slot.active = true;
    slot.age = 0;
    slot.duration = 45.0;
    slot.fireCd = 0.25;
    slot.orbitAngle = Math.random() * Math.PI * 2;
    slot.shotsFired = 0;
    slot.pos.set(mx, my, mz);
    slot.vel.set(0, 0, 0);
    slot.yaw = Math.atan2(aimDir.x, aimDir.z);
    slot.group.position.copy(slot.pos);
    slot.group.rotation.set(0, slot.yaw, 0);
    slot.group.visible = true;

    this._sfx('win', slot.pos, 0.95);
    this._toast('🤖 Friendly Defender Mech Deployed!', 'Autonomous brick walker patrolling beside you & targeting hostiles!');
    return { ok: true, id: 'friendly_mech', active: true, pos: slot.pos.clone() };
  }

  _spawnMechBolt(origin, dir) {
    const slot = this.bolts.find(b => !b.active);
    if (!slot) return;
    slot.active = true;
    slot.pos.copy(origin);
    slot.vel.copy(dir).multiplyScalar(76);
    slot.life = 1.6;
    slot.dmg = 28;
    // Also notify game's native bolt system if available so visuals/audio match Everbrick
    if (typeof this.game?.bolt === 'function') {
      this.game.bolt(origin.clone(), dir.clone(), 24, 72, this.game.player || { team: 'folk' });
    } else {
      this._sfx('shot', origin, 0.75);
    }
  }

  _stepMechs(dt) {
    const P = this.game?.player;
    const escortCenter = P?.rig?.body?.p || P?.pos;
    const monsters = this.game?.monsters?.list || [];
    const foes = this.game?.foes || [];
    const rigs = this.game?.rigs || [];

    for (let i = 0; i < this.mechs.length; i++) {
      const m = this.mechs[i];
      if (!m.active) continue;
      m.age += dt;
      if (m.age >= m.duration) {
        m.active = false;
        m.group.visible = false;
        continue;
      }

      // 1) Find nearest hostile threat within 58 studs
      let targetPos = null;
      let bestDist2 = 58 * 58;
      for (let k = 0; k < monsters.length; k++) {
        const e = monsters[k];
        if (!e || e.hp <= 0 || e.dying > 0 || !e.pos) continue;
        const d2 = m.pos.distanceToSquared(e.pos);
        if (d2 < bestDist2) { bestDist2 = d2; targetPos = e.pos; }
      }
      for (let k = 0; k < foes.length; k++) {
        const f = foes[k];
        if (!f || f.hp <= 0 || !f.pos) continue;
        const d2 = m.pos.distanceToSquared(f.pos);
        if (d2 < bestDist2) { bestDist2 = d2; targetPos = f.pos; }
      }
      for (let k = 0; k < rigs.length; k++) {
        const r = rigs[k];
        if (!r || !r.alive || r.team === 'folk' || !r.body?.p) continue;
        const d2 = m.pos.distanceToSquared(r.body.p);
        if (d2 < bestDist2) { bestDist2 = d2; targetPos = r.body.p; }
      }

      // 2) Patrol smoothly around player (or advance toward threat if within escort leash)
      m.orbitAngle += dt * 0.45;
      let goalX = m.pos.x, goalZ = m.pos.z;
      if (escortCenter && isFiniteNum(escortCenter.x)) {
        goalX = escortCenter.x + Math.cos(m.orbitAngle + i * 2.1) * 11.5;
        goalZ = escortCenter.z + Math.sin(m.orbitAngle + i * 2.1) * 11.5;
      }
      const dx = goalX - m.pos.x, dz = goalZ - m.pos.z;
      const distGoal = Math.hypot(dx, dz);
      const walkSpd = distGoal > 2.2 ? Math.min(13.5, distGoal * 1.8) : 0;
      const wantVx = distGoal > 0.1 ? (dx / distGoal) * walkSpd : 0;
      const wantVz = distGoal > 0.1 ? (dz / distGoal) * walkSpd : 0;
      m.vel.x += (wantVx - m.vel.x) * Math.min(1, dt * 6);
      m.vel.z += (wantVz - m.vel.z) * Math.min(1, dt * 6);

      const floorY = groundSurfaceY(this.game, m.pos.x, m.pos.z, m.pos.y);
      m.vel.y = (floorY - m.pos.y) * 10;
      m.pos.x += m.vel.x * dt;
      m.pos.z += m.vel.z * dt;
      m.pos.y += clamp(m.vel.y, -24, 24) * dt;
      if (m.pos.y < floorY) m.pos.y = floorY;

      // 3) Face target (or walking direction) and fire plasma bolts!
      let wantYaw = m.yaw;
      if (targetPos) {
        wantYaw = Math.atan2(targetPos.x - m.pos.x, targetPos.z - m.pos.z);
      } else if (walkSpd > 0.8) {
        wantYaw = Math.atan2(m.vel.x, m.vel.z);
      }
      let diff = (wantYaw - m.yaw) % (Math.PI * 2);
      if (diff > Math.PI) diff -= Math.PI * 2;
      if (diff < -Math.PI) diff += Math.PI * 2;
      m.yaw += diff * Math.min(1, dt * 8);

      m.fireCd -= dt;
      if (targetPos && m.fireCd <= 0 && Math.abs(diff) < 0.65) {
        m.fireCd = 0.72;
        m.shotsFired++;
        const side = (m.shotsFired & 1) ? 1 : -1;
        const cs = Math.cos(m.yaw), sn = Math.sin(m.yaw);
        _v0.set(
          m.pos.x + cs * side * 1.9 + sn * 2.1,
          m.pos.y + 3.8,
          m.pos.z - sn * side * 1.9 + cs * 2.1
        );
        _v1.set(targetPos.x - _v0.x, (targetPos.y + 2.0) - _v0.y, targetPos.z - _v0.z).normalize();
        this._spawnMechBolt(_v0, _v1);
        this.studPool.emit(_v0.x, _v0.y, _v0.z, _v1.x * 10, 3, _v1.z * 10, 0x5fe9ff, 0.3, 4, 1.5);
      }

      // 4) Articulated LEGO walking animation
      const sp = Math.hypot(m.vel.x, m.vel.z);
      const sw = Math.sin(m.age * 8.5) * Math.min(1, sp / 6);
      m.parts.legL.rotation.x = sw * 0.55;
      m.parts.legR.rotation.x = -sw * 0.55;
      m.parts.armL.rotation.x = targetPos ? -0.18 : -sw * 0.35;
      m.parts.armR.rotation.x = targetPos ? -0.18 : sw * 0.35;
      m.group.position.copy(m.pos);
      m.group.rotation.set(0, m.yaw, 0);
    }

    // Step pooled friendly plasma bolts & apply direct damage + frozen shatter combos!
    let liveCount = 0;
    const matArr = this.boltMesh.instanceMatrix.array;
    for (let i = 0; i < this.bolts.length; i++) {
      const b = this.bolts[i];
      if (!b.active) continue;
      b.life -= dt;
      if (b.life <= 0) { b.active = false; continue; }
      b.pos.addScaledVector(b.vel, dt);

      let hit = false;
      for (let k = 0; k < monsters.length; k++) {
        const e = monsters[k];
        if (!e || e.hp <= 0 || e.dying > 0 || !e.pos) continue;
        const dx = b.pos.x - e.pos.x, dz = b.pos.z - e.pos.z;
        const dy = b.pos.y - (e.pos.y + (e.h || 3) * 0.5);
        const rad = (e.rad || 2.0) + 1.2;
        if (dx * dx + dz * dz <= rad * rad && Math.abs(dy) <= (e.h || 4) * 0.65 + 1.2) {
          _v2.copy(b.vel).normalize();
          if (e.frozenT > 0) this.onHitTarget(e, _v2);
          else this.game?.monsters?.damage?.(e, b.dmg, _v2);
          hit = true;
          break;
        }
      }
      if (!hit) {
        for (let k = 0; k < foes.length; k++) {
          const f = foes[k];
          if (!f || f.hp <= 0 || !f.pos) continue;
          if (b.pos.distanceToSquared(f.pos) < 5.0) {
            _v2.copy(b.vel).normalize();
            if (f.frozenT > 0) this.onHitTarget(f, _v2);
            else this.game?.knock?.(f, b.dmg, _v2, this.game?.player);
            hit = true;
            break;
          }
        }
      }
      if (hit) {
        b.active = false;
        this.studPool.emit(b.pos.x, b.pos.y, b.pos.z, 0, 5, 0, 0x5fe9ff, 0.35, 10, 1.0);
        continue;
      }

      _v2.copy(b.vel).normalize();
      _q0.setFromUnitVectors(_v3.set(0, 0, 1), _v2);
      _m0.compose(b.pos, _q0, _v4.set(1, 1, 1));
      matArr.set(_m0.elements, liveCount * 16);
      liveCount++;
    }
    this.boltMesh.count = liveCount;
    this.boltMesh.visible = liveCount > 0;
    if (liveCount > 0) this.boltMesh.instanceMatrix.needsUpdate = true;
  }

  // --------------------------------------------------------------------------
  // 10. LEGO Fireworks & Orbital Supply Drop
  // --------------------------------------------------------------------------
  _triggerOrbitalDrop(origin, aimDir) {
    // Part A: Launch 5 whistling 1x1 stud firework rockets!
    let launched = 0;
    for (let k = 0; k < 5; k++) {
      const fw = this.fireworks.find(f => !f.active);
      if (!fw) break;
      const a = (k / 5) * Math.PI * 2 + Math.random() * 0.4;
      fw.active = true;
      fw.pos.set(origin.x + Math.cos(a) * 4, origin.y + 1.5, origin.z + Math.sin(a) * 4);
      fw.vel.set(Math.cos(a) * (3 + Math.random() * 3), 30 + Math.random() * 11, Math.sin(a) * (3 + Math.random() * 3));
      fw.fuse = 0.85 + k * 0.12;
      fw.paletteIdx = (k + this.totalTriggers) % FIREWORK_PALETTES.length;
      fw.pattern = k % 3; // 0=sphere, 1=ring, 2=starburst
      fw.sparkTimer = 0;
      launched++;
    }

    // Part B: Drop a parachuting golden LEGO supply crate from orbit!
    let drop = this.supplyDrops.find(d => !d.active);
    if (!drop) drop = this.supplyDrops.reduce((a, b) => (a.age > b.age ? a : b));
    const dx = origin.x + aimDir.x * 14;
    const dz = origin.z + aimDir.z * 14;
    const floorY = groundSurfaceY(this.game, dx, dz, origin.y);
    drop.active = true;
    drop.age = 0;
    drop.swayPhase = Math.random() * Math.PI * 2;
    drop.kitIdx = (this.supplyStats.cratesOpened + this.totalTriggers) % SUPPLY_VEHICLE_KITS.length;
    drop.lastKit = null;
    drop.pos.set(dx, Math.max(origin.y + 42, floorY + 46), dz);
    drop.vel.set(0, -14, 0);
    drop.group.position.copy(drop.pos);
    drop.group.visible = true;
    drop.chute.visible = true;

    this._sfx('win', origin, 0.95);
    this._toast('🎆 Fireworks & Orbital Supply Drop!', `${launched} firework rockets launched · Golden crate parachuting in!`);
    return { ok: true, id: 'orbital_drop', active: true, fireworksLaunched: launched, dropPos: drop.pos.clone() };
  }

  _burstFirework(fw) {
    this.supplyStats.fireworksBurst++;
    const pal = FIREWORK_PALETTES[fw.paletteIdx % FIREWORK_PALETTES.length];
    const count = this.isMobile ? 20 : 30;
    for (let k = 0; k < count; k++) {
      let vx, vy, vz;
      if (fw.pattern === 1) {
        // Horizontal constellation ring!
        const ang = (k / count) * Math.PI * 2;
        const spd = 16 + (k & 1) * 4;
        vx = Math.cos(ang) * spd;
        vy = 2.5 + Math.sin(ang * 3) * 3;
        vz = Math.sin(ang) * spd;
      } else if (fw.pattern === 2) {
        // 5-pointed LEGO star burst!
        const arm = k % 5;
        const layer = Math.floor(k / 5) + 1;
        const ang = (arm / 5) * Math.PI * 2;
        const spd = 6 + layer * 3.8;
        vx = Math.cos(ang) * spd;
        vy = Math.sin(ang) * spd * 0.75 + 4;
        vz = ((k & 1) ? 1 : -1) * layer * 1.4;
      } else {
        // Full 3D Fibonacci grid sphere!
        const phi = Math.acos(1 - 2 * ((k + 0.5) / count));
        const theta = k * 2.399963;
        const spd = 15 + (k % 3) * 2.8;
        vx = Math.sin(phi) * Math.cos(theta) * spd;
        vy = Math.cos(phi) * spd + 3;
        vz = Math.sin(phi) * Math.sin(theta) * spd;
      }
      this.studPool.emit(
        fw.pos.x, fw.pos.y, fw.pos.z,
        vx, vy, vz,
        pal[k % pal.length],
        1.25 + (k % 3) * 0.25, 9.5, 0.85
      );
    }
    this._sfx('boom', fw.pos, 0.75);
  }

  _openSupplyDrop(drop) {
    drop.active = false;
    drop.group.visible = false;
    this.supplyStats.cratesOpened++;

    // Award bonus LEGO resources directly to game.inv!
    if (this.game?.inv) {
      this.game.inv.bricks = (this.game.inv.bricks || 0) + 120;
      this.game.inv.metal = (this.game.inv.metal || 0) + 25;
      this.game.inv.pellets = (this.game.inv.pellets || 0) + 15;
      this.game.inv.crystal = (this.game.inv.crystal || 0) + 5;
    }

    // Spawn a random bonus vehicle kit right at the crate landing site!
    const tpl = SUPPLY_VEHICLE_KITS[drop.kitIdx % SUPPLY_VEHICLE_KITS.length];
    const kit = {
      id: tpl.id,
      name: tpl.name,
      kind: tpl.kind,
      no: 9000 + this.supplyStats.cratesOpened,
      parts: tpl.parts.map(p => ({ ...p })),
    };
    drop.lastKit = kit;
    this.supplyStats.kitsDropped++;

    const spawnPos = drop.pos.clone();
    spawnPos.y += 1.6;
    if (typeof this.game?.assemble === 'function') {
      this.game.assemble(kit, spawnPos, 0);
    } else if (typeof this.game?.addRig === 'function') {
      const rig = this.game.addRig(kit, spawnPos, 0, 'folk');
      if (rig) rig.mine = true;
    }

    // Golden 1x1 stud celebration fountain!
    for (let k = 0; k < 28; k++) {
      const a = k * 2.399963;
      const spd = 6 + (k % 5) * 3.0;
      this.studPool.emit(
        drop.pos.x, drop.pos.y + 1.2, drop.pos.z,
        Math.cos(a) * spd, 10 + (k % 4) * 3.5, Math.sin(a) * spd,
        k % 3 === 0 ? 0xffd23f : (k % 3 === 1 ? 0x5fe9ff : 0xffffff),
        1.3, 18, 0.5
      );
    }
    this._sfx('win', drop.pos, 1.0);
    this._toast(`📦 Orbital Crate Opened!`, `+120 Bricks · +25 Metal · Bonus ${kit.name} deployed!`);
  }

  _stepOrbitalDrops(dt) {
    // Step firework rockets
    for (let i = 0; i < this.fireworks.length; i++) {
      const fw = this.fireworks[i];
      if (!fw.active) continue;
      fw.fuse -= dt;
      fw.vel.y -= 14 * dt;
      fw.pos.addScaledVector(fw.vel, dt);
      fw.sparkTimer += dt;
      if (fw.sparkTimer >= STEP_DT) {
        fw.sparkTimer = 0;
        this.studPool.emit(fw.pos.x, fw.pos.y, fw.pos.z, (Math.random() - 0.5) * 2, -3, (Math.random() - 0.5) * 2, 0xffd84d, 0.35, 6, 1.0);
      }
      if (fw.fuse <= 0 || fw.vel.y <= 0) {
        fw.active = false;
        this._burstFirework(fw);
      }
    }

    // Step parachuting golden orbital supply crates (quadratic parachute drag!)
    for (let i = 0; i < this.supplyDrops.length; i++) {
      const d = this.supplyDrops[i];
      if (!d.active) continue;
      d.age += dt;
      d.swayPhase += dt * 2.2;

      const floorY = groundSurfaceY(this.game, d.pos.x, d.pos.z, 0);
      // Quadratic parachute drag -> terminal speed ~ 9.5 studs/s
      const kDrag = 0.24;
      d.vel.y -= BASE_GRAVITY * dt;
      if (d.vel.y < 0) {
        const vyAbs = -d.vel.y;
        d.vel.y = -Math.min(vyAbs / (1 + kDrag * vyAbs * dt), 10.5);
      }
      d.vel.x = Math.sin(d.swayPhase) * 1.8;
      d.vel.z = Math.cos(d.swayPhase * 0.8) * 1.8;
      d.pos.addScaledVector(d.vel, dt);

      d.group.position.copy(d.pos);
      d.group.rotation.set(Math.cos(d.swayPhase) * 0.1, d.age * 0.7, Math.sin(d.swayPhase) * 0.12);

      if (d.pos.y <= floorY + 0.6 || d.age > 24) {
        d.pos.y = floorY + 0.4;
        this._openSupplyDrop(d);
      }
    }
  }

  // --------------------------------------------------------------------------
  // Master Per-Frame Step (Zero-GC, Zero-NaN, < 0.5 ms/step!)
  // --------------------------------------------------------------------------
  step(rawDt) {
    const t0 = performance.now();
    const dt = isFiniteNum(rawDt) ? clamp(rawDt, 0, 0.1) : 0;
    if (dt <= 0) return this.getHudStatus();

    this.time += dt;

    // Decrement feature cooldowns
    for (let i = 0; i < CRAZY_FEATURES.length; i++) {
      const id = CRAZY_FEATURES[i].id;
      if (this.cooldowns[id] > 0) {
        this.cooldowns[id] = Math.max(0, this.cooldowns[id] - dt);
      }
    }

    // Slow-Mo always eases on unscaled real dt
    this._stepSlowMo(dt);
    const simDt = dt * this.timeScale;

    this._stepMagnet(simDt);
    this._stepJetpack(simDt);
    this._stepUfos(simDt);
    this._stepBlackHoles(simDt);
    this._stepStuntTracks(simDt);
    this._stepFreeze(simDt);
    this._stepParachute(simDt);
    this._stepMechs(simDt);
    this._stepOrbitalDrops(simDt);
    this.studPool.step(simDt, this.game);

    this.lastStepMs = performance.now() - t0;
    return this.getHudStatus();
  }

  getHudStatus() {
    const s = this._hudStatus;
    let ufoCount = 0, bhCount = 0, rampCount = 0, frozenCount = 0, mechCount = 0, dropCount = 0, fwCount = 0;
    for (let i = 0; i < this.ufos.length; i++) if (this.ufos[i].active) ufoCount++;
    for (let i = 0; i < this.blackHoles.length; i++) if (this.blackHoles[i].active) bhCount++;
    for (let i = 0; i < this.stuntTracks.length; i++) if (this.stuntTracks[i].active) rampCount++;
    for (let i = 0; i < this.frozenSlots.length; i++) if (this.frozenSlots[i].active) frozenCount++;
    for (let i = 0; i < this.mechs.length; i++) if (this.mechs[i].active) mechCount++;
    for (let i = 0; i < this.supplyDrops.length; i++) if (this.supplyDrops[i].active) dropCount++;
    for (let i = 0; i < this.fireworks.length; i++) if (this.fireworks[i].active) fwCount++;

    s.timeScale = +this.timeScale.toFixed(3);
    s.slowMo = this.slowMo.active;
    s.slowMoEnergy = Math.round(this.slowMo.energy);
    s.jetpack = this.jetpack.active;
    s.jetpackFuel = Math.round(this.jetpack.fuel);
    s.jetpackMode = this.jetpack.mode;
    s.parachute = this.parachute.active;
    s.magnet = this.magnet.active;
    s.magnetTarget = this.magnet.active ? (this.magnet.kind || 'locked') : '';
    s.ufoCount = ufoCount;
    s.blackHoleCount = bhCount;
    s.rampCount = rampCount;
    s.frozenCount = frozenCount;
    s.mechCount = mechCount;
    s.dropCount = dropCount;
    s.fireworkCount = fwCount;
    s.studParticles = this.studPool.activeCount;
    s.loopsCleared = this.stuntStats.loopsCleared;
    s.shatterCount = this.shatterCount;
    s.cratesOpened = this.supplyStats.cratesOpened;
    s.lastStepMs = +this.lastStepMs.toFixed(4);
    s.totalTriggers = this.totalTriggers;

    const badges = s.activeBadges;
    badges.length = 0;
    if (s.slowMo) badges.push(`⏱️ ${Math.round(this.timeScale * 100)}% SLOW-MO`);
    if (s.jetpack) badges.push(`🚀 ${s.jetpackMode} ${s.jetpackFuel}%`);
    if (s.parachute) badges.push('🪂 PARACHUTE');
    if (s.magnet) badges.push('🧲 MAGNET LOCK');
    if (ufoCount) badges.push(`🛸 UFO ×${ufoCount}`);
    if (bhCount) badges.push(`🕳️ BLACK HOLE ×${bhCount}`);
    if (frozenCount) badges.push(`❄️ FROZEN ×${frozenCount}`);
    if (mechCount) badges.push(`🤖 MECH ×${mechCount}`);
    if (dropCount) badges.push(`📦 DROP ×${dropCount}`);
    return s;
  }

  reset() {
    this.magnet.active = false;
    this.magnet.target = null;
    this.magnet.looseList.length = 0;
    this.magnet.group.visible = false;

    this.jetpack.active = false;
    this.jetpack.fuel = 100;
    this.jetpack.group.visible = false;

    for (const u of this.ufos) { u.active = false; u.group.visible = false; }
    for (const b of this.blackHoles) { b.active = false; b.group.visible = false; }
    for (const t of this.stuntTracks) { t.active = false; t.loopingBodies.clear(); t.group.visible = false; }

    this.slowMo.active = false;
    this.slowMo.energy = 100;
    this.slowMo.intensity = 0;
    this.timeScale = 1.0;
    this.targetTimeScale = 1.0;

    this.freezeBeam.timer = 0;
    this.freezeBeam.mesh.visible = false;
    for (const f of this.frozenSlots) {
      if (f.target) { f.target.frozenT = 0; f.target.brittle = false; }
      f.active = false; f.target = null; f.mesh.visible = false;
    }

    this.parachute.active = false;
    this.parachute.group.visible = false;

    for (const m of this.mechs) { m.active = false; m.group.visible = false; }
    for (const b of this.bolts) b.active = false;
    this.boltMesh.count = 0;
    this.boltMesh.visible = false;

    for (const fw of this.fireworks) fw.active = false;
    for (const d of this.supplyDrops) { d.active = false; d.group.visible = false; }

    this.studPool.clear();
    for (const k of Object.keys(this.cooldowns)) this.cooldowns[k] = 0;
  }

  dispose() {
    this.reset();
    this.studPool.dispose();
    this.boltMesh.dispose?.();
    this.assets.boxGeo.dispose?.();
    this.assets.cylGeo.dispose?.();
    this.assets.coneGeo.dispose?.();
    this.assets.studGeo.dispose?.();
    this.assets.ringGeo.dispose?.();
    this.assets.boltGeo.dispose?.();
    for (const m of Object.values(this.assets.mats)) m.dispose?.();
    this.root.parent?.remove?.(this.root);
  }
}
