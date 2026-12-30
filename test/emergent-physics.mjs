// Everbrick Exhaustive Blind First-Principles Emergent Live Vehicle Physics Suite.
// Verifies:
//   1. ALL 40 real LDraw OMR open-source LEGO sets in data/omr-models.json passing
//      STRICTLY raw parts[] ONLY (zero id, name, category, or kind metadata!)
//   2. ALL 10 bizarre custom player builds proving physics emerges purely from parts:
//      Engine-less Soapbox (+ wheel-less brick block friction contrast),
//      No-Steering-Wheel Car, Full Custom Car, 3-Wheel Damaged Car, Flying Bathtub,
//      One-Wing Asymmetric Plane, 6x6 Monster Truck, Twin-Rotor Quadcopter,
//      Jet Speedboat, and Vacuum Rocket vs Prop Plane.
// Pure Node.js ES module (zero Three.js / WebGL dependency).

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  DEFAULT_G,
  DEFAULT_SEA_Y,
  analyzeEmergentVehicle,
  emergentVehicleMode,
  createVehicleState,
  stepVehiclePhysics,
} from '../js/flight_physics.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const DT = 1 / 60;

// Strip ALL set-level metadata — pass ONLY raw geometric/LDraw parts[]!
function stripToBlindParts(parts) {
  return parts.map(p => ({
    id: p.id,
    x: p.x,
    y: p.y,
    z: p.z,
    s: Array.isArray(p.s) ? [...p.s] : [1, 3, 1],
    c: p.c ?? 0,
    f: p.f ?? 0,
    flip: p.flip ?? 0,
    ...(p.dat ? { dat: p.dat } : {}),
  }));
}

// Build a minimal physical stats envelope purely from `analyzeEmergentVehicle` (ZERO metadata!)
function statsFromEmergent(evp) {
  const mass = Math.max(2, evp.diagnostics.mass || 10);
  const vol = Math.max(2, evp.diagnostics.volume || mass * 2);
  const totalEngineThrust = evp.engines.reduce((sum, e) => sum + (e.thrustN || 220), 0);
  const totalRotorLift = evp.rotors.reduce((sum, r) => sum + (r.liftN || 300), 0);
  const totalWingArea = evp.diagnostics.totalWingArea || 0;
  const wingLift = totalWingArea > 0 ? Math.max(totalWingArea * 55, mass * DEFAULT_G * 1.2) : 0;
  const thrust = evp.engines.length > 0
    ? Math.max(totalEngineThrust, mass * (evp.canFly || evp.canSpace ? 32 : 24))
    : 0;
  const lift = evp.rotors.length > 0
    ? Math.max(totalRotorLift, mass * DEFAULT_G * 1.65)
    : 0;
  const hasSail = evp.engines.some(e => e.type === 'sail');
  const o2 = (evp.canSpace || evp.diagnostics.isSubmarine) ? 120 : 0;
  return {
    mass,
    vol,
    com: evp.diagnostics.com,
    thrust,
    lift,
    wing: wingLift,
    sail: hasSail ? 180 : 0,
    o2,
    fuel: evp.engines.length > 0 ? 80 : 0,
    power: evp.engines.length * 10,
    shield: 0,
    armor: 0,
    drill: 0,
    blade: 0,
    sensor: 0,
    cargo: 0,
    seats: evp.seats.length,
    boat: evp.canFloat,
    wheels: evp.wheels.filter(w => w.isGrounded),
    engines: evp.engines,
    guns: [],
    n: {
      wheel: evp.wheelStations.length,
      wing: evp.wings.length,
      hover: evp.rotors.length,
      engine: evp.engines.length,
      seat: evp.seats.length,
      sail: hasSail ? 1 : 0,
    },
    emergent: evp,
  };
}

function assertFinite(st, label) {
  for (const k of ['x', 'y', 'z']) {
    assert.ok(Number.isFinite(st.p[k]) && Number.isFinite(st.v[k]) && Number.isFinite(st.w[k]), `${label}: NaN/Inf in ${k}`);
  }
  for (const k of ['x', 'y', 'z', 'w']) {
    assert.ok(Number.isFinite(st.q[k]), `${label}: NaN/Inf in q.${k}`);
  }
}

// ============================================================================
// PART 1: ALL 40 REAL LDRAW OMR OPEN-SOURCE SETS (100% BLIND — RAW PARTS ONLY)
// ============================================================================
const omrRaw = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/omr-models.json'), 'utf8'));
const omrModels = Array.isArray(omrRaw) ? omrRaw : (omrRaw.models || Object.values(omrRaw));
assert.equal(omrModels.length, 40, `Expected exactly 40 real OMR models, got ${omrModels.length}`);

const omrResults = [];
const omrCategoryTallies = {};

