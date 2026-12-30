// A Rig is any build that lives in the world. It can only do what its remaining parts can do.
// Powered by Blood WASM Imagination Engine + True Multi-Mode Vehicle & Fixed-Wing Flight Physics + 16 Real Materials.
import * as THREE from 'three';
import { H, PL, clamp, angDiff } from './util.js';
import { PARTS, COLORS, dims, volume, centre, buildGeometry } from './parts.js';
import { stats, connected, judge } from './rules.js';
import { imagineBuild, weaponProjectileSpec, CTX_GROUND, CTX_CREATIVE } from './imagination.js';
import {
  classifyVehicleModeDetailed,
  createVehicleState,
  stepVehiclePhysics,
  computeAllPartCapabilities,
  analyzeEmergentVehicle,
  flightAnglesFromQuat,
  DEFAULT_G,
  DEFAULT_SEA_Y,
} from './flight_physics.js';
import { Body } from './physics.js';
import { partMat } from './render.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const a = V(), b = V(), c = V(), UP = V(0, 1, 0);
const q1 = new THREE.Quaternion();

// ============================================================================
// 16 Real Engineering & Experimental Materials (Exact Density & Compressive Yield)
// ============================================================================
export const MATERIALS = Object.freeze([
  { id: 'abs',      name: 'LEGO ABS',           icon: '🧱', density: 1050,  compPa: 4.5e7,  tensPa: 4.0e7,  hpMult: 1.0,  mu: 0.45, colorHex: 0xd8402b, desc: 'Classic glossy injection-molded LEGO ABS plastic' },
  { id: 'steel',    name: 'Structural Steel',   icon: '🔩', density: 7850,  compPa: 2.5e8,  tensPa: 4.0e8,  hpMult: 3.2,  mu: 0.55, colorHex: 0x6f7b85, desc: 'High-strength skyscraper & bridge steel' },
  { id: 'glass',    name: 'Tempered Glass',     icon: '🪟', density: 2500,  compPa: 1.2e8,  tensPa: 5.0e7,  hpMult: 0.75, mu: 0.32, colorHex: 0x7fd4e6, desc: 'Architectural curtain-wall tempered glass' },
  { id: 'wood',     name: 'Pine Wood',          icon: '🪵', density: 520,   compPa: 3.5e7,  tensPa: 4.0e7,  hpMult: 0.85, mu: 0.50, colorHex: 0x8a5631, desc: 'Lightweight timber framing & ship planking' },
  { id: 'concrete', name: 'Concrete',           icon: '🏗️', density: 2400,  compPa: 4.0e7,  tensPa: 4.0e6,  hpMult: 2.1,  mu: 0.65, colorHex: 0x9aa3a9, desc: 'Reinforced civil foundation & bunker masonry' },
  { id: 'tomato',   name: 'Tomato',             icon: '🍅', density: 950,   compPa: 1.5e4,  tensPa: 8.0e3,  hpMult: 0.12, mu: 0.28, colorHex: 0xe63422, desc: 'Juicy ripe tomato (~15 kPa crush limit — bursts under tall stacks!)' },
  { id: 'rubber',   name: 'Rubber',             icon: '🛞', density: 1150,  compPa: 1.2e7,  tensPa: 1.5e7,  hpMult: 1.1,  mu: 0.92, colorHex: 0x22262b, desc: 'High-grip vulcanized tire & bumper elastomer' },
  { id: 'aluminum', name: 'Aerospace Aluminum', icon: '✈️', density: 2700,  compPa: 2.75e8, tensPa: 3.1e8,  hpMult: 2.2,  mu: 0.42, colorHex: 0xbcc5cc, desc: 'Lightweight 7075 aircraft skin & airframe alloy' },
  { id: 'titanium', name: 'Titanium Ti-6Al-4V', icon: '🛡️', density: 4430,  compPa: 9.7e8,  tensPa: 9.5e8,  hpMult: 4.5,  mu: 0.48, colorHex: 0x8e99a4, desc: 'Aerospace-grade titanium hull & armor plating' },
  { id: 'carbon',   name: 'Carbon Fiber',       icon: '🏎️', density: 1600,  compPa: 1.2e9,  tensPa: 3.5e9,  hpMult: 3.6,  mu: 0.40, colorHex: 0x2c3238, desc: 'Ultra-light monocoque racing & wing composite' },
  { id: 'granite',  name: 'Granite Stone',      icon: '🪨', density: 2650,  compPa: 1.3e8,  tensPa: 7.0e6,  hpMult: 2.4,  mu: 0.68, colorHex: 0x7c8287, desc: 'Vitruvian monumental stone blocks & columns' },
  { id: 'ice',      name: 'Glacial Ice',        icon: '🧊', density: 917,   compPa: 3.5e6,  tensPa: 1.0e6,  hpMult: 0.45, mu: 0.08, colorHex: 0xa9dcf0, desc: 'Slick low-friction cryogenic ice blocks' },
  { id: 'foam',     name: 'EVA Foam',           icon: '🧽', density: 95,    compPa: 1.2e5,  tensPa: 9.0e4,  hpMult: 0.25, mu: 0.60, colorHex: 0xf6b91c, desc: 'Featherweight buoyant foam (crushes under heavy towers)' },
  { id: 'clay',     name: 'Wet Clay',           icon: '🏺', density: 1750,  compPa: 6.5e4,  tensPa: 2.0e4,  hpMult: 0.22, mu: 0.72, colorHex: 0xb56542, desc: 'Soft sculpting clay (~65 kPa — yields around 13 bricks high!)' },
  { id: 'gold',     name: 'Solid Gold',         icon: '🪙', density: 19300, compPa: 1.8e8,  tensPa: 1.2e8,  hpMult: 1.8,  mu: 0.52, colorHex: 0xf6c431, desc: 'Ultra-dense 19.3 g/cm³ bullion ballast bricks' },
  { id: 'cnt',      name: 'CNT Orbital',        icon: '🌌', density: 1400,  compPa: 6.3e10, tensPa: 6.3e10, hpMult: 12.0, mu: 0.35, colorHex: 0x3ee6ff, desc: 'Carbon Nanotube space-elevator tether grade (63 GPa!)' },
]);

export const MATERIAL_MAP = Object.freeze(Object.fromEntries(MATERIALS.map(m => [m.id, m])));

