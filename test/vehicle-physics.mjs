// Everbrick Exhaustive Headless Vehicle Physics, Aerodynamics & 24-Part Capabilities Suite.
// Pure Node.js + Blood WASM v3.0 (ZERO Three.js / WebGL dependency).
import assert from 'node:assert/strict';
import { engine, wasmReady, wasmBuf } from '../js/kernel.js';
import {
  DEFAULT_G,
  DEFAULT_SEA_Y,
  ROLE_DEFS,
  WEAPON_SUBCLASS_SPECS,
  quatFromFlightAngles,
  flightAnglesFromQuat,
  forwardFromQuat,
  upFromQuat,
  classifyVehicleMode,
  classifyVehicleModeDetailed,
  createVehicleState,
  stepVehiclePhysics,
  computeAllPartCapabilities,
} from '../js/flight_physics.js';

assert.equal(wasmReady, true, 'Blood WASM v3.0 engine must be active');
assert.equal(typeof engine.eb_imagine_assembly, 'function', 'Missing eb_imagine_assembly');
assert.equal(typeof engine.eb_rig_stats, 'function', 'Missing eb_rig_stats');

const CTX_SPACE = 1;
const CTX_WATER = 2;
const CTX_GROUND = 4;
const CTX_UNDERGROUND = 8;
const CTX_CREATIVE = 16;

// Built-in part density, directional flag & Blood catalog_sdf kind/legacy hint table
// (exact parity with js/parts.js & js/imagination.js, zero Three.js import).
const PART_INFO = {
  brick:  { kind: 0,  hint: 0,  den: 0.50, dir: 0 },
  plate:  { kind: 1,  hint: 0,  den: 0.50, dir: 0 },
  tile:   { kind: 2,  hint: 0,  den: 0.45, dir: 0 },
  slope:  { kind: 3,  hint: 0,  den: 0.40, dir: 0 },
  arch:   { kind: 7,  hint: 0,  den: 0.29, dir: 0 },
  round:  { kind: 8,  hint: 0,  den: 0.40, dir: 0 },
  cone:   { kind: 10, hint: 0,  den: 0.40, dir: 1 },
  orb:    { kind: 11, hint: 0,  den: 0.50, dir: 0 },
  axle:   { kind: 15, hint: 0,  den: 0.24, dir: 1 },
  gear:   { kind: 17, hint: 0,  den: 0.50, dir: 1 },
  frame:  { kind: 23, hint: 0,  den: 0.24, dir: 0 },
  glass:  { kind: 24, hint: 0,  den: 0.25, dir: 0 },
  wheel:  { kind: 25, hint: 0,  den: 0.50, dir: 0 },
  rod:    { kind: 27, hint: 0,  den: 0.20, dir: 1 },
  armor:  { kind: 28, hint: 0,  den: 1.10, dir: 0 },
  grille: { kind: 29, hint: 0,  den: 0.60, dir: 1 },
  dish:   { kind: 30, hint: 0,  den: 0.40, dir: 1 },
  seat:   { kind: 22, hint: 1,  den: 0.30, dir: 0 },
  nozzle: { kind: 10, hint: 2,  den: 0.50, dir: 1 },
  tube:   { kind: 8,  hint: 3,  den: 0.50, dir: 1 },
  tank:   { kind: 8,  hint: 4,  den: 0.40, dir: 1 },
  screw:  { kind: 10, hint: 5,  den: 0.80, dir: 1 },
  rotor:  { kind: 1,  hint: 6,  den: 0.20, dir: 0 },
  wing:   { kind: 6,  hint: 7,  den: 0.30, dir: 0 },
  lamp:   { kind: 9,  hint: 8,  den: 0.20, dir: 0 },
  crate:  { kind: 0,  hint: 9,  den: 0.30, dir: 0 },
  blade:  { kind: 6,  hint: 10, den: 0.50, dir: 1 },
  sail:   { kind: 28, hint: 11, den: 0.06, dir: 0 },
};

const FN_ORDER = [
  'hull', 'armor', 'seat', 'canopy', 'gun', 'blade', 'drill', 'engine', 'hover',
  'wing', 'wheel', 'sail', 'fuel', 'oxygen', 'power', 'shield', 'light', 'sensor', 'cargo',
];
const FN_IDX = Object.fromEntries(FN_ORDER.map((k, i) => [k, i]));

function partDims(p) {
  const [w, h, l] = p.s;
  const f = p.f || 0;
  return f === 1 || f === 3 ? [l, h, w] : f > 3 ? [w, l * 3, Math.max(1, Math.round(h / 3))] : [w, h, l];
}

// Mirror helper matching js/kits.js K.p() / K.m()
function kitBuilder() {
  const parts = [];
  const api = {
    parts,
    p(id, x, y, z, s, c, fn = 'hull', f = 0, extra = {}) {
      parts.push({ id, x, y, z, s: [...s], c, f, fn, ...extra });
      return api;
    },
    m(id, x, y, z, s, c, fn = 'hull', f = 0, extra = {}) {
      api.p(id, x, y, z, s, c, fn, f, extra);
      const d = partDims({ s, f });
      const mf = f === 1 ? 3 : f === 3 ? 1 : f;
      parts.push({ id, x: -x - d[0], y, z, s: [...s], c, f: mf, fn, flip: id === 'wing' ? 1 : 0, ...extra });
      return api;
    },
  };
  return api;
}

/**
 * Evaluate any build through REAL Blood WASM `eb_imagine_assembly` + `eb_rig_stats`,
 * returning `{ parts, s, imagination }` with exact parity to production Rig.
 */