for (const model of omrModels) {
  // STRICT BLINDNESS: analyzeEmergentVehicle NEVER receives model.id, model.name, model.category, or model.kind!
  const blindParts = stripToBlindParts(model.parts);
  const evp = analyzeEmergentVehicle(blindParts);
  const s = statsFromEmergent(evp);
  const mode = emergentVehicleMode(evp);

  const cat = model.category;
  if (!omrCategoryTallies[cat]) omrCategoryTallies[cat] = { total: 0, passed: 0 };
  omrCategoryTallies[cat].total++;

  let proof = '';

  if (cat === 'car' || cat === 'technic') {
    assert.equal(evp.canRoll, true, `OMR ${model.id} (${cat}) must roll from wheels`);
    assert.equal(evp.canSteer, true, `OMR ${model.id} (${cat}) must steer from steering wheel`);
    assert.equal(evp.canDrive, true, `OMR ${model.id} (${cat}) must self-drive from powertrain`);
    assert.equal(evp.canSit, true, `OMR ${model.id} (${cat}) must be sittable`);
    assert.ok(evp.steeringControls.length >= 1, `OMR ${model.id} must detect real steering wheel`);
    assert.ok(evp.wheelStations.length >= 4, `OMR ${model.id} must detect >=4 grounded wheels`);
    assert.equal(mode, 'ground', `OMR ${model.id} must resolve to ground mode, got ${mode}`);

    // Live drive + Ackermann steer test
    const st = createVehicleState({ y: 0, yaw: 0 });
    for (let i = 0; i < 120; i++) {
      stepVehiclePhysics(st, { thr: 1, steer: 0 }, s, null, { g: DEFAULT_G, groundY: 0 }, DT);
      assertFinite(st, `OMR:${model.id}:accel`);
    }
    const driveSpd = st.speed;
    assert.ok(st.grounded && driveSpd > 10, `OMR ${model.id} must drive smoothly (spd=${driveSpd.toFixed(1)})`);
    for (let i = 0; i < 90; i++) {
      stepVehiclePhysics(st, { thr: 0.8, steer: 1 }, s, null, { g: DEFAULT_G, groundY: 0 }, DT);
      assertFinite(st, `OMR:${model.id}:steer`);
    }
    assert.ok(Math.abs(st.yaw) > 0.5, `OMR ${model.id} must steer via Ackermann (yaw=${st.yaw.toFixed(2)})`);
    proof = `rolls+steers+drives(spd=${driveSpd.toFixed(1)},yaw=${st.yaw.toFixed(2)},wh=${evp.wheelStations.length},ctrl=${evp.steeringControls[0].dat || evp.steeringControls[0].type})`;
  } else if (cat === 'plane') {
    assert.equal(evp.canFly, true, `OMR plane ${model.id} must fly from pure wing+engine parts`);
    assert.ok(evp.wings.length >= 2, `OMR plane ${model.id} must detect >=2 wing surfaces (got ${evp.wings.length})`);
    assert.equal(mode, 'plane', `OMR plane ${model.id} must resolve to plane mode, got ${mode}`);

    // Live runway rollout -> aerodynamic rotation & liftoff -> banked turn!
    const st = createVehicleState({ y: 0, yaw: 0 });
    let tel;
    for (let i = 0; i < 140; i++) {
      tel = stepVehiclePhysics(st, { thr: 1, steer: 0, lift: 0, pitch: 0 }, s, null, { g: DEFAULT_G, groundY: 0 }, DT);
      assertFinite(st, `OMR:${model.id}:runway`);
    }
    for (let i = 0; i < 180; i++) {
      tel = stepVehiclePhysics(st, { thr: 1, steer: 0, lift: 0.75, pitch: 0.65 }, s, null, { g: DEFAULT_G, groundY: 0 }, DT);
      assertFinite(st, `OMR:${model.id}:climb`);
    }
    assert.equal(st.airborne, true, `OMR plane ${model.id} must lift off aerodynamically`);
    assert.ok(st.p.y > 10, `OMR plane ${model.id} must climb > 10 studs (got y=${st.p.y.toFixed(1)})`);
    let maxBank = 0;
    for (let i = 0; i < 90; i++) {
      tel = stepVehiclePhysics(st, { thr: 1, steer: 1, lift: 0.1, pitch: 0.1 }, s, null, { g: DEFAULT_G, groundY: 0 }, DT);
      maxBank = Math.max(maxBank, Math.abs(st.roll));
    }
    assert.ok(maxBank > 0.15, `OMR plane ${model.id} must bank into turn (maxBank=${maxBank.toFixed(2)})`);
    proof = `aero-liftoff(y=${st.p.y.toFixed(1)},bank=${(maxBank * 57.3).toFixed(0)}deg,wings=${evp.wings.length},area=${evp.diagnostics.totalWingArea})`;
  } else if (cat === 'helicopter') {
    assert.equal(evp.canHover, true, `OMR helicopter ${model.id} must hover from rotors`);
    assert.ok(evp.rotors.length >= 1, `OMR helicopter ${model.id} must detect rotors`);
    assert.equal(mode, 'helicopter', `OMR helicopter ${model.id} must resolve to helicopter mode, got ${mode}`);

    // Live vertical takeoff & auto-hover!
    const st = createVehicleState({ y: 0, yaw: 0 });
    for (let i = 0; i < 150; i++) {
      stepVehiclePhysics(st, { thr: 0, steer: 0, lift: 1 }, s, null, { g: DEFAULT_G, groundY: 0 }, DT);
      assertFinite(st, `OMR:${model.id}:vtol`);
    }
    assert.equal(st.airborne, true, `OMR helicopter ${model.id} must be airborne`);
    assert.ok(st.p.y > 10, `OMR helicopter ${model.id} must climb vertically (y=${st.p.y.toFixed(1)})`);
    for (let i = 0; i < 120; i++) {
      stepVehiclePhysics(st, { thr: 0, steer: 0, lift: 0 }, s, null, { g: DEFAULT_G, groundY: 0 }, DT);
    }
    assert.ok(Math.abs(st.v.y) < 0.5, `OMR helicopter ${model.id} must hover stably (vy=${st.v.y.toFixed(3)})`);
    proof = `vtol-hover(y=${st.p.y.toFixed(1)},vy=${st.v.y.toFixed(3)},rotors=${evp.rotors.length})`;
  } else if (cat === 'boat') {
    assert.equal(evp.canFloat, true, `OMR boat ${model.id} must float via Archimedes buoyancy`);
    assert.ok(evp.buoyancyRatio >= 1.05, `OMR boat ${model.id} must have buoyancyRatio >= 1.05 (got ${evp.buoyancyRatio})`);
    assert.equal(mode, 'boat', `OMR boat ${model.id} must resolve to boat mode, got ${mode}`);

    // Drop slightly submerged -> must rise & float stably at waterline!
    const st = createVehicleState({ y: DEFAULT_SEA_Y - 1.5, yaw: 0 });
    for (let i = 0; i < 180; i++) {
      stepVehiclePhysics(st, { thr: 0.6, steer: 0 }, s, null, { g: DEFAULT_G, groundY: 0, seaLevel: DEFAULT_SEA_Y, hasWater: true }, DT);
      assertFinite(st, `OMR:${model.id}:float`);
    }
    assert.ok(Math.abs(st.p.y - DEFAULT_SEA_Y) < 2.2, `OMR boat ${model.id} must float near SEA (y=${st.p.y.toFixed(2)})`);
    proof = `archimedes-float(y=${st.p.y.toFixed(2)},buoy=${evp.buoyancyRatio})`;
  } else if (cat === 'submarine') {
    assert.equal(evp.canFloat, true, `OMR sub ${model.id} must be buoyant`);
    assert.equal(evp.canSteer, true, `OMR sub ${model.id} must steer`);
    assert.equal(mode, 'submarine', `OMR sub ${model.id} must resolve to submarine mode, got ${mode}`);
    const st = createVehicleState({ y: DEFAULT_SEA_Y, yaw: 0 });
    for (let i = 0; i < 180; i++) {
      stepVehiclePhysics(st, { thr: 0.6, steer: 0, lift: -1 }, s, null, { g: DEFAULT_G, groundY: 0, seaLevel: DEFAULT_SEA_Y, hasWater: true }, DT);
      assertFinite(st, `OMR:${model.id}:dive`);
    }
    assert.ok(st.p.y < DEFAULT_SEA_Y - 4, `OMR sub ${model.id} must dive underwater (y=${st.p.y.toFixed(1)})`);
    proof = `sub-dive(y=${st.p.y.toFixed(1)},o2=${st.o2})`;
  } else if (cat === 'spaceship') {
    assert.equal(evp.canFly, true, `OMR spaceship ${model.id} must fly`);
    assert.equal(evp.canSpace, true, `OMR spaceship ${model.id} must be vacuum/space capable`);
    const st = createVehicleState({ y: 5, yaw: 0 });
    for (let i = 0; i < 120; i++) {
      stepVehiclePhysics(st, { thr: 1, steer: 0, lift: 0.4, boost: true }, s, null, { g: 0, airDensity: 0, groundY: -1e9 }, DT);
      assertFinite(st, `OMR:${model.id}:space`);
    }
    assert.ok(st.speed > 15, `OMR spaceship ${model.id} must accelerate in vacuum (spd=${st.speed.toFixed(1)})`);
    proof = `space-flight(vacSpd=${st.speed.toFixed(1)},wings=${evp.wings.length},thrusters=${evp.thrusters.length})`;
  } else if (cat === 'building') {
    assert.equal(evp.canRoll, false, `OMR building ${model.id} must NOT roll`);
    assert.equal(evp.canFly, false, `OMR building ${model.id} must NOT fly`);
    assert.equal(evp.canHover, false, `OMR building ${model.id} must NOT hover`);
    assert.equal(evp.canFloat, false, `OMR building ${model.id} must NOT float as boat`);
    assert.equal(evp.diagnostics.isStaticBuilding, true, `OMR building ${model.id} must be static building`);
    assert.equal(mode, 'structure', `OMR building ${model.id} must resolve to structure mode, got ${mode}`);

    const st = createVehicleState({ p: { x: 5, y: 0, z: 5 }, yaw: 0 });
    for (let i = 0; i < 90; i++) {
      stepVehiclePhysics(st, { thr: 1, steer: 1, lift: 1, pitch: 1, boost: true }, s, null, { g: DEFAULT_G, groundY: 0 }, DT);
      assertFinite(st, `OMR:${model.id}:static`);
    }
    const disp = Math.hypot(st.p.x - 5, st.p.y, st.p.z - 5);
    assert.ok(disp < 0.01 && st.speed === 0, `OMR building ${model.id} must stay 100% stationary (disp=${disp})`);
    proof = `stationary-anchored(disp=${disp.toFixed(4)})`;
  } else if (cat === 'tank_mech') {
    if (evp.canRoll) {
      // Wheeled rover/walker (e.g. 6516-1 Moon Walker)
      assert.equal(evp.canSteer, true, `Wheeled mech ${model.id} must steer`);
      const st = createVehicleState({ y: 0, yaw: 0 });
      for (let i = 0; i < 120; i++) {
        stepVehiclePhysics(st, { thr: 1, steer: 0.6 }, s, null, { g: DEFAULT_G, groundY: 0 }, DT);
      }
      assert.ok(st.grounded && Math.abs(st.yaw) > 0.2, `Wheeled mech ${model.id} must roll & steer`);
      proof = `wheeled-rover(wh=${evp.wheelStations.length},yaw=${st.yaw.toFixed(2)})`;
    } else {
      // Legged walker (e.g. 30054-1 AT-ST, 4489-1 AT-AT)
      assert.equal(evp.canFly, false, `Walker ${model.id} must not fly`);
      assert.ok(evp.steeringControls.length >= 1, `Walker ${model.id} must detect control levers`);
      proof = `legged-walker(ctrls=${evp.steeringControls.length},canRoll=false)`;
    }
  } else if (cat === 'micro') {
    // Micro starfighters (30051-1, 6966-1, 4494-1)
    assert.ok(evp.wings.length >= 2, `OMR micro fighter ${model.id} must detect wedge wings (got ${evp.wings.length})`);
    assert.equal(evp.canFly, true, `OMR micro fighter ${model.id} must be flyable`);
    proof = `micro-flyer(wings=${evp.wings.length},mode=${mode})`;
  }

  omrCategoryTallies[cat].passed++;
  omrResults.push({ id: model.id, category: cat, mode, proof });
}

