// Everbrick True Fixed-Wing Plane Aerodynamics, Multi-Mode Vehicle Physics,
// First-Principles Emergent Part-Derived Physics & All-24-Part Functionality Engine.
//
// Pure ES module: works identically in the Three.js browser runtime (`Rig.update(dt)`
// with THREE.Vector3 / THREE.Quaternion) AND in headless Node.js physics/regression
// tests without WebGL or Three.js. Hooks optional native WASM `eb_evp_*` exports
// when present in `everbrick.wasm`, with an identical pure-JS implementation.

import { engine, wasmReady, wasmBuf } from './kernel.js';

export const DEFAULT_G = 24;
export const DEFAULT_SEA_Y = 36; // SEA (30) * H (1.2) in worldgen.js
const PL_H = 0.4; // Plate height in studs (matches util.js / rules.js)

export const VEHICLE_MODES = Object.freeze([
  'plane',
  'helicopter',
  'starship',
  'submarine',
  'boat',
  'ground',
  'structure',
  'micro_gear',
]);

// All 24 Imagined Roles (role_id = 0..23), synchronized 1:1 with engine/src/imagination.blood
export const ROLE_DEFS = Object.freeze([
  { id: 0,  key: 'hull',       compatFn: 'hull',   name: 'Hull / Structure' },
  { id: 1,  key: 'armor',      compatFn: 'armor',  name: 'Armor / Fortress Wall' },
  { id: 2,  key: 'seat',       compatFn: 'seat',   name: 'Seat / Cockpit' },
  { id: 3,  key: 'canopy',     compatFn: 'canopy', name: 'Canopy / Viewport' },
  { id: 4,  key: 'gun',        compatFn: 'gun',    name: 'Cannon / Laser' },
  { id: 5,  key: 'blade',      compatFn: 'blade',  name: 'Ram / Blade' },
  { id: 6,  key: 'drill',      compatFn: 'drill',  name: 'Drill / Excavator' },
  { id: 7,  key: 'engine',     compatFn: 'engine', name: 'Thruster / Engine' },
  { id: 8,  key: 'hover',      compatFn: 'hover',  name: 'Hover / Antigrav' },
  { id: 9,  key: 'wing',       compatFn: 'wing',   name: 'Wing / Fin' },
  { id: 10, key: 'wheel',      compatFn: 'wheel',  name: 'Wheel / Drive' },
  { id: 11, key: 'sail',       compatFn: 'sail',   name: 'Sail / Solar Wing' },
  { id: 12, key: 'fuel',       compatFn: 'fuel',   name: 'Fuel / Energy Cell' },
  { id: 13, key: 'oxygen',     compatFn: 'oxygen', name: 'Life Support / O2' },
  { id: 14, key: 'power',      compatFn: 'power',  name: 'Reactor / Power Core' },
  { id: 15, key: 'shield',     compatFn: 'shield', name: 'Shield Emitter' },
  { id: 16, key: 'light',      compatFn: 'light',  name: 'Beacon / Lamp' },
  { id: 17, key: 'sensor',     compatFn: 'sensor', name: 'Sensor / Radar' },
  { id: 18, key: 'cargo',      compatFn: 'cargo',  name: 'Cargo / Vault' },
  { id: 19, key: 'hyperdrive', compatFn: 'power',  name: 'Hyperdrive / Warp Core' },
  { id: 20, key: 'turret',     compatFn: 'gun',    name: 'Turret / Articulator' },
  { id: 21, key: 'habitat',    compatFn: 'hull',   name: 'Habitat / City Tower' },
  { id: 22, key: 'hangar',     compatFn: 'cargo',  name: 'Hangar / Launchpad' },
  { id: 23, key: 'foundry',    compatFn: 'power',  name: 'Factory / Foundry' },
]);

const ROLE_BY_KEY = Object.fromEntries(ROLE_DEFS.map(r => [r.key, r.id]));

// All 11 Weapon Sub-Class Profiles (0 = standard + 1..10 procedural Blood weapon classes)
export const WEAPON_SUBCLASS_SPECS = Object.freeze({
  0:  { id: 0,  name: 'Standard Cannon',         dmgMult: 1.0,  speedMult: 1.0,  rateMult: 1.0,  blastMult: 1.0,  grav: 0,    penetration: 0, arcLift: 0,    dpsWeight: 1.0  },
  1:  { id: 1,  name: 'Micro-Blaster',           dmgMult: 2.2,  speedMult: 1.25, rateMult: 0.72, blastMult: 1.15, grav: 0,    penetration: 0, arcLift: 0,    dpsWeight: 1.15 },
  2:  { id: 2,  name: 'Pulse Gun',               dmgMult: 1.05, speedMult: 1.15, rateMult: 0.85, blastMult: 1.0,  grav: 0,    penetration: 0, arcLift: 0,    dpsWeight: 1.0  },
  3:  { id: 3,  name: 'Heavy Autocannon',        dmgMult: 1.45, speedMult: 1.2,  rateMult: 1.08, blastMult: 1.35, grav: 1.5,  penetration: 0, arcLift: 0,    dpsWeight: 1.55 },
  4:  { id: 4,  name: 'Rocket Launcher',         dmgMult: 1.55, speedMult: 0.85, rateMult: 1.55, blastMult: 2.2,  grav: 2.5,  penetration: 0, arcLift: 0.04, dpsWeight: 1.45 },
  5:  { id: 5,  name: 'Plasma Railgun',          dmgMult: 1.75, speedMult: 2.2,  rateMult: 1.55, blastMult: 1.25, grav: 0,    penetration: 2, arcLift: 0,    dpsWeight: 1.75 },
  6:  { id: 6,  name: 'Beam Laser',              dmgMult: 0.9,  speedMult: 2.0,  rateMult: 0.52, blastMult: 0.85, grav: 0,    penetration: 0, arcLift: 0,    dpsWeight: 1.25 },
  7:  { id: 7,  name: 'Flak / Rotary Turret',    dmgMult: 1.15, speedMult: 1.35, rateMult: 0.65, blastMult: 1.25, grav: 0,    penetration: 0, arcLift: 0,    dpsWeight: 1.35 },
  8:  { id: 8,  name: 'Siege Mortar',            dmgMult: 1.9,  speedMult: 0.72, rateMult: 1.85, blastMult: 2.6,  grav: 18.0, penetration: 0, arcLift: 0.26, dpsWeight: 1.65 },
  9:  { id: 9,  name: 'Torpedo Tube',            dmgMult: 1.6,  speedMult: 0.78, rateMult: 1.6,  blastMult: 2.0,  grav: 1.0,  penetration: 0, arcLift: 0,    dpsWeight: 1.40 },
  10: { id: 10, name: 'Orbital Defense Battery', dmgMult: 2.1,  speedMult: 2.4,  rateMult: 1.7,  blastMult: 2.4,  grav: 0,    penetration: 2, arcLift: 0,    dpsWeight: 2.20 },
});

// ============================================================================
// Pure Zero-Dependency Vector & Quaternion Math (THREE.js YXZ compatible)
// ============================================================================

export function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

export function angDiff(a, b) {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
}

export function normalizeQuat(q) {
  const len = Math.hypot(q.x, q.y, q.z, q.w);
  if (len > 1e-9) {
    const inv = 1 / len;
    q.x *= inv; q.y *= inv; q.z *= inv; q.w *= inv;
  } else {
    q.x = 0; q.y = 0; q.z = 0; q.w = 1;
  }
  return q;
}

/**
 * Exact match for THREE.Quaternion.setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')).
 */
export function quatFromEulerYXZ(rx, ry, rz, out = { x: 0, y: 0, z: 0, w: 1 }) {
  const c1 = Math.cos(rx * 0.5), s1 = Math.sin(rx * 0.5);
  const c2 = Math.cos(ry * 0.5), s2 = Math.sin(ry * 0.5);
  const c3 = Math.cos(rz * 0.5), s3 = Math.sin(rz * 0.5);
  out.x = s1 * c2 * c3 + c1 * s2 * s3;
  out.y = c1 * s2 * c3 - s1 * c2 * s3;
  out.z = c1 * c2 * s3 - s1 * s2 * c3;
  out.w = c1 * c2 * c3 + s1 * s2 * s3;
  return out;
}

/**
 * Flight-angle helper: pitch > 0 is nose UP (rx = -pitch), yaw is heading around +Y,
 * roll < 0 banks top toward +X (left turn), roll > 0 banks top toward -X (right turn).
 */
export function quatFromFlightAngles(pitch, yaw, roll, out = { x: 0, y: 0, z: 0, w: 1 }) {
  return quatFromEulerYXZ(-pitch, yaw, roll, out);
}

export function forwardFromQuat(q, out = { x: 0, y: 0, z: 1 }) {
  const { x, y, z, w } = q;
  out.x = 2 * (x * z + w * y);
  out.y = 2 * (y * z - w * x);
  out.z = 1 - 2 * (x * x + y * y);
  return out;
}

export function upFromQuat(q, out = { x: 0, y: 1, z: 0 }) {
  const { x, y, z, w } = q;
  out.x = 2 * (x * y - w * z);
  out.y = 1 - 2 * (x * x + z * z);
  out.z = 2 * (y * z + w * x);
  return out;
}

export function leftFromQuat(q, out = { x: 1, y: 0, z: 0 }) {
  const { x, y, z, w } = q;
  out.x = 1 - 2 * (y * y + z * z);
  out.y = 2 * (x * y + w * z);
  out.z = 2 * (x * z - w * y);
  return out;
}

export function flightAnglesFromQuat(q) {
  const fwd = forwardFromQuat(q);
  const up = upFromQuat(q);
  const left = leftFromQuat(q);
  const pitch = Math.asin(clamp(fwd.y, -1, 1));
  const yaw = Math.abs(fwd.y) < 0.9999 ? Math.atan2(fwd.x, fwd.z) : Math.atan2(-left.z, left.x);
  const roll = Math.atan2(left.y, up.y);
  return { pitch, yaw, roll };
}

function setVec3(target, x, y, z) {
  target.x = x; target.y = y; target.z = z;
}

function expApproach(cur, target, rate, dt) {
  return cur + (target - cur) * (1 - Math.exp(-Math.max(0, dt) * rate));
}

// ============================================================================
// Metric Extraction & Deterministic Vehicle Mode Classifier
// ============================================================================

function countWheels(s, imagination) {
  const fromArr = Array.isArray(s?.wheels) ? s.wheels.length : (typeof s?.wheels === 'number' ? s.wheels : 0);
  const fromSn = s?.n?.wheel || 0;
  const fromIm = imagination?.roleCounts?.wheel || 0;
  return Math.max(fromArr, fromSn, fromIm);
}

function extractMetrics(s, imagination, g = DEFAULT_G) {
  const sn = s?.n || {};
  const rc = imagination?.roleCounts || {};

  const mass = Math.max(1, s?.mass ?? imagination?.mass ?? 10);
  const vol = Math.max(0.5, s?.vol ?? imagination?.volume ?? mass * 2);
  const weight = mass * g;

  const wheelCount = countWheels(s, imagination);
  const wingCount = Math.max(sn.wing || 0, rc.wing || 0);
  const hoverCount = Math.max(sn.hover || 0, rc.hover || 0);
  const sailCount = Math.max(sn.sail || 0, rc.sail || 0);
  const seatCount = Math.max(s?.seats || 0, sn.seat || 0, rc.seat || 0);
  const canopyCount = Math.max(sn.canopy || 0, rc.canopy || 0);
  const engineCount = Math.max(sn.engine || 0, rc.engine || 0);
  const hyperdriveCount = rc.hyperdrive || 0;
  const turretCount = rc.turret || 0;
  const habitatCount = rc.habitat || 0;
  const hangarCount = rc.hangar || 0;
  const foundryCount = rc.foundry || 0;
  const shieldCount = Math.max(sn.shield || 0, rc.shield || 0);
  const armorCount = Math.max(sn.armor || 0, rc.armor || 0);
  const gunCount = Math.max(s?.guns?.length || 0, sn.gun || 0, rc.gun || 0);

  const rotorCount = Array.isArray(s?.engines)
    ? s.engines.filter(e => e?.p?.id === 'rotor').length
    : 0;

  const thrust = Math.max(s?.thrust || 0, imagination?.thrust || 0);
  const lift = Math.max(s?.lift || 0, imagination?.lift || 0);
  const wingLift = Math.max(s?.wing || 0, imagination?.wingLift || 0);
  const sail = Math.max(s?.sail || 0, sailCount > 0 ? sailCount * 40 : 0);
  const fuel = Math.max(s?.fuel || 0, imagination?.fuelCapacity || 0);
  const o2 = Math.max(s?.o2 || 0, imagination?.o2LifeSupport || 0);
  const power = Math.max(s?.power || 0, imagination?.powerGridMw || 0);
  const shield = Math.max(s?.shield || 0, imagination?.shieldCapacity || 0);
  const armor = Math.max(s?.armor || 0, imagination?.armorRating || 0);
  const drill = Math.max(s?.drill || 0, imagination?.drillPower || 0);
  const blade = Math.max(s?.blade || 0, (rc.blade || 0) * 18);
  const sensor = Math.max(s?.sensor || 0, imagination?.sensorRange || 0);
  const cargo = Math.max(s?.cargo || 0, imagination?.cargoCapacity || 0);
  const torque = imagination?.mechanicalTorque || wheelCount * 35;

  const warpRating = imagination?.warpRating || (hyperdriveCount > 0 ? hyperdriveCount * 2.5 : 0);
  const housing = imagination?.crewHousing || (habitatCount > 0 ? habitatCount * 4 : 0);
  const hangars = imagination?.hangarSlots || hangarCount;
  const foundryRate = imagination?.foundryRate || (foundryCount > 0 ? foundryCount * 4.5 : 0);
  const firepowerDps = imagination?.firepowerDps || (Array.isArray(s?.guns)
    ? s.guns.reduce((acc, gun) => acc + (gun.dmg || 10) / Math.max(0.1, gun.every || 0.3), 0)
    : gunCount * 25);

  const scaleTier = typeof imagination?.scaleTier === 'number' ? imagination.scaleTier : null;
  const archetypeId = typeof imagination?.archetypeId === 'number' ? imagination.archetypeId : null;
  const intent = imagination?.intent || 0;
  const worldCtx = imagination?.worldCtx || 0;
  const imagMult = imagination?.imaginationMultiplier || 1.0;
  const synergyScore = imagination?.synergyScore || 0;

  let shieldDomeRadius = imagination?.shieldDomeRadius || 0;
  if (shieldDomeRadius <= 0 && shield > 0) {
    const tierRad = [2.5, 3.5, 6.0, 16.0, 22.0, 34.0][scaleTier ?? 2] ?? 6.0;
    shieldDomeRadius = tierRad + Math.sqrt(shield) * 0.95;
  }

  let partCount = imagination?.count || 0;
  if (!partCount) {
    for (const k in sn) partCount += sn[k] || 0;
  }

  const liftR = lift / weight;
  const wingR = wingLift / weight;
  const thrustR = thrust / weight;
  const isSpace = !!(worldCtx & 1);
  const isWater = !!(worldCtx & 2);
  const hasBuoyancy = (typeof s?.boat === 'boolean' ? s.boat : false) || (vol * 16 > weight * 0.45);
  const hasForwardPropulsion = thrust > weight * 0.08 || engineCount > 0;
  const isTrackedTank = armor >= 8 || armorCount >= 3 || wheelCount >= 6 || intent === 3;

  // Compute aerodynamic takeoff speed from wing loading: clamp(sqrt(mass * g / effWingCoeff) * 0.85, 8, 22).
  // In Everbrick rules.blood, s.wing = wingArea * 55 N; dividing by 55 recovers geometric wing area so
  // ultralight gliders rotate around ~8-9 studs/s, bush planes ~10-12, flying cars ~13-15, and jets ~16-21.
  // For small direct aerodynamic area coefficients (wingLift <= 50), uses sqrt(weight / wingLift) * 0.85 directly.
  const rawTakeoff = wingLift > 50
    ? 31.4 * Math.sqrt(weight / Math.max(wingLift, 1)) * 0.85
    : Math.sqrt(weight / Math.max(wingLift, 1)) * 0.85;
  const vTakeoff = clamp(rawTakeoff, 8, 22);

  return {
    mass, vol, weight, g,
    wheelCount, wingCount, hoverCount, rotorCount, sailCount, seatCount, canopyCount,
    engineCount, hyperdriveCount, turretCount, habitatCount, hangarCount, foundryCount,
    shieldCount, armorCount, gunCount, partCount,
    thrust, lift, wingLift, sail, fuel, o2, power, shield, shieldDomeRadius,
    armor, drill, blade, sensor, cargo, torque,
    warpRating, housing, hangars, foundryRate, firepowerDps,
    scaleTier, archetypeId, intent, worldCtx, imagMult, synergyScore,
    liftR, wingR, thrustR, isSpace, isWater, hasBuoyancy, hasForwardPropulsion,
    isTrackedTank, vTakeoff,
  };
}

/**
 * Detailed deterministic classification returning `{ mode, subMode, reason, metrics }`.
 */