function analyzeBuildWithBlood(rawParts, intent = 0, worldCtx = CTX_GROUND) {
  const parts = rawParts.map(p => ({ ...p, s: [...p.s] }));
  const n = parts.length;
  let maxY = 0;
  for (const p of parts) {
    const d = partDims(p);
    maxY = Math.max(maxY, (p.y | 0) + (d[1] | 0));
  }

  // 1. Blood WASM Child's Imagination Engine (16 i32 stride)
  const imParts = wasmBuf('vp_im_p', Int32Array, Math.max(64, n) * 16);
  const imRoles = wasmBuf('vp_im_r', Int32Array, Math.max(64, n) * 2);
  const imPowers = wasmBuf('vp_im_pw', Float64Array, Math.max(64, n));
  const imSum = wasmBuf('vp_im_s', Float64Array, 32);

  for (let i = 0; i < n; i++) {
    const p = parts[i];
    const d = partDims(p);
    const info = PART_INFO[p.id] || { kind: p.kind ?? 0, hint: 0, den: 0.45, dir: 0 };
    const kind = typeof p.kind === 'number' ? p.kind : info.kind;
    const hint = typeof p.kind === 'number' ? 0 : info.hint;
    const elevated = maxY >= 6 && ((p.y | 0) + d[1] * 0.5) >= maxY * 0.72;
    const onJoint = !!(p.onJoint || ((p.flags || 0) & 1));
    const flags = (onJoint ? 1 : 0) | (elevated ? 2 : 0) | ((hint & 15) << 8);
    const ov = typeof p.imagineRole === 'number' ? (p.imagineRole | 0) : -1;
    const o = i * 16;
    imParts.view[o]      = p.x | 0;
    imParts.view[o + 1]  = p.y | 0;
    imParts.view[o + 2]  = p.z | 0;
    imParts.view[o + 3]  = Math.max(1, d[0] | 0);
    imParts.view[o + 4]  = Math.max(1, d[1] | 0);
    imParts.view[o + 5]  = Math.max(1, d[2] | 0);
    imParts.view[o + 6]  = Math.max(1, p.s[0] | 0);
    imParts.view[o + 7]  = Math.max(1, p.s[1] | 0);
    imParts.view[o + 8]  = Math.max(1, p.s[2] | 0);
    imParts.view[o + 9]  = (p.f || 0) % 6;
    imParts.view[o + 10] = kind;
    imParts.view[o + 11] = (p.c ?? 0) | 0;
    imParts.view[o + 12] = ov;
    imParts.view[o + 13] = (p.param0 ?? (kind === 17 ? p.s[0] * 8 : 0)) | 0;
    imParts.view[o + 14] = Math.round(info.den * 100);
    imParts.view[o + 15] = flags;
  }

  const okIm = engine.eb_imagine_assembly(
    imParts.ptr, n * 16, n, intent >>> 0, worldCtx >>> 0,
    imRoles.ptr, n * 2, imPowers.ptr, n, imSum.ptr, 32,
  );
  assert.equal(okIm >>> 0, 1, 'eb_imagine_assembly must return 1');

  const rolesV = wasmBuf('vp_im_r', Int32Array, Math.max(64, n) * 2).view;
  const powV = wasmBuf('vp_im_pw', Float64Array, Math.max(64, n)).view;
  const sumV = wasmBuf('vp_im_s', Float64Array, 32).view;

  const roleCounts = {};
  for (let i = 0; i < n; i++) {
    const p = parts[i];
    const prevFn = p.fn;
    const roleId = Math.max(0, Math.min(23, rolesV[i * 2] | 0));
    const packed = rolesV[i * 2 + 1] | 0;
    const reasonCode = packed & 255;
    const subClassId = (packed >> 8) & 255;
    const roleDef = ROLE_DEFS[roleId];
    p.fn = roleDef.compatFn;
    // Match Rig._syncImagination legacy preservation when not explicitly overridden
    if ((prevFn === 'hover' || prevFn === 'seat' || prevFn === 'wheel') && p.fn !== prevFn && reasonCode !== 0) {
      p.fn = prevFn;
    }
    p.power = powV[i];
    p.imagine = {
      roleId,
      key: roleDef.key,
      name: roleDef.name,
      reasonCode,
      subClassId,
      power: powV[i],
      isOverridden: reasonCode === 0,
    };
    roleCounts[roleDef.key] = (roleCounts[roleDef.key] || 0) + 1;
  }

  const imagination = {
    ok: true,
    mode: 'blood-wasm',
    intent,
    worldCtx,
    count: n,
    scaleTier: Math.round(sumV[0]),
    imaginationMultiplier: sumV[1],
    mass: sumV[2],
    volume: sumV[3],
    com: [sumV[4], sumV[5], sumV[6]],
    thrust: sumV[7],
    lift: sumV[8],
    wingLift: sumV[9],
    firepowerDps: sumV[10],
    shieldCapacity: sumV[11],
    shieldDomeRadius: sumV[12],
    powerGridMw: sumV[13],
    warpRating: sumV[14],
    o2LifeSupport: sumV[15],
    fuelCapacity: sumV[16],
    drillPower: sumV[17],
    sensorRange: sumV[18],
    cargoCapacity: sumV[19],
    crewHousing: sumV[20],
    hangarSlots: sumV[21],
    foundryRate: sumV[22],
    mechanicalTorque: sumV[23],
    structuralIntegrity: sumV[24],
    armorRating: sumV[25],
    overrideCount: Math.round(sumV[26]),
    synergyScore: sumV[27],
    archetypeId: Math.round(sumV[28]),
    span: [sumV[29], sumV[30], sumV[31]],
    roleCounts,
  };

  // 2. Blood WASM Rig Stats (12 i32 stride)
  const stParts = wasmBuf('vp_st_p', Int32Array, Math.max(64, n) * 12);
  const stOut = wasmBuf('vp_st_o', Float64Array, 24);
  for (let i = 0; i < n; i++) {
    const p = parts[i];
    const d = partDims(p);
    const info = PART_INFO[p.id] || { den: 0.45, dir: 0 };
    const denC = Math.round(info.den * 100) & 255;
    const o = i * 12;
    stParts.view[o] = p.x | 0;
    stParts.view[o + 1] = p.y | 0;
    stParts.view[o + 2] = p.z | 0;
    stParts.view[o + 3] = d[0] | 0;
    stParts.view[o + 4] = d[1] | 0;
    stParts.view[o + 5] = d[2] | 0;
    stParts.view[o + 6] = p.s[0] | 0;
    stParts.view[o + 7] = p.s[1] | 0;
    stParts.view[o + 8] = p.s[2] | 0;
    stParts.view[o + 9] = (p.f || 0) | 0;
    stParts.view[o + 10] = FN_IDX[p.fn] ?? 0;
    stParts.view[o + 11] = (info.dir ? 1 : 0) | (p.id === 'rotor' ? 2 : 0) | (denC << 8);
  }
  const okSt = engine.eb_rig_stats(stParts.ptr, n * 12, n, stOut.ptr, 24);
  assert.equal(okSt >>> 0, 1, 'eb_rig_stats must return 1');
  const out = wasmBuf('vp_st_o', Float64Array, 24).view;

  const fnCounts = {};
  const wheels = [];
  const engines = [];
  const guns = [];
  for (const p of parts) {
    fnCounts[p.fn] = (fnCounts[p.fn] || 0) + 1;
    if (p.fn === 'wheel') wheels.push({ p });
    if (p.fn === 'engine' || p.fn === 'hover') engines.push({ p, d: p.fn === 'hover' ? [0, -1, 0] : [0, 0, -1] });
    if (p.fn === 'gun') guns.push({ p, dmg: 12, every: 0.25, subClassId: p.imagine.subClassId });
  }
  const fm = out[23] | 0;
  const s = {
    mass: out[0], vol: out[1], com: [out[2], out[3], out[4]],
    thrust: out[5], lift: out[6], wing: out[7], drill: out[8],
    o2: out[9], fuel: out[10], power: out[11], shield: out[12],
    light: out[13], sensor: out[14], cargo: out[15], seats: out[16],
    sail: out[17], blade: out[18], armor: out[19],
    liftR: out[20], wingR: out[21], acc: out[22],
    rolls: !!(fm & 1), flies: !!(fm & 2), glides: !!(fm & 4), boat: !!(fm & 8),
    n: fnCounts, wheels, engines, guns,
  };

  return { parts, s, imagination };
}

function assertFiniteState(state, label) {
  for (const k of ['x', 'y', 'z']) {
    assert.ok(Number.isFinite(state.p[k]), `${label}: state.p.${k} NaN/Inf`);
    assert.ok(Number.isFinite(state.v[k]), `${label}: state.v.${k} NaN/Inf`);
    assert.ok(Number.isFinite(state.w[k]), `${label}: state.w.${k} NaN/Inf`);
  }
  for (const k of ['x', 'y', 'z', 'w']) {
    assert.ok(Number.isFinite(state.q[k]), `${label}: state.q.${k} NaN/Inf`);
  }
}

const DT = 1 / 60;
const report = {};

// ============================================================================
// TEST 0: Pure Quaternion & Flight-Angle Coordinate Sanity
// ============================================================================
{
  const qPitchUp = quatFromFlightAngles(0.4, 0, 0);
  const fUp = forwardFromQuat(qPitchUp);
  assert.ok(fUp.y > 0.35 && fUp.z > 0.85, `Positive pitch must tilt nose UP (+Y): ${JSON.stringify(fUp)}`);

  const qBankLeft = quatFromFlightAngles(0, 0, -0.5);
  const uLeft = upFromQuat(qBankLeft);
  assert.ok(uLeft.x > 0.45 && uLeft.y > 0.8, `Negative roll must bank top LEFT (+X): ${JSON.stringify(uLeft)}`);

  const qCombo = quatFromFlightAngles(0.32, 1.15, -0.48);
  const rt = flightAnglesFromQuat(qCombo);
  assert.ok(Math.abs(rt.pitch - 0.32) < 1e-6, 'Pitch round-trip failed');
  assert.ok(Math.abs(rt.yaw - 1.15) < 1e-6, 'Yaw round-trip failed');
  assert.ok(Math.abs(rt.roll - -0.48) < 1e-6, 'Roll round-trip failed');
}