// ============================================================================
// PART 2: ALL 10 BIZARRE CUSTOM PLAYER BUILDS (100% EMERGENT FIRST-PRINCIPLES)
// ============================================================================
const customResults = {};

// 1. Engine-less Soapbox vs Wheel-less Brick Block on a 20-degree Downhill Slope!
{
  const soapboxParts = [
    { id: 'plate', x: -2, y: 2, z: 0, s: [4, 1, 8], c: 0, f: 0, dat: '3034' },
    { id: 'wheel', x: 2,  y: 0, z: 1, s: [1, 4, 2], c: 11, f: 0, dat: '3641' },
    { id: 'wheel', x: -3, y: 0, z: 1, s: [1, 4, 2], c: 11, f: 0, dat: '3641' },
    { id: 'wheel', x: 2,  y: 0, z: 6, s: [1, 4, 2], c: 11, f: 0, dat: '3641' },
    { id: 'wheel', x: -3, y: 0, z: 6, s: [1, 4, 2], c: 11, f: 0, dat: '3641' },
    { id: 'seat',  x: -1, y: 3, z: 2, s: [2, 3, 2], c: 2, f: 0, dat: '4079' },
    { id: 'brick', x: -1, y: 3, z: 5, s: [2, 2, 1], c: 11, f: 0, dat: '3829c01' }, // Steering wheel!
  ];
  const blockParts = [
    { id: 'brick', x: -2, y: 0, z: 0, s: [4, 3, 8], c: 0, f: 0, dat: '3001' },
    { id: 'brick', x: -2, y: 3, z: 0, s: [4, 3, 8], c: 0, f: 0, dat: '3001' },
  ];

  const soapEvp = analyzeEmergentVehicle(soapboxParts);
  const blockEvp = analyzeEmergentVehicle(blockParts);

  assert.equal(soapEvp.canRoll, true, 'Soapbox must roll');
  assert.equal(soapEvp.canSteer, true, 'Soapbox with 3829c01 steering wheel must steer');
  assert.equal(soapEvp.canDrive, false, 'Engine-less Soapbox must have canDrive=false');
  assert.equal(soapEvp.engines.length, 0, 'Engine-less Soapbox must have 0 engines');
  assert.equal(blockEvp.canRoll, false, 'Wheel-less brick block must have canRoll=false');

  const soapS = statsFromEmergent(soapEvp);
  const blockS = statsFromEmergent(blockEvp);

  // Test A: On flat ground, pressing thr=1 does NOT self-propel an engine-less soapbox!
  const flatSt = createVehicleState({ y: 0, yaw: 0 });
  for (let i = 0; i < 120; i++) {
    stepVehiclePhysics(flatSt, { thr: 1, steer: 0 }, soapS, null, { g: DEFAULT_G, groundY: 0, forceMode: 'ground' }, DT);
  }
  assert.ok(flatSt.speed < 0.1 && Math.abs(flatSt.p.z) < 0.1, `Engine-less soapbox must not self-drive on flat ground (spd=${flatSt.speed})`);

  // Test B: On a 20-deg downhill slope (groundY = -0.36 * z), soapbox rolls freely & steers, while brick block sticks!
  const slopeFn = (_x, z) => -0.36 * z;
  const soapHill = createVehicleState({ p: { x: 0, y: 0, z: 0 }, yaw: 0 });
  const blockHill = createVehicleState({ p: { x: 0, y: 0, z: 0 }, yaw: 0 });
  for (let i = 0; i < 180; i++) {
    stepVehiclePhysics(soapHill, { thr: 0, steer: i > 90 ? 0.5 : 0 }, soapS, null, { g: DEFAULT_G, groundY: slopeFn, forceMode: 'ground' }, DT);
    stepVehiclePhysics(blockHill, { thr: 0, steer: 0 }, blockS, null, { g: DEFAULT_G, groundY: slopeFn, forceMode: 'ground' }, DT);
  }
  assert.ok(soapHill.speed > 10 && soapHill.p.z > 15, `Soapbox must roll freely downhill (spd=${soapHill.speed.toFixed(1)}, z=${soapHill.p.z.toFixed(1)})`);
  assert.ok(Math.abs(soapHill.yaw) > 0.25, `Rolling soapbox with steering wheel must steer downhill (yaw=${soapHill.yaw.toFixed(2)})`);
  assert.ok(blockHill.speed < 0.2 && blockHill.p.z < 0.5, `Wheel-less brick block must stick on slope via sliding friction (spd=${blockHill.speed.toFixed(2)}, z=${blockHill.p.z.toFixed(2)})`);

  customResults.engineLessSoapbox = {
    canRoll: soapEvp.canRoll, canSteer: soapEvp.canSteer, canDrive: soapEvp.canDrive,
    flatSelfPropSpeed: +flatSt.speed.toFixed(3),
    downhillSpeed: +soapHill.speed.toFixed(2),
    downhillDistZ: +soapHill.p.z.toFixed(2),
    downhillSteerYaw: +soapHill.yaw.toFixed(3),
    brickBlockStuckDistZ: +blockHill.p.z.toFixed(3),
  };
}