export const VEHICLE_MODE_META = Object.freeze({
  plane:      { icon: '✈️', label: 'PLANE',        color: '#2f6fd8', controls: 'W/S Throttle · A/D Bank Turn · Space Takeoff/Climb · C Dive · Shift Boost' },
  helicopter: { icon: '🚁', label: 'HELICOPTER',   color: '#14b4b6', controls: 'Space/C Hover Up/Down · W/S Cyclic Pitch · A/D Yaw · Shift Boost' },
  starship:   { icon: '🚀', label: 'STARSHIP',     color: '#7a3f98', controls: 'W/S Ion Thrust · A/D Steer · Space/C 6-DOF Lift · Shift Hyperdrive Warp' },
  submarine:  { icon: '🤿', label: 'SUBMARINE',    color: '#0f7f84', controls: 'W/S Hydro-Jet · A/D Rudder · C Dive Ballast · Space Blow Ballast' },
  boat:       { icon: '⛵', label: 'BOAT',         color: '#8a5631', controls: 'W/S Sail & Throttle · A/D Rudder · Shift Boost' },
  ground:     { icon: '🏎️', label: 'CAR',          color: '#ef5a2f', controls: 'W/S Drive · A/D Steer · Shift Boost · E Exit' },
  structure:  { icon: '🏰', label: 'FORTRESS',     color: '#3f9d46', controls: 'Anchored Foundation · Shields, Turrets & Foundry Active' },
  micro_gear: { icon: '⚡', label: 'MICRO WONDER', color: '#f0801f', controls: 'Wear on Back in Workbench · 3 selects Pocket Blaster' },
});

const STUD_M = 0.25;
const PLATE_M = 0.10;
const REAL_G = 9.81;

/**
 * Pure continuum-mechanics structural stress & compressive crush analyzer.
 * Works at ANY build height (zero height ceiling!) across all 16 real materials.
 * Computes exact downward column load `sigma = F_above / A_footprint` per brick.
 */
export function analyzeStructuralStress(parts, defaultMatId = 'abs') {
  const list = Array.isArray(parts) ? parts : [];
  if (!list.length) {
    const mat = MATERIAL_MAP[defaultMatId] || MATERIAL_MAP.abs;
    return {
      heightPlates: 0,
      heightMeters: 0,
      maxHeightStuds: 0,
      totalMassKg: 0,
      maxStressPa: 0,
      maxCrushRatio: 0,
      crushPct: 0,
      crushedIndices: [],
      crushedCount: 0,
      weakestIdx: -1,
      weakestMat: mat,
      status: 'safe',
      label: `${mat.icon} ${mat.name} · 0% stress`,
    };
  }

  let minY = Infinity, maxY = -Infinity;
  const boxes = new Array(list.length);
  let totalMassKg = 0;

  for (let i = 0; i < list.length; i++) {
    const p = list[i];
    const d = dims(p);
    const mat = MATERIAL_MAP[p.mat || defaultMatId] || MATERIAL_MAP.abs;
    const x0 = p.x, x1 = p.x + d[0];
    const y0 = p.y, y1 = p.y + d[1];
    const z0 = p.z, z1 = p.z + d[2];
    if (y0 < minY) minY = y0;
    if (y1 > maxY) maxY = y1;
    const areaM2 = Math.max(0.01, d[0] * STUD_M * d[2] * STUD_M);
    const heightM = Math.max(0.05, d[1] * PLATE_M);
    const massKg = areaM2 * heightM * mat.density;
    totalMassKg += massKg;
    boxes[i] = { x0, x1, y0, y1, z0, z1, areaStuds: Math.max(1, d[0] * d[2]), areaM2, massKg, mat };
  }

  // Sort indices from top (highest y0) down so cumulative column weight propagates cleanly
  const order = Array.from({ length: list.length }, (_, i) => i).sort((ia, ib) => boxes[ib].y0 - boxes[ia].y0);
  const weightAboveN = new Float64Array(list.length);

  // Fast O(N * k) load transfer: for large builds > 600 bricks, bucket by elevation layer
  if (list.length <= 450) {
    for (let oi = 0; oi < order.length; oi++) {
      const idx = order[oi];
      const bi = boxes[idx];
      let loadN = 0;
      for (let oj = 0; oj < oi; oj++) {
        const j = order[oj];
        const bj = boxes[j];
        if (bj.y0 < bi.y1) continue;
        const ox = Math.min(bi.x1, bj.x1) - Math.max(bi.x0, bj.x0);
        if (ox <= 0) continue;
        const oz = Math.min(bi.z1, bj.z1) - Math.max(bi.z0, bj.z0);
        if (oz <= 0) continue;
        const frac = (ox * oz) / bj.areaStuds;
        loadN += bj.massKg * REAL_G * frac;
      }
      // Include half self-weight at brick midpoint
      weightAboveN[idx] = loadN + bi.massKg * REAL_G * 0.5;
    }
  } else {
    // O(N) column-height approximation for colossal > 450 brick builds (zero frame stall!)
    const colMass = new Map();
    for (let oi = 0; oi < order.length; oi++) {
      const idx = order[oi];
      const bi = boxes[idx];
      const cx = Math.floor((bi.x0 + bi.x1) * 0.5);
      const cz = Math.floor((bi.z0 + bi.z1) * 0.5);
      const key = `${cx},${cz}`;
      const aboveKg = colMass.get(key) || 0;
      weightAboveN[idx] = (aboveKg + bi.massKg * 0.5) * REAL_G;
      colMass.set(key, aboveKg + bi.massKg);
    }
  }

  let maxStressPa = 0;
  let maxCrushRatio = 0;
  let weakestIdx = 0;
  const crushedIndices = [];

  for (let i = 0; i < list.length; i++) {
    const bi = boxes[i];
    const stressPa = weightAboveN[i] / bi.areaM2;
    const ratio = stressPa / Math.max(1, bi.mat.compPa);
    if (stressPa > maxStressPa) maxStressPa = stressPa;
    if (ratio > maxCrushRatio) {
      maxCrushRatio = ratio;
      weakestIdx = i;
    }
    if (ratio >= 1.0) crushedIndices.push(i);
  }

  const heightPlates = Math.max(0, maxY - minY);
  const heightMeters = heightPlates * PLATE_M;
  const crushPct = maxCrushRatio * 100;
  const weakestMat = boxes[weakestIdx]?.mat || MATERIAL_MAP[defaultMatId] || MATERIAL_MAP.abs;
  const status = maxCrushRatio >= 1.0 ? 'crush' : maxCrushRatio >= 0.6 ? 'warn' : 'safe';
  const pctStr = crushPct >= 10 ? `${Math.round(crushPct)}%` : crushPct >= 0.1 ? `${crushPct.toFixed(1)}%` : `${crushPct.toFixed(3)}%`;
  const label = status === 'crush'
    ? `⚠️ CRUSH ${pctStr} · ${crushedIndices.length} ${weakestMat.name} bricks burst!`
    : status === 'warn'
      ? `⚡ STRAINED ${pctStr} (${weakestMat.name})`
      : `✅ SAFE ${pctStr} (${weakestMat.name})`;

  return {
    heightPlates,
    heightMeters,
    maxHeightStuds: +(heightPlates / 3).toFixed(1),
    totalMassKg,
    maxStressPa,
    maxCrushRatio,
    crushPct,
    crushedIndices,
    crushedCount: crushedIndices.length,
    weakestIdx,
    weakestMat,
    status,
    label,
  };
}