// ============================================================================
// TEST 1: Fixed-Wing Plane Aerodynamics (Runway -> Liftoff -> Bank -> Stall -> Land)
// ============================================================================
{
  // Mailbag Puffin fixed-wing aircraft (wings + tailplane + 3 landing wheels + twin jets, ZERO hover!)
  const k = kitBuilder();
  k.p('plate', -1, 5, 0, [2, 1, 11], 10, 'hull')
    .p('brick', -1, 6, 8, [2, 3, 3], 0, 'hull')
    .p('seat', -1, 6, 4, [2, 4, 2], 11, 'seat')
    .p('brick', -1, 6, 1, [2, 3, 3], 0, 'hull')
    .m('wing', 1, 5, 5, [8, 1, 5], 8, 'wing')
    .m('wing', 1, 5, 0, [4, 1, 3], 8, 'wing')
    .p('blade', 0, 9, 0, [1, 3, 2], 8, 'hull', 4)
    .m('wheel', 1, 0, 6, [1, 5, 2], 9, 'wheel')
    .p('wheel', 0, 0, 0, [1, 5, 2], 9, 'wheel')
    .m('nozzle', 2, 2, 5, [2, 3, 2], 10, 'engine', 2)
    .p('tank', -1, 9, 1, [2, 3, 2], 1, 'fuel')
    .p('grille', -1, 6, 11, [2, 3, 1], 10, 'power');

  const { s, imagination } = analyzeBuildWithBlood(k.parts, 0, CTX_GROUND);
  const mode = classifyVehicleMode(s, imagination);
  assert.equal(mode, 'plane', `Fixed-wing aircraft must classify as 'plane', got '${mode}'`);

  const state = createVehicleState({ y: 0, yaw: 0 });
  const env = { g: DEFAULT_G, groundY: 0 };

  // Phase A: Runway ground rollout (120 steps = 2.0s) — accelerates on wheels without premature hop
  let tel;
  for (let i = 0; i < 120; i++) {
    tel = stepVehiclePhysics(state, { thr: 1, steer: 0, lift: 0, pitch: 0 }, s, imagination, env, DT);
    assertFiniteState(state, 'plane-runway');
  }
  const runwaySpeed = tel.vAir;
  const vTakeoff = tel.vTakeoff;
  assert.ok(state.grounded, 'Plane must stay on runway wheels when nose is level before pull-up');
  assert.ok(state.p.y < 0.2, `Plane should stay on runway during rollout, got y=${state.p.y}`);
  assert.ok(runwaySpeed >= vTakeoff, `Plane must reach takeoff speed (${runwaySpeed.toFixed(2)} >= ${vTakeoff.toFixed(2)})`);

  // Phase B: Pull up to rotate, lift off cleanly & climb (180 steps = 3.0s)
  for (let i = 0; i < 180; i++) {
    tel = stepVehiclePhysics(state, { thr: 1, steer: 0, lift: 0.7, pitch: 0.65 }, s, imagination, env, DT);
    assertFiniteState(state, 'plane-climb');
  }
  const climbAlt = state.p.y;
  const climbPitch = state.pitch;
  assert.equal(state.airborne, true, 'Plane must be airborne after pulling up past vTakeoff');
  assert.ok(climbAlt > 15, `Plane must climb cleanly above y > 15 studs, got y=${climbAlt.toFixed(2)}`);
  assert.ok(climbPitch > 0.15, `Plane must rotate nose-up during climb, got pitch=${climbPitch.toFixed(3)}`);

  // Phase C: Coordinated banked left turn (150 steps = 2.5s)
  const yawBeforeTurn = state.yaw;
  let maxBankAbs = 0;
  for (let i = 0; i < 150; i++) {
    tel = stepVehiclePhysics(state, { thr: 1, steer: 1, lift: 0, pitch: 0.08 }, s, imagination, env, DT);
    assertFiniteState(state, 'plane-turn');
    maxBankAbs = Math.max(maxBankAbs, Math.abs(state.roll));
  }
  const yawDelta = state.yaw - yawBeforeTurn;
  assert.ok(maxBankAbs > 0.15, `Plane must bank cleanly into turn (|roll| > 0.15 rad), got ${maxBankAbs.toFixed(3)}`);
  assert.ok(state.roll < -0.15, `Left turn (steer=+1) must bank left (roll < -0.15), got ${state.roll.toFixed(3)}`);
  assert.ok(yawDelta > 1.0, `Banked turn must smoothly curve heading (>1.0 rad), got ${yawDelta.toFixed(3)}`);
  assert.ok(state.p.y > 10, `Plane must remain airborne through coordinated turn, got y=${state.p.y.toFixed(2)}`);

  // Phase D: Pitch down then pitch up check
  for (let i = 0; i < 60; i++) {
    tel = stepVehiclePhysics(state, { thr: 1, steer: 0, lift: 0, pitch: -0.5 }, s, imagination, env, DT);
  }
  const pitchDownVal = state.pitch;
  assert.ok(pitchDownVal < -0.15, `Plane must pitch nose down cleanly, got ${pitchDownVal.toFixed(3)}`);
  for (let i = 0; i < 90; i++) {
    tel = stepVehiclePhysics(state, { thr: 1, steer: 0, lift: 0, pitch: 0.65 }, s, imagination, env, DT);
  }
  assert.ok(state.pitch > 0.2, `Plane must pitch back up cleanly, got ${state.pitch.toFixed(3)}`);

  // Phase E: Realistic Stall & Recovery when throttle is cut (thr = 0, 240 steps = 4.0s)
  const altBeforeStall = state.p.y;
  let everStalled = false;
  let stallNoseDown = false;
  let minStallVy = 0;
  for (let i = 0; i < 240; i++) {
    tel = stepVehiclePhysics(state, { thr: 0, steer: 0, lift: 0, pitch: 0.35 }, s, imagination, env, DT);
    assertFiniteState(state, 'plane-stall');
    if (tel.stalling) {
      everStalled = true;
      if (state.pitch < -0.05) stallNoseDown = true;
      minStallVy = Math.min(minStallVy, state.v.y);
    }
  }
  assert.equal(everStalled, true, 'Plane must stall naturally when throttle is cut while airborne');
  assert.equal(stallNoseDown, true, 'Stalling plane must pitch nose down naturally to recover airspeed');
  assert.ok(minStallVy < -2.0 && state.p.y < altBeforeStall, `Stalling plane must lose altitude (no helicopter hover!), minVy=${minStallVy.toFixed(2)}`);

  // Phase F: Realistic Landing Approach & Idle-Throttle Flare Touchdown onto Runway
  let touchdownVy = 0;
  for (let i = 0; i < 900 && !state.grounded; i++) {
    const flare = state.p.y < 5;
    const approachPitch = flare ? 0.05 : -0.25;
    const approachThr = flare ? 0.0 : 0.08;
    touchdownVy = state.v.y;
    tel = stepVehiclePhysics(state, { thr: approachThr, steer: 0, lift: 0, pitch: approachPitch }, s, imagination, env, DT);
    assertFiniteState(state, 'plane-land');
  }
  assert.equal(state.grounded, true, 'Plane must touch down cleanly on landing gear');
  assert.ok(Math.abs(state.p.y) < 0.05, `Touchdown height should rest at y=0, got ${state.p.y}`);
  assert.ok(Math.abs(touchdownVy) < 16, `Landing flare should keep touchdown sink gentle, got vy=${touchdownVy.toFixed(2)}`);

  report.plane = {
    mode,
    vTakeoff: +vTakeoff.toFixed(2),
    runwaySpeed: +runwaySpeed.toFixed(2),
    climbAlt: +climbAlt.toFixed(2),
    climbPitchRad: +climbPitch.toFixed(3),
    maxBankRad: +maxBankAbs.toFixed(3),
    turnHeadingRad: +yawDelta.toFixed(3),
    stalledNaturally: everStalled,
    stallNoseRecovery: stallNoseDown,
    minStallVy: +minStallVy.toFixed(2),
    landedCleanly: state.grounded,
  };
}