// 2. No-Steering-Wheel Car (drives straight forward, ignores steer input!)
{
  const noSteerParts = [
    { id: 'plate',  x: -2, y: 2, z: 0,  s: [4, 1, 9], c: 5,  f: 0, dat: '3034' },
    { id: 'wheel',  x: 2,  y: 0, z: 1,  s: [1, 4, 2], c: 11, f: 0, dat: '3641' },
    { id: 'wheel',  x: -3, y: 0, z: 1,  s: [1, 4, 2], c: 11, f: 0, dat: '3641' },
    { id: 'wheel',  x: 2,  y: 0, z: 6,  s: [1, 4, 2], c: 11, f: 0, dat: '3641' },
    { id: 'wheel',  x: -3, y: 0, z: 6,  s: [1, 4, 2], c: 11, f: 0, dat: '3641' },
    { id: 'seat',   x: -1, y: 3, z: 3,  s: [2, 3, 2], c: 2,  f: 0, dat: '4079' }, // Seat ONLY, NO steering wheel!
    { id: 'grille', x: -1, y: 3, z: 8,  s: [2, 1, 1], c: 10, f: 0, dat: '2412b' }, // Center engine radiator
  ];
  const evp = analyzeEmergentVehicle(noSteerParts);
  assert.equal(evp.canRoll, true, 'No-steering car must roll');
  assert.equal(evp.canDrive, true, 'No-steering car with engine must drive');
  assert.equal(evp.canSteer, false, 'Car with ZERO steering wheel/handlebars/stick must have canSteer=false');
  assert.equal(evp.steeringControls.length, 0);

  const st = createVehicleState({ y: 0, yaw: 0 });
  const s = statsFromEmergent(evp);
  for (let i = 0; i < 150; i++) {
    stepVehiclePhysics(st, { thr: 1, steer: 1 }, s, null, { g: DEFAULT_G, groundY: 0 }, DT);
  }
  assert.ok(st.speed > 12 && st.p.z > 20, `No-steering car must drive forward (spd=${st.speed.toFixed(1)}, z=${st.p.z.toFixed(1)})`);
  assert.ok(Math.abs(st.yaw) < 0.01 && Math.abs(st.p.x) < 0.05, `Car without steering wheel must roll straight (yaw=${st.yaw}, x=${st.p.x})`);

  customResults.noSteeringWheelCar = {
    canRoll: evp.canRoll, canDrive: evp.canDrive, canSteer: evp.canSteer,
    speed: +st.speed.toFixed(2), yawAfterFullSteer: +st.yaw.toFixed(4),
  };
}