/**
 * Pure physics-based vehicle mode resolver wrapping `classifyVehicleModeDetailed` from
 * `js/flight_physics.js`. Strictly inspects ONLY physical brick metrics (zero name/category
 * peeking!) so giant UCS fixed-wing planes (e.g. Sopwith Camel), propeller biplanes, swept-wing
 * jets, X-Wing spacefighters, and sealed O2 submarines always execute their true physics mode!
 */
export function resolveRigVehicleMode(parts, s, imagination = null, emergent = null) {
  const base = classifyVehicleModeDetailed(s || {}, imagination || null);
  const m = base.metrics || {};
  const list = Array.isArray(parts) ? parts : [];

  let hasHoverDishOrRotor = false;
  let actualWingBricks = 0, plateCount = 0, orbCnt = 0, dishCnt = 0, glassCnt = 0;
  let minX = 1e9, maxX = -1e9, minZ = 1e9, maxZ = -1e9;
  for (const p of list) {
    if (p.id === 'rotor' || (p.id === 'dish' && (p.f | 0) === 5) || (p.id === 'nozzle' && (p.f | 0) === 5)) {
      hasHoverDishOrRotor = true;
    }
    if (p.id === 'wing') actualWingBricks++;
    else if (p.id === 'plate') plateCount++;
    else if (p.id === 'orb') orbCnt++;
    else if (p.id === 'dish') dishCnt++;
    else if (p.id === 'glass') glassCnt++;
    const d = dims(p);
    if (p.x < minX) minX = p.x;
    if (p.x + d[0] > maxX) maxX = p.x + d[0];
    if (p.z < minZ) minZ = p.z;
    if (p.z + d[2] > maxZ) maxZ = p.z + d[2];
  }
  const spanX = Math.max(1, maxX - minX);
  const spanZ = Math.max(1, maxZ - minZ);

  // 0. Armored Wheeled Mechs / Tanks without actual wing bricks stay grounded (never falsely classified as planes!)
  if (base.mode === 'plane' && actualWingBricks === 0 && m.wheelCount >= 4 && m.armorCount >= 2) {
    return { ...base, mode: 'ground', subMode: 'tank_or_mech', reason: 'Armored wheeled mech/tank with zero wing bricks stays grounded' };
  }

  // 1. Large High-Detail UCS Fixed-Wing Aircraft & Swept-Wing Starfighters whose brick count triggered scaleTier >= 4
  if (
    base.mode === 'structure' &&
    m.liftR < 0.85 &&
    ((m.wingCount >= 4 && m.wingR >= 1.0 && m.thrustR >= 0.5) || (m.wingCount >= 8 && m.wingR >= 0.35))
  ) {
    if (
      m.rotorCount === 0 && m.wheelCount === 0 &&
      (m.shield > 0 || m.warpRating > 0 || m.isSpace || (orbCnt >= 2 && dishCnt >= 2) || (m.wingCount >= 4 && dishCnt >= 1 && glassCnt >= 1 && m.thrustR < 0.3))
    ) {
      return { ...base, mode: 'starship', subMode: 'ucs_starfighter', reason: 'Swept-wing spacecraft with wings, canopies & space sensors' };
    }
    return { ...base, mode: 'plane', subMode: 'ucs_plane', reason: 'Large fixed-wing aircraft with dominant wings' };
  }

  // 1b. Large High-Detail UCS Wheeled Trucks/Cars whose 400+ brick count triggered scaleTier >= 4
  if (base.mode === 'structure' && m.wheelCount >= 4 && m.wingCount === 0 && m.sail === 0) {
    return { ...base, mode: 'ground', subMode: 'heavy_truck', reason: 'Large wheeled vehicle with >=4 wheels rolls on ground' };
  }

  // 2. Fixed-Wing Propeller Airplanes & Swept-Wing Jets (including classic 2-wheel wide-span plate biplanes!)
  if (
    (base.mode === 'helicopter' || base.mode === 'ground' || (base.mode === 'starship' && m.warpRating === 0 && m.o2 === 0 && m.shield === 0 && !m.isSpace)) &&
    (
      (base.mode !== 'ground' && m.wingCount >= 4 && m.wingR >= 1.5 && m.wingR > m.liftR * 1.4 && m.thrustR >= 0.5) ||
      ((m.rotorCount >= 2 || m.engineCount >= 2) && m.wheelCount === 2 && plateCount >= 4 && spanX >= spanZ * 1.25)
    )
  ) {
    return {
      ...base,
      mode: 'plane',
      subMode: (m.rotorCount > 0 || m.wheelCount === 2) ? 'propeller_plane' : 'swept_wing_jet',
      reason: 'Fixed wings dominate aerodynamic lift over propeller/trim thrust',
    };
  }

  // 3. Pressurized O2 Submarines without rotors, antigrav dishes, wings, wheels, shields, or warp
  if (
    base.mode === 'helicopter' &&
    m.rotorCount === 0 &&
    !hasHoverDishOrRotor &&
    m.wingCount === 0 &&
    m.wheelCount < 2 &&
    m.sail === 0 &&
    m.shield === 0 &&
    m.warpRating === 0 &&
    m.o2 >= 100 &&
    m.canopyCount > 0
  ) {
    return {
      ...base,
      mode: 'submarine',
      subMode: 'submersible',
      reason: 'Pressurized O2 submersible hull without rotors or antigrav dishes',
    };
  }

  // 4. Seatless, zero-thrust, zero-lift, zero-wheel monuments/buildings cannot fly as starships
  if (
    base.mode === 'starship' &&
    m.seatCount === 0 &&
    m.engineCount === 0 &&
    m.thrust === 0 &&
    m.lift === 0 &&
    m.wheelCount === 0
  ) {
    return {
      ...base,
      mode: 'structure',
      subMode: 'monument_structure',
      reason: 'Seatless unpropelled monument/building anchors to ground',
    };
  }

  // 5. First-principles emergent refinements when emergent analysis is provided
  if (emergent) {
    if (emergent.diagnostics?.isStaticBuilding && base.mode !== 'structure') {
      return {
        ...base,
        mode: 'structure',
        subMode: 'static_structure',
        reason: 'Anchored static architecture with no grounded rolling wheels or lift surfaces',
      };
    }
    if (emergent.canFloat && emergent.diagnostics?.hasBoatKeel && !emergent.canRoll && !emergent.canFly && !emergent.canHover && base.mode !== 'boat' && base.mode !== 'submarine') {
      return {
        ...base,
        mode: emergent.diagnostics?.isSubmarine ? 'submarine' : 'boat',
        subMode: emergent.diagnostics?.isSubmarine ? 'submersible' : 'floating_hull',
        reason: 'Buoyant hull displaces water via Archimedes principle',
      };
    }
  }

  return base;
}