export function classifyVehicleModeDetailed(s, imagination = null) {
  const m = extractMetrics(s || {}, imagination || null, DEFAULT_G);

  // 1. Structure / Fortress / Living City: anchored static base that never tips or drives away.
  const explicitStructureTier = m.scaleTier >= 4 || m.archetypeId === 7 || m.archetypeId === 8 || m.intent === 4 || m.intent === 5;
  const hasMobileStarshipDrive = m.warpRating > 0 && m.liftR >= 0.85;
  const hasHeavyWheelDrive = m.wheelCount >= 4 && m.thrustR >= 0.5 && m.intent !== 4 && m.intent !== 5 && m.scaleTier < 4;
  if (explicitStructureTier && !hasMobileStarshipDrive && !hasHeavyWheelDrive) {
    const subMode = (m.scaleTier === 5 || m.archetypeId === 8 || m.intent === 5) ? 'living_city' : 'fortress_base';
    return { mode: 'structure', subMode, reason: 'Fortress/City scale & architectural modules anchor foundation', metrics: m };
  }
  const hasBaseModules = m.habitatCount + m.foundryCount + m.hangarCount > 0;
  const isMicroScale = m.scaleTier === 0 || m.scaleTier === 1 || m.archetypeId === 0 || m.archetypeId === 1;
  const noMobility = m.wheelCount < 2 && m.wingCount === 0 && m.wingLift <= 0 && m.liftR < 0.5 && m.sail <= 0 && m.engineCount === 0 && m.thrustR < 0.15 && m.warpRating <= 0;
  if (!isMicroScale && noMobility && (hasBaseModules || (m.seatCount === 0 && m.partCount >= 16) || (m.seatCount === 0 && (m.shieldCount > 0 || m.turretCount > 0 || m.armorCount >= 3)))) {
    return { mode: 'structure', subMode: hasBaseModules ? 'outpost' : 'static_structure', reason: 'Stationary non-propelled architecture', metrics: m };
  }

  // 2. Micro Gear: wearable pocket wonder / hand-held blaster / jetpack / pocket drill.
  if (m.seatCount === 0 && (m.archetypeId === 1 || (isMicroScale && m.wheelCount < 2 && m.wingCount === 0 && m.wingLift <= 0 && m.sail <= 0 && m.warpRating <= 0 && m.o2 < 60))) {
    const subMode = m.lift > 0 ? 'jetpack' : m.drill > 0 ? 'pocket_drill' : m.gunCount > 0 ? 'pocket_blaster' : 'pocket_wonder';
    return { mode: 'micro_gear', subMode, reason: 'Seatless micro-scale wearable gear', metrics: m };
  }

  // 3. Starship: warp core, capital ship scale WITH starship tech (warp/shield/hover/space/wingless),
  //    or space-tuned spacecraft with O2/shields. Large fixed-wing airliners/gliders (span >= 18)
  //    without warp/shields/hover/space context are NOT misclassified as starships — they stay 'plane'!
  const hasCapitalStarshipTech = (m.scaleTier === 3 || m.archetypeId === 6)
    && (m.warpRating > 0 || m.shield > 0 || m.liftR >= 0.85 || m.isSpace || m.intent === 1 || (m.wingCount === 0 && m.wingLift <= 0));
  const hasStarshipCore = m.warpRating > 0 || hasCapitalStarshipTech;
  const hasSpaceFlightSpec = (m.intent === 1 && (m.thrust > 0 || m.lift > 0))
    || (m.isSpace && (m.thrust > 0 || m.lift > 0) && (m.o2 > 0 || m.shield > 0 || m.warpRating > 0))
    || (m.o2 > 0 && m.shield > 0 && m.wheelCount < 3 && m.sail <= 0 && !m.isWater && (m.thrustR >= 1.0 || m.liftR >= 0.85))
    || (m.archetypeId === 5 && m.wheelCount < 3 && m.wingCount === 0 && (m.isSpace || (m.o2 > 0 && m.shield > 0)));
  if (hasStarshipCore || hasSpaceFlightSpec) {
    const subMode = (m.scaleTier === 3 || m.archetypeId === 6 || m.warpRating >= 2.0) ? 'capital_starship' : 'starfighter';
    return { mode: 'starship', subMode, reason: 'Warp/space-rated thrust, O2 and deflector shield suite', metrics: m };
  }

  // 4. Plane (Fixed-Wing Aircraft, including Seaplanes & Hybrid Flying Cars!):
  // Requires aerodynamic wings + forward propulsion (or high-lift glider), with low/no vertical hover lift.
  // 4-wheeled cars with a single small rear spoiler (wingCount === 1, wingR < 1.5) stay 'ground' (downforce!).
  const hasWings = m.wingCount >= 1 || m.wingLift > 0;
  const sufficientWings = m.wheelCount >= 4
    ? ((m.wingCount >= 2 && m.wingR >= 0.50) || m.wingR >= 1.50)
    : m.wheelCount >= 3
      ? m.wingR >= 0.40
      : m.wingR >= 0.25;
  const lowVerticalHover = m.liftR < 0.85 || (m.rotorCount === 0 && m.wingLift >= m.lift * 1.15 && m.liftR < 1.15);
  const canFlyFixedWing = hasWings && sufficientWings && lowVerticalHover && (m.hasForwardPropulsion || m.wingR >= 0.9);
  if (canFlyFixedWing) {
    const subMode = m.wheelCount >= 4
      ? 'hybrid_flying_car'
      : m.wheelCount >= 2
        ? 'wheeled_plane'
        : m.hasForwardPropulsion
          ? 'jet_or_seaplane'
          : 'glider';
    return { mode: 'plane', subMode, reason: 'Fixed wings + forward thrust generate airspeed lift', metrics: m };
  }

  // 5. Submarine (check before helicopter for water/ballast subs with small dive dishes!).
  const subNoAeroOrWheels = m.wingCount === 0 && m.wingLift <= 0 && m.wheelCount < 2 && m.sail <= 0 && m.warpRating <= 0;
  const subBallastRange = m.liftR < 1.25 && m.rotorCount === 0;
  if (subNoAeroOrWheels && m.o2 >= 20 && subBallastRange && (m.isWater || m.archetypeId === 4 || (m.hasBuoyancy && (m.canopyCount > 0 || m.o2 >= 40)))) {
    return { mode: 'submarine', subMode: 'submersible', reason: 'Pressurized O2 life support + buoyant submersible hull', metrics: m };
  }

  // 6. Helicopter / VTOL / Rotorcraft / Hovercraft:
  if (m.liftR >= 0.85 || (m.rotorCount > 0 && m.liftR >= 0.55) || (m.hoverCount > 0 && m.liftR >= 0.65 && m.wheelCount < 3 && m.sail <= 0 && !m.isWater)) {
    const subMode = m.rotorCount > 0 ? 'rotorcraft' : m.wingCount > 0 ? 'vtol_tilt' : 'hovercraft';
    return { mode: 'helicopter', subMode, reason: 'Vertical rotor/antigrav lift >= weight enables VTOL hover', metrics: m };
  }

  // 7. Boat / Sailing Vessel / Motorboat:
  const isWindSailBoat = m.sail > 0 || m.sailCount > 0;
  const isWaterVessel = (m.isWater || m.archetypeId === 4) && m.wheelCount < 2 && !hasWings && m.hasBuoyancy;
  const isMotorBoat = m.hasBuoyancy && m.wheelCount < 2 && !hasWings && m.thrust > 0 && m.o2 === 0 && m.shield === 0;
  if (isWindSailBoat || isWaterVessel || isMotorBoat) {
    const subMode = isWindSailBoat ? 'sailboat' : 'motorboat';
    return { mode: 'boat', subMode, reason: 'Buoyant hull with wind sails or marine propulsion', metrics: m };
  }

  // 8. Ground Vehicle (Car / Racecar / Truck / Rover / Tank / Mech):
  const subMode = m.isTrackedTank
    ? 'tank_or_mech'
    : m.drill > 0
      ? 'excavator'
      : (m.wheelCount >= 4 && m.wingLift > 0)
        ? 'racecar_downforce'
        : 'wheeled_vehicle';
  return { mode: 'ground', subMode, reason: 'Wheeled/ground traction drive', metrics: m };
}

/**
 * Deterministically resolve live vehicle handling mode string from stats + Blood imagination.
 * Returns one of: 'plane' | 'helicopter' | 'starship' | 'submarine' | 'boat' | 'ground' | 'structure' | 'micro_gear'
 */
export function classifyVehicleMode(s, imagination = null) {
  return classifyVehicleModeDetailed(s, imagination).mode;
}

// ============================================================================
// Vehicle Physics State Initialization
// ============================================================================

export function createVehicleState(opts = {}) {
  const yaw = opts.yaw ?? 0;
  const pitch = opts.pitch ?? 0;
  const roll = opts.roll ?? 0;
  const q = opts.q ? { x: opts.q.x, y: opts.q.y, z: opts.q.z, w: opts.q.w } : quatFromFlightAngles(pitch, yaw, roll);
  return {
    p: opts.p ? { x: opts.p.x, y: opts.p.y, z: opts.p.z } : { x: 0, y: opts.y ?? 0, z: 0 },
    v: opts.v ? { x: opts.v.x, y: opts.v.y, z: opts.v.z } : { x: 0, y: 0, z: 0 },
    q,
    w: opts.w ? { x: opts.w.x, y: opts.w.y, z: opts.w.z } : { x: 0, y: 0, z: 0 },
    yaw,
    pitch,
    roll,
    radius: opts.radius ?? 0,
    halfHeight: opts.halfHeight ?? 0,
    fuel: opts.fuel ?? 100,
    o2: opts.o2 ?? 100,
    shield: opts.shield ?? null,
    shieldDelay: opts.shieldDelay ?? 0,
    shieldDomeRadius: opts.shieldDomeRadius ?? 0,
    warpCooldown: opts.warpCooldown ?? 0,
    warpTimer: opts.warpTimer ?? 0,
    warpActive: false,
    foundryBricks: opts.foundryBricks ?? 0,
    radarAngle: opts.radarAngle ?? 0,
    turretAngle: opts.turretAngle ?? yaw,
    anchorPos: opts.anchorPos ? { ...opts.anchorPos } : null,
    mode: opts.mode ?? 'ground',
    subMode: opts.subMode ?? 'wheeled_vehicle',
    airborne: false,
    grounded: true,
    submerged: false,
    subFraction: 0,
    stalling: false,
    boosting: false,
    vAir: 0,
    vTakeoff: 12,
    aoa: 0,
    speed: 0,
    activeSystems: {},
  };
}

function ensureStateFields(state, m) {
  if (!state.p) state.p = { x: 0, y: 0, z: 0 };
  if (!state.v) state.v = { x: 0, y: 0, z: 0 };
  if (!state.q) state.q = { x: 0, y: 0, z: 0, w: 1 };
  if (!state.w) state.w = { x: 0, y: 0, z: 0 };
  if (typeof state.yaw !== 'number' || typeof state.pitch !== 'number' || typeof state.roll !== 'number') {
    const ang = flightAnglesFromQuat(state.q);
    if (typeof state.yaw !== 'number') state.yaw = ang.yaw;
    if (typeof state.pitch !== 'number') state.pitch = ang.pitch;
    if (typeof state.roll !== 'number') state.roll = ang.roll;
  }
  if (typeof state.fuel !== 'number') state.fuel = 100;
  if (typeof state.o2 !== 'number') state.o2 = 100;
  if (state.shield === null || typeof state.shield !== 'number') state.shield = m.shield;
  if (typeof state.shieldDelay !== 'number') state.shieldDelay = 0;
  if (typeof state.warpCooldown !== 'number') state.warpCooldown = 0;
  if (typeof state.warpTimer !== 'number') state.warpTimer = 0;
  if (typeof state.foundryBricks !== 'number') state.foundryBricks = 0;
  if (typeof state.radarAngle !== 'number') state.radarAngle = 0;
  if (typeof state.turretAngle !== 'number') state.turretAngle = state.yaw;
  if (typeof state.halfHeight !== 'number') state.halfHeight = 0;
}

function resolveGroundY(env, x, z) {
  if (!env) return 0;
  if (typeof env.groundY === 'function') return env.groundY(x, z);
  if (typeof env.groundY === 'number') return env.groundY;
  return 0;
}

function resolveWater(env, x, y, z) {
  if (!env) return { hasWater: false, seaY: null };
  if (typeof env.water === 'function') {
    const seaY = typeof env.seaLevel === 'number' ? env.seaLevel : DEFAULT_SEA_Y;
    return { hasWater: !!env.water(x, y, z) || y <= seaY + 1.5, seaY };
  }
  if (env.hasWater === true || typeof env.seaLevel === 'number') {
    const seaY = typeof env.seaLevel === 'number' ? env.seaLevel : DEFAULT_SEA_Y;
    return { hasWater: true, seaY };
  }
  return { hasWater: false, seaY: null };
}

// ============================================================================
// Core Multi-Mode Physics Stepper
// ============================================================================

/**
 * Advance one physics step `dt` for ANY Everbrick build across all 8 vehicle modes.
 * Mutates `state.p`, `state.v`, `state.q`, `state.w` in-place (preserving THREE.js refs)
 * and returns a rich telemetry snapshot.
 */