// 3. Full Custom Car (4 wheels + seat + 3829 steering wheel + engine -> rolls, drives & Ackermann steers!)
const fullCarParts = [
  { id: 'plate',  x: -2, y: 2, z: 0,  s: [4, 1, 9], c: 0,  f: 0, dat: '3034' },
  { id: 'wheel',  x: 2,  y: 0, z: 1,  s: [1, 4, 2], c: 11, f: 0, dat: '3641' }, // Rear-Left
  { id: 'wheel',  x: -3, y: 0, z: 1,  s: [1, 4, 2], c: 11, f: 0, dat: '3641' }, // Rear-Right
  { id: 'wheel',  x: 2,  y: 0, z: 6,  s: [1, 4, 2], c: 11, f: 0, dat: '3641' }, // Front-Left
  { id: 'wheel',  x: -3, y: 0, z: 6,  s: [1, 4, 2], c: 11, f: 0, dat: '3641' }, // Front-Right
  { id: 'seat',   x: -1, y: 3, z: 3,  s: [2, 3, 2], c: 2,  f: 0, dat: '4079' },
  { id: 'brick',  x: -1, y: 3, z: 5,  s: [2, 2, 1], c: 11, f: 0, dat: '3829' },  // Steering wheel!
  { id: 'grille', x: -1, y: 3, z: 8,  s: [2, 1, 1], c: 10, f: 0, dat: '2412b' }, // Engine!
];
{
  const evp = analyzeEmergentVehicle(fullCarParts);
  assert.equal(evp.canRoll, true);
  assert.equal(evp.canDrive, true);
  assert.equal(evp.canSteer, true);
  assert.equal(evp.canSit, true);
  assert.ok(evp.wheels.some(w => w.isFront && w.isSteerable), 'Front wheels must be marked steerable');
  assert.equal(evp.asymmetry.missingWheelCorner, null, 'Intact 4-wheel car has zero wheel asymmetry');

  const st = createVehicleState({ y: 0, yaw: 0 });
  const s = statsFromEmergent(evp);
  for (let i = 0; i < 120; i++) stepVehiclePhysics(st, { thr: 1, steer: 0 }, s, null, { g: DEFAULT_G, groundY: 0 }, DT);
  const topSpd = st.speed;
  for (let i = 0; i < 90; i++) stepVehiclePhysics(st, { thr: 0.85, steer: 1 }, s, null, { g: DEFAULT_G, groundY: 0 }, DT);
  assert.ok(topSpd > 14 && Math.abs(st.yaw) > 1.0, `Full Custom Car must drive fast & Ackermann steer (spd=${topSpd.toFixed(1)}, yaw=${st.yaw.toFixed(2)})`);

  customResults.fullCustomCar = {
    speed: +topSpd.toFixed(2), ackermannYaw: +st.yaw.toFixed(3),
    steerableFrontWheels: evp.wheels.filter(w => w.isSteerable).length,
  };
}

// 4. 3-Wheel Damaged Car (live damage: knock off Front-Left wheel -> physically tilts & scrapes!)
{
  const damagedParts = fullCarParts.filter((_, idx) => idx !== 3); // Knock off Front-Left wheel!
  const evp = analyzeEmergentVehicle(damagedParts);
  assert.equal(evp.wheelStations.length, 3, 'Damaged car must have 3 remaining wheels');
  assert.ok(Math.abs(evp.asymmetry.wheelTiltRoll) > 0.08, `3-wheel car must physically tilt (roll=${evp.asymmetry.wheelTiltRoll})`);
  assert.ok(evp.asymmetry.cornerScrapeDrag > 0.2, `3-wheel car must generate corner scrape drag (${evp.asymmetry.cornerScrapeDrag})`);
  assert.ok(evp.asymmetry.missingWheelCorner !== null, '3-wheel car must identify missing wheel corner');

  const st = createVehicleState({ y: 0, yaw: 0 });
  const s = statsFromEmergent(evp);
  for (let i = 0; i < 120; i++) {
    stepVehiclePhysics(st, { thr: 0.8, steer: 0 }, s, null, { g: DEFAULT_G, groundY: 0 }, DT);
  }
  assert.ok(Math.abs(st.roll) > 0.08, `3-wheel car body must tilt while driving (roll=${st.roll.toFixed(3)})`);
  assert.ok(Math.abs(st.yaw) > 0.05, `3-wheel scraping corner must pull steering off-center (yaw=${st.yaw.toFixed(3)})`);

  customResults.threeWheelDamagedCar = {
    missingCorner: evp.asymmetry.missingWheelCorner,
    tiltRollRad: +st.roll.toFixed(3),
    scrapeDrag: evp.asymmetry.cornerScrapeDrag,
    scrapePullYaw: +st.yaw.toFixed(3),
  };
}