export class Rig {
  constructor(game, kit, pos, yaw = 0, team = 'folk') {
    this.game = game;
    this.name = kit.name || 'Custom Build';
    this.kind = kit.kind || 'land';
    this.team = team;
    this.imagineIntent = kit.imagineIntent || 0;
    this.materialId = kit.materialId || 'abs';
    this.allowSeatless = !!kit.allowSeatless;
    this.isOpenSet = !!kit.isOpenSet;
    this._looseOnLaunch = (!this.isOpenSet && Array.isArray(kit.looseOnLaunchIndices) && kit.looseOnLaunchIndices.length)
      ? new Set(kit.looseOnLaunchIndices)
      : null;
    this.parts = (Array.isArray(kit.parts) ? kit.parts : [])
      .filter(p => p && typeof p === 'object')
      .map((p, idx) => {
        const pid = PARTS[p.id] ? p.id : 'brick';
        const defS = PARTS[pid].sizes[0];
        const rawS = Array.isArray(p.s) && p.s.length === 3 ? p.s : defS;
        return {
          ...p,
          id: pid,
          x: Number.isFinite(p.x) ? Math.round(p.x) : 0,
          y: Number.isFinite(p.y) ? Math.max(0, Math.round(p.y)) : 0,
          z: Number.isFinite(p.z) ? Math.round(p.z) : 0,
          s: [
            Math.max(1, Math.round(Number(rawS[0]) || defS[0])),
            Math.max(1, Math.round(Number(rawS[1]) || defS[1])),
            Math.max(1, Math.round(Number(rawS[2]) || defS[2])),
          ],
          c: Math.max(0, Math.min(COLORS.length - 1, Number.isFinite(p.c) ? (p.c | 0) : 0)),
          f: Math.max(0, Math.min(5, Number.isFinite(p.f) ? (p.f | 0) : 0)),
          _origIdx: idx,
        };
      });
    if (this.parts.length && !this.parts[0].g) judge(this.parts);
    this._syncImagination(kit.imagination || null);

    const baseMat = MATERIAL_MAP[this.materialId] || MATERIAL_MAP.abs;
    for (const p of this.parts) {
      const pm = MATERIAL_MAP[p.mat || this.materialId] || baseMat;
      p.max = p.hp = (PARTS[p.id]?.hp || 9) * pm.hpMult * Math.pow(volume(p), .6) * (team === 'raider' ? .8 : team === 'boss' ? 2.6 : 1.4);
    }
    this._hadSeat = this.parts.some(p => p.fn === 'seat' || p.id === 'seat');
    this.cost = Math.round(this.parts.reduce((sum, p) => sum + volume(p), 0));
    this.ctl = { thr: 0, steer: 0, lift: 0, pitch: 0, yaw, fire: false, boost: false };
    this.driver = null;
    this.shield = 0;
    this.alive = true;
    this.dead = 0;
    this.kin = null;
    this.flying = false;
    this.sub = 0;
    this.grounded = 0;
    this.boosting = false;
    this._foundryAcc = 0;
    this._crushTimer = 0;

    this.mesh = new THREE.Mesh(new THREE.BufferGeometry(), partMat);
    this.mesh.castShadow = this.mesh.receiveShadow = true;
    game.view.scene.add(this.mesh);

    this.body = new Body(pos, 10, [1, 1, 1], []);
    this.body.q.setFromAxisAngle(UP, yaw);
    this.body.e = 0.12; // Low-restitution realistic bumper bounce (prevents curb launch/explosions!)
    this.body.mu = baseMat.mu ?? .45;
    this.com = this.parts.length ? stats(this.parts).com : [0, 0, 0];
    this.flightState = createVehicleState({ p: pos, yaw });

    this.refresh();
    this.shield = this.s?.shield || 0;
    this.fuel = 100;
    this.flightState.shield = this.shield;
    this.flightState.fuel = this.fuel;
  }

  _syncImagination(existingSummary = null) {
    if (!this.parts.length) return;
    if (existingSummary && this.parts.every(p => p.imagine)) {
      this.imagination = existingSummary;
      return;
    }
    const prevFn = this.parts.map(p => p.fn);
    const wCtx = CTX_GROUND | (this.game?.creative ? CTX_CREATIVE : 0);
    this.imagination = imagineBuild(this.parts, this.imagineIntent || 0, wCtx);
    // Preserve legacy vehicle hover/seat/wheel roles so classic NPC & kit rigs keep 100% compatibility
    for (let i = 0; i < this.parts.length; i++) {
      const p = this.parts[i], pf = prevFn[i];
      if ((pf === 'hover' || pf === 'seat' || pf === 'wheel') && p.fn !== pf && !p.imagine?.isOverridden) {
        p.fn = pf;
      }
    }
  }

  refresh() {
    if (!this.parts.length) { this.alive = false; return; }
    // Ensure `this.com` is ALWAYS initialized before any `shed()` call (fixes P0 null-deref crash!)
    if (!this.com) {
      this.com = stats(this.parts).com;
    }
    this._inRefresh = true;
    const keep = connected(this.parts), off = this.parts.filter(p => !keep.has(p));
    if (off.length) {
      const kept = this.parts.filter(p => keep.has(p));
      if (kept.length) {
        this.parts = kept;
        for (const p of off) this.shed(p, 2);
      }
    }
    this._inRefresh = false;
    if (!this.parts.length) { this.alive = false; return; }
    if (off.length || !this.parts.some(p => p.imagine)) this._syncImagination();

    const s = this.s = stats(this.parts);
    if (this.com) {
      a.set(s.com[0] - this.com[0], s.com[1] - this.com[1], s.com[2] - this.com[2]).applyQuaternion(this.body.q);
      this.body.p.add(a);
    }
    this.com = s.com;

    this.mesh.geometry.dispose();
    this.mesh.geometry = buildGeometry(this.parts, s.com);
    const B = this.body, seen = new Set(), pts = [];
    let lo = V(1e9, 1e9, 1e9), hi = V(-1e9, -1e9, -1e9);
    for (const p of this.parts) {
      const d = dims(p), wh = p.fn === 'wheel';
      for (let i = 0; i < 8; i++) {
        const x = p.x + (i & 1 ? d[0] : 0) - s.com[0];
        const y = (p.y + (i & 2 ? d[1] : 0)) * PL - s.com[1];
        const z = p.z + (i & 4 ? d[2] : 0) - s.com[2];
        lo.min(a.set(x, y, z));
        hi.max(a);
        if (wh && !(i & 2)) continue;
        const k = Math.round(x / 1.6) + '|' + Math.round(y / 1.6) + '|' + Math.round(z / 1.6);
        if (!seen.has(k)) { seen.add(k); pts.push(V(x, y, z)); }
      }
    }
    if (pts.length > 44) { pts.sort((p, q) => q.lengthSq() - p.lengthSq()); pts.length = 44; }
    B.pts = pts;
    B.m = Math.max(1, s.mass);
    B.setBox([Math.max(1, (hi.x - lo.x) / 2), Math.max(.8, (hi.y - lo.y) / 2), Math.max(1, (hi.z - lo.z) / 2)]);
    this.lo = lo;
    this.hi = hi;
    this.rad = Math.max(hi.x - lo.x, hi.z - lo.z, hi.y - lo.y) / 2;

    // Resolve first-principles emergent vehicle capabilities + authoritative mode + 24 part capabilities + material stress
    this.recomputeEmergent();
    this.capabilities = computeAllPartCapabilities(this.parts, this.imagination, s);
    this.structural = analyzeStructuralStress(this.parts, this.materialId);

    if (this.flightState) {
      this.flightState.halfHeight = Math.max(0.4, -lo.y);
      this.flightState.radius = this.rad;
      this.flightState.mode = this.vehicleMode;
      this.flightState.subMode = this.vehicleSubMode;
      if (this.vehicleMode === 'structure' && !this.flightState.anchorPos) {
        this.flightState.anchorPos = { x: B.p.x, y: B.p.y, z: B.p.z };
      }
    }

    this.shield = Math.min(this.shield, s.shield);
    this.dirty = false;
    // Only lose rig when a previously seated rig loses its seat in battle (preserves OMR brick-built cockpits & structures!)
    if (this._hadSeat && !s.seats && !this.allowSeatless && this.vehicleMode !== 'structure') {
      this.lost();
    }
  }