export function stepVehiclePhysics(state, ctl = {}, s = {}, imagination = null, env = {}, rawDt = 1 / 60) {
  const dt = clamp(Number.isFinite(rawDt) ? rawDt : 1 / 60, 1e-4, 0.05);
  const g = typeof env?.g === 'number' ? env.g : DEFAULT_G;
  const integrate = env?.integrate !== false;
  const active = ctl?.driver !== false && env?.active !== false;
  const evp = s?.emergent || env?.emergent || null;
  const airDensity = typeof env?.airDensity === 'number' ? clamp(env.airDensity, 0, 2.0) : 1.0;

  const classified = classifyVehicleModeDetailed(s, imagination);
  const m = extractMetrics(s, imagination, g > 0 ? g : DEFAULT_G);
  const mode = env?.forceMode || (evp ? emergentVehicleMode(evp, classified.mode) : classified.mode);
  const subMode = classified.subMode;
  ensureStateFields(state, m);

  state.mode = mode;
  state.subMode = subMode;

  const thr = active ? clamp(ctl.thr ?? 0, -1, 1) : 0;
  const steer = active ? clamp(ctl.steer ?? 0, -1, 1) : 0;
  const liftCmd = active ? clamp(ctl.lift ?? 0, -1, 1) : 0;
  const pitchCmd = active ? clamp(ctl.pitch ?? 0, -1, 1) : 0;
  const boostCmd = active && !!ctl.boost;

  // Common passive/active subsystems (Shield regen, Radar sweep, Foundry, Turret tracking)
  if (state.shieldDelay > 0) {
    state.shieldDelay = Math.max(0, state.shieldDelay - dt);
  } else if (m.shield > 0 && state.shield < m.shield) {
    const regenRate = 4.0 + m.power * 0.8 + (m.shieldDomeRadius > 10 ? 4.5 : 0);
    state.shield = Math.min(m.shield, state.shield + regenRate * dt);
  }
  state.shieldDomeRadius = (m.shield > 0 && state.shield > 0)
    ? m.shieldDomeRadius * (0.55 + 0.45 * clamp(state.shield / m.shield, 0, 1))
    : 0;

  if (m.sensor > 0) {
    state.radarAngle = (state.radarAngle + (1.4 + Math.min(2.6, m.sensor * 0.008)) * dt) % (Math.PI * 2);
  }
  if (m.foundryRate > 0) {
    state.foundryBricks += m.foundryRate * dt;
  }
  if (m.turretCount > 0 || m.gunCount > 0) {
    const target = env?.targetPos;
    if (target) {
      const wantYaw = Math.atan2(target.x - state.p.x, target.z - state.p.z);
      const diff = angDiff(state.turretAngle, wantYaw);
      const slew = (2.4 + Math.min(3.0, m.torque * 0.005)) * dt;
      state.turretAngle += clamp(diff, -slew, slew);
    } else if (mode === 'structure') {
      state.turretAngle = (state.turretAngle + (steer !== 0 ? steer * 1.8 : 0.45) * dt) % (Math.PI * 2);
    } else {
      state.turretAngle = state.yaw;
    }
  }

  // Fuel & Boost state (Hyperdrive handled inside starship mode too)
  let boostMult = 1.0;
  state.boosting = false;
  if (mode !== 'starship' && mode !== 'structure') {
    if (boostCmd && m.fuel > 0 && state.fuel > 0) {
      boostMult = 1.65;
      state.fuel = Math.max(0, state.fuel - dt * (1200 / (m.fuel + 25)));
      state.boosting = true;
    } else {
      state.fuel = Math.min(100, state.fuel + dt * (6 + Math.min(10, m.power * 0.25)));
    }
  }

  const floorY = resolveGroundY(env, state.p.x, state.p.z) + state.halfHeight;
  const waterInfo = resolveWater(env, state.p.x, state.p.y, state.p.z);
  const prevYaw = state.yaw, prevPitch = state.pitch, prevRoll = state.roll;

  let liftAcc = 0;
  let thrustAcc = 0;
  state.stalling = false;
  state.aoa = 0;

  // ==========================================================================
  // MODE 7: STRUCTURE / FORTRESS / LIVING CITY — Rock-Solid Anchor!
  // ==========================================================================
  if (mode === 'structure') {
    if (!state.anchorPos) {
      state.anchorPos = { x: state.p.x, y: Math.max(state.p.y, floorY), z: state.p.z };
    }
    setVec3(state.p, state.anchorPos.x, state.anchorPos.y, state.anchorPos.z);
    setVec3(state.v, 0, 0, 0);
    setVec3(state.w, 0, 0, 0);
    state.pitch = 0;
    state.roll = 0;
    quatFromFlightAngles(0, state.yaw, 0, state.q);
    state.grounded = true;
    state.airborne = false;
    state.submerged = false;
    state.subFraction = 0;
    state.vAir = 0;
    state.speed = 0;
    state.warpActive = false;
    state.activeSystems = {
      foundryRate: m.foundryRate,
      foundryBricks: state.foundryBricks,
      shield: state.shield,
      shieldDomeRadius: state.shieldDomeRadius,
      crewHousing: m.housing,
      hangarSlots: m.hangars,
      turretDps: m.firepowerDps,
      radarAngle: state.radarAngle,
      turretAngle: state.turretAngle,
    };
    return buildTelemetry(state, m, liftAcc, thrustAcc);
  }

  // ==========================================================================
  // MODE 1: FIXED-WING PLANE (and Hybrid Flying Car / Amphibious Flying Tub!)
  // ==========================================================================
  if (mode === 'plane') {
    const vTakeoff = m.vTakeoff;
    state.vTakeoff = vTakeoff;

    const fwd = forwardFromQuat(state.q);
    const up = upFromQuat(state.q);
    const left = leftFromQuat(state.q);

    // Current forward airspeed along nose
    const vAir = Math.max(0, state.v.x * fwd.x + state.v.y * fwd.y + state.v.z * fwd.z);
    state.vAir = vAir;

    // Amphibious floating plane / Flying Bathtub: floats on water at low airspeed!
    const seaY = waterInfo.seaY ?? DEFAULT_SEA_Y;
    const onWaterSurface = !!(evp?.canFloat && waterInfo.hasWater && state.p.y <= seaY + 2.5 && vAir < vTakeoff * 0.92 && liftCmd <= 0.05 && pitchCmd <= 0.05);
    const nearGround = typeof env?.onGround === 'boolean'
      ? (env.onGround && state.v.y <= 0.35)
      : (onWaterSurface || (state.p.y <= floorY + 0.12 && state.v.y <= 0.35));
    let grounded = nearGround;

    // Effective pitch input: either explicit ctl.pitch or ctl.lift pulls up/down!
    const pullInput = Math.abs(pitchCmd) > 0.01 ? pitchCmd : liftCmd;

    // Thrust along aircraft nose: air-breathing propellers scale with airDensity (0 in vacuum!),
    // while rocket/jet thrusters keep vacuum thrust when vacuumCapable.
    const propScale = (evp && evp.diagnostics?.hasAirBreathingOnly) ? airDensity : 1.0;
    const hasThrustSource = !evp || evp.canDrive || evp.engines.length > 0;
    const rawEngineAcc = hasThrustSource ? (m.thrust / m.mass) : 0;
    const maxCruiseAcc = hasThrustSource ? clamp(rawEngineAcc, 14, 42) * propScale : 0;
    thrustAcc = maxCruiseAcc * boostMult * (thr >= 0 ? thr : thr * 0.45);

    // Stall check while airborne: if airspeed drops below 0.62 * vTakeoff (only in atmosphere with gravity)
    const stallSpeed = 0.62 * vTakeoff;
    const isStalling = !grounded && g > 0.1 && airDensity > 0.05 && vAir < stallSpeed;
    state.stalling = isStalling;

    // Compute Angle of Attack (AoA)
    const horizSpd = Math.hypot(state.v.x, state.v.z);
    const flightPathAngle = (!grounded && horizSpd > 1.0) ? Math.atan2(state.v.y, horizSpd) : 0;
    const aoa = clamp(state.pitch - flightPathAngle, -0.5, 0.6);
    state.aoa = aoa;

    // Smooth aerodynamic lift curve (scales strictly with airDensity: ZERO lift in space vacuum!)
    const wingMargin = clamp(0.98 + 0.05 * Math.log1p(Math.max(0, m.wingR)), 0.98, 1.06);
    const levelLiftAtTakeoff = (g > 0 ? g : DEFAULT_G) * wingMargin;
    const airRatio = vAir / vTakeoff;
    const dynPress = airRatio * airRatio;
    const trimmedDyn = dynPress <= 1.0 ? dynPress : 1.0 + Math.min(0.16, (dynPress - 1.0) * 0.08);
    const aoaFactor = aoa >= 0
      ? clamp(1.0 + 0.75 * Math.sin(aoa), 1.0, 1.85)
      : clamp(1.0 + 2.4 * Math.sin(aoa), 0.0, 1.0);
    let rawLiftAcc = levelLiftAtTakeoff * trimmedDyn * aoaFactor * airDensity;

    if (isStalling) {
      // Natural stall: sharp lift falloff below 0.62 * vTakeoff (zero helicopter hovering!)
      const stallFrac = clamp(vAir / stallSpeed, 0, 1);
      rawLiftAcc = levelLiftAtTakeoff * dynPress * (1.0 + 0.75 * Math.sin(aoa)) * 0.45 * stallFrac * airDensity;
    }
    liftAcc = clamp(rawLiftAcc, 0, (g > 0 ? g : DEFAULT_G) * 2.1);

    // Determine liftoff vs ground/water rollout
    const wantsLiftoff = airDensity > 0.1 && vAir >= vTakeoff * 0.90 && (pullInput > 0.08 || (airRatio >= 1.25 && state.pitch > 0.06));
    if (grounded && wantsLiftoff) {
      // Rotate nose up on runway and lift off cleanly as airspeed lift exceeds gravity
      const rotTarget = clamp(0.18 + Math.max(0, pullInput) * 0.38, 0.18, 0.56);
      state.pitch = expApproach(state.pitch, rotTarget, 5.5, dt);
      const liftAoA = Math.max(aoa, state.pitch);
      liftAcc = clamp(levelLiftAtTakeoff * trimmedDyn * (1.0 + 0.75 * Math.sin(liftAoA)) * airDensity, 0, (g > 0 ? g : DEFAULT_G) * 2.2);
      if (liftAcc > g * 1.02 || (vAir >= vTakeoff && state.pitch > 0.12)) {
        grounded = false;
      }
    }

    if (grounded) {
      // --- RUNWAY ROLLOUT / HYBRID FLYING CAR / AMPHIBIOUS WATER FLOAT ---
      const sinY = Math.sin(state.yaw), cosY = Math.cos(state.yaw);
      const fwdSpd = state.v.x * sinY + state.v.z * cosY;
      const sideSpd = state.v.x * cosY - state.v.z * sinY; // +left

      // Ground wheel / water acceleration + taxiing
      const groundAcc = thrustAcc;
      state.v.x += sinY * groundAcc * dt;
      state.v.z += cosY * groundAcc * dt;

      // Strong landing-gear / tire lateral grip (drives cleanly like a car on the ground!)
      const wheelGrip = m.wheelCount >= 3 ? 9.0 : 5.5;
      const sideDamp = 1 - Math.exp(-dt * wheelGrip);
      state.v.x -= cosY * sideSpd * sideDamp;
      state.v.z += sinY * sideSpd * sideDamp;

      // Rolling resistance + quadratic aero drag on runway (realistic takeoff rollout speed!)
      const rollDrag = (Math.abs(thr) > 0.05 ? 0.34 : 1.75) + 0.016 * Math.abs(fwdSpd) * airDensity;
      const dragKeep = Math.exp(-dt * rollDrag);
      state.v.x *= dragKeep;
      state.v.z *= dragKeep;

      // Speed-sensitive wheel steering on ground
      const canGroundSteer = !evp || evp.canSteer;
      const steerFactor = clamp(Math.abs(fwdSpd) / 4.5, 0, 1) * (fwdSpd < -0.5 ? -1 : 1);
      const groundTurnRate = canGroundSteer ? steer * 1.95 * steerFactor : 0;
      state.yaw += groundTurnRate * dt;

      // Level wings on runway; allow slight rotation pitch as approaching vTakeoff
      const runwayPitch = (pullInput > 0.05 && vAir > vTakeoff * 0.65 && airDensity > 0.1)
        ? clamp(pullInput * 0.25 * ((vAir - vTakeoff * 0.65) / (vTakeoff * 0.35)), 0, 0.25)
        : 0;
      state.pitch = expApproach(state.pitch, runwayPitch, 7.0, dt);
      state.roll = expApproach(state.roll, 0, 9.0, dt);

      if (onWaterSurface) {
        const draft = 1.6;
        const subFraction = clamp((seaY - (state.p.y - draft)) / (2 * draft), 0, 1);
        state.subFraction = subFraction;
        state.submerged = subFraction > 0.55;
        const buoyStr = clamp((evp.buoyancyRatio || 1.4) * 1.25, 1.3, 2.2);
        state.v.y += (g * buoyStr * subFraction - g) * dt;
        state.v.y *= Math.exp(-dt * subFraction * 3.8);
        if (integrate) {
          state.p.x += state.v.x * dt;
          state.p.y += state.v.y * dt;
          state.p.z += state.v.z * dt;
          if (state.p.y < floorY) { state.p.y = floorY; state.v.y = 0; }
        }
        state.grounded = state.p.y <= floorY + 0.08;
        state.airborne = false;
      } else {
        state.v.y = Math.max(0, state.v.y);
        if (integrate) {
          state.p.x += state.v.x * dt;
          state.p.z += state.v.z * dt;
          state.p.y = floorY;
        }
        state.grounded = true;
        state.airborne = false;
      }
    } else {
      // --- AIRBORNE FIXED-WING FLIGHT ---
      const aeroAuth = clamp(vAir / vTakeoff, 0.18, 1.35) * airDensity;

      // 1. Pitch control (or natural nose-down stall recovery!)
      let targetPitch;
      if (isStalling) {
        // Natural stall recovery: nose pitches gently down to regain airspeed
        const stallSeverity = clamp(1 - vAir / stallSpeed, 0.2, 1.0);
        targetPitch = -0.35 - 0.28 * stallSeverity;
        state.pitch = expApproach(state.pitch, targetPitch, 2.8, dt);
      } else if (airDensity > 0.05) {
        targetPitch = clamp(pullInput * 0.72, -0.78, 0.78);
        state.pitch = expApproach(state.pitch, targetPitch, 3.8 * Math.min(1.2, Math.max(0.18, aeroAuth)), dt);
      }

      // 2. Coordinated Banked Turns + First-Principles Asymmetric Wing Roll Torque!
      let turnCmd = (!evp || evp.canSteer) ? steer : 0;
      if (ctl.useTargetYaw && typeof ctl.yaw === 'number') {
        turnCmd = clamp(angDiff(state.yaw, ctl.yaw) * 1.8, -1, 1);
      }
      const turnRate = turnCmd * 1.48 * clamp(aeroAuth, 0.25 * airDensity, 1.15);
      // Asymmetric wing damage roll torque: losing a wing shifts lift centroid -> continuous roll toward missing wing!
      const wingBal = evp?.asymmetry?.wingLiftBalance || 0;
      const asymRollBias = (Math.abs(wingBal) > 0.12 && airDensity > 0.05)
        ? clamp(wingBal * 0.95 * clamp(dynPress, 0.25, 2.0) * airDensity, -0.95, 0.95)
        : 0;
      // Prompt spec: roll = clamp(-turnRate * 0.55, -0.85, 0.85) + asymmetric wing torque
      const baseTargetRoll = isStalling
        ? clamp(-turnRate * 0.25, -0.35, 0.35)
        : clamp(-turnRate * 0.55, -0.85, 0.85);
      const targetRoll = clamp(baseTargetRoll + asymRollBias, -1.15, 1.15);
      state.roll = expApproach(state.roll, targetRoll, 5.8, dt);

      // Banked turn heading update: coordinated roll naturally curves heading
      const bankTurnCoupling = -Math.sin(state.roll) * 0.85 * Math.min(1.0, aeroAuth);
      state.yaw += (turnRate * 0.65 + bankTurnCoupling) * dt;

      // Recompute orientation basis after pitch/yaw/roll update
      quatFromFlightAngles(state.pitch, state.yaw, state.roll, state.q);
      const f2 = forwardFromQuat(state.q);
      const u2 = upFromQuat(state.q);
      const l2 = leftFromQuat(state.q);

      // 3. Apply Forces: Thrust along nose, Lift along local wing UP, Gravity along -Y!
      const ax = f2.x * thrustAcc + u2.x * liftAcc;
      const ay = f2.y * thrustAcc + u2.y * liftAcc - g;
      const az = f2.z * thrustAcc + u2.z * liftAcc;

      state.v.x += ax * dt;
      state.v.y += ay * dt;
      state.v.z += az * dt;

      // 4. Aerodynamic tailfin + horizontal-stabilizer airflow alignment (scales with airDensity!)
      if (airDensity > 0.05) {
        const sideVel = state.v.x * l2.x + state.v.y * l2.y + state.v.z * l2.z;
        const sideKeep = 1 - Math.exp(-dt * (2.6 + 2.2 * aeroAuth) * airDensity);
        state.v.x -= l2.x * sideVel * sideKeep;
        state.v.y -= l2.y * sideVel * sideKeep;
        state.v.z -= l2.z * sideVel * sideKeep;

        if (!isStalling && vAir >= vTakeoff * 0.85) {
          // Horizontal tailplane gently aligns velocity vector toward nose pitch (authentic glideslope & climb tracking!)
          const normalVel = state.v.x * u2.x + state.v.y * u2.y + state.v.z * u2.z;
          const stabKeep = 1 - Math.exp(-dt * (1.8 * Math.min(1.2, aeroAuth)));
          state.v.x -= u2.x * normalVel * stabKeep;
          state.v.y -= u2.y * normalVel * stabKeep;
          state.v.z -= u2.z * normalVel * stabKeep;
        }
      }

      // 5. Quadratic parasite + induced aerodynamic drag (scales with airDensity!)
      const spd = Math.hypot(state.v.x, state.v.y, state.v.z);
      if (spd > 1e-4 && airDensity > 0.001) {
        const inducedDrag = isStalling ? 0.35 : 0.10 * Math.sin(aoa) * Math.sin(aoa);
        const dragCoeff = (thr > 0.05 ? 0.022 : 0.028) + inducedDrag;
        const linearDrag = thr > 0.05 ? 0.24 : 0.46;
        const dragScale = Math.exp(-dt * (linearDrag + dragCoeff * spd) * airDensity);
        state.v.x *= dragScale;
        state.v.y *= dragScale;
        state.v.z *= dragScale;
      }

      // Gently damp extreme vertical velocity oscillations when level & unstalled
      if (!isStalling && airDensity > 0.05 && Math.abs(state.pitch) < 0.08 && Math.abs(pullInput) < 0.05) {
        state.v.y *= Math.exp(-dt * 1.4);
      }

      // 6. Integrate position & handle smooth landing flare / touchdown
      if (integrate) {
        state.p.x += state.v.x * dt;
        state.p.y += state.v.y * dt;
        state.p.z += state.v.z * dt;
        const newFloor = resolveGroundY(env, state.p.x, state.p.z) + state.halfHeight;
        if (state.p.y <= newFloor) {
          state.p.y = newFloor;
          if (state.v.y < 0) state.v.y = 0;
          state.roll = expApproach(state.roll, 0, 12, dt);
          state.pitch = Math.max(0, expApproach(state.pitch, 0, 10, dt));
          state.grounded = true;
          state.airborne = false;
        } else {
          state.grounded = false;
          state.airborne = true;
        }
      } else {
        state.grounded = false;
        state.airborne = true;
      }
    }

    quatFromFlightAngles(state.pitch, state.yaw, state.roll, state.q);
    state.vAir = Math.max(0, state.v.x * forwardFromQuat(state.q).x + state.v.y * forwardFromQuat(state.q).y + state.v.z * forwardFromQuat(state.q).z);
  }

  // ==========================================================================
  // MODE 2: HELICOPTER / VTOL ROTORCRAFT
  // ==========================================================================
  else if (mode === 'helicopter') {
    const rotorAirScale = (evp && evp.diagnostics?.hasAirBreathingOnly) ? airDensity : 1.0;
    const maxLiftAcc = clamp(Math.max(g * 1.5, m.lift / m.mass), g * 1.35, g * 2.4) * rotorAirScale;
    const wantVy = liftCmd * 16.5;
    const grounded = typeof env?.onGround === 'boolean'
      ? (env.onGround && liftCmd <= 0 && state.v.y <= 0.1)
      : (state.p.y <= floorY + 0.08 && liftCmd <= 0 && state.v.y <= 0.1);

    if (grounded && liftCmd <= 0) {
      liftAcc = 0;
      state.v.x *= Math.exp(-dt * 4.0);
      state.v.z *= Math.exp(-dt * 4.0);
      state.v.y = 0;
      state.pitch = expApproach(state.pitch, 0, 8, dt);
      state.roll = expApproach(state.roll, 0, 8, dt);
      state.grounded = true;
      state.airborne = false;
    } else {
      // Vertical collective thrust + auto-hover stabilization
      liftAcc = clamp(g + (wantVy - state.v.y) * 4.8, 0, maxLiftAcc);
      state.v.y += (liftAcc - g) * dt;

      // Yaw control (pedals)
      let turnRate = steer * 2.25;
      if (ctl.useTargetYaw && typeof ctl.yaw === 'number') {
        turnRate = clamp(angDiff(state.yaw, ctl.yaw) * 2.6, -2.5, 2.5);
      }
      state.yaw += turnRate * dt;

      // Cyclic tilt: nose pitches gently down (-thr) to move forward!
      const targetPitch = -thr * 0.28 + pitchCmd * 0.22;
      const targetRoll = clamp(-steer * 0.24, -0.45, 0.45);
      state.pitch = expApproach(state.pitch, targetPitch, 6.0, dt);
      state.roll = expApproach(state.roll, targetRoll, 6.0, dt);

      // Horizontal cyclic propulsion
      const sinY = Math.sin(state.yaw), cosY = Math.cos(state.yaw);
      const cyclicAcc = clamp(Math.max(m.thrust, m.lift * 0.45) / m.mass, 12, 34) * boostMult;
      thrustAcc = cyclicAcc * thr;
      state.v.x += sinY * thrustAcc * dt;
      state.v.z += cosY * thrustAcc * dt;

      // Auto-hover horizontal damping (keeps vx/vz ≈ 0 when thr === 0!)
      const hDrag = Math.abs(thr) > 0.05 ? 1.15 : 2.8;
      const keep = Math.exp(-dt * hDrag);
      state.v.x *= keep;
      state.v.z *= keep;

      state.grounded = false;
      state.airborne = true;
    }

    if (integrate) {
      state.p.x += state.v.x * dt;
      state.p.y += state.v.y * dt;
      state.p.z += state.v.z * dt;
      const newFloor = resolveGroundY(env, state.p.x, state.p.z) + state.halfHeight;
      if (state.p.y <= newFloor) {
        state.p.y = newFloor;
        if (state.v.y < 0) state.v.y = 0;
        if (liftCmd <= 0) {
          state.grounded = true;
          state.airborne = false;
        }
      }
    }
    quatFromFlightAngles(state.pitch, state.yaw, state.roll, state.q);
  }

  // ==========================================================================
  // MODE 3: STARSHIP (6-DOF Atmospheric & Zero-G + Hyperdrive Warp + Shield Dome)
  // ==========================================================================
  else if (mode === 'starship') {
    // Update Hyperdrive Warp timers
    if (state.warpTimer > 0) {
      state.warpTimer = Math.max(0, state.warpTimer - dt);
      state.warpActive = state.warpTimer > 0;
      if (!state.warpActive) {
        state.warpCooldown = Math.max(2.0, 5.0 - Math.min(2.5, m.warpRating * 0.35));
      }
    } else {
      state.warpActive = false;
      if (state.warpCooldown > 0) state.warpCooldown = Math.max(0, state.warpCooldown - dt);
    }

    // Trigger Hyperdrive Warp Dash when boost pressed & warp core ready
    if (boostCmd && m.warpRating > 0 && !state.warpActive && state.warpCooldown <= 0) {
      state.warpActive = true;
      state.warpTimer = clamp(1.35 + m.warpRating * 0.22, 1.4, 3.2);
      state.boosting = true;
    } else if (boostCmd && !state.warpActive && m.fuel > 0 && state.fuel > 0) {
      boostMult = 1.65;
      state.fuel = Math.max(0, state.fuel - dt * (1100 / (m.fuel + 25)));
      state.boosting = true;
    } else if (!state.warpActive) {
      state.fuel = Math.min(100, state.fuel + dt * (8 + m.power * 0.35));
    }

    const warpMult = state.warpActive ? 3.2 : boostMult;
    if (state.warpActive) state.boosting = true;

    // 6-DOF attitude control
    let turnRate = steer * (state.warpActive ? 0.65 : 1.85);
    if (ctl.useTargetYaw && typeof ctl.yaw === 'number') {
      turnRate = clamp(angDiff(state.yaw, ctl.yaw) * 2.2, -2.2, 2.2);
    }
    state.yaw += turnRate * dt;

    const targetPitch = clamp((Math.abs(pitchCmd) > 0.01 ? pitchCmd : liftCmd * 0.45) * 1.05, -1.15, 1.15);
    const targetRoll = clamp(-turnRate * 0.45, -0.75, 0.75);
    state.pitch = expApproach(state.pitch, targetPitch, 5.2, dt);
    state.roll = expApproach(state.roll, targetRoll, 5.8, dt);
    quatFromFlightAngles(state.pitch, state.yaw, state.roll, state.q);

    const fwd = forwardFromQuat(state.q);
    const left = leftFromQuat(state.q);

    // Ion / Warp main propulsion
    const baseAcc = clamp(Math.max(m.thrust / m.mass, 22), 20, 44);
    const effThr = state.warpActive ? Math.max(1.0, thr) : thr;
    thrustAcc = baseAcc * warpMult * (effThr >= 0 ? effThr : effThr * 0.55);

    state.v.x += fwd.x * thrustAcc * dt;
    state.v.y += fwd.y * thrustAcc * dt;
    state.v.z += fwd.z * thrustAcc * dt;

    // Antigrav / repulsor vertical lift & gravity compensation
    const wantVy = liftCmd * 22 + fwd.y * Math.max(0, state.v.x * fwd.x + state.v.z * fwd.z) * 0.4;
    const grounded = typeof env?.onGround === 'boolean'
      ? (env.onGround && liftCmd <= 0 && effThr <= 0 && state.v.y <= 0.1)
      : (state.p.y <= floorY + 0.1 && liftCmd <= 0 && effThr <= 0 && state.v.y <= 0.1);
    if (!grounded || liftCmd > 0 || effThr > 0) {
      liftAcc = clamp(g + (wantVy - state.v.y) * 4.2, 0, g * 2.5 + 30);
      state.v.y += (liftAcc - g) * dt;
      state.grounded = false;
      state.airborne = true;
    } else {
      state.grounded = true;
      state.airborne = false;
      state.v.y = 0;
    }

    // Smooth flight-vector stabilization (high-speed warp stays razor sharp!)
    const sideVel = state.v.x * left.x + state.v.y * left.y + state.v.z * left.z;
    const dampSide = 1 - Math.exp(-dt * (state.warpActive ? 8.0 : 3.2));
    state.v.x -= left.x * sideVel * dampSide;
    state.v.y -= left.y * sideVel * dampSide;
    state.v.z -= left.z * sideVel * dampSide;

    // Velocity damping (relaxed during Warp so speed easily surges > 85+ studs/s!)
    const drag = state.warpActive ? 0.55 : (Math.abs(effThr) > 0.05 ? 0.95 : 1.75);
    const keep = Math.exp(-dt * drag);
    state.v.x *= keep;
    state.v.z *= keep;
    if (!liftCmd && Math.abs(fwd.y) < 0.08) state.v.y *= Math.exp(-dt * 1.5);

    // Life support keeps crew O2 = 100% in high altitude / space when O2 present
    if (m.o2 >= 8) state.o2 = 100;

    if (integrate) {
      state.p.x += state.v.x * dt;
      state.p.y += state.v.y * dt;
      state.p.z += state.v.z * dt;
      const newFloor = resolveGroundY(env, state.p.x, state.p.z) + state.halfHeight;
      if (state.p.y <= newFloor) {
        state.p.y = newFloor;
        if (state.v.y < 0) state.v.y = 0;
        if (liftCmd <= 0 && effThr <= 0) {
          state.grounded = true;
          state.airborne = false;
        }
      }
    }
  }

  // ==========================================================================
  // MODE 4 & 5: BOAT & SUBMARINE (Archimedes Buoyancy, Sails & Ballast Dive)
  // ==========================================================================
  else if (mode === 'boat' || mode === 'submarine') {
    const seaY = waterInfo.seaY ?? DEFAULT_SEA_Y;
    const inWater = waterInfo.hasWater || state.p.y <= seaY + 3.0;
    const draft = 1.6;
    const subFraction = inWater ? clamp((seaY - (state.p.y - draft)) / (2 * draft), 0, 1) : 0;
    state.subFraction = subFraction;
    state.submerged = subFraction > 0.55 || state.p.y < seaY - 1.2;

    const sinY = Math.sin(state.yaw), cosY = Math.cos(state.yaw);
    const fwdSpd = state.v.x * sinY + state.v.z * cosY;
    const sideSpd = state.v.x * cosY - state.v.z * sinY;

    // 1. Archimedes Buoyancy & Submarine Ballast Control
    if (inWater && subFraction > 0) {
      let buoyStrength = evp && evp.buoyancyRatio > 0
        ? clamp(evp.buoyancyRatio * 1.2, 1.35, 2.2)
        : 1.85;
      let ballastAcc = 0;

      if (mode === 'submarine' && m.o2 > 0) {
        if (liftCmd < -0.05) {
          // Flood ballast tanks & dive underwater smoothly!
          buoyStrength = 0.42;
          ballastAcc = liftCmd * 14.0;
        } else if (liftCmd > 0.05) {
          // Blow ballast tanks & ascend cleanly to waterline without leaping out of the sea
          buoyStrength = 2.05;
          ballastAcc = liftCmd * 13.0 * Math.min(1, subFraction * 1.4);
        } else if (state.p.y < seaY - 1.5) {
          // Neutral trim underwater holds depth cleanly
          buoyStrength = 1.0;
          ballastAcc = -state.v.y * 3.0;
        }
      }

      liftAcc = g * buoyStrength * subFraction + Math.max(0, ballastAcc);
      state.v.y += (g * buoyStrength * subFraction + ballastAcc - g) * dt;
      state.v.y *= Math.exp(-dt * subFraction * 3.8);
    } else {
      state.v.y -= g * dt;
    }

    // 2. Wind-Sail Forward Thrust (`s.sail > 0`)
    let sailAcc = 0;
    if (m.sail > 0 && inWater && subFraction > 0.05) {
      const wind = env?.wind || { x: 0, z: 12 };
      const windSpd = Math.hypot(wind.x, wind.z);
      if (windSpd > 0.01) {
        const align = (sinY * wind.x + cosY * wind.z) / windSpd;
        const sailEff = clamp(0.48 + 0.52 * align, 0.25, 1.0);
        const sailThrottle = thr < -0.1 ? 0 : Math.max(0.75, thr);
        sailAcc = clamp((m.sail * 3.5 / m.mass) * (windSpd / 10) * sailEff, 3.0, 16) * sailThrottle;
      }
    }

    // 3. Marine Engine / Hydro-Jet Thrust
    const hasMarineDrive = !evp || evp.canDrive || evp.engines.length > 0;
    const marineEngineAcc = (hasMarineDrive && (m.thrust > 0 || (evp && evp.engines.length > 0)))
      ? clamp((Math.max(m.thrust, (evp?.engines?.length || 0) * 180) / m.mass) * 0.72, 6, 28) * boostMult * (thr >= 0 ? thr : thr * 0.55)
      : 0;
    thrustAcc = sailAcc + marineEngineAcc;

    state.v.x += sinY * thrustAcc * dt;
    state.v.z += cosY * thrustAcc * dt;

    // 4. Keel Lateral Stability & Hydrodynamic Drag
    const keelGrip = 2.8 + subFraction * 3.8;
    const sideDamp = 1 - Math.exp(-dt * keelGrip);
    state.v.x -= cosY * sideSpd * sideDamp;
    state.v.z += sinY * sideSpd * sideDamp;

    const waterDrag = 0.55 + subFraction * 0.40;
    const keep = Math.exp(-dt * waterDrag);
    state.v.x *= keep;
    state.v.z *= keep;

    // 5. Rudder Steering (strictly derived from steering controls / rudder when emergent active)
    const canBoatSteer = !evp || evp.canSteer;
    const rudderAuth = clamp(0.35 + Math.abs(fwdSpd) / 6, 0.35, 1.15);
    state.yaw += (canBoatSteer ? steer * 1.55 * rudderAuth : 0) * dt;
    const targetPitch = (mode === 'submarine' && Math.abs(liftCmd) > 0.05) ? clamp(liftCmd * 0.32, -0.4, 0.4) : 0;
    const targetRoll = clamp(-steer * 0.14 * Math.min(1, Math.abs(fwdSpd) / 8), -0.28, 0.28);
    state.pitch = expApproach(state.pitch, targetPitch, 5.0, dt);
    state.roll = expApproach(state.roll, targetRoll, 5.5, dt);

    // 6. O2 Life Support Underwater
    if (state.submerged) {
      if (m.o2 >= 8) {
        state.o2 = 100;
      } else {
        state.o2 = Math.max(0, state.o2 - dt * 6.0);
      }
    } else {
      state.o2 = Math.min(100, state.o2 + dt * 25);
    }

    if (integrate) {
      state.p.x += state.v.x * dt;
      state.p.y += state.v.y * dt;
      state.p.z += state.v.z * dt;
      const newFloor = resolveGroundY(env, state.p.x, state.p.z) + state.halfHeight;
      if (state.p.y <= newFloor) {
        state.p.y = newFloor;
        if (state.v.y < 0) state.v.y = 0;
      }
    }
    state.grounded = state.p.y <= floorY + 0.08;
    state.airborne = !inWater && !state.grounded;
    quatFromFlightAngles(state.pitch, state.yaw, state.roll, state.q);
  }

  // ==========================================================================
  // MODE 6: GROUND VEHICLE (Car / Racecar / Truck / Rover / Tank / Soapbox / Block)
  // ==========================================================================
  else if (mode === 'ground') {
    const sinY = Math.sin(state.yaw), cosY = Math.cos(state.yaw);
    const fwdSpd = state.v.x * sinY + state.v.z * cosY;
    const sideSpd = state.v.x * cosY - state.v.z * sinY;
    const grounded = typeof env?.onGround === 'boolean'
      ? env.onGround
      : (state.p.y <= floorY + 0.16 && state.v.y <= 0.5);

    // Sample terrain slope gradient for first-principles downhill rolling vs sliding friction!
    let slopeAx = 0, slopeAz = 0;
    if (evp && grounded && typeof env?.groundY === 'function' && g > 0) {
      const eps = 0.5;
      const dhdx = (env.groundY(state.p.x + eps, state.p.z) - env.groundY(state.p.x - eps, state.p.z)) / (2 * eps);
      const dhdz = (env.groundY(state.p.x, state.p.z + eps) - env.groundY(state.p.x, state.p.z - eps)) / (2 * eps);
      slopeAx = -g * dhdx / (1 + dhdx * dhdx);
      slopeAz = -g * dhdz / (1 + dhdz * dhdz);
    }

    const handbrake = liftCmd > 0.1;
    const braking = grounded && thr < -0.05 && fwdSpd > 1.5;

    if (evp && !evp.canRoll) {
      // Wheel-less brick block on ground: high Coulomb sliding friction — sticks on slopes & refuses to roll!
      const muSlide = 0.65;
      const hasDrive = evp.canDrive && evp.engines.length > 0;
      thrustAcc = hasDrive ? clamp((m.thrust / m.mass) * 0.4, 4, 18) * thr : 0;
      const netAx = slopeAx + sinY * thrustAcc;
      const netAz = slopeAz + cosY * thrustAcc;
      const netMag = Math.hypot(netAx, netAz);
      const maxStaticAcc = g * muSlide;
      if (grounded) {
        if (netMag <= maxStaticAcc && Math.hypot(state.v.x, state.v.z) < 0.5) {
          state.v.x *= Math.exp(-dt * 24);
          state.v.z *= Math.exp(-dt * 24);
        } else {
          const slideMag = Math.max(0, netMag - maxStaticAcc);
          if (netMag > 1e-6 && slideMag > 0) {
            state.v.x += (netAx / netMag) * slideMag * dt;
            state.v.z += (netAz / netMag) * slideMag * dt;
          }
          const slideDamp = Math.exp(-dt * 9.0);
          state.v.x *= slideDamp;
          state.v.z *= slideDamp;
        }
      } else {
        state.v.y -= g * dt;
      }
      state.pitch = expApproach(state.pitch, 0, 8, dt);
      state.roll = expApproach(state.roll, 0, 8, dt);
    } else {
      // Wheeled vehicle (or legacy non-evp ground vehicle):
      // Free-rolling without engine (evp.canDrive === false -> 0 engine thrust, low rolling resistance!)
      const hasEngineDrive = !evp || evp.canDrive;
      const wheelDriveAcc = hasEngineDrive ? clamp((m.thrust + m.torque * 1.6) / m.mass, 26, 58) : 0;
      const accelScale = braking ? 2.4 : (thr >= 0 ? 1.15 : 0.72);
      thrustAcc = hasEngineDrive
        ? (grounded ? wheelDriveAcc : wheelDriveAcc * 0.28) * (boostMult > 1 ? 1.65 : 1.0) * thr * accelScale
        : 0;

      state.v.x += sinY * thrustAcc * dt;
      state.v.z += cosY * thrustAcc * dt;

      // Apply gravity downhill slope projection on wheeled builds (soapbox rolls smoothly down hills!)
      if (evp && grounded) {
        const slopeFwd = slopeAx * sinY + slopeAz * cosY;
        const slopeSide = slopeAx * cosY - slopeAz * sinY;
        state.v.x += (sinY * slopeFwd + cosY * slopeSide * 0.15) * dt;
        state.v.z += (cosY * slopeFwd - sinY * slopeSide * 0.15) * dt;
      }

      // Aerodynamic spoiler downforce keeps fast cars glued to ground
      const downforceAcc = grounded && m.wingLift > 0 ? Math.min(g * 0.6, (m.wingLift / m.mass) * (fwdSpd * fwdSpd) * 0.0005) : 0;

      // Damaged corner scrape drag (e.g., 3-wheel car dragging an unsupported corner!)
      const scrapeDrag = evp?.asymmetry?.cornerScrapeDrag || 0;

      // High-grip lateral tire friction (holding Space drops rear grip for awesome LEGO Power-Drift!)
      if (grounded) {
        const tireGrip = handbrake ? 2.6 : (10.5 + (downforceAcc > 0 ? 2.5 : 0));
        const sideDamp = 1 - Math.exp(-dt * tireGrip);
        state.v.x -= cosY * sideSpd * sideDamp;
        state.v.z += sinY * sideSpd * sideDamp;

        // Rolling resistance: engine-less wheeled builds coast freely with authentic low rolling resistance!
        const baseDrag = !hasEngineDrive
          ? (handbrake ? 3.5 : (0.045 + scrapeDrag * 0.85))
          : (handbrake ? 1.45 : ((Math.abs(thr) > 0.05 ? 0.68 : 2.9) + scrapeDrag * 0.75));
        const keep = Math.exp(-dt * baseDrag);
        state.v.x *= keep;
        state.v.z *= keep;
      } else {
        state.v.y -= g * dt;
      }

      // Steering: strictly derived from steering controls / Ackermann geometry when emergent active!
      let turnRate = 0;
      if (evp) {
        if (grounded && evp.canSteer) {
          if (m.isTrackedTank && !evp.steeringControls.length) {
            turnRate = steer * 1.85;
          } else {
            // Front-wheel Ackermann steering: turnRate = (v_fwd / wheelbase) * tan(delta)
            const wb = clamp(evp.diagnostics?.wheelbaseZ || 6.0, 3.0, 18.0);
            const maxDelta = handbrake ? 0.68 : 0.54;
            const ackGain = clamp(wb / 4.2, 1.0, 2.2);
            const curFwd = state.v.x * sinY + state.v.z * cosY;
            turnRate = clamp((curFwd / wb) * Math.tan(steer * maxDelta) * ackGain, -2.8, 2.8);
          }
        }
        // Damaged 3-wheel car scrapes & pulls yaw gently toward the dragging unsupported corner!
        if (grounded && scrapeDrag > 0.05 && Math.abs(evp.asymmetry.wheelSupportX) > 0.2) {
          const curFwd = state.v.x * sinY + state.v.z * cosY;
          turnRate += clamp(-evp.asymmetry.wheelSupportX * 0.25 * (curFwd / 12), -0.65, 0.65);
        }
      } else {
        // Legacy compatibility path (zero regressions for vehicle-physics.mjs & e2e-opensets-flight.mjs)
        if (grounded) {
          if (m.isTrackedTank) {
            turnRate = steer * 1.85;
          } else {
            const revSign = fwdSpd < -0.6 ? -1 : 1;
            const speedFactor = Math.abs(thr) > 0.05 || Math.abs(fwdSpd) > 0.4
              ? Math.max(0.42, clamp(Math.abs(fwdSpd) / 3.2, 0, 1)) * revSign
              : 0.35;
            const highSpeedStability = 1.0 / (1.0 + Math.abs(fwdSpd) * 0.014);
            turnRate = steer * (handbrake ? 3.1 : 2.35) * speedFactor * highSpeedStability;
          }
        } else {
          turnRate = steer * 0.55;
        }
      }
      state.yaw += turnRate * dt;

      // Suspension pitch & cornering body roll + physical missing-wheel tilt asymmetry!
      const asymPitch = evp?.asymmetry?.wheelTiltPitch || 0;
      const asymRoll = evp?.asymmetry?.wheelTiltRoll || 0;
      const targetPitch = grounded ? clamp((hasEngineDrive ? thr * 0.045 : 0) + asymPitch, -0.35, 0.35) : expApproach(state.pitch, 0, 2, dt);
      const targetRoll = grounded ? clamp(turnRate * Math.min(1, Math.abs(fwdSpd) / 14) * 0.06 + asymRoll, -0.45, 0.45) : 0;
      state.pitch = expApproach(state.pitch, targetPitch, 8.0, dt);
      state.roll = expApproach(state.roll, targetRoll, 8.0, dt);
    }

    if (integrate) {
      state.p.x += state.v.x * dt;
      state.p.y += state.v.y * dt;
      state.p.z += state.v.z * dt;
      const newFloor = resolveGroundY(env, state.p.x, state.p.z) + state.halfHeight;
      if (state.p.y <= newFloor) {
        state.p.y = newFloor;
        state.v.y = 0;
        state.grounded = true;
        state.airborne = false;
      } else {
        state.grounded = false;
        state.airborne = true;
      }
    } else {
      state.grounded = grounded;
      state.airborne = !grounded;
    }
    quatFromFlightAngles(state.pitch, state.yaw, state.roll, state.q);
  }

  // ==========================================================================
  // MODE 8: MICRO GEAR (Wearable Pocket Blaster / Jetpack / Pocket Drill)
  // ==========================================================================
  else {
    const sinY = Math.sin(state.yaw), cosY = Math.cos(state.yaw);
    const moveAcc = 20 * m.imagMult * 0.55;
    thrustAcc = moveAcc * thr;
    state.v.x += sinY * thrustAcc * dt;
    state.v.z += cosY * thrustAcc * dt;

    if (liftCmd > 0 && m.lift > 0 && state.fuel > 0) {
      liftAcc = g + 15;
      state.v.y = Math.min(14, state.v.y + 15 * dt);
      state.fuel = Math.max(0, state.fuel - dt * 18);
    } else {
      state.v.y -= g * dt;
    }

    const keep = Math.exp(-dt * 4.5);
    state.v.x *= keep;
    state.v.z *= keep;
    state.yaw += steer * 2.5 * dt;
    state.pitch = expApproach(state.pitch, pitchCmd * 0.35, 8, dt);
    state.roll = expApproach(state.roll, 0, 8, dt);

    if (integrate) {
      state.p.x += state.v.x * dt;
      state.p.y += state.v.y * dt;
      state.p.z += state.v.z * dt;
      const newFloor = resolveGroundY(env, state.p.x, state.p.z) + state.halfHeight;
      if (state.p.y <= newFloor) {
        state.p.y = newFloor;
        state.v.y = 0;
        state.grounded = true;
        state.airborne = false;
      } else {
        state.grounded = false;
        state.airborne = true;
      }
    }
    quatFromFlightAngles(state.pitch, state.yaw, state.roll, state.q);
  }

  // Synchronize angular velocity `w` from orientation delta (for Rig / Body consumers)
  const invDt = 1 / dt;
  setVec3(
    state.w,
    clamp(-(state.pitch - prevPitch) * invDt, -12, 12),
    clamp(angDiff(prevYaw, state.yaw) * invDt, -12, 12),
    clamp((state.roll - prevRoll) * invDt, -12, 12),
  );

  state.speed = Math.hypot(state.v.x, state.v.y, state.v.z);
  state.activeSystems = {
    foundryRate: m.foundryRate,
    foundryBricks: state.foundryBricks,
    shield: state.shield,
    shieldDomeRadius: state.shieldDomeRadius,
    crewHousing: m.housing,
    hangarSlots: m.hangars,
    turretDps: m.firepowerDps,
    radarAngle: state.radarAngle,
    turretAngle: state.turretAngle,
  };

  return buildTelemetry(state, m, liftAcc, thrustAcc);
}