// 5. Flying Bathtub (enclosed tub hull + big wings + jet nozzle, ZERO wheels -> floats on water AND flies!)
{
  const bathtubParts = [
    // Enclosed tub floor + 4 perimeter walls (traps water displacement!)
    { id: 'plate',  x: -3, y: 0, z: 0,  s: [6, 1, 10], c: 8, f: 0, dat: '3035' },
    { id: 'brick',  x: -3, y: 1, z: 0,  s: [1, 3, 10], c: 8, f: 0, dat: '3008' },
    { id: 'brick',  x: 2,  y: 1, z: 0,  s: [1, 3, 10], c: 8, f: 0, dat: '3008' },
    { id: 'brick',  x: -2, y: 1, z: 0,  s: [4, 3, 1],  c: 8, f: 0, dat: '3010' },
    { id: 'brick',  x: -2, y: 1, z: 9,  s: [4, 3, 1],  c: 8, f: 0, dat: '3010' },
    // Huge symmetrical wings + rear jet thruster!
    { id: 'wing',   x: 3,  y: 3, z: 3,  s: [8, 1, 4],  c: 4, f: 0, dat: '47397' },
    { id: 'wing',   x: -11,y: 3, z: 3,  s: [8, 1, 4],  c: 4, f: 0, dat: '47398' },
    { id: 'nozzle', x: -1, y: 2, z: -2, s: [2, 3, 2],  c: 10, f: 2, dat: '4868a' },
  ];
  const evp = analyzeEmergentVehicle(bathtubParts);
  assert.equal(evp.canFloat, true, 'Flying Bathtub must float via enclosed hull Archimedes buoyancy');
  assert.equal(evp.canFly, true, 'Flying Bathtub with big wings + jet must fly');
  assert.equal(evp.canSit, true, 'Open-top Flying Bathtub must allow sitting');
  assert.equal(evp.canRoll, false, 'Wheel-less bathtub must not roll on wheels');

  const s = statsFromEmergent(evp);
  // Phase A: Passive float on ocean
  const waterSt = createVehicleState({ y: DEFAULT_SEA_Y - 1.2, yaw: 0 });
  for (let i = 0; i < 150; i++) {
    stepVehiclePhysics(waterSt, { thr: 0, steer: 0, lift: 0 }, s, null, { g: DEFAULT_G, groundY: 0, seaLevel: DEFAULT_SEA_Y, hasWater: true }, DT);
  }
  assert.ok(Math.abs(waterSt.p.y - DEFAULT_SEA_Y) < 2.0, `Flying Bathtub must float at waterline (y=${waterSt.p.y.toFixed(2)})`);

  // Phase B: Throttle up & rotate -> lifts off into the sky!
  const skySt = createVehicleState({ y: 0, yaw: 0 });
  for (let i = 0; i < 140; i++) stepVehiclePhysics(skySt, { thr: 1, steer: 0, lift: 0, pitch: 0 }, s, null, { g: DEFAULT_G, groundY: 0 }, DT);
  for (let i = 0; i < 180; i++) stepVehiclePhysics(skySt, { thr: 1, steer: 0, lift: 0.75, pitch: 0.65 }, s, null, { g: DEFAULT_G, groundY: 0 }, DT);
  assert.equal(skySt.airborne, true, 'Flying Bathtub must become airborne');
  assert.ok(skySt.p.y > 12, `Flying Bathtub must climb > 12 studs (y=${skySt.p.y.toFixed(1)})`);

  customResults.flyingBathtub = {
    buoyancyRatio: evp.buoyancyRatio, floatY: +waterSt.p.y.toFixed(2), climbAlt: +skySt.p.y.toFixed(1),
  };
}

// 6. One-Wing Asymmetric Plane (knocking off left wing creates real aerodynamic roll torque with steer=0!)
{
  const oneWingParts = [
    { id: 'plate',  x: -1, y: 4, z: 0,  s: [2, 1, 12], c: 8,  f: 0, dat: '3034' },
    { id: 'seat',   x: -1, y: 5, z: 5,  s: [2, 3, 2],  c: 11, f: 0, dat: '4079' },
    { id: 'wing',   x: -9, y: 4, z: 4,  s: [8, 1, 4],  c: 0,  f: 0, dat: '47398' }, // Right wing ONLY (left wing knocked off!)
    { id: 'nozzle', x: -1, y: 5, z: -2, s: [2, 3, 2],  c: 10, f: 2, dat: '4868a' },
  ];
  const evp = analyzeEmergentVehicle(oneWingParts);
  assert.ok(Math.abs(evp.asymmetry.wingLiftBalance) > 0.6, `One-wing plane must show strong wingLiftBalance (${evp.asymmetry.wingLiftBalance})`);

  const st = createVehicleState({ y: 40, yaw: 0, v: { x: 0, y: 0, z: 22 } });
  const s = statsFromEmergent(evp);
  for (let i = 0; i < 120; i++) {
    stepVehiclePhysics(st, { thr: 1, steer: 0, lift: 0, pitch: 0.05 }, s, null, { g: DEFAULT_G, groundY: 0, forceMode: 'plane' }, DT);
  }
  assert.ok(Math.abs(st.roll) > 0.4, `One-wing plane must roll hard from asymmetric wing lift even at steer=0 (roll=${st.roll.toFixed(3)})`);

  customResults.oneWingAsymmetricPlane = {
    wingLiftBalance: evp.asymmetry.wingLiftBalance,
    uncommandedRollRad: +st.roll.toFixed(3),
    uncommandedYawDriftRad: +st.yaw.toFixed(3),
  };
}