  /**
   * Recompute first-principles emergent part-derived physics (wheels, steering,
   * wings, rotors, engines, buoyancy, wheel/wing damage asymmetry) on live part changes.
   */
  recomputeEmergent() {
    this.emergent = analyzeEmergentVehicle(this.parts);
    if (this.s) {
      this.s.emergent = this.emergent;
    }
    this.modeInfo = resolveRigVehicleMode(this.parts, this.s || {}, this.imagination, this.emergent);
    this.vehicleMode = this.modeInfo.mode;
    this.vehicleSubMode = this.modeInfo.subMode;
    if (this.flightState) {
      this.flightState.mode = this.vehicleMode;
      this.flightState.subMode = this.vehicleSubMode;
    }
    return this.emergent;
  }

  lost() {
    if (!this.alive) return;
    this.alive = false;
    this.dead = 0;
    this.game.onRigLost(this);
  }

  toWorld(rel, out = V()) { return out.set(rel[0], rel[1], rel[2]).applyQuaternion(this.body.q).add(this.body.p); }

  seatPos(out = V()) {
    const p = this.parts.find(q => q.fn === 'seat') || this.parts.find(q => q.id === 'glass') || this.parts[0];
    if (!p) return out.copy(this.body.p);
    const k = centre(p), com = this.com || [0, 0, 0];
    return this.toWorld([k[0] - com[0], (p.y * PL + .4) - com[1], k[2] - com[2] - .2], out);
  }

  fwd(out = V()) { return out.set(0, 0, 1).applyQuaternion(this.body.q); }
  yaw() { this.fwd(a); return Math.atan2(a.x, a.z); }

  shed(p, kick = 4) {
    const k = centre(p), com = this.com || [0, 0, 0];
    const w = this.toWorld([k[0] - com[0], k[1] - com[1], k[2] - com[2]]);
    const v = this.body.v.clone().add(V(Math.random() - .5, Math.random() * .8, Math.random() - .5).multiplyScalar(kick * 2));
    this.game?.loosePart?.(p, w, this.body.q, v);
    if (!this._inRefresh) {
      const idx = this.parts.indexOf(p);
      if (idx >= 0) this.parts.splice(idx, 1);
      this.recomputeEmergent();
    }
  }

  // damage lands on real parts: lose the engine and you lose the push
  hurt(at, dmg, rad = 1.5, by = null) {
    if (this.kin) this.kin = null;
    this.body.asleep = false;
    this.lastHit = by;
    this.angry = 12;
    if (this.shield > 0) {
      const k = Math.min(this.shield, dmg);
      this.shield -= k;
      if (this.flightState) { this.flightState.shield = this.shield; this.flightState.shieldDelay = 4; }
      dmg -= k;
      this.game.fx.burst(at, 6, 0x66e0ff, 5, .35, 1);
      this.shT = 4;
      if (dmg <= 0) return;
    }
    const armorDr = this.capabilities?.roles?.armor?.metrics?.damageReductionPct || 0;
    if (armorDr > 0) dmg *= (1 - armorDr * 0.5);

    q1.copy(this.body.q).conjugate();
    const l = a.copy(at).sub(this.body.p).applyQuaternion(q1).clone();
    l.x += this.com[0]; l.y += this.com[1]; l.z += this.com[2];
    const near = [];
    for (const p of this.parts) {
      const d = dims(p);
      const dx = Math.max(p.x - l.x, 0, l.x - p.x - d[0]);
      const dy = Math.max(p.y * PL - l.y, 0, l.y - (p.y + d[1]) * PL);
      const dz = Math.max(p.z - l.z, 0, l.z - p.z - d[2]);
      const D = Math.hypot(dx, dy, dz);
      if (D < rad + 1.2) near.push([D, p]);
    }
    if (!near.length) return;
    near.sort((x, y) => x[0] - y[0]);
    const plate = near.find(n => n[1].fn === 'armor' && n[0] < 2.2);
    if (plate) { plate[1].hp -= dmg * .7; dmg *= .3; }
    let gone = 0, boom = 0;
    for (const [D, p] of near) p.hp -= dmg * (D < .3 ? 1 : Math.max(0, 1 - D / (rad + 1.2)) * .7);
    for (const p of this.parts) if (p.hp <= 0) { gone++; if (p.fn === 'fuel') boom += volume(p); this.shed(p, 5); }
    if (gone) {
      this.parts = this.parts.filter(p => p.hp > 0);
      this.game.sfx('snap', at);
      this.refresh();
    }
    if (boom && this.parts.length) { this.game.explode(at.clone(), 2.5 + boom * .35, 22 + boom * 5, by); }
  }

  shoot(target) {
    const imagMult = this.imagination?.imaginationMultiplier || 1.0;
    for (const g of this.s.guns) {
      if (g.cd > 0) continue;
      this.toWorld(g.rel, b);
      c.set(...g.d).applyQuaternion(this.body.q);
      const d = V();
      if (target) {
        d.copy(target).sub(b).normalize();
        if (d.dot(c) < .78) { if (g.d[2] < .5) continue; d.copy(c); }
      } else d.copy(c);
      const subId = g.subClassId ?? g.parts?.[0]?.imagine?.subClassId ?? 0;
      const spec = weaponProjectileSpec(subId, imagMult);
      if (spec.arcLift) { d.y += spec.arcLift; d.normalize(); }
      const dmg = g.dmg * spec.dmgMult;
      const speed = g.speed * spec.speedMult;
      g.cd = g.every * spec.rateMult * (.9 + Math.random() * .2);
      this.game.bolt(b, d, dmg, speed, this, this.body.v, spec);
      a.copy(c).multiplyScalar(-dmg * (subId === 6 ? .35 : 1.1));
      if (this.vehicleMode !== 'structure') {
        this.body.v.addScaledVector(a, 1 / Math.max(1, this.s.mass));
        // Realistic heavy turret / tank recoil pitch kick!
        if (this.flightState && this.vehicleMode === 'ground') {
          this._recoilPitch = clamp((this._recoilPitch || 0) + Math.min(0.14, dmg * 0.004), -0.2, 0.22);
        }
      }
    }
  }