// ============================================================================
// TEST 2: Helicopter / VTOL Rotorcraft (Vertical Takeoff + Auto-Hover + Cyclic)
// ============================================================================
{
  const k = kitBuilder();
  k.p('plate', -2, 3, 2, [4, 1, 6], 10, 'hull')
    .p('seat', -1, 4, 5, [2, 4, 2], 11, 'seat')
    .p('glass', -1, 8, 5, [2, 4, 3], 14, 'canopy')
    .p('brick', -2, 4, 2, [4, 6, 2], 4, 'hull')
    .p('brick', -1, 10, 2, [2, 3, 2], 8, 'hull')
    .p('rotor', -4, 13, -1, [7, 1, 7], 10, 'hover')
    .p('brick', -1, 6, -4, [2, 3, 6], 4, 'hull')
    .p('blade', 0, 9, -4, [1, 3, 2], 8, 'hull', 4)
    .m('nozzle', 1, 5, 0, [1, 3, 2], 10, 'engine', 2);

  const { s, imagination } = analyzeBuildWithBlood(k.parts, 0, CTX_GROUND);
  const mode = classifyVehicleMode(s, imagination);
  assert.equal(mode, 'helicopter', `Rotorcraft must classify as 'helicopter', got '${mode}'`);

  const state = createVehicleState({ y: 0, yaw: 0 });
  const env = { g: DEFAULT_G, groundY: 0 };

  // Pure vertical takeoff (lift = 1, thr = 0) for 180 steps (3.0s)
  for (let i = 0; i < 180; i++) {
    stepVehiclePhysics(state, { thr: 0, steer: 0, lift: 1, pitch: 0 }, s, imagination, env, DT);
    assertFiniteState(state, 'heli-vtol');
  }
  const vtolAlt = state.p.y;
  const vtolHorizSpeed = Math.hypot(state.v.x, state.v.z);
  assert.ok(vtolAlt > 12, `Helicopter must climb vertically > 12 studs, got y=${vtolAlt.toFixed(2)}`);
  assert.ok(vtolHorizSpeed < 0.05, `Pure VTOL ascent must keep vx/vz ≈ 0, got ${vtolHorizSpeed.toFixed(4)}`);

  // Auto-hover stabilization (lift = 0, thr = 0) for 120 steps (2.0s)
  for (let i = 0; i < 120; i++) {
    stepVehiclePhysics(state, { thr: 0, steer: 0, lift: 0, pitch: 0 }, s, imagination, env, DT);
  }
  const hoverVy = state.v.y;
  assert.ok(Math.abs(hoverVy) < 0.35, `Helicopter must auto-hover stably, got vy=${hoverVy.toFixed(3)}`);

  // Cyclic forward flight + pedal turn
  for (let i = 0; i < 120; i++) {
    stepVehiclePhysics(state, { thr: 1, steer: 0.6, lift: 0, pitch: 0 }, s, imagination, env, DT);
  }
  assert.ok(state.pitch < -0.1, `Helicopter cyclic forward flight should tilt nose slightly down, got ${state.pitch.toFixed(3)}`);
  assert.ok(Math.hypot(state.v.x, state.v.z) > 8, `Helicopter cyclic forward speed > 8, got ${Math.hypot(state.v.x, state.v.z).toFixed(2)}`);

  report.helicopter = {
    mode,
    vtolAlt: +vtolAlt.toFixed(2),
    vtolHorizDrift: +vtolHorizSpeed.toFixed(5),
    hoverVy: +hoverVy.toFixed(4),
    cyclicPitchRad: +state.pitch.toFixed(3),
    cyclicFwdSpeed: +Math.hypot(state.v.x, state.v.z).toFixed(2),
  };
}

// ============================================================================
// TEST 3: Car / Racecar (w/ Spoiler) & Armored Tracked Tank Pivot
// ============================================================================
{
  // Sleek Sports Racecar WITH a small cosmetic rear spoiler (MUST remain 'ground', NOT 'plane'!)
  const k = kitBuilder();
  k.p('plate', -2, 3, 0, [4, 1, 10], 11, 'hull')
    .m('wheel', 2, 0, 1, [1, 5, 2], 9, 'wheel')
    .m('wheel', 2, 0, 7, [1, 5, 2], 9, 'wheel')
    .p('brick', -2, 4, 0, [4, 3, 3], 0, 'hull')
    .p('slope', -2, 4, 7, [4, 3, 3], 0, 'hull')
    .p('seat', -1, 4, 3, [2, 4, 2], 10, 'seat')
    .m('brick', 1, 4, 3, [1, 3, 4], 8, 'hull')
    .p('tank', -1, 4, 0, [2, 3, 2], 2, 'fuel')
    .p('wing', -2, 7, 0, [4, 1, 1], 0, 'wing') // Small cosmetic rear downforce spoiler!
    .m('nozzle', 0, 4, -1, [1, 3, 1], 10, 'engine', 2);

  const { s, imagination } = analyzeBuildWithBlood(k.parts, 7, CTX_GROUND);
  const mode = classifyVehicleMode(s, imagination);
  assert.equal(mode, 'ground', `Racecar with small spoiler must classify as 'ground', got '${mode}'`);

  const state = createVehicleState({ y: 0, yaw: 0 });
  const env = { g: DEFAULT_G, groundY: 0 };

  // Full throttle rollout (180 steps = 3.0s)
  for (let i = 0; i < 180; i++) {
    stepVehiclePhysics(state, { thr: 1, steer: 0, lift: 0 }, s, imagination, env, DT);
    assertFiniteState(state, 'car-accel');
  }
  const topSpeed = Math.hypot(state.v.x, state.v.z);
  assert.ok(topSpeed > 18, `Racecar must accelerate smoothly above 18 studs/s, got ${topSpeed.toFixed(2)}`);
  assert.ok(Math.abs(state.p.y) < 0.05 && state.grounded, `Racecar must stay grounded (y ≈ 0), got y=${state.p.y}`);

  // Crisp cornering with steer = 1 (120 steps = 2.0s)
  const yaw0 = state.yaw;
  for (let i = 0; i < 120; i++) {
    stepVehiclePhysics(state, { thr: 0.85, steer: 1, lift: 0 }, s, imagination, env, DT);
    assertFiniteState(state, 'car-turn');
  }
  const carTurnDelta = state.yaw - yaw0;
  assert.ok(carTurnDelta > 1.5, `Racecar must turn crisply on wheels, got dyaw=${carTurnDelta.toFixed(3)}`);
  assert.ok(Math.abs(state.p.y) < 0.05, `Racecar must remain grounded through high-speed turn`);

  // Armored Tracked Tank zero-radius pivot turn at zero throttle
  const tk = kitBuilder();
  tk.p('plate', -3, 5, 0, [6, 1, 10], 10, 'hull');
  for (const z of [0, 3, 6]) tk.m('wheel', 3, 0, z, [2, 8, 3], 9, 'wheel');
  tk.m('armor', 0, 6, 9, [3, 3, 1], 10, 'armor')
    .m('armor', 2, 6, 1, [1, 3, 8], 10, 'armor')
    .p('seat', -1, 6, 5, [2, 4, 2], 11, 'seat')
    .p('tube', -1, 10, 6, [2, 5, 6], 10, 'gun')
    .m('nozzle', 1, 4, -1, [1, 3, 1], 10, 'engine', 2);
  const tankBuild = analyzeBuildWithBlood(tk.parts, 3, CTX_GROUND);
  assert.equal(classifyVehicleMode(tankBuild.s, tankBuild.imagination), 'ground');
  const tankState = createVehicleState({ y: 0, yaw: 0 });
  for (let i = 0; i < 60; i++) {
    stepVehiclePhysics(tankState, { thr: 0, steer: 1 }, tankBuild.s, tankBuild.imagination, env, DT);
  }
  assert.ok(tankState.yaw > 1.2, `Armored tank must neutral-pivot in place (yaw > 1.2), got ${tankState.yaw.toFixed(3)}`);

  report.ground = {
    mode,
    carTopSpeed: +topSpeed.toFixed(2),
    carGroundedY: +state.p.y.toFixed(4),
    carTurnRad: +carTurnDelta.toFixed(3),
    tankZeroRadiusPivotRad: +tankState.yaw.toFixed(3),
  };
}