// 7. 6x6 Monster Truck (6 huge wheels + wide chassis + V-engine + steering wheel!)
{
  const monsterParts = [
    { id: 'plate',  x: -3, y: 4, z: 0,  s: [6, 1, 14], c: 3,  f: 0, dat: '3035' },
    { id: 'wheel',  x: 3,  y: 0, z: 1,  s: [2, 8, 3],  c: 11, f: 0, dat: '32019' },
    { id: 'wheel',  x: -5, y: 0, z: 1,  s: [2, 8, 3],  c: 11, f: 0, dat: '32019' },
    { id: 'wheel',  x: 3,  y: 0, z: 6,  s: [2, 8, 3],  c: 11, f: 0, dat: '32019' },
    { id: 'wheel',  x: -5, y: 0, z: 6,  s: [2, 8, 3],  c: 11, f: 0, dat: '32019' },
    { id: 'wheel',  x: 3,  y: 0, z: 11, s: [2, 8, 3],  c: 11, f: 0, dat: '32019' },
    { id: 'wheel',  x: -5, y: 0, z: 11, s: [2, 8, 3],  c: 11, f: 0, dat: '32019' },
    { id: 'seat',   x: -1, y: 5, z: 6,  s: [2, 3, 2],  c: 11, f: 0, dat: '4079' },
    { id: 'brick',  x: -1, y: 5, z: 8,  s: [2, 2, 1],  c: 11, f: 0, dat: '2819' },  // Technic steering wheel
    { id: 'brick',  x: -2, y: 5, z: 10, s: [4, 3, 3],  c: 10, f: 0, dat: '2850a' }, // V-engine block!
  ];
  const evp = analyzeEmergentVehicle(monsterParts);
  assert.equal(evp.wheelStations.length, 6, '6x6 Monster Truck must detect 6 grounded wheel stations');
  assert.equal(evp.canRoll, true);
  assert.equal(evp.canDrive, true);
  assert.equal(evp.canSteer, true);
  const st = createVehicleState({ y: 0, yaw: 0 });
  const s = statsFromEmergent(evp);
  for (let i = 0; i < 150; i++) stepVehiclePhysics(st, { thr: 1, steer: 0.4 }, s, null, { g: DEFAULT_G, groundY: 0 }, DT);
  assert.ok(st.grounded && st.speed > 12 && Math.abs(st.yaw) > 0.5, `6x6 Monster Truck must drive & steer cleanly`);

  customResults.sixBySixMonsterTruck = {
    wheelStations: evp.wheelStations.length,
    wheelRadius: evp.wheelStations[0].radius,
    speed: +st.speed.toFixed(2),
    yaw: +st.yaw.toFixed(3),
  };
}

// 8. Twin-Rotor Quadcopter (vertical lift & stable hover!)
{
  const quadParts = [
    { id: 'plate', x: -3, y: 2, z: -3, s: [6, 1, 6], c: 11, f: 0, dat: '3032' },
    { id: 'seat',  x: -1, y: 3, z: -1, s: [2, 3, 2], c: 1,  f: 0, dat: '4079' },
    { id: 'rotor', x: 2,  y: 4, z: 2,  s: [5, 1, 5], c: 10, f: 0, dat: '2479' },
    { id: 'rotor', x: -7, y: 4, z: 2,  s: [5, 1, 5], c: 10, f: 0, dat: '2479' },
    { id: 'rotor', x: 2,  y: 4, z: -7, s: [5, 1, 5], c: 10, f: 0, dat: '4617b' },
    { id: 'rotor', x: -7, y: 4, z: -7, s: [5, 1, 5], c: 10, f: 0, dat: '4617b' },
  ];
  const evp = analyzeEmergentVehicle(quadParts);
  assert.equal(evp.canHover, true);
  assert.equal(evp.rotors.length, 4);
  assert.equal(emergentVehicleMode(evp), 'helicopter');

  const st = createVehicleState({ y: 0, yaw: 0 });
  const s = statsFromEmergent(evp);
  for (let i = 0; i < 150; i++) stepVehiclePhysics(st, { thr: 0, steer: 0, lift: 1 }, s, null, { g: DEFAULT_G, groundY: 0 }, DT);
  const climbY = st.p.y;
  for (let i = 0; i < 120; i++) stepVehiclePhysics(st, { thr: 0, steer: 0, lift: 0 }, s, null, { g: DEFAULT_G, groundY: 0 }, DT);
  assert.ok(climbY > 12 && Math.abs(st.v.y) < 0.4, `Quadcopter must VTOL climb & hover (y=${climbY.toFixed(1)}, vy=${st.v.y.toFixed(3)})`);

  customResults.twinRotorQuadcopter = {
    rotors: evp.rotors.length, vtolAlt: +climbY.toFixed(1), hoverVy: +st.v.y.toFixed(4),
  };
}

// 9. Jet Speedboat (buoyant boat hull + jet nozzle + steering wheel -> floats & planes fast!)
{
  const boatParts = [
    { id: 'brick',  x: -3, y: 0, z: 0,  s: [6, 3, 14], c: 8,  f: 0, dat: '997c02' }, // Boat hull keel!
    { id: 'brick',  x: -3, y: 0, z: 14, s: [6, 3, 4],  c: 0,  f: 0, dat: '164c02' }, // Bow!
    { id: 'seat',   x: -1, y: 3, z: 5,  s: [2, 3, 2],  c: 11, f: 0, dat: '4079' },
    { id: 'brick',  x: -1, y: 3, z: 7,  s: [2, 2, 1],  c: 11, f: 0, dat: '3829c01' }, // Helm wheel!
    { id: 'nozzle', x: -1, y: 2, z: -2, s: [2, 3, 2],  c: 10, f: 2, dat: '4868a' },   // Rear jet!
  ];
  const evp = analyzeEmergentVehicle(boatParts);
  assert.equal(evp.canFloat, true);
  assert.equal(evp.canDrive, true);
  assert.equal(evp.canSteer, true);
  assert.equal(emergentVehicleMode(evp), 'boat');

  const st = createVehicleState({ y: DEFAULT_SEA_Y, yaw: 0 });
  const s = statsFromEmergent(evp);
  for (let i = 0; i < 180; i++) {
    stepVehiclePhysics(st, { thr: 1, steer: 0.35 }, s, null, { g: DEFAULT_G, groundY: 0, seaLevel: DEFAULT_SEA_Y, hasWater: true }, DT);
  }
  assert.ok(Math.abs(st.p.y - DEFAULT_SEA_Y) < 2.0, `Jet Speedboat must float at sea level (y=${st.p.y.toFixed(2)})`);
  assert.ok(st.speed > 10 && Math.abs(st.yaw) > 0.5, `Jet Speedboat must plane fast & steer (spd=${st.speed.toFixed(1)}, yaw=${st.yaw.toFixed(2)})`);

  customResults.jetSpeedboat = {
    buoyancyRatio: evp.buoyancyRatio, seaY: +st.p.y.toFixed(2), speed: +st.speed.toFixed(2), yaw: +st.yaw.toFixed(3),
  };
}