function buildTelemetry(state, m, liftAcc, thrustAcc) {
  return {
    mode: state.mode,
    subMode: state.subMode,
    speed: state.speed,
    vAir: state.vAir,
    vTakeoff: state.vTakeoff,
    aoa: state.aoa,
    pitch: state.pitch,
    yaw: state.yaw,
    roll: state.roll,
    airborne: state.airborne,
    grounded: state.grounded,
    submerged: state.submerged,
    subFraction: state.subFraction,
    stalling: state.stalling,
    boosting: state.boosting,
    warpActive: state.warpActive,
    warpCooldown: state.warpCooldown,
    shield: state.shield,
    maxShield: m.shield,
    shieldDomeRadius: state.shieldDomeRadius,
    fuel: state.fuel,
    o2: state.o2,
    foundryBricks: state.foundryBricks,
    radarAngle: state.radarAngle,
    turretAngle: state.turretAngle,
    liftAcc,
    thrustAcc,
  };
}

// ============================================================================
// All-24-Part Capabilities & Gameplay Effect Mapper
// ============================================================================

function partVolume(p) {
  if (Array.isArray(p?.s) && p.s.length >= 3) {
    return Math.max(0.33, (p.s[0] * p.s[1] * p.s[2]) / 3);
  }
  return 1.0;
}