// ============================================================================
// TEST 4: Boat (Buoyancy + Wind Sail) & Submarine (Surface + Dive + 100% O2)
// ============================================================================
{
  // 4A. Sailboat
  const bk = kitBuilder();
  bk.p('plate', -2, 0, 0, [4, 1, 10], 12, 'hull')
    .m('brick', 1, 1, 0, [1, 3, 9], 0, 'hull')
    .p('slope', -1, 1, 8, [2, 3, 2], 0, 'hull')
    .p('seat', -1, 1, 1, [2, 4, 2], 12, 'seat')
    .p('brick', -1, 1, 5, [2, 3, 1], 12, 'hull')
    .p('sail', -3, 4, 5, [6, 15, 1], 8, 'sail')
    .p('nozzle', -1, 0, -1, [2, 3, 1], 10, 'engine', 2);

  const boatBuild = analyzeBuildWithBlood(bk.parts, 0, CTX_WATER);
  const boatMode = classifyVehicleMode(boatBuild.s, boatBuild.imagination);
  assert.equal(boatMode, 'boat', `Sailboat must classify as 'boat', got '${boatMode}'`);

  const boatState = createVehicleState({ y: DEFAULT_SEA_Y, yaw: 0 });
  const seaEnv = { g: DEFAULT_G, groundY: 0, seaLevel: DEFAULT_SEA_Y, hasWater: true, wind: { x: 0, z: 14 } };

  // Sail purely on wind (thr = 0!) for 240 steps (4.0s)
  for (let i = 0; i < 240; i++) {
    stepVehiclePhysics(boatState, { thr: 0, steer: 0, lift: 0 }, boatBuild.s, boatBuild.imagination, seaEnv, DT);
    assertFiniteState(boatState, 'boat-sail');
  }
  const boatFloatErr = Math.abs(boatState.p.y - DEFAULT_SEA_Y);
  assert.ok(boatFloatErr < 1.5, `Boat must float cleanly near SEA (${DEFAULT_SEA_Y}), got y=${boatState.p.y.toFixed(2)}`);
  assert.ok(boatState.p.z > 12 && boatState.v.z > 4, `Sailboat must sail forward with wind (sail > 0), z=${boatState.p.z.toFixed(2)}, vz=${boatState.v.z.toFixed(2)}`);

  // 4B. Submarine (Bathysphere)
  const sk = kitBuilder();
  sk.p('plate', -2, 2, 0, [4, 1, 8], 10, 'hull')
    .p('seat', -1, 3, 4, [2, 4, 2], 11, 'seat')
    .p('glass', -2, 7, 3, [4, 5, 4], 14, 'canopy')
    .p('brick', -2, 3, 0, [4, 6, 3], 2, 'hull')
    .p('slope', -2, 3, 6, [4, 3, 2], 2, 'hull')
    .m('tank', 2, 2, 1, [2, 5, 5], 14, 'oxygen')
    .m('nozzle', 0, 3, -2, [2, 5, 2], 10, 'engine', 2)
    .m('dish', 0, -1, 3, [2, 3, 1], 14, 'hover', 5);

  const subBuild = analyzeBuildWithBlood(sk.parts, 0, CTX_WATER);
  const subMode = classifyVehicleMode(subBuild.s, subBuild.imagination);
  assert.equal(subMode, 'submarine', `Bathysphere must classify as 'submarine', got '${subMode}'`);

  const subState = createVehicleState({ y: DEFAULT_SEA_Y, yaw: 0 });
  // Float on surface first (90 steps)
  for (let i = 0; i < 90; i++) {
    stepVehiclePhysics(subState, { thr: 0, steer: 0, lift: 0 }, subBuild.s, subBuild.imagination, seaEnv, DT);
  }
  const subSurfaceY = subState.p.y;
  assert.ok(Math.abs(subSurfaceY - DEFAULT_SEA_Y) < 1.5, `Submarine must float on surface, got y=${subSurfaceY.toFixed(2)}`);

  // Dive underwater (lift = -1, thr = 0.6) for 240 steps (4.0s)
  for (let i = 0; i < 240; i++) {
    stepVehiclePhysics(subState, { thr: 0.6, steer: 0, lift: -1 }, subBuild.s, subBuild.imagination, seaEnv, DT);
    assertFiniteState(subState, 'sub-dive');
  }
  const subDiveY = subState.p.y;
  const subO2 = subState.o2;
  assert.ok(subDiveY < DEFAULT_SEA_Y - 6, `Submarine must dive below SEA - 6 (<${DEFAULT_SEA_Y - 6}), got y=${subDiveY.toFixed(2)}`);
  assert.equal(subO2, 100, `Submarine with O2 tanks must preserve 100% O2 underwater, got ${subO2}`);

  // Resurface (lift = +1) for 240 steps
  for (let i = 0; i < 240; i++) {
    stepVehiclePhysics(subState, { thr: 0.2, steer: 0, lift: 1 }, subBuild.s, subBuild.imagination, seaEnv, DT);
  }
  assert.ok(subState.p.y > DEFAULT_SEA_Y - 2.5, `Submarine must resurface cleanly, got y=${subState.p.y.toFixed(2)}`);

  report.marine = {
    boatMode,
    boatFloatY: +boatState.p.y.toFixed(2),
    boatWindSailDistZ: +boatState.p.z.toFixed(2),
    boatWindSpeed: +boatState.v.z.toFixed(2),
    subMode,
    subSurfaceY: +subSurfaceY.toFixed(2),
    subDiveY: +subDiveY.toFixed(2),
    subUnderwaterO2: subO2,
    subResurfaceY: +subState.p.y.toFixed(2),
  };
}

// ============================================================================
// TEST 5: Capital Starship (Liftoff + Hyperdrive Warp + Shield Dome + Railgun/Rocket)
// ============================================================================
{
  // Aegis Capital Starship (matching js/kits.js starship)
  const k = kitBuilder();
  k.p('plate', -3, 4, 0, [6, 1, 18], 10, 'hull')
    .p('plate', -2, 4, 18, [4, 1, 4], 10, 'hull')
    .m('dish', 0, 1, 2, [3, 8, 1], 14, 'hover', 5)
    .m('dish', 0, 1, 13, [3, 8, 1], 14, 'hover', 5)
    .p('seat', -1, 5, 14, [2, 4, 2], 11, 'seat')
    .p('glass', -2, 9, 13, [4, 5, 4], 14, 'canopy')
    .m('tank', 1, 5, 14, [1, 3, 2], 14, 'oxygen')
    .p('slope', -2, 5, 18, [4, 3, 3], 8, 'hull')
    .p('cone', -1, 5, 21, [2, 5, 2], 5, 'hull')
    .m('lamp', 1, 5, 21, [1, 1, 1], 17, 'light')
    .m('brick', 2, 5, 4, [1, 3, 10], 8, 'hull')
    .m('armor', 2, 8, 5, [1, 3, 8], 5, 'armor')
    .p('orb', -1, 5, 5, [2, 5, 2], 14, 'power')   // Glowing cyan Hyperdrive Warp Core!
    .p('orb', -1, 5, 8, [2, 3, 2], 16, 'power')   // Fusion Reactor Core!
    .m('tank', 1, 5, 7, [1, 3, 3], 1, 'fuel')
    .p('brick', -2, 5, 0, [4, 3, 4], 8, 'hull')
    .m('nozzle', 0, 5, -2, [2, 5, 2], 10, 'engine', 2)
    .m('nozzle', 2, 5, -1, [1, 3, 1], 10, 'engine', 2)
    .m('wing', 3, 4, 4, [8, 1, 5], 5, 'wing')
    .m('wing', 3, 4, 11, [4, 1, 3], 5, 'wing')
    .m('axle', 1, 8, 17, [1, 2, 5], 14, 'gun')    // Fore-deck Plasma Railguns (subClass 5)!
    .m('tube', 4, 5, 6, [1, 3, 3], 15, 'gun')     // Wing Rocket Launchers (subClass 4)!
    .p('plate', -2, 11, 5, [4, 1, 8], 10, 'hull')
    .p('orb', -1, 12, 7, [2, 5, 2], 14, 'shield') // Dorsal Shield Dome!
    .p('dish', -1, 12, 10, [2, 5, 1], 8, 'sensor', 4);

  const { parts, s, imagination } = analyzeBuildWithBlood(k.parts, 1, CTX_GROUND);
  const mode = classifyVehicleMode(s, imagination);
  assert.equal(mode, 'starship', `Capital Starship must classify as 'starship', got '${mode}'`);
  assert.ok(imagination.warpRating > 0, `Starship must have warpRating > 0, got ${imagination.warpRating}`);
  assert.ok(imagination.shieldDomeRadius > 15, `Starship must project a shield dome > 15m, got ${imagination.shieldDomeRadius}`);

  const caps = computeAllPartCapabilities(parts, imagination, s);
  const railguns = caps.weapons.list.filter(w => w.subClassId === 5);
  const rockets = caps.weapons.list.filter(w => w.subClassId === 4);
  assert.ok(railguns.length >= 2, `Expected >=2 Plasma Railguns (subClass 5), got ${railguns.length}`);
  assert.ok(rockets.length >= 2, `Expected >=2 Rocket Launchers (subClass 4), got ${rockets.length}`);
  assert.ok(railguns[0].speedMult === 2.2 && railguns[0].penetration === 2, 'Plasma Railgun must have 2.2x speed & penetration=2');
  assert.ok(rockets[0].blastMult === 2.2 && rockets[0].grav > 0, 'Rocket Launcher must have 2.2x blast & ballistic grav');

  const state = createVehicleState({ y: 0, yaw: 0 });
  const env = { g: DEFAULT_G, groundY: 0 };

  // Lift off into sky (120 steps = 2.0s)
  for (let i = 0; i < 120; i++) {
    stepVehiclePhysics(state, { thr: 0.7, steer: 0, lift: 1, pitch: 0.2 }, s, imagination, env, DT);
  }
  assert.ok(state.p.y > 20, `Starship must lift off cleanly, got y=${state.p.y.toFixed(2)}`);

  // Simulate shield hit & verify automatic Shield Dome regeneration + Hyperdrive Warp Dash!
  const maxShield = state.shield;
  state.shield = maxShield * 0.35;
  const shieldAfterHit = state.shield;
  let peakWarpSpeed = 0;
  let warpEngaged = false;
  for (let i = 0; i < 120; i++) {
    const tel = stepVehiclePhysics(state, { thr: 1, steer: 0, lift: 0, pitch: 0.05, boost: true }, s, imagination, env, DT);
    assertFiniteState(state, 'starship-warp');
    if (tel.warpActive) warpEngaged = true;
    peakWarpSpeed = Math.max(peakWarpSpeed, tel.speed);
  }
  assert.equal(warpEngaged, true, 'Hyperdrive Warp Dash must engage when boost pressed with warpRating > 0');
  assert.ok(peakWarpSpeed > 55, `Hyperdrive Warp burst speed must exceed 55 studs/s, got ${peakWarpSpeed.toFixed(2)}`);
  assert.ok(state.shield > shieldAfterHit + 10, `Shield Dome must regenerate automatically (${shieldAfterHit.toFixed(1)} -> ${state.shield.toFixed(1)})`);

  // Also verify seamless Zero-G orbital 6-DOF flight + in-place vector/quat ref preservation (Three.js Rig parity!)
  const pRef = state.p, vRef = state.v, qRef = state.q, wRef = state.w;
  const orbitEnv = { g: 0, groundY: -1e9 };
  for (let i = 0; i < 60; i++) {
    stepVehiclePhysics(state, { thr: 0.8, steer: 0.5, lift: 0.4, pitch: 0.5 }, s, imagination, orbitEnv, DT);
    assertFiniteState(state, 'starship-zero-g');
  }
  assert.equal(state.p, pRef, 'state.p reference must be mutated in-place for THREE.Vector3 compatibility');
  assert.equal(state.v, vRef, 'state.v reference must be mutated in-place for THREE.Vector3 compatibility');
  assert.equal(state.q, qRef, 'state.q reference must be mutated in-place for THREE.Quaternion compatibility');
  assert.equal(state.w, wRef, 'state.w reference must be mutated in-place for THREE.Vector3 compatibility');
  assert.equal(state.o2, 100, 'Starship O2 must stay 100% in orbital vacuum');

  // Verify integrate:false mode (for Rig.update delegating voxel collision to Body.step)
  const snapP = { ...state.p };
  stepVehiclePhysics(state, { thr: 1, steer: 0.2, lift: 0 }, s, imagination, { ...orbitEnv, integrate: false }, DT);
  assert.equal(state.p.x, snapP.x, 'integrate:false must not mutate state.p.x');
  assert.equal(state.p.y, snapP.y, 'integrate:false must not mutate state.p.y');
  assert.equal(state.p.z, snapP.z, 'integrate:false must not mutate state.p.z');

  report.starship = {
    mode,
    warpRating: +imagination.warpRating.toFixed(2),
    peakWarpSpeed: +peakWarpSpeed.toFixed(2),
    shieldBeforeRegen: +shieldAfterHit.toFixed(1),
    shieldAfterRegen: +state.shield.toFixed(1),
    shieldDomeRadius: +state.shieldDomeRadius.toFixed(1),
    railgunCount: railguns.length,
    rocketCount: rockets.length,
    totalDps: +caps.weapons.totalDps.toFixed(1),
    zeroGVerified: true,
    inPlaceRefsPreserved: true,
  };
}