  _sampleGroundY(W, x, z) {
    const r = Math.min(4, Math.max(1.2, this.rad * 0.45));
    let top = W.topAt(x, z);
    top = Math.max(top, W.topAt(x + r, z), W.topAt(x - r, z), W.topAt(x, z + r), W.topAt(x, z - r));
    return (top + 1) * H;
  }

  _stepMaterialCrush(dt) {
    if (!this.structural || this.structural.crushedCount <= 0 || this.kin) return false;
    this._crushTimer += dt;
    if (this._crushTimer < 0.32) return false;
    this._crushTimer = 0.16; // burst next crushed layer every 0.16s!

    // Pop the lowest crushed bricks first (gravity crushes bottom of a tomato stack first!)
    const crushed = this.structural.crushedIndices
      .filter(i => i >= 0 && i < this.parts.length)
      .sort((ia, ib) => this.parts[ia].y - this.parts[ib].y)
      .slice(0, 4);
    if (!crushed.length) return false;

    const killSet = new Set(crushed.map(i => this.parts[i]));
    let firstPos = null;
    for (const p of killSet) {
      const k = centre(p);
      const wPos = this.toWorld([k[0] - this.com[0], k[1] - this.com[1], k[2] - this.com[2]]);
      if (!firstPos) firstPos = wPos.clone();
      const mat = MATERIAL_MAP[p.mat || this.materialId] || MATERIAL_MAP.tomato;
      this.game.fx.burst(wPos, 10, mat.colorHex || COLORS[p.c]?.[1] || 0xe63422, 7.5, .65, 0, .42, 16);
      this.shed(p, 3.2);
    }
    if (firstPos) this.game.sfx('snap', firstPos, 0.9);

    this.parts = this.parts.filter(p => !killSet.has(p));
    if (!this.parts.length) {
      this.alive = false;
      this.game.removeRig(this);
      return true;
    }
    // Let remaining intact top chunk drop downward slightly as bottom layers squash
    this.body.p.y = Math.max(this.body.p.y - 0.65, this._sampleGroundY(this.game.world, this.body.p.x, this.body.p.z) + 0.5);
    this.refresh();
    return false;
  }

  update(dt) {
    if (this._quarantined) return;
    try {
      this._stepUpdate(dt);
    } catch (err) {
      this._errCount = (this._errCount || 0) + 1;
      this.game?.emit?.('rig_error', this, err);
      if (this._errCount >= 3) {
        this._quarantined = true;
        console.error(`[Everbrick] Quarantined faulty rig "${this.name}" to protect game loop:`, err);
      }
    }
  }