function resolvePartRoleId(p) {
  if (typeof p?.imagine?.roleId === 'number' && p.imagine.roleId >= 0 && p.imagine.roleId <= 23) {
    return p.imagine.roleId | 0;
  }
  if (typeof p?.imagineRole === 'number' && p.imagineRole >= 0 && p.imagineRole <= 23) {
    return p.imagineRole | 0;
  }
  if (typeof p?.fn === 'string' && ROLE_BY_KEY[p.fn] !== undefined) {
    return ROLE_BY_KEY[p.fn];
  }
  return 0;
}

/**
 * Maps EVERY SINGLE ONE of the 24 imagined roles (0..23) and all 10 weapon
 * sub-classes into concrete live gameplay numbers and active capabilities.
 */
export function computeAllPartCapabilities(parts = [], imagination = null, s = null) {
  const list = Array.isArray(parts) ? parts : [];
  const m = extractMetrics(s || {}, imagination || null, DEFAULT_G);
  const imagMult = m.imagMult;

  const counts = new Uint32Array(24);
  const vols = new Float64Array(24);
  const powers = new Float64Array(24);
  const roleParts = Array.from({ length: 24 }, () => []);

  const weapons = [];
  const subClassCounts = {};
  let solarCount = 0;
  let windSailCount = 0;
  let rotorCount = 0;
  let antigravCount = 0;
  let areaDomeCount = 0;
  let ionDriveCount = 0;
  let afterburnerCount = 0;
  let gearboxCount = 0;

  for (let i = 0; i < list.length; i++) {
    const p = list[i];
    const rid = resolvePartRoleId(p);
    const v = partVolume(p);
    const pwr = typeof p?.imagine?.power === 'number'
      ? p.imagine.power
      : (typeof p?.power === 'number' ? p.power : (1 + Math.sqrt(v) * 1.45 + v * 0.35) * imagMult);
    const subId = (p?.imagine?.subClassId ?? p?.subClassId ?? 0) | 0;

    counts[rid]++;
    vols[rid] += v;
    powers[rid] += pwr;
    roleParts[rid].push(p);

    if (rid === 4) {
      const baseSpec = WEAPON_SUBCLASS_SPECS[subId] || WEAPON_SUBCLASS_SPECS[0];
      const dmgMult = subId === 1 ? clamp(imagMult, 1.8, 3.5) : baseSpec.dmgMult;
      const baseDmg = (5 + 3.4 * Math.pow(v, 0.85)) * dmgMult;
      const baseEvery = (0.16 + 0.075 * Math.sqrt(v)) * baseSpec.rateMult / (1 + Math.min(1.2, m.power * 0.04));
      const rateHz = 1 / Math.max(0.05, baseEvery);
      const speed = (95 + v) * baseSpec.speedMult;
      const dps = Math.max(baseDmg * rateHz, 12 * pwr * baseSpec.dpsWeight);
      weapons.push({
        partIndex: i,
        subClassId: baseSpec.id,
        profileName: baseSpec.name,
        dmg: baseDmg,
        dmgMult,
        speed,
        speedMult: baseSpec.speedMult,
        rateHz,
        rateMult: baseSpec.rateMult,
        blastMult: baseSpec.blastMult,
        grav: baseSpec.grav,
        penetration: baseSpec.penetration,
        arcLift: baseSpec.arcLift,
        dps,
      });
      subClassCounts[baseSpec.id] = (subClassCounts[baseSpec.id] || 0) + 1;
    } else if (rid === 7) {
      if (subId === 14) ionDriveCount++;
      else afterburnerCount++;
    } else if (rid === 8) {
      if (subId === 13 || p?.id === 'rotor') rotorCount++;
      else antigravCount++;
    } else if (rid === 11) {
      if (subId === 21) solarCount++;
      else windSailCount++;
    } else if (rid === 14) {
      if (subId === 22) gearboxCount++;
    } else if (rid === 15) {
      if (subId === 18) areaDomeCount++;
    }
  }

  // Also absorb summary-only role counts if caller passed summary without full per-part array
  if (imagination?.roleCounts) {
    for (let rid = 0; rid < 24; rid++) {
      const k = ROLE_DEFS[rid].key;
      const rc = imagination.roleCounts[k] || 0;
      if (rc > counts[rid]) counts[rid] = rc;
    }
  }

  const powerBoost = 1 + Math.min(0.85, (m.power + powers[14] * 2.5) * 0.012) + m.synergyScore * 0.0025;

  // Build concrete capability entries for ALL 24 roles (0..23)
  const hullIntegrity = counts[0] > 0 ? Math.max(vols[0] * 18 + counts[0] * 12, imagination?.structuralIntegrity ? imagination.structuralIntegrity * 0.5 : 0) : 0;
  const armorRating = counts[1] > 0 ? Math.max(m.armor, (counts[1] * 14 + vols[1] * 10.5) * imagMult) : 0;
  const armorReductionPct = armorRating > 0 ? clamp(armorRating / (armorRating + 55), 0, 0.72) : 0;
  const seatCount = counts[2];
  const canopyO2 = counts[3] > 0 ? Math.max(vols[3] * 10, counts[3] * 12) : 0;
  const totalWeaponDps = weapons.length > 0
    ? weapons.reduce((acc, w) => acc + w.dps, 0) * powerBoost
    : (counts[4] > 0 ? Math.max(m.firepowerDps, counts[4] * 35 * imagMult) : 0);
  const ramDamage = counts[5] > 0 ? Math.max(m.blade, (counts[5] * 16 + vols[5] * 12) * imagMult) : 0;
  const drillPower = counts[6] > 0 ? Math.max(m.drill, (counts[6] * 18 + powers[6] * 14)) : 0;

  let forwardThrustN = 0, verticalThrustN = 0;
  for (const p of roleParts[7]) {
    const f = (145 * partVolume(p) + 120) * imagMult * powerBoost;
    if ((p.f | 0) === 5) verticalThrustN += f;
    else forwardThrustN += f;
  }
  if (counts[7] > 0 && forwardThrustN + verticalThrustN === 0) {
    forwardThrustN = Math.max(m.thrust, counts[7] * 260 * imagMult * powerBoost);
  }

  const hoverLiftN = counts[8] > 0
    ? Math.max(m.lift, (counts[8] * 180 + vols[8] * 150) * imagMult)
    : 0;
  const wingArea = roleParts[9].reduce((acc, p) => acc + (p.s ? p.s[0] * p.s[2] : 12), 0) || (counts[9] * 12);
  const wingLiftN = counts[9] > 0 ? Math.max(m.wingLift, (wingArea * 50 + counts[9] * 40) * imagMult) : 0;
  const wheelThrustN = counts[10] > 0 ? (vols[10] * 70 + counts[10] * 55) * imagMult : 0;
  const wheelTorqueNm = counts[10] > 0 ? (counts[10] * 24 + vols[10] * 12) * imagMult : 0;
  const sailArea = roleParts[11].reduce((acc, p) => acc + (p.s ? p.s[0] * p.s[1] : 40), 0) || (counts[11] * 40);
  const windThrustN = counts[11] > 0 ? (counts[11] * 35 + sailArea * 6.5) * imagMult : 0;
  const solarPowerMw = solarCount > 0 ? (solarCount * 4.5 + sailArea * 0.45) * imagMult : (counts[11] > 0 ? sailArea * 0.12 : 0);
  const fuelCapacity = counts[12] > 0 ? Math.max(m.fuel, (counts[12] * 24 + vols[12] * 18) * imagMult) : 0;
  const o2Capacity = counts[13] > 0 ? Math.max(m.o2, (counts[13] * 35 + vols[13] * 32) * imagMult) : 0;
  const powerGridMw = counts[14] > 0 ? Math.max(m.power, (counts[14] * 12 + vols[14] * 8.5) * imagMult) : 0;
  const shieldCapacity = counts[15] > 0 ? Math.max(m.shield, (counts[15] * 32 + vols[15] * 24) * imagMult * powerBoost) : 0;
  const shieldDomeRadius = shieldCapacity > 0 ? Math.max(m.shieldDomeRadius, 4.5 + Math.sqrt(shieldCapacity) * 0.95) : 0;
  const lightIntensity = counts[16] > 0 ? (counts[16] * 30 + vols[16] * 12) * imagMult : 0;
  const beamRangeStuds = counts[16] > 0 ? 26 + counts[16] * 14 : 0;
  const sensorRangeStuds = counts[17] > 0 ? Math.max(m.sensor, (counts[17] * 65 + vols[17] * 26) * imagMult) : 0;
  const cargoCapacity = counts[18] > 0 ? Math.max(m.cargo, (counts[18] * 18 + vols[18] * 15) * imagMult) : 0;
  const warpRating = counts[19] > 0 ? Math.max(m.warpRating, (counts[19] * 1.8 + Math.sqrt(Math.max(1, vols[19])) * 0.9) * imagMult) : 0;
  const turretTorqueNm = counts[20] > 0 ? (counts[20] * 26 + vols[20] * 12) * imagMult : 0;
  const turretDps = counts[20] > 0 ? (counts[20] * 16 + powers[20] * 4) * powerBoost : 0;
  const crewHousing = counts[21] > 0 ? Math.max(m.housing, Math.max(counts[21], vols[21] * 0.95)) : 0;
  const hangarDeckArea = roleParts[22].reduce((acc, p) => acc + (p.s ? p.s[0] * p.s[2] : 16), 0) || (counts[22] * 16);
  const hangarSlots = counts[22] > 0 ? Math.max(m.hangars, Math.max(counts[22], hangarDeckArea / 16)) : 0;
  const foundryRatePerSec = counts[23] > 0 ? Math.max(m.foundryRate, (counts[23] * 3.5 + vols[23] * 2.2) * imagMult * powerBoost) : 0;

  const byId = [
    {
      id: 0, key: 'hull', name: ROLE_DEFS[0].name, count: counts[0], active: counts[0] > 0,
      primaryMetric: hullIntegrity,
      metrics: { structuralHp: hullIntegrity, buoyancyVolume: vols[0], floatsOnWater: vols[0] > 0 },
    },
    {
      id: 1, key: 'armor', name: ROLE_DEFS[1].name, count: counts[1], active: counts[1] > 0,
      primaryMetric: armorRating,
      metrics: { armorRating, damageReductionPct: armorReductionPct, blastResistance: armorReductionPct * 1.2 },
    },
    {
      id: 2, key: 'seat', name: ROLE_DEFS[2].name, count: seatCount, active: seatCount > 0,
      primaryMetric: seatCount,
      metrics: { seatCount, controllable: seatCount > 0, crewCapacity: seatCount, commandBonus: seatCount > 0 ? 1 + seatCount * 0.05 : 1 },
    },
    {
      id: 3, key: 'canopy', name: ROLE_DEFS[3].name, count: counts[3], active: counts[3] > 0,
      primaryMetric: canopyO2,
      metrics: { pressurized: counts[3] > 0, driverProtectionPct: counts[3] > 0 ? clamp(0.35 + counts[3] * 0.12, 0, 0.8) : 0, bonusO2: canopyO2 },
    },
    {
      id: 4, key: 'gun', name: ROLE_DEFS[4].name, count: counts[4], active: counts[4] > 0,
      primaryMetric: totalWeaponDps,
      metrics: { weaponCount: counts[4], totalDps: totalWeaponDps, subClassesPresent: Object.keys(subClassCounts).map(Number), weapons },
    },
    {
      id: 5, key: 'blade', name: ROLE_DEFS[5].name, count: counts[5], active: counts[5] > 0,
      primaryMetric: ramDamage,
      metrics: { ramDamage, impactArmor: vols[5] * 8, ramThresholdSpeed: counts[5] > 0 ? 9 : 13 },
    },
    {
      id: 6, key: 'drill', name: ROLE_DEFS[6].name, count: counts[6], active: counts[6] > 0,
      primaryMetric: drillPower,
      metrics: { drillPower, carveRadius: counts[6] > 0 ? 1.5 + Math.sqrt(vols[6]) * 0.55 : 0, carveRatePerSec: counts[6] > 0 ? 11 : 0 },
    },
    {
      id: 7, key: 'engine', name: ROLE_DEFS[7].name, count: counts[7], active: counts[7] > 0,
      primaryMetric: forwardThrustN + verticalThrustN,
      metrics: { forwardThrustN, verticalThrustN, afterburnerBoostMult: counts[7] > 0 ? 1.65 : 1, ionDriveCount, afterburnerCount },
    },
    {
      id: 8, key: 'hover', name: ROLE_DEFS[8].name, count: counts[8], active: counts[8] > 0,
      primaryMetric: hoverLiftN,
      metrics: { verticalLiftN: hoverLiftN, hoverTwr: hoverLiftN / m.weight, vtolCapable: hoverLiftN / m.weight >= 0.85, rotorCount, antigravCount },
    },
    {
      id: 9, key: 'wing', name: ROLE_DEFS[9].name, count: counts[9], active: counts[9] > 0,
      primaryMetric: wingLiftN,
      metrics: { wingLiftN, wingArea, takeoffSpeed: counts[9] > 0 ? m.vTakeoff : 0, maxBankAngleRad: counts[9] > 0 ? 0.85 : 0, glideRatio: counts[9] > 0 ? clamp(4 + wingArea * 0.12, 4, 18) : 0 },
    },
    {
      id: 10, key: 'wheel', name: ROLE_DEFS[10].name, count: counts[10], active: counts[10] > 0,
      primaryMetric: wheelThrustN + wheelTorqueNm,
      metrics: { wheelCount: counts[10], wheelThrustN, mechanicalTorqueNm: wheelTorqueNm, tractionGrip: counts[10] > 0 ? 9.5 : 0, tankPivotCapable: counts[10] >= 6 || (counts[10] >= 2 && counts[1] >= 3) },
    },
    {
      id: 11, key: 'sail', name: ROLE_DEFS[11].name, count: counts[11], active: counts[11] > 0,
      primaryMetric: windThrustN + solarPowerMw * 10,
      metrics: { sailArea, windThrustN, solarPowerMw, isSolarArray: solarCount > 0, windSailCount, solarCount },
    },
    {
      id: 12, key: 'fuel', name: ROLE_DEFS[12].name, count: counts[12], active: counts[12] > 0,
      primaryMetric: fuelCapacity,
      metrics: { fuelCapacity, boostDurationSec: fuelCapacity > 0 ? clamp(2.5 + fuelCapacity * 0.04, 2.5, 24) : 0, boostMultiplier: counts[12] > 0 ? 1.65 : 1, explosionYieldOnHit: vols[12] * 5 },
    },
    {
      id: 13, key: 'oxygen', name: ROLE_DEFS[13].name, count: counts[13], active: counts[13] > 0,
      primaryMetric: o2Capacity,
      metrics: { o2Capacity, diveDurationSec: o2Capacity > 0 ? o2Capacity * 4 : 0, spaceCapable: o2Capacity >= 20, submersibleCapable: o2Capacity >= 20 },
    },
    {
      id: 14, key: 'power', name: ROLE_DEFS[14].name, count: counts[14], active: counts[14] > 0,
      primaryMetric: powerGridMw,
      metrics: { powerGridMw, powerBoostMult: powerBoost, shieldRegenBonusPerSec: powerGridMw * 0.4, gearboxTorqueNm: gearboxCount * 35 * imagMult },
    },
    {
      id: 15, key: 'shield', name: ROLE_DEFS[15].name, count: counts[15], active: counts[15] > 0,
      primaryMetric: shieldCapacity,
      metrics: { shieldCapacity, shieldRegenPerSec: shieldCapacity > 0 ? 4 + powerGridMw * 0.4 : 0, shieldDomeRadius, isAreaDome: areaDomeCount > 0 || shieldDomeRadius >= 15 },
    },
    {
      id: 16, key: 'light', name: ROLE_DEFS[16].name, count: counts[16], active: counts[16] > 0,
      primaryMetric: lightIntensity,
      metrics: { lampCount: counts[16], lightIntensity, beamRangeStuds, nightVisionBonus: counts[16] > 0 ? clamp(0.25 * counts[16], 0.25, 1.0) : 0 },
    },
    {
      id: 17, key: 'sensor', name: ROLE_DEFS[17].name, count: counts[17], active: counts[17] > 0,
      primaryMetric: sensorRangeStuds,
      metrics: { sensorRangeStuds, radarSweepHz: counts[17] > 0 ? 0.35 + Math.min(0.65, counts[17] * 0.12) : 0, detectsOre: counts[17] > 0, detectsThreats: counts[17] > 0, detectsTreasure: counts[17] > 0 },
    },
    {
      id: 18, key: 'cargo', name: ROLE_DEFS[18].name, count: counts[18], active: counts[18] > 0,
      primaryMetric: cargoCapacity,
      metrics: { cargoCapacity, salvageMagnetRadius: counts[18] > 0 ? 8 + Math.sqrt(cargoCapacity) * 0.8 : 0, brickSlots: Math.round(cargoCapacity * 4) },
    },
    {
      id: 19, key: 'hyperdrive', name: ROLE_DEFS[19].name, count: counts[19], active: counts[19] > 0,
      primaryMetric: warpRating,
      metrics: { warpRating, warpSpeedMult: counts[19] > 0 ? 3.2 : 1.0, warpDurationSec: counts[19] > 0 ? clamp(1.35 + warpRating * 0.22, 1.4, 3.2) : 0, warpCooldownSec: counts[19] > 0 ? Math.max(2.0, 5.0 - Math.min(2.5, warpRating * 0.35)) : 0, jumpRangeSectors: warpRating * 12 },
    },
    {
      id: 20, key: 'turret', name: ROLE_DEFS[20].name, count: counts[20], active: counts[20] > 0,
      primaryMetric: turretDps + turretTorqueNm,
      metrics: { turretCount: counts[20], turretDps, articulationTorqueNm: turretTorqueNm, slewRateRadPerSec: counts[20] > 0 ? 2.4 + Math.min(3.0, turretTorqueNm * 0.01) : 0, aimArcDeg: counts[20] > 0 ? 360 : 0 },
    },
    {
      id: 21, key: 'habitat', name: ROLE_DEFS[21].name, count: counts[21], active: counts[21] > 0,
      primaryMetric: crewHousing,
      metrics: { crewHousing, citizenCapacity: Math.round(crewHousing * 2), lifeSupportBonus: vols[21] * 8 },
    },
    {
      id: 22, key: 'hangar', name: ROLE_DEFS[22].name, count: counts[22], active: counts[22] > 0,
      primaryMetric: hangarSlots,
      metrics: { hangarSlots, dockingDeckArea: hangarDeckArea, launchBonusSpeed: counts[22] > 0 ? 12 : 0, repairRatePerSec: counts[22] > 0 ? 4 + hangarSlots * 2 : 0 },
    },
    {
      id: 23, key: 'foundry', name: ROLE_DEFS[23].name, count: counts[23], active: counts[23] > 0,
      primaryMetric: foundryRatePerSec,
      metrics: { foundryRatePerSec, bricksPerMinute: foundryRatePerSec * 60, autoRepairPerSec: foundryRatePerSec * 0.5, blueprintTier: counts[23] > 0 ? Math.min(5, 1 + Math.floor(foundryRatePerSec / 4)) : 0 },
    },
  ];

  const roles = {};
  const activeRoles = [];
  for (let rid = 0; rid < 24; rid++) {
    roles[byId[rid].key] = byId[rid];
    if (byId[rid].active) activeRoles.push(rid);
  }

  const classification = classifyVehicleModeDetailed(s, imagination);

  return {
    vehicleMode: classification.mode,
    subMode: classification.subMode,
    classificationReason: classification.reason,
    activeRoles,
    activeRoleCount: activeRoles.length,
    roles,
    byId,
    weapons: {
      count: weapons.length,
      totalDps: totalWeaponDps,
      subClassCounts,
      list: weapons,
    },
    summary: {
      mass: m.mass,
      thrust: Math.max(m.thrust, forwardThrustN + wheelThrustN),
      lift: Math.max(m.lift, hoverLiftN + verticalThrustN),
      wingLift: wingLiftN,
      takeoffSpeed: m.vTakeoff,
      armorRating,
      armorReductionPct,
      totalDps: totalWeaponDps + turretDps,
      turretDps,
      ramDamage,
      drillPower,
      fuelCapacity,
      o2Capacity: o2Capacity + canopyO2,
      powerGridMw: powerGridMw + solarPowerMw,
      shieldCapacity,
      shieldDomeRadius,
      lightIntensity,
      beamRangeStuds,
      sensorRangeStuds,
      cargoCapacity,
      warpRating,
      crewHousing,
      hangarSlots,
      foundryRatePerSec,
      imaginationMultiplier: imagMult,
      synergyScore: m.synergyScore,
    },
  };
}