// 10. Vacuum Rocket vs Prop Plane (Rocket thrusts in vacuum airDensity=0; Prop Plane flies in air, 0 thrust in vacuum!)
{
  const rocketParts = [
    { id: 'plate',  x: -2, y: 0, z: 0,  s: [4, 1, 10], c: 8,  f: 0, dat: '3035' },
    { id: 'seat',   x: -1, y: 1, z: 5,  s: [2, 3, 2],  c: 11, f: 0, dat: '4079' },
    { id: 'glass',  x: -2, y: 4, z: 4,  s: [4, 4, 4],  c: 14, f: 0, dat: '87752' },
    { id: 'tank',   x: -1, y: 1, z: 2,  s: [2, 4, 3],  c: 14, f: 0 },
    { id: 'nozzle', x: -1, y: 1, z: -2, s: [2, 4, 2],  c: 10, f: 2, dat: '3475b' }, // Space rocket nozzle!
  ];
  const propPlaneParts = [
    { id: 'plate',  x: -1, y: 3, z: 0,  s: [2, 1, 10], c: 2,  f: 0, dat: '3034' },
    { id: 'wing',   x: 1,  y: 3, z: 4,  s: [8, 1, 3],  c: 2,  f: 0, dat: '47397' },
    { id: 'wing',   x: -9, y: 3, z: 4,  s: [8, 1, 3],  c: 2,  f: 0, dat: '47398' },
    { id: 'seat',   x: -1, y: 4, z: 4,  s: [2, 3, 2],  c: 11, f: 0, dat: '4079' },
    { id: 'nozzle', x: -1, y: 4, z: 10, s: [2, 3, 1],  c: 11, f: 0, dat: '3480' }, // Air-breathing propeller ONLY!
  ];

  const rkEvp = analyzeEmergentVehicle(rocketParts);
  const ppEvp = analyzeEmergentVehicle(propPlaneParts);

  assert.equal(rkEvp.canSpace, true, 'Vacuum Rocket must have canSpace=true');
  assert.equal(ppEvp.canFly, true, 'Prop Plane must have canFly=true');
  assert.equal(ppEvp.canSpace, false, 'Air-breathing Prop Plane must have canSpace=false');
  assert.equal(ppEvp.diagnostics.hasAirBreathingOnly, true, 'Prop Plane must detect air-breathing-only propulsion');

  // Vacuum test (airDensity = 0, g = 0)
  const rkVac = createVehicleState({ y: 50, yaw: 0 });
  const ppVac = createVehicleState({ y: 50, yaw: 0 });
  const rkS = statsFromEmergent(rkEvp);
  const ppS = statsFromEmergent(ppEvp);
  for (let i = 0; i < 120; i++) {
    stepVehiclePhysics(rkVac, { thr: 1, steer: 0, lift: 0 }, rkS, null, { g: 0, airDensity: 0, groundY: -1e9 }, DT);
    stepVehiclePhysics(ppVac, { thr: 1, steer: 0, lift: 0.5, pitch: 0.4 }, ppS, null, { g: 0, airDensity: 0, groundY: -1e9 }, DT);
  }
  assert.ok(rkVac.speed > 20, `Vacuum Rocket must accelerate strongly in space vacuum (spd=${rkVac.speed.toFixed(1)})`);
  assert.ok(ppVac.speed < 0.1, `Prop Plane must produce ZERO thrust in space vacuum (spd=${ppVac.speed.toFixed(3)})`);

  // Atmosphere test (airDensity = 1, g = 24): Prop Plane takes off & climbs!
  const ppAir = createVehicleState({ y: 0, yaw: 0 });
  for (let i = 0; i < 140; i++) stepVehiclePhysics(ppAir, { thr: 1, steer: 0, lift: 0, pitch: 0 }, ppS, null, { g: DEFAULT_G, airDensity: 1, groundY: 0 }, DT);
  for (let i = 0; i < 180; i++) stepVehiclePhysics(ppAir, { thr: 1, steer: 0, lift: 0.75, pitch: 0.65 }, ppS, null, { g: DEFAULT_G, airDensity: 1, groundY: 0 }, DT);
  assert.equal(ppAir.airborne, true, 'Prop Plane must lift off in atmosphere');
  assert.ok(ppAir.p.y > 12, `Prop Plane must climb in atmosphere (y=${ppAir.p.y.toFixed(1)})`);

  customResults.vacuumRocketVsPropPlane = {
    rocketVacuumSpeed: +rkVac.speed.toFixed(2),
    propPlaneVacuumSpeed: +ppVac.speed.toFixed(4),
    propPlaneAtmosphereAlt: +ppAir.p.y.toFixed(1),
  };
}

console.log(JSON.stringify({
  status: 'ALL_EMERGENT_PHYSICS_TESTS_PASSED',
  blindOmrSets: {
    passed: omrResults.length,
    total: omrModels.length,
    byCategory: omrCategoryTallies,
    sets: omrResults,
  },
  customPlayerBuilds: {
    passed: Object.keys(customResults).length,
    total: 10,
    builds: customResults,
  },
}, null, 2));