// ============================================================================
// TEST 6: Fortress / Living City Structure (Anchored + Foundry + Shield + Turret)
// ============================================================================
{
  const k = kitBuilder();
  // Base foundation plates, arches, habitat towers, armor bastions, foundry, launchpad, radar, shield dome, rooftop cannons
  k.p('plate', -10, 0, -10, [16, 1, 16], 10, 'hull')
    .p('plate', -10, 0, 6, [16, 1, 16], 10, 'hull')
    .p('plate', 6, 0, -10, [16, 1, 16], 10, 'hull')
    .p('plate', 6, 0, 6, [16, 1, 16], 10, 'hull');
  for (const [ax, az] of [[-8, -8], [8, -8], [-8, 8], [8, 8], [0, -8], [0, 8]]) {
    k.p('arch', ax, 1, az, [6, 6, 1], 8, 'hull');
    k.p('frame', ax, 7, az, [4, 9, 1], 8, 'hull');
    k.p('glass', ax, 16, az, [4, 5, 4], 14, 'canopy');
  }
  k.m('armor', 6, 1, 0, [6, 6, 1], 10, 'armor')
    .m('armor', 6, 7, 0, [6, 6, 1], 10, 'armor')
    .p('grille', -2, 1, -2, [4, 3, 2], 10, 'power')    // Automated Brick Foundry!
    .p('crate', 2, 1, -2, [4, 6, 4], 12, 'cargo')
    .p('gear', 0, 4, -2, [3, 8, 1], 2, 'power')
    .p('plate', -4, 16, -4, [8, 1, 8], 10, 'hull')     // Starport Hangar Launchpad!
    .p('orb', -1, 17, 0, [3, 8, 3], 14, 'shield')      // City Shield Dome!
    .p('dish', 4, 17, 4, [3, 8, 1], 8, 'sensor', 4)    // Long-range Radar!
    .m('tube', 5, 20, 4, [2, 5, 5], 10, 'gun', 0, { onJoint: true }); // Rooftop Defense Turrets!

  const { parts, s, imagination } = analyzeBuildWithBlood(k.parts, 5, CTX_GROUND);
  const mode = classifyVehicleMode(s, imagination);
  assert.equal(mode, 'structure', `Living City / Fortress must classify as 'structure', got '${mode}'`);

  const caps = computeAllPartCapabilities(parts, imagination, s);
  const state = createVehicleState({ p: { x: 10, y: 0, z: -5 }, yaw: 0 });
  const startP = { ...state.p };
  state.shield = (imagination.shieldCapacity || 100) * 0.5;
  const startShield = state.shield;
  const env = { g: DEFAULT_G, groundY: 0, targetPos: { x: 40, y: 5, z: 25 } };

  // Hammer EVERY movement control at max — anchored structure MUST NOT budge!
  for (let i = 0; i < 240; i++) {
    stepVehiclePhysics(state, { thr: 1, steer: 1, lift: 1, pitch: 1, boost: true }, s, imagination, env, DT);
    assertFiniteState(state, 'structure');
  }
  const disp = Math.hypot(state.p.x - startP.x, state.p.y - startP.y, state.p.z - startP.z);
  assert.ok(disp < 0.05, `Anchored structure must not move (<0.05 studs), got disp=${disp.toFixed(6)}`);
  assert.ok(state.foundryBricks > 5, `Foundry must actively generate bricks, got ${state.foundryBricks.toFixed(2)}`);
  assert.ok(state.shieldDomeRadius > 15 && state.shield > startShield, 'Structure Shield Dome must stay active & regenerate');
  assert.ok(caps.summary.crewHousing > 0, `Structure must provide Habitat capacity, got ${caps.summary.crewHousing}`);
  assert.ok(caps.summary.totalDps > 0, `Structure must provide Defense Turret DPS, got ${caps.summary.totalDps}`);
  assert.ok(state.radarAngle > 0, 'Structure radar must sweep');
  const expectedTurretYaw = Math.atan2(40 - 10, 25 - (-5));
  assert.ok(Math.abs(state.turretAngle - expectedTurretYaw) < 0.1, `Defense turret must track target (${state.turretAngle.toFixed(3)} vs ${expectedTurretYaw.toFixed(3)})`);

  report.structure = {
    mode,
    displacement: +disp.toFixed(6),
    foundryBricksGenerated: +state.foundryBricks.toFixed(2),
    shieldDomeRadius: +state.shieldDomeRadius.toFixed(1),
    habitatCapacity: +caps.summary.crewHousing.toFixed(1),
    hangarSlots: +caps.summary.hangarSlots.toFixed(1),
    defenseTurretDps: +caps.summary.totalDps.toFixed(1),
    turretTrackedRad: +state.turretAngle.toFixed(3),
  };
}