// ============================================================================
// First-Principles Emergent Part-Derived Vehicle Analyzer
// 100% Part-Derived (ZERO Set-ID, Name, or Category Hardcoding!)
// ============================================================================

const STEERING_WHEEL_DATS = new Set([
  '3829', '3829a', '3829b', '3829c01', '30663', '2819', '73081', '2741', '9566',
]);
const HANDLEBAR_DATS = new Set(['30031', '30031a', '30031b', '30032']);
const CONTROL_STICK_DATS = new Set([
  '4592', '4592c01', '4592c02', '4592c04', '4593', '3957', '3957a', '3957b', '298c02', '298c03',
]);
const SEAT_DATS = new Set(['4079', '4079a', '4079b', '3829c01', '3829', '2819', '30663', '73081', '30031', '2717', '32551']);
const CAR_CHASSIS_DATS = new Set([
  '52036', '2441', '4211', '4212', '4212b', '52038', '30029', '30149', '30076', '65634',
]);
const CAR_BODY_HOOD_DATS = new Set(['3787', '3788', '50745', '52031', '60212']);
const COCKPIT_WINDSHIELD_DATS = new Set([
  '3823', '30383', '60581', '2437', '6152', '6152a', '4872', '2618', '2418', '2418b',
  '6084', '6085', '2598', '87752', '30372', '30363', '2466', '3821', '3822', '50747', '62360',
]);
const WHEEL_TIRE_DATS = new Set([
  '3641', '4624', '4624c03', '3139', '4084', '6014', '6015', '55981', '55982',
  '30285', '50945', '32019', '86652', '30155', '3483', '3464', '3464c02',
  '51011', '42610', '60208', '4185', '4185a', '4489', '4489a', '6578', '50951',
  '56145', '3634', '2994', '2997', '2998', '44292', '44309', '56890', '56891',
  '87697', '92402', '3739', '3740', '3482', '58090', '61254', '11208',
]);
const AXLE_HOLDER_DATS = new Set(['3137', '3137c01', '122', '122c01', '6157', '4600', '2484']);
const ENGINE_BLOCK_DATS = new Set([
  '2850', '2850a', '2851', '2852', '2853', '2854', '3475', '3475b',
  '4868', '4868a', '4869', '40620', '30332', '32124', '4210', '4210a', '6039', '99012',
]);
const GRILLE_ENGINE_DATS = new Set(['2412', '2412a', '2412b', '61409', '4151', '4151b', '2877']);
const JET_NOZZLE_DATS = new Set([
  '4855', '4854', '4868', '4868a', '4869', '40620', '6039', '99012',
]);
const ROCKET_NOZZLE_DATS = new Set(['3475', '3475b', '4589', '3942', '3942b', '3942c']);
const PROPELLER_DATS = new Set(['3480', '3481', '2421', '30332', '32124', '4745']);
const HYDRO_PROP_DATS = new Set(['6041']);
const ROTOR_DATS = new Set(['2479', '4617', '4617b', '99013', '99013p01', '6040']);
const WING_DATS = new Set([
  '47397', '47398', '54383', '54384', '30356', '30355', '30357', '30358',
  '43722', '43723', '41769', '41770', '48183', '3585', '3586', '4859', '3474',
  '50303', '2413', '3933', '3934', '3935', '3936', '51739', '3479', '2419',
  '6106', '43710', '43711', '43712', '43713',
]);
const BOAT_KEEL_DATS = new Set([
  '997', '997c01', '997c02', '185', '185c01', '185c02', '164', '164c01', '164c02',
  '2551', '2552', '2618', '2619', '2620', '2621', '2622', '30086', '30087',
  '6051', '6052', '6053', '6054', '6024', '54100', '62743', '57789', '64645',
]);
const BOAT_HULL_ACCENT_DATS = new Set(['3063', '3063b', '3007', '2625', '2626']);
const BUILDING_BASEPLATE_DATS = new Set(['3857', '3811', '3867', '3947', '700b', '3028', '4444', '60596']);

function normDatTokens(p) {
  const raw = String(p?.dat || p?.ldr || p?.ldraw || p?.partNum || p?.cat?.partNum || '').trim().toLowerCase();
  if (!raw || raw === 'undefined' || raw === 'null') return { full: '', base: '' };
  const cleaned = raw.replace(/^.*[/\\]/, '').replace(/\.(dat|ldr|mpd)$/i, '').trim();
  const baseMatch = cleaned.match(/^(\d{3,6})/);
  return { full: cleaned, base: baseMatch ? baseMatch[1] : cleaned };
}

function matchDatSet(tok, set) {
  if (!tok.full) return false;
  if (set.has(tok.full) || set.has(tok.base)) return true;
  // Handle printed variants like 30372p79 or 30363ps2
  const noPrint = tok.full.replace(/p[a-z0-9]+$/, '');
  return noPrint !== tok.full && set.has(noPrint);
}

function emergentPartDims(p) {
  const s = Array.isArray(p?.s) && p.s.length >= 3 ? p.s : [1, 3, 1];
  const f = (p?.f | 0) % 6;
  const w = Math.max(1, Number(s[0]) || 1);
  const h = Math.max(1, Number(s[1]) || 1);
  const l = Math.max(1, Number(s[2]) || 1);
  if (f === 1 || f === 3) return [l, h, w];
  if (f > 3) return [w, l * 3, Math.max(1, Math.round(h / 3))];
  return [w, h, l];
}

function tryWasmEmergentProbe(parts) {
  if (!wasmReady || typeof engine?.eb_evp_analyze !== 'function') return null;
  try {
    const n = Math.min(parts.length, 2048);
    const inSlot = wasmBuf('evp_in', Int32Array, Math.max(64, n) * 8);
    const outSlot = wasmBuf('evp_out', Float64Array, 32);
    if (!inSlot || !outSlot) return null;
    for (let i = 0; i < n; i++) {
      const p = parts[i], d = emergentPartDims(p);
      const o = i * 8;
      inSlot.view[o] = p.x | 0;
      inSlot.view[o + 1] = p.y | 0;
      inSlot.view[o + 2] = p.z | 0;
      inSlot.view[o + 3] = d[0] | 0;
      inSlot.view[o + 4] = d[1] | 0;
      inSlot.view[o + 5] = d[2] | 0;
      inSlot.view[o + 6] = (p.f | 0) % 6;
      inSlot.view[o + 7] = (p.c | 0);
    }
    const ok = engine.eb_evp_analyze(inSlot.ptr, n * 8, n, outSlot.ptr, 32);
    if (ok) return new Float64Array(wasmBuf('evp_out', Float64Array, 32).view);
  } catch {}
  return null;
}

/**
 * Resolve recommended vehicle mode from an `analyzeEmergentVehicle(parts)` profile.
 */
export function emergentVehicleMode(evp, fallbackMode = 'ground') {
  if (!evp) return fallbackMode;
  if (evp.diagnostics?.isStaticBuilding) return 'structure';
  if (evp.diagnostics?.isSubmarine) return 'submarine';
  if (evp.canHover && !evp.canFly) return 'helicopter';
  if (evp.canSpace && !evp.canRoll && evp.diagnostics?.recommendedMode === 'starship') return 'starship';
  if (evp.canFly) return 'plane';
  if (evp.canHover) return 'helicopter';
  if (evp.canFloat && !evp.canRoll) return 'boat';
  if (evp.canRoll) return 'ground';
  if (evp.canSpace) return 'starship';
  return fallbackMode;
}

/**
 * 100% Part-Derived, First-Principles Emergent Vehicle Analyzer.
 * Inspects ONLY raw `parts[]` (LDraw `dat` part IDs + exact 3D brick geometry,
 * NEVER set IDs, names, categories, or kinds!).
 */