  _stepUpdate(dt) {
    const B = this.body, s = this.s, W = this.game.world;
    const th = W.themeAt(B.p.x, B.p.z), g = DEFAULT_G * (th.g || 1);
    const t = this.ctl, on = this.alive && !!this.driver;
    if (this.dirty) this.refresh();
    if (!this.parts.length) return;

    for (const q of s.guns) q.cd -= dt;
    if (this.angry > 0) this.angry -= dt;
    if (this.shT > 0) this.shT -= dt;

    if (!this.alive) {
      this.dead += dt;
      if (this.dead > 1.6) { this.game.scrap(this); return; }
    }
    if (this.kin) { this.sync(); return; }

    // Real-material compressive crush check (e.g. 50-Tomato stack bursts at bottom!)
    if (this._stepMaterialCrush(dt)) return;

    // Real-life LEGO connection physics: user-built bricks launched WITHOUT a real stud/pin/axle bond detach & fall!
    // Never auto-shatter official LDraw OMR / Rebrickable open sets or detach the cockpit seat!
    if (!this.isOpenSet && this._looseOnLaunch && this._looseOnLaunch.size > 0 && !this.kin) {
      this._looseTimer = (this._looseTimer || 0) + dt;
      if (this._looseTimer > 0.25) {
        const drop = this.parts.filter(p => this._looseOnLaunch.has(p._origIdx) && p.fn !== 'seat' && p.id !== 'seat');
        this._looseOnLaunch.clear();
        if (drop.length && drop.length < this.parts.length) {
          for (const p of drop) this.shed(p, 2.2);
          this.parts = this.parts.filter(p => !drop.includes(p));
          this.game?.sfx?.('snap', B.p, 0.85);
          this.game?.toast?.('Unbonded bricks detached!', `${drop.length} part(s) had no real LEGO stud/pin connector and fell off`);
          this.refresh();
          if (!this.parts.length) return;
        }
      }
    }

    // Sync flightState from rigid body before stepping true multi-mode physics
    const fs = this.flightState;
    fs.p.x = B.p.x; fs.p.y = B.p.y; fs.p.z = B.p.z;
    fs.v.x = B.v.x; fs.v.y = B.v.y; fs.v.z = B.v.z;
    fs.q.x = B.q.x; fs.q.y = B.q.y; fs.q.z = B.q.z; fs.q.w = B.q.w;
    fs.fuel = this.fuel;
    fs.shield = this.shield;
    fs.shieldDelay = Math.max(fs.shieldDelay || 0, this.shT || 0);
    fs.halfHeight = Math.max(0.4, -(this.lo?.y ?? -1));
    if (this.vehicleMode === 'structure' && !fs.anchorPos) {
      fs.anchorPos = { x: B.p.x, y: B.p.y, z: B.p.z };
    }
    // Sync continuous yaw/pitch/roll if initialized externally
    if (B.hit > 4) {
      const ang = flightAnglesFromQuat(fs.q);
      fs.yaw = ang.yaw; fs.pitch = ang.pitch; fs.roll = ang.roll;
    }

    // Build authoritative control packet cleanly for both player & NPC/AI drivers
    let effCtl;
    if (!on) {
      effCtl = { driver: false };
    } else if (this.driver === this.game.player && this.game.input) {
      const I = this.game.input;
      const lift = (I.jump ? 1 : 0) - (I.down ? 1 : 0);
      let pitch = 0;
      if (this.vehicleMode === 'plane') {
        if (lift !== 0) pitch = lift * 0.78;
        else if (fs.airborne && Math.abs(this.game.player.pitch) > 0.16) pitch = clamp(this.game.player.pitch * 0.85, -0.72, 0.72);
      } else if (this.vehicleMode === 'helicopter' || this.vehicleMode === 'starship') {
        pitch = lift !== 0 ? lift * 0.45 : (Math.abs(this.game.player.pitch) > 0.18 ? clamp(this.game.player.pitch * 0.7, -0.75, 0.75) : 0);
      }
      effCtl = {
        driver: true,
        thr: I.z,
        steer: -I.x,
        lift,
        pitch,
        yaw: this.game.player.yaw,
        useTargetYaw: false,
        boost: !!I.run,
      };
    } else {
      effCtl = {
        driver: true,
        thr: t.thr || 0,
        steer: t.steer || 0,
        lift: t.lift || 0,
        pitch: t.pitch || 0,
        yaw: typeof t.yaw === 'number' ? t.yaw : fs.yaw,
        useTargetYaw: this.vehicleMode === 'plane' || this.vehicleMode === 'helicopter' || this.vehicleMode === 'starship',
        boost: !!t.boost,
      };
    }

    // Planetary zone gravity: Moon Crater Fields (~0.165g), Mars Red-Rock Canyon (~0.38g), High Space (~0.08g), Earth (1.0g)
    const gZone = (B.p.y > 165)
      ? 2.0
      : (B.p.x <= -115 && B.p.z >= 85)
        ? 4.5
        : (B.p.x >= 125 && B.p.z <= -85)
          ? 9.2
          : g;

    const env = {
      g: gZone,
      airDensity: B.p.y > 165 ? 0 : 1,
      groundY: (x, z) => this._sampleGroundY(W, x, z),
      water: (x, y, z) => W.water(x, y - this.rad * 0.25, z),
      seaLevel: DEFAULT_SEA_Y,
      integrate: true,
      forceMode: this.vehicleMode,
      emergent: this.emergent || null,
      targetPos: this.aim || null,
    };

    // Authentic propeller/ion/rocket thrust floor for high-detail LDraw planes, starfighters & rockets (seamless climb to space!)
    const isSpaceCapable = this.vehicleMode === 'plane' || this.vehicleMode === 'starship' || (s.engines.length >= 2 && s.lift > 0);
    const sPhys = isSpaceCapable && (s.thrust < s.mass * 32 || s.wing < s.mass * 24)
      ? { ...s, emergent: this.emergent || null, thrust: Math.max(s.thrust, s.mass * 36), wing: Math.max(s.wing, s.mass * 28), wingR: Math.max(s.wingR || 0, 1.35) }
      : { ...s, emergent: this.emergent || null };

    const pv = B.v.length();
    const tel = stepVehiclePhysics(fs, effCtl, sPhys, this.imagination, env, dt);
    // Seamless Ground-to-Space rocket climb: holding Jump + Boost (or flying above y=85) smoothly thrusts straight into orbit!
    if (on && isSpaceCapable && effCtl.lift > 0.1 && (effCtl.boost || this.vehicleMode === 'starship' || B.p.y > 75)) {
      const climbBoost = (effCtl.boost ? 28 : 14) * dt;
      fs.v.y = Math.min(54, fs.v.y + climbBoost);
    }
    this.telemetry = tel;

    // Copy updated physics state back onto Body + apply realistic terrain-slope suspension & wave buoyancy
    B.p.set(fs.p.x, fs.p.y, fs.p.z);
    B.v.set(fs.v.x, fs.v.y, fs.v.z);

    if (this.vehicleMode === 'ground' && fs.grounded) {
      // Realistic 4-corner terrain slope sampling + suspension pitch/roll (accelerating squat, braking dive, corner roll & recoil!)
      const sinY = Math.sin(fs.yaw), cosY = Math.cos(fs.yaw);
      const wb = Math.max(2.0, Math.min(5.0, this.rad * 0.7));
      const hF = (W.topAt(B.p.x + sinY * wb, B.p.z + cosY * wb) + 1) * H;
      const hB = (W.topAt(B.p.x - sinY * wb, B.p.z - cosY * wb) + 1) * H;
      const hL = (W.topAt(B.p.x + cosY * wb * 0.65, B.p.z - sinY * wb * 0.65) + 1) * H;
      const hR = (W.topAt(B.p.x - cosY * wb * 0.65, B.p.z + sinY * wb * 0.65) + 1) * H;
      const slopePitch = clamp(Math.atan2(hF - hB, wb * 2), -0.58, 0.58);
      const slopeRoll = clamp(Math.atan2(hL - hR, wb * 1.3), -0.42, 0.42);
      const thrVal = effCtl.thr || 0;
      const steerVal = effCtl.steer || 0;
      this._recoilPitch = (this._recoilPitch || 0) * Math.exp(-dt * 7.5);
      // Acceleration squats rear (+pitch), braking dives nose (-pitch), turning rolls body outward + missing-wheel corner tilt!
      const asym = this.emergent?.asymmetry;
      const suspPitch = slopePitch + thrVal * 0.055 + this._recoilPitch + (asym?.wheelTiltPitch || 0);
      const suspRoll = slopeRoll + steerVal * Math.min(1, tel.speed / 16) * 0.11 + (asym?.wheelTiltRoll || 0);
      const curP = this._suspPitch ?? suspPitch;
      const curR = this._suspRoll ?? suspRoll;
      this._suspPitch = curP + (suspPitch - curP) * (1 - Math.exp(-dt * 11));
      this._suspRoll = curR + (suspRoll - curR) * (1 - Math.exp(-dt * 11));
      // Launch cleanly off upward stunt ramps when driving fast!
      if (slopePitch > 0.16 && tel.speed > 10 && B.v.y < tel.speed * Math.sin(slopePitch) * 0.85) {
        B.v.y = Math.max(B.v.y, tel.speed * Math.sin(slopePitch) * 0.92);
        fs.v.y = B.v.y;
      }
      const eu = new THREE.Euler(-this._suspPitch, fs.yaw, this._suspRoll, 'YXZ');
      B.q.setFromEuler(eu);
    } else if (this.vehicleMode === 'boat' && fs.subFraction > 0.05) {
      // Realistic stepped LEGO-wave buoyancy pitch & roll bobbing!
      const wt = this.game.time || 0;
      const wavePitch = Math.sin(B.p.x * 0.14 + wt * 2.2) * 0.065;
      const waveRoll = Math.cos(B.p.z * 0.16 - wt * 1.9) * 0.075 + fs.roll;
      const eu = new THREE.Euler(-(fs.pitch + wavePitch), fs.yaw, waveRoll, 'YXZ');
      B.q.setFromEuler(eu);
    } else {
      B.q.set(fs.q.x, fs.q.y, fs.q.z, fs.q.w).normalize();
    }
    B.w.set(fs.w.x, fs.w.y, fs.w.z);
    this.fuel = fs.fuel;
    this.shield = fs.shield;
    this.boosting = fs.boosting;
    this.sub = fs.subFraction;
    this.grounded = fs.grounded ? Math.max(1, s.wheels.length || 1) : 0;
    this.flying = this.vehicleMode === 'plane'
      ? fs.airborne
      : (this.vehicleMode === 'helicopter' || this.vehicleMode === 'starship');

    // Spin wheels proportionally to forward speed
    const fwdSpd = tel.speed * (effCtl.thr < 0 ? -1 : 1);
    for (const w of s.wheels) w.p.spin = fwdSpd;

    // Resolve lateral terrain/building wall collisions safely (ZERO curb explosions, smooth <=1.2-stud step-up, split-impulse velocity clamp!)
    if (this.vehicleMode !== 'structure') {
      const curFloor = this._sampleGroundY(W, B.p.x, B.p.z);
      const sinY = Math.sin(fs.yaw), cosY = Math.cos(fs.yaw);
      const probeDist = Math.min(4.5, Math.max(1.5, this.rad * 0.72));
      const aheadFloor = this._sampleGroundY(W, B.p.x + sinY * probeDist, B.p.z + cosY * probeDist);
      const stepDelta = aheadFloor - curFloor;

      // Smooth step-up over LEGO plates, curbs, & slopes (<= 1.2 studs = 1.44 units) without violent wall slam!
      let floorClamp = curFloor + fs.halfHeight;
      if (this.vehicleMode === 'ground' && stepDelta > 0.05 && stepDelta <= 1.2 * H + 0.08) {
        floorClamp = Math.max(floorClamp, aheadFloor + fs.halfHeight);
        B.p.y = B.p.y + (floorClamp - B.p.y) * Math.min(1, dt * 18);
      }

      const preSpd = B.v.length();
      B.e = 0.12;
      B.hit = 0;
      // Only run rigid voxel wall contact when above step-up clearance (never slam wheels on flat/sloped road curbs!)
      if (!(this.vehicleMode === 'ground' && stepDelta <= 1.2 * H + 0.08 && B.p.y >= floorClamp - 0.15)) {
        B.contact(W);
      }
      // Split-impulse safety: positional depenetration MUST NEVER inject an explosive velocity impulse!
      const postSpd = B.v.length();
      if (postSpd > Math.max(preSpd * 1.05, 1.5)) {
        B.v.multiplyScalar(Math.max(preSpd * 1.05, 1.5) / postSpd);
      }
      // Anti-flip angular velocity damping (|omega| <= 7.5 rad/s)
      const wLen = B.w.length();
      if (wLen > 7.5) B.w.multiplyScalar(7.5 / wLen);

      if (B.p.y < floorClamp && this.vehicleMode !== 'submarine' && this.vehicleMode !== 'boat') {
        B.p.y = floorClamp;
        if (B.v.y < 0) B.v.y = 0;
      }

      // Realistic 3-Tier Structural Impact Physics (ZERO fake explosions on curbs, realistic multi-chunk shear & volumetric smoke on hard crashes!):
      //   v_impact < 20  -> Clean landing / solid bumper thud + subtle spark/dust bricks
      //   20 <= v < 38   -> Localized structural shear (impacts snap ONLY outer wing/nose parts + ignite trailing volumetric LEGO brick smoke!)
      //   v >= 38        -> Catastrophic high-speed crash: multi-stage 3D LEGO brick fireball, shockwave stud ring & billowing smoke plume!
      const vImpact = Math.min(B.hit, preSpd);
      if (vImpact >= 20 && B.hitAt) {
        const ram = (this.capabilities?.roles?.blade?.metrics?.ramDamage || s.blade || 0) + s.drill * 2;
        if (vImpact >= 38) {
          this.damageSmoke = 1.0;
          this.game.brickFx?.emitLegoExplosion(B.hitAt, Math.min(6.5, 2.5 + vImpact * 0.08), 1.1);
          this.game.crash(this, B.hitAt, vImpact, ram);
          const dmg = (vImpact - 26) * 0.55;
          if (dmg > ram * 0.25 + s.armor) this.hurt(B.hitAt.clone(), dmg - ram * 0.25, 1.6, null);
        } else {
          // Medium realistic impact: scrape sparks + localized wing/nose knock + dark LEGO brick damage smoke trail!
          this.damageSmoke = Math.max(this.damageSmoke || 0, (vImpact - 18) / 22);
          this.game.brickFx?.emitCrashSparks(B.hitAt, vImpact, 1.0);
          this.game.sfx('snap', B.hitAt, 0.78);
          const bumpDmg = (vImpact - 20) * 0.28;
          if (bumpDmg > s.armor * 0.5 + 1.5 && this.parts.length > 6) {
            this.hurt(B.hitAt.clone(), Math.min(10, bumpDmg), 0.9, null);
          }
        }
      } else if (vImpact >= 6 && B.hitAt) {
        this.game.brickFx?.emitCrashSparks(B.hitAt, vImpact, 0.35);
        this.game.sfx('click', B.hitAt, 0.45);
      }

      if (B.p.y < -5) B.p.y = 60;
    }

    // Active Part Capabilities (Weapons, Drills, Hyperdrive Warp FX, Foundry Auto-Bricks!)
    if (on) {
      if (t.fire) this.shoot(this.aim);
      if (s.drill && (t.fire || (effCtl.thr || 0) > 0)) this.drill(dt);
      if (tel.warpActive && Math.random() < 0.8) {
        const backDir = this.fwd(V()).multiplyScalar(-24);
        this.game.fx.add(1, B.p.clone().addScaledVector(this.fwd(V()), -this.rad * 0.6), backDir, .28, .85, new THREE.Color(0x5fe9ff).multiplyScalar(2.8), -.5, 0);
      }
    }
    const foundryRate = this.capabilities?.roles?.foundry?.metrics?.foundryRatePerSec || 0;
    if (this.mine && foundryRate > 0) {
      this._foundryAcc += foundryRate * dt;
      if (this._foundryAcc >= 1) {
        const add = Math.floor(this._foundryAcc);
        this._foundryAcc -= add;
        this.game.inv.bricks += add;
      }
    }

    this.sync();
  }

  drill(dt) {
    for (const p of this.parts) if (p.fn === 'drill') {
      p.dt = (p.dt || 0) - dt;
      if (p.dt > 0) continue;
      p.dt = .09;
      const k = centre(p), d = p.s;
      this.toWorld([k[0] - this.com[0], k[1] - this.com[1], k[2] - this.com[2] + d[2] / 2 + .4], b);
      this.game.carve(b, Math.max(d[0], d[1] * PL) * .5 + 1.5, 2 + volume(p) * .18, this, this.ctl.lift < 0 ? -1e9 : this.body.p.y + this.lo.y - .1 + (this.ctl.lift > 0 ? 1.2 : 0));
    }
  }

  sync() {
    this.mesh.position.copy(this.body.p);
    this.mesh.quaternion.copy(this.body.q);
  }

  remove() {
    this.game.view.scene.remove(this.mesh);
    this.mesh.geometry.dispose();
    this.gone = true;
  }
}