// ============================================================================
// TEST 7: Custom Hybrid Build — Flying Car (Drives like Car -> Flies like Plane!)
// ============================================================================
{
  const k = kitBuilder();
  k.p('plate', -2, 3, 0, [4, 1, 10], 10, 'hull')
    .m('wheel', 2, 0, 1, [1, 5, 2], 9, 'wheel')
    .m('wheel', 2, 0, 7, [1, 5, 2], 9, 'wheel')
    .p('seat', -1, 4, 4, [2, 4, 2], 11, 'seat')
    .p('slope', -2, 4, 8, [4, 3, 2], 5, 'hull')
    .p('brick', -2, 4, 0, [4, 3, 3], 5, 'hull')
    .m('wing', 2, 4, 3, [6, 1, 4], 8, 'wing')         // Real deployable wings!
    .m('wing', 2, 4, 0, [4, 1, 2], 8, 'wing')         // Tail stabilizers!
    .m('nozzle', 1, 4, -1, [2, 3, 2], 10, 'engine', 2)
    .p('tank', -1, 7, 1, [2, 3, 2], 1, 'fuel');

  const { s, imagination } = analyzeBuildWithBlood(k.parts, 0, CTX_GROUND);
  const det = classifyVehicleModeDetailed(s, imagination);
  assert.equal(det.mode, 'plane', `Flying Car with full wings+thrusters must classify as 'plane', got '${det.mode}'`);
  assert.equal(det.subMode, 'hybrid_flying_car', `Expected subMode 'hybrid_flying_car', got '${det.subMode}'`);

  const state = createVehicleState({ y: 0, yaw: 0 });
  const env = { g: DEFAULT_G, groundY: 0 };

  // Phase A: Low-speed street driving (thr = 0.25, steer = 0.5, pitch = 0) -> drives like a car!
  let tel;
  for (let i = 0; i < 120; i++) {
    tel = stepVehiclePhysics(state, { thr: 0.25, steer: 0.5, lift: 0, pitch: 0 }, s, imagination, env, DT);
    assertFiniteState(state, 'hybrid-drive');
  }
  const streetSpeed = tel.vAir;
  const streetYaw = state.yaw;
  assert.equal(state.grounded, true, 'Flying Car must stay grounded like a car below takeoff speed');
  assert.ok(streetSpeed > 3 && streetSpeed < tel.vTakeoff, `Street cruise must stay below vTakeoff (${streetSpeed.toFixed(2)} < ${tel.vTakeoff.toFixed(2)})`);
  assert.ok(streetYaw > 0.5, `Flying Car must steer cleanly on roads, got yaw=${streetYaw.toFixed(3)}`);
  assert.ok(Math.abs(state.roll) < 0.05, `Flying Car must not bank on ground, got roll=${state.roll.toFixed(3)}`);

  // Phase B: Accelerate past takeoff speed & pull up -> smoothly transitions to airplane flight!
  for (let i = 0; i < 120; i++) {
    tel = stepVehiclePhysics(state, { thr: 1, steer: 0, lift: 0, pitch: 0 }, s, imagination, env, DT);
  }
  assert.ok(tel.vAir >= tel.vTakeoff, `Flying Car must reach takeoff speed (${tel.vAir.toFixed(2)} >= ${tel.vTakeoff.toFixed(2)})`);
  for (let i = 0; i < 180; i++) {
    tel = stepVehiclePhysics(state, { thr: 1, steer: 0, lift: 0.7, pitch: 0.65 }, s, imagination, env, DT);
  }
  assert.equal(state.airborne, true, 'Flying Car must lift off cleanly once past vTakeoff');
  assert.ok(state.p.y > 15, `Flying Car must climb > 15 studs in plane flight, got y=${state.p.y.toFixed(2)}`);

  // Phase C: Banked airplane turn in sky
  for (let i = 0; i < 120; i++) {
    tel = stepVehiclePhysics(state, { thr: 1, steer: -1, lift: 0, pitch: 0.08 }, s, imagination, env, DT);
  }
  assert.ok(state.roll > 0.15, `Flying Car right turn (steer=-1) must bank right (roll > 0.15), got ${state.roll.toFixed(3)}`);

  report.hybridFlyingCar = {
    mode: det.mode,
    subMode: det.subMode,
    streetSpeed: +streetSpeed.toFixed(2),
    streetYawRad: +streetYaw.toFixed(3),
    vTakeoff: +tel.vTakeoff.toFixed(2),
    flightAlt: +state.p.y.toFixed(2),
    rightBankRad: +state.roll.toFixed(3),
  };
}

// ============================================================================
// TEST 8: All 24 Part Roles (0..23) & All 10 Weapon Sub-Classes (1..10) Matrix
// ============================================================================
{
  // Construct an omni-build containing 1 explicitly assigned brick for EVERY SINGLE ONE of the 24 roles (0..23)
  const omniParts = [];
  for (let roleId = 0; roleId < 24; roleId++) {
    const idByRole = [
      'brick', 'armor', 'seat', 'glass', 'tube', 'blade', 'screw', 'nozzle',
      'rotor', 'wing', 'wheel', 'sail', 'tank', 'tank', 'orb', 'orb',
      'lamp', 'dish', 'crate', 'orb', 'gear', 'arch', 'plate', 'grille',
    ][roleId];
    const sizeByRole = roleId === 9 ? [6, 1, 4]
      : roleId === 8 ? [5, 1, 5]
      : roleId === 11 ? [6, 15, 1]
      : roleId === 22 ? [8, 1, 8]
      : [2, 3, 2];
    const colByRole = (roleId === 14 || roleId === 15 || roleId === 19) ? 14 : (roleId === 16 ? 17 : 8);
    omniParts.push({
      id: idByRole,
      x: (roleId % 6) * 4,
      y: Math.floor(roleId / 6) * 4,
      z: 0,
      s: sizeByRole,
      c: colByRole,
      f: roleId === 7 ? 2 : 0,
      fn: ROLE_DEFS[roleId].compatFn,
      imagineRole: roleId,
    });
  }

  const { parts, s, imagination } = analyzeBuildWithBlood(omniParts, 0, CTX_GROUND | CTX_CREATIVE);
  const caps = computeAllPartCapabilities(parts, imagination, s);
  assert.equal(caps.activeRoleCount, 24, `All 24 roles must be active, got ${caps.activeRoleCount}/24`);

  const roleMatrix = {};
  for (let rid = 0; rid < 24; rid++) {
    const entry = caps.byId[rid];
    assert.equal(entry.id, rid);
    assert.equal(entry.active, true, `Role ${rid} (${entry.key}) must be active`);
    assert.ok(entry.count >= 1, `Role ${rid} (${entry.key}) count must be >= 1`);
    assert.ok(Number.isFinite(entry.primaryMetric) && entry.primaryMetric > 0, `Role ${rid} (${entry.key}) must have non-zero primaryMetric, got ${entry.primaryMetric}`);
    roleMatrix[`${rid}:${entry.key}`] = +entry.primaryMetric.toFixed(2);
  }

  // Verify ALL 10 procedural weapon sub-classes (1..10) yield distinct valid profiles
  const weaponParts = [];
  for (let subId = 1; subId <= 10; subId++) {
    weaponParts.push({
      id: 'tube', x: subId * 2, y: 0, z: 0, s: [2, 3, 4], c: 14, f: 0, fn: 'gun',
      imagine: { roleId: 4, key: 'gun', subClassId: subId, power: 10 },
    });
  }
  const wCaps = computeAllPartCapabilities(weaponParts, { imaginationMultiplier: 2.5, powerGridMw: 20 }, { mass: 20, power: 5 });
  assert.equal(wCaps.weapons.count, 10, 'All 10 weapon sub-classes must be represented');
  for (let subId = 1; subId <= 10; subId++) {
    const w = wCaps.weapons.list.find(item => item.subClassId === subId);
    assert.ok(w, `Missing weapon sub-class ${subId}`);
    assert.equal(w.profileName, WEAPON_SUBCLASS_SPECS[subId].name);
    assert.ok(w.dps > 0 && w.speed > 0 && w.dmg > 0, `Invalid ballistics for weapon subClass ${subId}`);
  }

  report.all24Roles = {
    verifiedCount: caps.activeRoleCount,
    weaponSubClassesVerified: 10,
    metrics: roleMatrix,
  };
}