export function analyzeEmergentVehicle(parts = []) {
  const list = Array.isArray(parts) ? parts.filter(p => p && typeof p === 'object') : [];
  const wasmProbe = list.length ? tryWasmEmergentProbe(list) : null;

  if (!list.length) {
    return {
      wheels: [], wheelStations: [], steeringControls: [], seats: [],
      engines: [], wings: [], rotors: [], thrusters: [],
      buoyancyRatio: 0,
      canSit: false, canSteer: false, canRoll: false, canDrive: false,
      canFly: false, canHover: false, canFloat: false, canSpace: false,
      asymmetry: {
        wheelSupportX: 0, wheelSupportZ: 0, wheelTiltRoll: 0, wheelTiltPitch: 0,
        cornerScrapeDrag: 0, missingWheelCorner: null,
        wingLiftBalance: 0, leftWingArea: 0, rightWingArea: 0, wingRollTorqueCoeff: 0,
      },
      diagnostics: {
        partCount: 0, mass: 0, volume: 0, com: [0, 0, 0], span: [0, 0, 0],
        wheelbaseZ: 0, trackWidthX: 0, groundWheelStations: 0, totalWingArea: 0,
        isSpoilerOnly: false, isStaticBuilding: true, hasOpenTopPlatform: false,
        hasBoatKeel: false, hasEnclosedHull: false, hasVacuumThrusters: false,
        hasAirBreathingOnly: false, isSubmarine: false, recommendedMode: 'structure',
        wasmAccelerated: !!wasmProbe, reasons: ['Empty assembly'],
      },
    };
  }

  // Pass 1: Bounding box, mass, volume, COM, and structural tallies
  let minX = Infinity, maxX = -Infinity;
  let minY = Infinity, maxY = -Infinity;
  let minZ = Infinity, maxZ = -Infinity;
  let totalMass = 0, totalVol = 0;
  let comX = 0, comY = 0, comZ = 0;

  let gearCount = 0, axleCount = 0, armorCount = 0, frameCount = 0, archCount = 0;
  let brickCount = 0, slopeCount = 0, glassCount = 0, dishCount = 0, glowCount = 0;
  let o2TankCount = 0, buildingBaseplateParts = 0;
  let hasCarChassis = false, hasCarHood = false, hasBoatKeel = false, boatAccentCount = 0;
  let hasSail = false, hasHydroProp = false, hasPressurizedCanopy = false;
  let hasSpaceWings = false, hasSpaceOrb = false;

  const meta = new Array(list.length);
  for (let i = 0; i < list.length; i++) {
    const p = list[i];
    const d = emergentPartDims(p);
    const tok = normDatTokens(p);
    const x0 = Number(p.x) || 0, y0 = Number(p.y) || 0, z0 = Number(p.z) || 0;
    const x1 = x0 + d[0], y1 = y0 + d[1], z1 = z0 + d[2];
    if (x0 < minX) minX = x0; if (x1 > maxX) maxX = x1;
    if (y0 < minY) minY = y0; if (y1 > maxY) maxY = y1;
    if (z0 < minZ) minZ = z0; if (z1 > maxZ) maxZ = z1;

    const vol = Math.max(0.25, (d[0] * d[1] * d[2]) / 3);
    const den = p.id === 'armor' ? 0.95 : p.id === 'glass' ? 0.25 : p.id === 'sail' ? 0.08 : 0.45;
    const mass = Math.max(0.12, vol * den);
    const cx = x0 + d[0] * 0.5;
    const cy = (y0 + d[1] * 0.5) * PL_H;
    const cz = z0 + d[2] * 0.5;
    totalMass += mass;
    totalVol += vol;
    comX += cx * mass;
    comY += cy * mass;
    comZ += cz * mass;

    if (p.id === 'gear') gearCount++;
    if (p.id === 'axle') axleCount++;
    if (p.id === 'armor' || p.fn === 'armor') armorCount++;
    if (p.id === 'frame') frameCount++;
    if (p.id === 'arch') archCount++;
    if (p.id === 'brick') brickCount++;
    if (p.id === 'slope') slopeCount++;
    if (p.id === 'glass' || p.fn === 'canopy') glassCount++;
    if (p.id === 'dish') dishCount++;
    if (p.id === 'orb') hasSpaceOrb = true;
    if (p.id === 'sail' || p.fn === 'sail') hasSail = true;
    if (p.id === 'tank' && (p.fn === 'oxygen' || p.c === 14 || p.c === 4 || p.c === 5 || p.c === 8)) o2TankCount++;
    if ((p.c | 0) >= 14 && (p.c | 0) <= 17) glowCount++;

    if (matchDatSet(tok, CAR_CHASSIS_DATS)) hasCarChassis = true;
    if (matchDatSet(tok, CAR_BODY_HOOD_DATS)) hasCarHood = true;
    if (matchDatSet(tok, BOAT_KEEL_DATS)) hasBoatKeel = true;
    if (matchDatSet(tok, BOAT_HULL_ACCENT_DATS)) boatAccentCount++;
    if (matchDatSet(tok, HYDRO_PROP_DATS)) hasHydroProp = true;
    if (matchDatSet(tok, BUILDING_BASEPLATE_DATS)) buildingBaseplateParts++;
    if (p.id === 'glass' || p.fn === 'canopy' || matchDatSet(tok, COCKPIT_WINDSHIELD_DATS)) hasPressurizedCanopy = true;
    if (tok.base === '3933' || tok.base === '3934' || tok.base === '3935' || tok.base === '3936' || tok.base === '30355' || tok.base === '30356') {
      hasSpaceWings = true;
    }

    meta[i] = { p, d, tok, x0, y0, z0, x1, y1, z1, cx, cy, cz, vol, mass };
  }
  comX /= Math.max(0.5, totalMass);
  comY /= Math.max(0.5, totalMass);
  comZ /= Math.max(0.5, totalMass);

  const spanX = Math.max(1, maxX - minX);
  const spanYPlates = Math.max(1, maxY - minY);
  const spanY = spanYPlates * PL_H;
  const spanZ = Math.max(1, maxZ - minZ);
  const footprint = spanX * spanZ;

  // Measure ground-plane non-wheel footprint (distinguishes buildings on giant flat baseplates from vehicles!)
  let lowNonWheelArea = 0;
  let hasGroundBaseplate = false;
  for (let i = 0; i < meta.length; i++) {
    const m = meta[i];
    const isWh = m.p.id === 'wheel' || m.p.fn === 'wheel' || matchDatSet(m.tok, WHEEL_TIRE_DATS);
    if (!isWh && m.y0 <= minY + 1) {
      const area = m.d[0] * m.d[2];
      lowNonWheelArea += area;
      if (m.d[1] <= 1 && m.d[0] >= 8 && m.d[2] >= 6) hasGroundBaseplate = true;
    }
  }

  // Pass 2: Extract physical subsystems strictly from parts & geometry
  const wheels = [];
  const steeringControls = [];
  const seats = [];
  const engines = [];
  const wings = [];
  const rotors = [];
  const thrusters = [];

  let hasExplicitWheelParts = false;
  let hasExplicitWingParts = false;
  let hasExplicitRotorParts = false;
  let hasExplicitPropeller = false;
  let hasExplicitJetOrRocket = false;
  let hasSteeringWheelOrBar = false;
  let hasCarBaseOrSeat = false;

  // Preliminary scan for explicit aircraft/vehicle markers so geometric heuristics stay rock-solid
  for (let i = 0; i < meta.length; i++) {
    const { p, tok } = meta[i];
    if (p.id === 'wheel' || p.fn === 'wheel' || matchDatSet(tok, WHEEL_TIRE_DATS)) hasExplicitWheelParts = true;
    if (p.id === 'wing' || p.fn === 'wing' || matchDatSet(tok, WING_DATS)) hasExplicitWingParts = true;
    if (p.id === 'rotor' || p.fn === 'hover' || matchDatSet(tok, ROTOR_DATS)) hasExplicitRotorParts = true;
    if (matchDatSet(tok, PROPELLER_DATS)) hasExplicitPropeller = true;
    if (p.id === 'nozzle' || p.fn === 'engine' || matchDatSet(tok, JET_NOZZLE_DATS) || matchDatSet(tok, ROCKET_NOZZLE_DATS)) hasExplicitJetOrRocket = true;
    if (p.id === 'steer' || p.fn === 'steer' || matchDatSet(tok, STEERING_WHEEL_DATS) || matchDatSet(tok, HANDLEBAR_DATS) || tok.full.includes('steer')) {
      hasSteeringWheelOrBar = true;
    }
    if (p.id === 'seat' || p.fn === 'seat' || matchDatSet(tok, SEAT_DATS) || matchDatSet(tok, CAR_CHASSIS_DATS)) {
      hasCarBaseOrSeat = true;
    }
  }

  // Architectural building heuristic (pure geometry: large baseplate + many walls/windows/roof slopes, zero vehicle parts)
  const isTallTowerWithoutEngines =
    spanY > Math.max(spanX, spanZ) * 1.35 &&
    !hasExplicitWheelParts &&
    !hasExplicitJetOrRocket &&
    !hasExplicitRotorParts &&
    !hasCarBaseOrSeat &&
    !hasBoatKeel &&
    dishCount <= 2;
  const architecturalSignature =
    !hasSteeringWheelOrBar &&
    !hasExplicitRotorParts &&
    !hasBoatKeel &&
    !hasSail &&
    !hasCarChassis &&
    (
      isTallTowerWithoutEngines ||
      (!hasExplicitWingParts && (
        (hasGroundBaseplate && (frameCount >= 4 || archCount >= 1 || buildingBaseplateParts >= 1 || (brickCount + slopeCount >= 40 && !hasCarBaseOrSeat))) ||
        (lowNonWheelArea >= 140 && !hasCarBaseOrSeat && (brickCount >= 40 || frameCount >= 4))
      ))
    );

  // Extract every physical component
  for (let i = 0; i < meta.length; i++) {
    const { p, d, tok, x0, y0, z0, cx, cy, cz } = meta[i];
    const lx = cx - comX;
    const ly = cy - comY;
    const lz = cz - comZ;

    // 1. Steering Controls (steering wheels, handlebars, control sticks/yokes)
    if (p.id === 'steer' || p.fn === 'steer' || matchDatSet(tok, STEERING_WHEEL_DATS) || tok.full.includes('steer')) {
      steeringControls.push({ partIndex: i, id: p.id, dat: tok.full || null, type: 'steering_wheel', lx, ly, lz });
    } else if (p.id === 'handlebar' || matchDatSet(tok, HANDLEBAR_DATS)) {
      steeringControls.push({ partIndex: i, id: p.id, dat: tok.full || null, type: 'handlebar', lx, ly, lz });
    } else if (!architecturalSignature && (matchDatSet(tok, CONTROL_STICK_DATS) || p.id === 'yoke' || p.id === 'stick')) {
      steeringControls.push({ partIndex: i, id: p.id, dat: tok.full || null, type: 'control_stick', lx, ly, lz });
    }

    // 2. Seats / Cockpits / Car Chassis Bases
    if (p.id === 'seat' || p.fn === 'seat' || matchDatSet(tok, SEAT_DATS)) {
      seats.push({ partIndex: i, id: p.id, dat: tok.full || null, type: 'seat', lx, ly, lz });
    } else if (matchDatSet(tok, CAR_CHASSIS_DATS)) {
      seats.push({ partIndex: i, id: p.id, dat: tok.full || null, type: 'chassis_cockpit', lx, ly, lz });
    } else if (!architecturalSignature && (p.id === 'glass' || p.fn === 'canopy' || matchDatSet(tok, COCKPIT_WINDSHIELD_DATS))) {
      seats.push({ partIndex: i, id: p.id, dat: tok.full || null, type: 'canopy_cockpit', lx, ly, lz });
    }

    // 3. Wheels / Tires / Axles (with exact 3D local pos, radius R, and ground contact check)
    const isWheelOrTire = p.id === 'wheel' || p.fn === 'wheel' || matchDatSet(tok, WHEEL_TIRE_DATS);
    const isAxleHolder = matchDatSet(tok, AXLE_HOLDER_DATS);
    if (isWheelOrTire || isAxleHolder) {
      const radius = Math.max(0.45, Math.max(d[1] * PL_H, d[2], d[0]) * 0.5);
      // Ground-contact physics: wheel must reach near minY AND not be elevated above a giant static baseplate!
      const nearFloor = y0 <= minY + 2;
      const blockedByBaseplate = lowNonWheelArea >= 140 && y0 > minY;
      const isGrounded = isWheelOrTire && nearFloor && !blockedByBaseplate && !architecturalSignature;
      wheels.push({
        partIndex: i,
        id: p.id,
        dat: tok.full || null,
        lx, ly, lz,
        radius: +radius.toFixed(3),
        isFront: lz > 0.1,
        isSteerable: false, // updated after steeringControls finalized
        isGrounded,
        isAxle: isAxleHolder && !isWheelOrTire,
        side: lx > 0.15 ? 'left' : lx < -0.15 ? 'right' : 'center',
      });
    }

    // 4. Rotors (Helicopter / VTOL): real rotors, downward rocket nozzles, or glowing under-hull antigrav dishes!
    const isGlowingUnderDish = p.id === 'dish' && (p.f | 0) === 5 && (p.c | 0) >= 14 && (p.c | 0) <= 17 && y0 <= minY + 4;
    const isDownwardRocketNozzle = p.id === 'nozzle' && (p.f | 0) === 5 && !hasHydroProp && !hasExplicitWingParts;
    const isRotor = p.id === 'rotor' || p.fn === 'hover' || matchDatSet(tok, ROTOR_DATS) ||
      isGlowingUnderDish || isDownwardRocketNozzle;
    if (isRotor) {
      const area = Math.max(4, d[0] * d[2]);
      const isVerticalRocket = p.id === 'nozzle' && (p.f | 0) === 5;
      const liftN = area * 55 + 140;
      rotors.push({
        partIndex: i, id: p.id, dat: tok.full || null, lx, ly, lz,
        area, liftN, airBreathing: !isVerticalRocket, vacuumCapable: isVerticalRocket,
      });
      engines.push({
        partIndex: i, id: p.id, dat: tok.full || null,
        type: isVerticalRocket ? 'vtol_rocket' : 'rotor',
        lx, ly, lz, thrustN: liftN, airBreathing: !isVerticalRocket, vacuumCapable: isVerticalRocket,
      });
      thrusters.push({
        partIndex: i, id: p.id, dat: tok.full || null,
        type: isVerticalRocket ? 'vtol_rocket' : 'rotor',
        lx, ly, lz, thrustN: liftN, thrustAxis: [0, 1, 0], vacuumCapable: isVerticalRocket,
      });
      continue;
    }

    // 5. Engines / Propellers / Jet & Rocket Nozzles / Grilles / Sails
    if (matchDatSet(tok, PROPELLER_DATS)) {
      const thrustN = 260 + d[0] * d[1] * 25;
      engines.push({ partIndex: i, id: p.id, dat: tok.full || null, type: 'propeller', lx, ly, lz, thrustN, airBreathing: true, vacuumCapable: false });
      thrusters.push({ partIndex: i, id: p.id, dat: tok.full || null, type: 'propeller', lx, ly, lz, thrustN, thrustAxis: [0, 0, 1], vacuumCapable: false });
    } else if (matchDatSet(tok, HYDRO_PROP_DATS)) {
      const thrustN = 240;
      engines.push({ partIndex: i, id: p.id, dat: tok.full || null, type: 'hydro_prop', lx, ly, lz, thrustN, airBreathing: false, vacuumCapable: false });
      thrusters.push({ partIndex: i, id: p.id, dat: tok.full || null, type: 'hydro_prop', lx, ly, lz, thrustN, thrustAxis: [0, 0, 1], vacuumCapable: false });
    } else if (p.id === 'sail' || p.fn === 'sail') {
      const thrustN = Math.max(120, d[0] * d[1] * 8);
      engines.push({ partIndex: i, id: p.id, dat: tok.full || null, type: 'sail', lx, ly, lz, thrustN, airBreathing: true, vacuumCapable: false });
      thrusters.push({ partIndex: i, id: p.id, dat: tok.full || null, type: 'sail', lx, ly, lz, thrustN, thrustAxis: [0, 0, 1], vacuumCapable: false });
    } else if (!architecturalSignature && (p.id === 'nozzle' || p.fn === 'engine' || matchDatSet(tok, ROCKET_NOZZLE_DATS) || matchDatSet(tok, JET_NOZZLE_DATS) || matchDatSet(tok, ENGINE_BLOCK_DATS))) {
      const isPiston = tok.base === '2850' || tok.base === '2851' || tok.base === '2852' || tok.base === '2853' || tok.base === '2854';
      const isJetOnly = matchDatSet(tok, JET_NOZZLE_DATS) && !matchDatSet(tok, ROCKET_NOZZLE_DATS) && p.id !== 'nozzle';
      const isRocket = !isPiston && !isJetOnly;
      const thrustN = isPiston ? 180 : 320 + meta[i].vol * 60;
      const type = isPiston ? 'engine_block' : (isRocket ? 'rocket_nozzle' : 'jet_nozzle');
      engines.push({ partIndex: i, id: p.id, dat: tok.full || null, type, lx, ly, lz, thrustN, airBreathing: !isRocket, vacuumCapable: isRocket });
      if (!isPiston) {
        thrusters.push({ partIndex: i, id: p.id, dat: tok.full || null, type, lx, ly, lz, thrustN, thrustAxis: [0, 0, 1], vacuumCapable: isRocket });
      }
    } else if (!architecturalSignature && (p.id === 'grille' || matchDatSet(tok, GRILLE_ENGINE_DATS))) {
      engines.push({ partIndex: i, id: p.id, dat: tok.full || null, type: 'radiator_grille', lx, ly, lz, thrustN: 160, airBreathing: true, vacuumCapable: false });
    }

    // 6. Aerodynamic Wings (explicit wing LDraw/part IDs OR wide thin horizontal plates/wedges!)
    const isExplicitWing = !architecturalSignature && !hasHydroProp && (p.id === 'wing' || p.fn === 'wing' || matchDatSet(tok, WING_DATS));
    // Pure geometric wing rule: wide thin horizontal plate (span >= 6 studs, thickness <= 1 plate,
    // high aspect ratio across wingspan, NOT a flat ground-resting building baseplate!)
    const maxHoriz = Math.max(d[0], d[2]);
    const minHoriz = Math.min(d[0], d[2]);
    const isGroundFlatBase = y0 <= minY && minHoriz >= 6;
    const isLateralSpanPlate = (d[0] >= 6 && d[0] >= d[2] * 2) || (spanX >= spanZ * 1.15 && maxHoriz >= 6 && minHoriz <= 4);
    const isGeometricWingPlate =
      !isExplicitWing &&
      !architecturalSignature &&
      !hasBoatKeel &&
      !isGroundFlatBase &&
      (p.id === 'plate' || p.id === 'tile' || p.id === 'slope') &&
      d[1] <= 1 &&
      maxHoriz >= 6 &&
      minHoriz <= 4 &&
      isLateralSpanPlate &&
      (y0 > minY || hasExplicitPropeller || hasExplicitWingParts || spanX > spanZ * 1.15);

    if (isExplicitWing || isGeometricWingPlate) {
      const area = Math.max(2, d[0] * d[2]);
      wings.push({
        partIndex: i,
        id: p.id,
        dat: tok.full || null,
        type: isExplicitWing ? 'wing_part' : 'thin_plate_airfoil',
        lx, ly, lz,
        area,
        span: maxHoriz,
      });
    }
  }

  // Deduplicate grounded wheel parts (e.g. tire 3641 + rim 4624 at same corner) into physical wheel stations
  const groundedWheels = wheels.filter(w => w.isGrounded);
  const wheelStations = [];
  for (const w of groundedWheels) {
    const existing = wheelStations.find(st => Math.hypot(st.lx - w.lx, st.lz - w.lz) < 1.85);
    if (existing) {
      existing.radius = Math.max(existing.radius, w.radius);
      existing.parts.push(w.partIndex);
    } else {
      wheelStations.push({
        lx: w.lx, ly: w.ly, lz: w.lz, radius: w.radius,
        isFront: w.lz > 0.1, side: w.side, parts: [w.partIndex],
      });
    }
  }

  // If grounded wheels exist, check wheelbase & front-axle steerable wheels
  let minStZ = Infinity, maxStZ = -Infinity, minStX = Infinity, maxStX = -Infinity;
  for (const st of wheelStations) {
    if (st.lz < minStZ) minStZ = st.lz;
    if (st.lz > maxStZ) maxStZ = st.lz;
    if (st.lx < minStX) minStX = st.lx;
    if (st.lx > maxStX) maxStX = st.lx;
  }
  const wheelbaseZ = wheelStations.length >= 2 ? Math.max(0, maxStZ - minStZ) : 0;
  const trackWidthX = wheelStations.length >= 2 ? Math.max(0, maxStX - minStX) : 0;

  // Check Technic meshed drivetrain (gears + axles) & molded LEGO car chassis bases & space glow thrusters
  if (!architecturalSignature && gearCount >= 2 && axleCount >= 2 && (wheelStations.length >= 2 || wings.length >= 2 || rotors.length >= 1)) {
    engines.push({
      partIndex: -1, id: 'gear', dat: null, type: 'technic_drivetrain',
      lx: 0, ly: 0, lz: 0, thrustN: 180 + gearCount * 22, airBreathing: true, vacuumCapable: false,
    });
  }
  if (!architecturalSignature && (hasCarChassis || hasCarHood) && wheelStations.length >= 4 && steeringControls.length >= 1 && engines.length === 0) {
    engines.push({
      partIndex: -1, id: 'chassis', dat: null, type: 'chassis_drivetrain',
      lx: 0, ly: 0, lz: 0, thrustN: 240, airBreathing: true, vacuumCapable: false,
    });
  }
  // Classic LEGO Space scooters / ships with glowing energy drive cells or rear round thruster pods + wings
  const hasRoundThrusterPods = list.some(p => (p.id === 'round' || normDatTokens(p).base === '3062') && !hasBoatKeel);
  if (!architecturalSignature && (hasSpaceWings || hasSpaceOrb || (wings.length >= 2 && hasRoundThrusterPods)) && (glowCount >= 2 || dishCount >= 1 || hasRoundThrusterPods) && thrusters.length === 0) {
    const thrustN = 280 + glowCount * 45;
    engines.push({
      partIndex: -1, id: 'orb', dat: null, type: 'ion_glow_drive',
      lx: 0, ly: 0, lz: -spanZ * 0.4, thrustN, airBreathing: false, vacuumCapable: true,
    });
    thrusters.push({
      partIndex: -1, id: 'orb', dat: null, type: 'ion_glow_drive',
      lx: 0, ly: 0, lz: -spanZ * 0.4, thrustN, thrustAxis: [0, 0, 1], vacuumCapable: true,
    });
  }
  // Powered planetary rovers with solar/radar power dish + axle assembly + steering controls (excludes bare soapboxes!)
  if (!architecturalSignature && wheelStations.length >= 4 && steeringControls.length >= 1 && dishCount >= 1 && engines.length === 0) {
    engines.push({
      partIndex: -1, id: 'dish', dat: null, type: 'solar_rover_drive',
      lx: 0, ly: 0, lz: 0, thrustN: 220, airBreathing: false, vacuumCapable: true,
    });
  }

  // Enclosed hollow hull / Bathtub / Boat buoyancy calculation (Archimedes principle!)
  // Check perimeter wall containment above a floor base so custom boats & Flying Bathtubs float!
  let hasFloor = false, wallLeft = false, wallRight = false, wallFront = false, wallBack = false;
  let upperInteriorSolid = 0;
  for (let i = 0; i < meta.length; i++) {
    const m = meta[i];
    if (m.y0 <= minY + 1 && m.d[0] >= 3 && m.d[2] >= 3) hasFloor = true;
    if (m.y0 >= minY + 1 && m.y0 <= minY + 7) {
      if (m.x0 <= minX + 1.5) wallRight = true;
      if (m.x1 >= maxX - 1.5) wallLeft = true;
      if (m.z0 <= minZ + 1.5) wallBack = true;
      if (m.z1 >= maxZ - 1.5) wallFront = true;
      if (m.x0 > minX + 1 && m.x1 < maxX - 1 && m.z0 > minZ + 1 && m.z1 < maxZ - 1) {
        upperInteriorSolid += m.vol;
      }
    }
  }
  const hasEnclosedHull =
    !architecturalSignature &&
    hasFloor &&
    wallLeft && wallRight && wallFront && wallBack &&
    spanX >= 3 && spanZ >= 4 &&
    spanY <= Math.max(spanX, spanZ) * 1.45 &&
    upperInteriorSolid < (spanX * spanZ * 2.5) * 0.55;

  // Archimedes buoyancy ratio = displaced water mass / assembly mass
  let displacedVol = totalVol * 1.25;
  if (hasBoatKeel) {
    displacedVol = Math.max(displacedVol, spanX * spanZ * Math.min(spanY, 5.0) * 0.65);
  } else if (hasEnclosedHull) {
    displacedVol = Math.max(displacedVol, spanX * spanZ * Math.min(spanY, 3.6) * 0.58);
  }
  const buoyancyRatio = +(displacedVol / Math.max(0.5, totalMass * 1.15)).toFixed(3);

  // Classic LEGO boats with floating hulls + round smokestacks have implicit marine steam/diesel propulsion
  if (hasBoatKeel && engines.length === 0) {
    const hasStack = list.some(p => p.id === 'round' || normDatTokens(p).base === '3062');
    if (hasStack) {
      engines.push({
        partIndex: -1, id: 'round', dat: '3062', type: 'marine_steam_engine',
        lx: 0, ly: 0, lz: 0, thrustN: 200, airBreathing: true, vacuumCapable: false,
      });
    }
  }

  // Open top platform detection (minifig can sit/stand on any 2x2+ horizontal deck/cab floor!)
  let hasOpenTopPlatform = false;
  if (!architecturalSignature && spanX >= 2 && spanZ >= 2) {
    for (let i = 0; i < meta.length; i++) {
      const m = meta[i];
      if (m.d[0] >= 2 && m.d[2] >= 2 && (m.y1 >= maxY - 6 || m.p.id === 'plate' || m.p.id === 'tile')) {
        hasOpenTopPlatform = true;
        break;
      }
    }
  }

  // Wing lift area & asymmetry calculation (for live wing-damage roll torque!)
  let totalWingArea = 0, leftWingArea = 0, rightWingArea = 0;
  for (const w of wings) {
    totalWingArea += w.area;
    if (w.lx > 0.35) leftWingArea += w.area;
    else if (w.lx < -0.35) rightWingArea += w.area;
    else {
      leftWingArea += w.area * 0.5;
      rightWingArea += w.area * 0.5;
    }
  }
  const wingLiftBalance = totalWingArea > 0
    ? clamp((leftWingArea - rightWingArea) / Math.max(1, leftWingArea + rightWingArea), -1, 1)
    : 0;
  const wingRollTorqueCoeff = +(wingLiftBalance * 0.95).toFixed(4);

  // Small cosmetic rear spoiler on a 4+ wheel car is downforce, NOT an airplane wing!
  const explicitWingCount = wings.filter(w => w.type === 'wing_part').length;
  const isSpoilerOnly =
    wheelStations.length >= 4 &&
    wings.length <= 1 &&
    totalWingArea < Math.max(18, footprint * 0.45);

  // Ground wheel support asymmetry (3-wheel damaged car tilts & scrapes toward missing corner!)
  let wheelSupportX = 0, wheelSupportZ = 0;
  let wheelTiltRoll = 0, wheelTiltPitch = 0, cornerScrapeDrag = 0;
  let missingWheelCorner = null;
  if (wheelStations.length >= 2) {
    for (const st of wheelStations) {
      wheelSupportX += st.lx;
      wheelSupportZ += st.lz;
    }
    wheelSupportX /= wheelStations.length;
    wheelSupportZ /= wheelStations.length;

    // Count wheels on left vs right side of COM
    const leftSt = wheelStations.filter(st => st.lx > 0.35);
    const rightSt = wheelStations.filter(st => st.lx < -0.35);
    // Asymmetric lateral wheel support (e.g. 2 wheels on one side, 1 on the other -> missing corner!)
    // Symmetric tricycle landing gear (1 left, 1 right, 1 centered nose/tail) has leftSt === rightSt -> 0 tilt!
    if (leftSt.length !== rightSt.length && Math.abs(wheelSupportX) > 0.3) {
      wheelTiltRoll = clamp(-wheelSupportX * 0.16, -0.38, 0.38);
      wheelTiltPitch = clamp(-wheelSupportZ * 0.08, -0.22, 0.22);
      cornerScrapeDrag = clamp(Math.abs(wheelSupportX) * 0.45 + 0.25, 0.25, 1.4);
      const missSide = leftSt.length < rightSt.length ? 'left' : 'right';
      const sideWithMiss = missSide === 'left' ? leftSt : rightSt;
      const avgZMiss = sideWithMiss.length ? sideWithMiss.reduce((a, b) => a + b.lz, 0) / sideWithMiss.length : 0;
      const missEnd = avgZMiss <= 0 ? 'front' : 'rear';
      missingWheelCorner = `${missSide}_${missEnd}`;
    }
  }

  // Differential thrust & tracked steering checks
  const leftThrusters = thrusters.filter(t => t.lx > 0.4).length;
  const rightThrusters = thrusters.filter(t => t.lx < -0.4).length;
  const hasDifferentialThrusters = leftThrusters >= 1 && rightThrusters >= 1;
  const hasDifferentialTracks = wheelStations.length >= 6 && armorCount >= 2;
  const hasAerodynamicWings = wings.length >= 1 && !isSpoilerOnly && (
    totalWingArea >= 10 ||
    explicitWingCount >= 2 ||
    (wings.length >= 2 && totalWingArea >= 8)
  );
  const hasAeroControlSurfaces = hasAerodynamicWings && wings.length >= 2;

  const hasVacuumThrusters = engines.some(e => e.vacuumCapable) || thrusters.some(t => t.vacuumCapable);
  const hasAirBreathingOnly = engines.length > 0 && !hasVacuumThrusters && engines.every(e => e.airBreathing);

  // Final First-Principles Capability Booleans
  const isStaticBuilding = architecturalSignature && wheelStations.length < 2 && !hasAerodynamicWings && rotors.length === 0 && !hasBoatKeel && !hasSail;
  const canRoll = !isStaticBuilding && wheelStations.length >= 2;
  const canFloat = !isStaticBuilding && (
    hasBoatKeel ||
    hasSail ||
    hasHydroProp ||
    (buoyancyRatio >= 1.05 && hasEnclosedHull && wheelStations.length < 2) ||
    (buoyancyRatio >= 1.2 && boatAccentCount >= 2 && spanZ >= spanX * 1.4 && wheelStations.length < 2)
  );
  const isSubmarine = canFloat && hasHydroProp && glassCount >= 2 && !hasSail;
  const canHover = !isStaticBuilding && rotors.length >= 1;
  const canFly = !isStaticBuilding && !isSubmarine && hasAerodynamicWings && (engines.length > 0 || (totalWingArea >= 24 && spanX >= 12 && spanX > spanY * 1.1));
  const canSpace = !isStaticBuilding && !isSubmarine && hasVacuumThrusters && (
    hasSpaceWings || hasSpaceOrb || hasPressurizedCanopy || o2TankCount > 0 || dishCount >= 2 ||
    (!hasAirBreathingOnly && thrusters.some(t => t.type === 'rocket_nozzle' || t.type === 'vtol_rocket' || t.type === 'ion_glow_drive') && wheelStations.length < 2 && !hasBoatKeel)
  );
  const canSit = !isStaticBuilding && (seats.length > 0 || hasOpenTopPlatform);
  const canSteer = !isStaticBuilding && (
    steeringControls.length > 0 ||
    hasDifferentialTracks ||
    hasDifferentialThrusters ||
    hasAeroControlSurfaces ||
    canHover ||
    (canFloat && (hasSail || hasHydroProp))
  );
  const canDrive = !isStaticBuilding && engines.length > 0 && (canRoll || canFloat || canFly || canHover || canSpace);

  // Mark front grounded wheels steerable strictly when steering controls exist!
  for (const w of wheels) {
    w.isSteerable = w.isGrounded && w.isFront && steeringControls.length > 0;
  }

  let recommendedMode = 'structure';
  if (isStaticBuilding) recommendedMode = 'structure';
  else if (isSubmarine) recommendedMode = 'submarine';
  else if (canHover && !canFly) recommendedMode = 'helicopter';
  else if (canSpace && !canRoll && (hasSpaceWings || hasSpaceOrb || (o2TankCount > 0 && !hasAerodynamicWings) || (thrusters.length >= 4 && !hasExplicitPropeller && wheelStations.length < 2 && glassCount >= 1 && dishCount >= 2))) {
    recommendedMode = 'starship';
  }
  else if (canFly) recommendedMode = 'plane';
  else if (canHover) recommendedMode = 'helicopter';
  else if (canFloat && !canRoll) recommendedMode = 'boat';
  else if (canRoll) recommendedMode = 'ground';
  else if (canSpace) recommendedMode = 'starship';
  else if (steeringControls.length > 0 && (gearCount >= 2 || axleCount >= 2)) recommendedMode = 'ground';

  const reasons = [];
  if (canRoll) reasons.push(`${wheelStations.length} grounded wheel stations (${wheelbaseZ.toFixed(1)} stud wheelbase)`);
  if (steeringControls.length) reasons.push(`${steeringControls.length} steering control(s): ${[...new Set(steeringControls.map(c => c.type))].join(', ')}`);
  if (engines.length) reasons.push(`${engines.length} engine/propulsion unit(s): ${[...new Set(engines.map(e => e.type))].join(', ')}`);
  if (wings.length) reasons.push(`${wings.length} wing surface(s), area=${totalWingArea.toFixed(0)} studs²`);
  if (rotors.length) reasons.push(`${rotors.length} vertical lift rotor(s)`);
  if (canFloat) reasons.push(`buoyancy ratio ${buoyancyRatio.toFixed(2)} (Archimedes float)`);
  if (isStaticBuilding) reasons.push('anchored static architectural structure');

  return {
    wheels,
    wheelStations,
    steeringControls,
    seats,
    engines,
    wings,
    rotors,
    thrusters,
    buoyancyRatio,
    canSit,
    canSteer,
    canRoll,
    canDrive,
    canFly,
    canHover,
    canFloat,
    canSpace,
    asymmetry: {
      wheelSupportX: +wheelSupportX.toFixed(3),
      wheelSupportZ: +wheelSupportZ.toFixed(3),
      wheelTiltRoll: +wheelTiltRoll.toFixed(4),
      wheelTiltPitch: +wheelTiltPitch.toFixed(4),
      cornerScrapeDrag: +cornerScrapeDrag.toFixed(3),
      missingWheelCorner,
      wingLiftBalance: +wingLiftBalance.toFixed(4),
      leftWingArea: +leftWingArea.toFixed(2),
      rightWingArea: +rightWingArea.toFixed(2),
      wingRollTorqueCoeff,
    },
    diagnostics: {
      partCount: list.length,
      mass: +totalMass.toFixed(2),
      volume: +totalVol.toFixed(2),
      com: [+comX.toFixed(3), +comY.toFixed(3), +comZ.toFixed(3)],
      span: [+spanX.toFixed(2), +spanY.toFixed(2), +spanZ.toFixed(2)],
      wheelbaseZ: +wheelbaseZ.toFixed(2),
      trackWidthX: +trackWidthX.toFixed(2),
      groundWheelStations: wheelStations.length,
      totalWingArea: +totalWingArea.toFixed(2),
      isSpoilerOnly,
      isStaticBuilding,
      hasOpenTopPlatform,
      hasBoatKeel,
      hasEnclosedHull,
      hasVacuumThrusters,
      hasAirBreathingOnly,
      isSubmarine,
      recommendedMode,
      wasmAccelerated: !!wasmProbe,
      reasons,
    },
  };
}