// ============================================================================
// TEST 9: 16-Archetype Open-Source LEGO & Everbrick Mode Classification Matrix
// ============================================================================
{
  const cases = [
    ['Biplane / Bush Plane', () => kitBuilder().p('plate', -1, 4, 0, [2,1,12], 8, 'hull').p('seat', -1, 5, 6, [2,4,2], 11, 'seat').m('wing', 1, 4, 5, [8,1,4], 0, 'wing').m('wing', 1, 4, 0, [4,1,2], 0, 'wing').m('nozzle', 2, 3, 5, [2,3,2], 10, 'engine', 2).m('wheel', 1, 0, 6, [1,5,2], 9, 'wheel').parts, 0, CTX_GROUND, 'plane'],
    ['Jumbo Airliner (30-stud span)', () => kitBuilder().p('plate', -2, 4, 0, [4,1,24], 8, 'hull').p('seat', -1, 5, 20, [2,4,2], 11, 'seat').p('glass', -2, 9, 19, [4,5,4], 14, 'canopy').m('wing', 2, 4, 9, [12,1,5], 8, 'wing').m('wing', 2, 4, 0, [6,1,3], 0, 'wing').m('nozzle', 5, 2, 10, [2,5,2], 10, 'engine', 2).m('wheel', 2, 0, 12, [1,5,2], 9, 'wheel').p('wheel', 0, 0, 21, [1,5,2], 9, 'wheel').parts, 0, CTX_GROUND, 'plane'],
    ['Delta Fighter Jet', () => kitBuilder().p('plate', -1, 3, 0, [2,1,12], 10, 'hull').p('seat', -1, 4, 7, [2,4,2], 11, 'seat').p('glass', -1, 8, 7, [2,4,3], 14, 'canopy').m('wing', 1, 3, 2, [6,1,5], 10, 'wing').m('nozzle', 0, 3, -1, [2,5,2], 10, 'engine', 2).parts, 7, CTX_GROUND, 'plane'],
    ['Glider (22-stud span)', () => kitBuilder().p('plate', -1, 3, 0, [2,1,10], 8, 'hull').p('seat', -1, 4, 5, [2,4,2], 11, 'seat').m('wing', 1, 3, 4, [10,1,4], 8, 'wing').parts, 0, CTX_GROUND, 'plane'],
    ['Flying Car Hybrid', () => kitBuilder().p('plate', -2, 3, 0, [4,1,10], 5, 'hull').m('wheel', 2, 0, 1, [1,5,2], 9, 'wheel').m('wheel', 2, 0, 7, [1,5,2], 9, 'wheel').p('seat', -1, 4, 4, [2,4,2], 11, 'seat').m('wing', 2, 4, 3, [6,1,4], 8, 'wing').m('nozzle', 1, 4, -1, [2,3,2], 10, 'engine', 2).parts, 0, CTX_GROUND, 'plane'],
    ['Helicopter', () => kitBuilder().p('plate', -2, 3, 0, [4,1,8], 4, 'hull').p('seat', -1, 4, 4, [2,4,2], 11, 'seat').p('rotor', -4, 10, 0, [7,1,7], 10, 'hover').m('nozzle', 1, 4, -1, [1,3,1], 10, 'engine', 2).parts, 0, CTX_GROUND, 'helicopter'],
    ['Hover Saucer', () => kitBuilder().p('plate', -4, 3, 0, [8,1,8], 10, 'hull').p('seat', -1, 4, 3, [2,4,2], 11, 'seat').p('dish', -2, 0, 2, [4,10,1], 14, 'hover', 5).m('nozzle', 0, 2, -1, [1,3,1], 10, 'engine', 2).parts, 0, CTX_GROUND, 'helicopter'],
    ['Sports Car w/ Spoiler', () => kitBuilder().p('plate', -2, 3, 0, [4,1,10], 0, 'hull').m('wheel', 2, 0, 1, [1,5,2], 9, 'wheel').m('wheel', 2, 0, 7, [1,5,2], 9, 'wheel').p('seat', -1, 4, 4, [2,4,2], 11, 'seat').p('wing', -2, 6, 0, [4,1,1], 0, 'wing').m('nozzle', 0, 3, -1, [1,3,1], 10, 'engine', 2).parts, 7, CTX_GROUND, 'ground'],
    ['Cargo Truck', () => kitBuilder().p('plate', -2, 5, 0, [4,1,12], 10, 'hull').m('wheel', 2, 0, 0, [2,8,3], 9, 'wheel').m('wheel', 2, 0, 4, [2,8,3], 9, 'wheel').m('wheel', 2, 0, 8, [2,8,3], 9, 'wheel').p('seat', -1, 6, 8, [2,4,2], 11, 'seat').p('crate', -2, 6, 0, [4,6,4], 12, 'cargo').parts, 0, CTX_GROUND, 'ground'],
    ['Battle Tank', () => kitBuilder().p('plate', -3, 5, 0, [6,1,10], 10, 'hull').m('wheel', 3, 0, 0, [2,8,3], 9, 'wheel').m('wheel', 3, 0, 3, [2,8,3], 9, 'wheel').m('wheel', 3, 0, 6, [2,8,3], 9, 'wheel').m('armor', 0, 6, 9, [3,3,1], 10, 'armor').p('seat', -1, 6, 5, [2,4,2], 11, 'seat').p('tube', -1, 9, 5, [2,5,7], 10, 'gun').parts, 3, CTX_GROUND, 'ground'],
    ['Pirate Galleon', () => kitBuilder().p('plate', -3, 0, 0, [6,1,18], 12, 'hull').p('seat', -1, 4, 1, [2,4,2], 0, 'seat').p('sail', -4, 4, 6, [8,21,1], 8, 'sail').p('sail', -4, 4, 12, [8,21,1], 8, 'sail').parts, 0, CTX_WATER, 'boat'],
    ['Speedboat', () => kitBuilder().p('plate', -2, 0, 0, [4,1,10], 8, 'hull').p('slope', -2, 1, 8, [4,3,2], 0, 'hull').p('seat', -1, 1, 3, [2,4,2], 11, 'seat').m('nozzle', 0, 1, -1, [2,3,1], 10, 'engine', 2).parts, 0, CTX_WATER, 'boat'],
    ['Deep Submarine', () => kitBuilder().p('plate', -2, 2, 0, [4,1,8], 2, 'hull').p('seat', -1, 3, 4, [2,4,2], 11, 'seat').p('glass', -2, 7, 3, [4,5,4], 14, 'canopy').m('tank', 2, 2, 1, [2,5,5], 14, 'oxygen').m('nozzle', 0, 3, -2, [2,5,2], 10, 'engine', 2).parts, 0, CTX_WATER, 'submarine'],
    ['Space Starfighter', () => kitBuilder().p('plate', -1, 3, 0, [2,1,10], 8, 'hull').p('seat', -1, 4, 5, [2,4,2], 11, 'seat').m('wing', 1, 3, 2, [5,1,4], 5, 'wing').m('nozzle', 1, 3, -1, [2,5,2], 10, 'engine', 2).p('tank', -1, 7, 2, [2,5,3], 14, 'oxygen').p('orb', -1, 4, 1, [2,3,2], 14, 'shield').parts, 1, CTX_SPACE, 'starship'],
    ['Capital Starship', () => kitBuilder().p('plate', -3, 4, 0, [6,1,20], 10, 'hull').p('seat', -1, 5, 14, [2,4,2], 11, 'seat').p('orb', -1, 5, 5, [2,5,2], 14, 'power').p('orb', -1, 10, 7, [2,5,2], 14, 'shield').m('nozzle', 0, 5, -2, [2,5,2], 10, 'engine', 2).m('tank', 2, 5, 10, [2,5,3], 14, 'oxygen').parts, 1, CTX_GROUND, 'starship'],
    ['Wingless Star Destroyer', () => kitBuilder().p('plate', -5, 4, 0, [10,1,26], 9, 'hull').p('seat', -1, 5, 18, [2,4,2], 11, 'seat').p('orb', -1, 5, 6, [3,8,3], 14, 'power').m('nozzle', 1, 5, -2, [3,8,3], 10, 'engine', 2).parts, 0, CTX_GROUND, 'starship'],
    ['Medieval Fortress', () => { const b = kitBuilder().p('plate', -8, 0, -8, [16,1,16], 10, 'hull'); for (const x of [-6, 0, 6]) { b.p('arch', x, 1, -6, [4,6,1], 9, 'hull').p('armor', x, 1, 6, [4,6,1], 10, 'armor'); } b.p('orb', -1, 10, 0, [2,5,2], 14, 'shield').p('tube', 0, 12, 6, [2,5,5], 10, 'gun'); return b.parts; }, 4, CTX_GROUND, 'structure'],
    ['Pocket Blaster Gear', () => kitBuilder().p('plate', -1, 0, 0, [2,1,3], 10, 'hull').p('tube', 0, 1, 1, [1,3,3], 15, 'gun').p('orb', -1, 1, 0, [1,3,1], 14, 'power').p('gear', -1, 1, 1, [1,3,1], 2, 'power').parts, 2, CTX_GROUND, 'micro_gear'],
  ];

  let hits = 0;
  for (const [label, makeParts, intent, ctx, expected] of cases) {
    const built = analyzeBuildWithBlood(makeParts(), intent, ctx);
    const got = classifyVehicleMode(built.s, built.imagination);
    assert.equal(got, expected, `Classification mismatch for "${label}": expected '${expected}', got '${got}'`);
    hits++;
  }
  report.classificationMatrix = { passed: hits, total: cases.length, accuracyPct: +(hits / cases.length * 100).toFixed(1) };
}

console.log(JSON.stringify({ status: 'ALL_TESTS_PASSED', ...report }, null, 2));
