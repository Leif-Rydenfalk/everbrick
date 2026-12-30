// Everbrick Child's Imagination & Multi-Scale Property Engine — JS Bridge & Workbench UI.
// Bridges pure Blood WASM (`eb_imagine_assembly` / `eb_imagine_part_detail`) with an exact
// zero-dependency JS fallback, supporting all 28 built-in PARTS and all 25,235 catalog_db parts.
//
// Two modes controlled by worldCtx bit 4 (CTX_CREATIVE = 16):
//   - Survival Mode (default, bit 4 = 0): Engine decides 100% procedurally from build context,
//     shape, color, orientation, scale & neighbors; per-brick manual overrides are ignored.
//   - Creative Mode (bit 4 = 1): Honors explicit player `p.imagineRole` (0..23) overrides with
//     100% confidence + bonus resonance, while displaying Survival's auto-inferred guess too.

import { engine, wasmReady, wasmBuf } from './kernel.js';
import { PARTS, dims } from './parts.js';
import { FN } from './rules.js';
import { analyzeEmergentVehicle } from './flight_physics.js';

export const IMAGINE_PART_STRIDE = 16;
export const IMAGINE_MAX_PARTS = 4096;
export const PLATE_H = 0.4;

export const CTX_SPACE = 1;
export const CTX_WATER = 2;
export const CTX_GROUND = 4;
export const CTX_UNDERGROUND = 8;
export const CTX_CREATIVE = 16;

// 24 Rich Imagined Roles (role_id = 0..23)
export const ROLES = [
  { id: 0,  key: 'hull',       compatFn: 'hull',   name: 'Hull / Structure',      short: 'Hull',       color: '#9aa3a9', icon: '🧱', desc: 'Solid frame holding the creation together and floating on water' },
  { id: 1,  key: 'armor',      compatFn: 'armor',  name: 'Armor / Fortress Wall', short: 'Armor',      color: '#4d565d', icon: '🛡️', desc: 'Heavy plating & bastion walls that soak incoming damage' },
  { id: 2,  key: 'seat',       compatFn: 'seat',   name: 'Seat / Cockpit',        short: 'Cockpit',    color: '#ec7fae', icon: '🪑', desc: 'Command helm & pilot seat that brings the build to life' },
  { id: 3,  key: 'canopy',     compatFn: 'canopy', name: 'Canopy / Viewport',     short: 'Canopy',     color: '#7fd4e6', icon: '🪟', desc: 'Armored glass cockpit & pressurized observation dome' },
  { id: 4,  key: 'gun',        compatFn: 'gun',    name: 'Cannon / Laser',        short: 'Weapon',     color: '#d8402b', icon: '💥', desc: 'Blasters, railguns, rockets, beam lasers & orbital batteries' },
  { id: 5,  key: 'blade',      compatFn: 'blade',  name: 'Ram / Blade',           short: 'Ram',        color: '#c9cfd3', icon: '⚔️', desc: 'Reinforced prow & melee blades that smash obstacles on impact' },
  { id: 6,  key: 'drill',      compatFn: 'drill',  name: 'Drill / Excavator',     short: 'Drill',      color: '#b98a3a', icon: '🔩', desc: 'Bores straight through stone, ore veins and fortified walls' },
  { id: 7,  key: 'engine',     compatFn: 'engine', name: 'Thruster / Engine',     short: 'Thruster',   color: '#f0801f', icon: '🔥', desc: 'Afterburners, ion drives & jets pushing away from exhaust' },
  { id: 8,  key: 'hover',      compatFn: 'hover',  name: 'Hover / Antigrav',      short: 'Antigrav',   color: '#14b4b6', icon: '🌀', desc: 'Rotors & antigrav repulsors lifting your build into the sky' },
  { id: 9,  key: 'wing',       compatFn: 'wing',   name: 'Wing / Fin',            short: 'Wing',       color: '#2f6fd8', icon: '✈️', desc: 'Aerodynamic wings & delta fins generating lift at speed' },
  { id: 10, key: 'wheel',      compatFn: 'wheel',  name: 'Wheel / Drive',         short: 'Wheel',      color: '#1f2327', icon: '🛞', desc: 'High-torque wheels, tires & tracked bogies gripping terrain' },
  { id: 11, key: 'sail',       compatFn: 'sail',   name: 'Sail / Solar Wing',     short: 'Sail/Solar', color: '#d9bd87', icon: '⛵', desc: 'Catches ocean wind on water or harvests starlight MW in space' },
  { id: 12, key: 'fuel',       compatFn: 'fuel',   name: 'Fuel / Energy Cell',    short: 'Fuel Cell',  color: '#f6b91c', icon: '⛽', desc: 'Stores boost fuel & auxiliary power for sustained burns' },
  { id: 13, key: 'oxygen',     compatFn: 'oxygen', name: 'Life Support / O₂',     short: 'Life O₂',    color: '#5cb8ff', icon: '🫧', desc: 'Breathable atmosphere for deep sea, underground and outer space' },
  { id: 14, key: 'power',      compatFn: 'power',  name: 'Reactor / Power Core',  short: 'Reactor',    color: '#7bc52e', icon: '⚛️', desc: 'Fusion cores & Technic gearboxes supercharging every system' },
  { id: 15, key: 'shield',     compatFn: 'shield', name: 'Shield Emitter',        short: 'Shield',     color: '#7a5fd0', icon: '🔮', desc: 'Projects personal deflectors or massive city/starship domes' },
  { id: 16, key: 'light',      compatFn: 'light',  name: 'Beacon / Lamp',         short: 'Beacon',     color: '#e8d9a0', icon: '💡', desc: 'Illuminates dark caves, night skies & starport landing pads' },
  { id: 17, key: 'sensor',     compatFn: 'sensor', name: 'Sensor / Radar',        short: 'Radar',      color: '#3f9d46', icon: '📡', desc: 'Long-range scanner detecting ore, ships, threats & treasure' },
  { id: 18, key: 'cargo',      compatFn: 'cargo',  name: 'Cargo / Vault',         short: 'Cargo',      color: '#8a5631', icon: '📦', desc: 'Expanded brick storage & magnetic salvage vault' },
  { id: 19, key: 'hyperdrive', compatFn: 'power',  name: 'Hyperdrive / Warp Core',short: 'Hyperdrive', color: '#3ee6ff', icon: '🌌', desc: 'FTL warp core enabling starship jumps across distant sectors' },
  { id: 20, key: 'turret',     compatFn: 'gun',    name: 'Turret / Articulator',  short: 'Turret',     color: '#d96b43', icon: '🎯', desc: 'Swiveling turntables, hinges & Technic joints aiming payloads' },
  { id: 21, key: 'habitat',    compatFn: 'hull',   name: 'Habitat / City Tower',  short: 'Habitat',    color: '#5fa8d3', icon: '🏙️', desc: 'Crew quarters, towers & arches housing citizens and builders' },
  { id: 22, key: 'hangar',     compatFn: 'cargo',  name: 'Hangar / Launchpad',    short: 'Launchpad',  color: '#e6a817', icon: '🛸', desc: 'Deck bays & landing pads docking micro-fighters and shuttles' },
  { id: 23, key: 'foundry',    compatFn: 'power',  name: 'Factory / Foundry',     short: 'Foundry',    color: '#c4512c', icon: '🏭', desc: 'Automated brick fabricator manufacturing parts for bases & cities' },
];

// 8 Player Intent Presets (intent = 0..7)
export const INTENTS = [
  { id: 0, slug: 'auto',     name: 'Auto-Imagine',     short: 'Auto',        icon: '✨', desc: 'Engine reads your bricks and imagines what they are' },
  { id: 1, slug: 'starship', name: 'Starship',         short: 'Starship',    icon: '🚀', desc: 'Spacecraft with ion drives, shields, sensors & warp core' },
  { id: 2, slug: 'micro',    name: 'Pocket Super',     short: 'Micro Power', icon: '⚡', desc: 'Tiny expressive build supercharged by child imagination' },
  { id: 3, slug: 'mech',     name: 'Battle Mech/Tank', short: 'Mech / Tank', icon: '🤖', desc: 'Heavy armor, shoulder rockets, railguns & rotary turrets' },
  { id: 4, slug: 'fortress', name: 'Fortress Base',    short: 'Fortress',    icon: '🏰', desc: 'Stronghold with bastions, defense batteries & shield dome' },
  { id: 5, slug: 'city',     name: 'Living City',      short: 'City',        icon: '🏙️', desc: 'Metropolis with habitat towers, launchpads & brick foundries' },
  { id: 6, slug: 'technic',  name: 'Technic Machine',  short: 'Technic',     icon: '⚙️', desc: 'High-torque gears, axles, joints & articulated mechanisms' },
  { id: 7, slug: 'speed',    name: 'Speed Craft',      short: 'Speedster',   icon: '🏎️', desc: 'Sleek aerodynamic racer with high thrust-to-weight ratio' },
];

// 6 Build Scale Tiers (scale_tier = 0..5)
export const SCALE_TIERS = [
  { id: 0, name: 'Micro / Pocket Wonder', short: 'Micro Wonder',     badge: '✨', color: '#ff6a2a' },
  { id: 1, name: 'Hand-Held Gear / Drone',short: 'Gear / Drone',     badge: '🎒', color: '#f0801f' },
  { id: 2, name: 'Vehicle / Craft',       short: 'Vehicle / Craft',  badge: '🚗', color: '#0f7f84' },
  { id: 3, name: 'Capital Starship',      short: 'Capital Starship', badge: '🚀', color: '#2358b8' },
  { id: 4, name: 'Fortress Base',         short: 'Fortress Base',    badge: '🏰', color: '#7a3f98' },
  { id: 5, name: 'Living City / Metropolis', short: 'Living City',   badge: '🏙️', color: '#3f9d46' },
];

// 10 Build Archetypes (archetype_id = 0..9)
export const ARCHETYPES = [
  'Micro Wonder',
  'Pocket Blaster / Gear',
  'Ground Rover / Tank',
  'Sky Flyer',
  'Sea Vessel',
  'Starfighter',
  'Capital Starship',
  'Fortress Base',
  'Living City',
  'Technic Contraption',
];

// 16 Child-Imagination Reason Templates (reason_code = 0..15)
export const REASONS = [
  'You declared this is a {role}!',
  'Its classic brick shape naturally works as a {role}.',
  'Mounted on the nose pointing forward — ready to blast!',
  'Tucked at the rear to fire back with roaring thrust!',
  'Glowing at the heart of the build as a power core!',
  'Perched high on the roof with a commanding line of sight!',
  'Radiant energy brick humming with imagination power!',
  'Tiny brick, huge imagination ({mult}× micro boost)!',
  'Mounted on a moving joint — ready to swivel & track!',
  'Towering skyline structure giving citizens a home!',
  'Deep-space tuned for starship flight & FTL jumps!',
  'Fortified bastion module protecting the stronghold!',
  'Technic gears & axles meshed for mechanical torque!',
  'Swept into the airflow for sleek aerodynamic lift!',
  'Right at the helm — command bridge & pilot station!',
  'Heavy industrial vault & automated brick foundry!',
];

// 32 Procedural Sub-Classes (bits 8..15 of out_roles[i * 2 + 1])
export const SUBCLASSES = [
  { id: 0,  name: 'Standard Module',          tag: 'Core' },
  { id: 1,  name: 'Micro-Blaster',            tag: 'Micro Weapon' },
  { id: 2,  name: 'Pulse Gun',                tag: 'Rapid Fire' },
  { id: 3,  name: 'Heavy Autocannon',         tag: 'Heavy Cannon' },
  { id: 4,  name: 'Rocket Launcher',          tag: 'Explosive' },
  { id: 5,  name: 'Plasma Railgun',           tag: 'Hypervelocity' },
  { id: 6,  name: 'Beam Laser',               tag: 'Energy Beam' },
  { id: 7,  name: 'Flak / Rotary Turret',     tag: 'Articulated' },
  { id: 8,  name: 'Siege Mortar',             tag: 'Artillery' },
  { id: 9,  name: 'Torpedo Tube',             tag: 'Naval / Sub' },
  { id: 10, name: 'Orbital Defense Battery',  tag: 'Capital Weapon' },
  { id: 11, name: 'V8 / Wheel Drive',         tag: 'Drivetrain' },
  { id: 12, name: 'Jet Afterburner',          tag: 'Afterburner' },
  { id: 13, name: 'Propeller / Rotor',        tag: 'Rotary Lift' },
  { id: 14, name: 'Ion Thruster',             tag: 'Space Drive' },
  { id: 15, name: 'Warp / Hyperdrive',        tag: 'FTL Core' },
  { id: 16, name: 'Hydro-Jet / Sail',         tag: 'Marine Drive' },
  { id: 17, name: 'Antigrav Repulsor',        tag: 'Hover Field' },
  { id: 18, name: 'City / Fortress Shield Dome', tag: 'Area Dome' },
  { id: 19, name: 'Deflector Shield',         tag: 'Craft Shield' },
  { id: 20, name: 'Fusion Reactor Core',      tag: 'Fusion MW' },
  { id: 21, name: 'Solar Wing Array',         tag: 'Solar MW' },
  { id: 22, name: 'Technic Gearbox',          tag: 'High Torque' },
  { id: 23, name: 'Plasma / Tunnel Drill',    tag: 'Excavator' },
  { id: 24, name: 'Deep-Space Sensor Array',  tag: 'Long Range' },
  { id: 25, name: 'Starship Bridge Deck',     tag: 'Command' },
  { id: 26, name: 'Micro Pilot Pod',          tag: 'Cockpit' },
  { id: 27, name: 'Metropolis Habitat Tower', tag: 'Citizens' },
  { id: 28, name: 'Starport Launchpad Bay',   tag: 'Docking' },
  { id: 29, name: 'Automated Brick Foundry',  tag: 'Fabricator' },
  { id: 30, name: 'Fortress Bastion Wall',    tag: 'Bastion' },
  { id: 31, name: 'Armored Ram Prow',         tag: 'Impact' },
];

export function formatReason(reasonCode, roleId, imagMult = 1.0) {
  const tmpl = REASONS[reasonCode] || REASONS[1];
  const role = ROLES[roleId] || ROLES[0];
  return tmpl
    .replace('{role}', role.name)
    .replace('{mult}', imagMult.toFixed(1));
}

// Live projectile behavior table keyed by Blood `eb_imagine_assembly` weapon `subClassId` (0..10).
export const WEAPON_PROFILES = {
  0:  { name: 'Standard Cannon',         dmgMult: 1.0,  speedMult: 1.0,  rateMult: 1.0,  blastMult: 1.0,  grav: 0,   penetration: 0, arcLift: 0,    color: null,     muzzleColor: 0xffc46b, trail: null,     lodBlast: false, sizeMult: 1.0,  sfx: null },
  1:  { name: 'Micro-Blaster',           dmgMult: 2.2,  speedMult: 1.25, rateMult: 0.72, blastMult: 1.15, grav: 0,   penetration: 0, arcLift: 0,    color: 0xffd147, muzzleColor: 0xffe87a, trail: null,     lodBlast: false, sizeMult: 0.95, sfx: 'shot' },
  2:  { name: 'Pulse Gun',               dmgMult: 1.05, speedMult: 1.15, rateMult: 0.85, blastMult: 1.0,  grav: 0,   penetration: 0, arcLift: 0,    color: 0x6ff0ff, muzzleColor: 0x9ef5ff, trail: null,     lodBlast: false, sizeMult: 1.0,  sfx: 'shot' },
  3:  { name: 'Heavy Autocannon',        dmgMult: 1.45, speedMult: 1.2,  rateMult: 1.08, blastMult: 1.35, grav: 1.5, penetration: 0, arcLift: 0,    color: 0xff9a2e, muzzleColor: 0xffb347, trail: 'smoke',  lodBlast: false, sizeMult: 1.35, sfx: 'big' },
  4:  { name: 'Rocket Launcher',         dmgMult: 1.55, speedMult: 0.85, rateMult: 1.55, blastMult: 2.2,  grav: 2.5, penetration: 0, arcLift: 0.04, color: 0xff5a1f, muzzleColor: 0xff7833, trail: 'ember',  lodBlast: true,  sizeMult: 1.45, sfx: 'big' },
  5:  { name: 'Plasma Railgun',          dmgMult: 1.75, speedMult: 2.2,  rateMult: 1.55, blastMult: 1.25, grav: 0,   penetration: 2, arcLift: 0,    color: 0x3ef2ff, muzzleColor: 0x5fe9ff, trail: 'cyan',   lodBlast: true,  sizeMult: 1.25, sfx: 'big' },
  6:  { name: 'Beam Laser',              dmgMult: 0.9,  speedMult: 2.0,  rateMult: 0.52, blastMult: 0.85, grav: 0,   penetration: 0, arcLift: 0,    color: 0x9bff4f, muzzleColor: 0x6dffb8, trail: 'laser',  lodBlast: false, sizeMult: 0.85, sfx: 'shot' },
  7:  { name: 'Flak / Rotary Turret',    dmgMult: 1.15, speedMult: 1.35, rateMult: 0.65, blastMult: 1.25, grav: 0,   penetration: 0, arcLift: 0,    color: 0xffc857, muzzleColor: 0xffd875, trail: null,     lodBlast: false, sizeMult: 1.0,  sfx: 'shot' },
  8:  { name: 'Siege Mortar',            dmgMult: 1.9,  speedMult: 0.72, rateMult: 1.85, blastMult: 2.6,  grav: 18,  penetration: 0, arcLift: 0.26, color: 0xffb833, muzzleColor: 0xff6a2a, trail: 'mortar', lodBlast: true,  sizeMult: 1.7,  sfx: 'big' },
  9:  { name: 'Torpedo Tube',            dmgMult: 1.6,  speedMult: 0.78, rateMult: 1.6,  blastMult: 2.0,  grav: 1.0, penetration: 0, arcLift: 0,    color: 0x4de0ff, muzzleColor: 0x7ef0ff, trail: 'cyan',   lodBlast: true,  sizeMult: 1.4,  sfx: 'big' },
  10: { name: 'Orbital Defense Battery', dmgMult: 2.1,  speedMult: 2.4,  rateMult: 1.7,  blastMult: 2.4,  grav: 0,   penetration: 2, arcLift: 0,    color: 0x5fe9ff, muzzleColor: 0x9ef5ff, trail: 'cyan',   lodBlast: true,  sizeMult: 1.65, sfx: 'big' },
};

/**
 * Resolve live projectile ballistics & FX spec for an imagined weapon `subClassId`.
 * For Micro-Blasters (`subClassId === 1`), scales firepower directly with `imaginationMultiplier` (1.8x-3.5x).
 */
export function weaponProjectileSpec(subClassId = 0, imagMult = 1.0) {
  const id = (subClassId | 0);
  const base = WEAPON_PROFILES[id] || WEAPON_PROFILES[0];
  if (id === 1) {
    const mult = clampNum(imagMult || 1.8, 1.8, 3.5);
    return { ...base, subClassId: 1, dmgMult: mult, imagMult: mult };
  }
  return { ...base, subClassId: id, imagMult: imagMult || 1.0 };
}

// Map built-in PARTS ids -> [catalog_sdf kind (0..31), legacy_hint (0..11)]
const LEGACY_MAP = {
  brick:  [0, 0],
  plate:  [1, 0],
  tile:   [2, 0],
  slope:  [3, 0],
  arch:   [7, 0],
  round:  [8, 0],
  cone:   [10, 0],
  orb:    [11, 0],
  axle:   [15, 0],
  gear:   [17, 0],
  frame:  [23, 0],
  glass:  [24, 0],
  wheel:  [25, 0],
  rod:    [27, 0],
  armor:  [28, 0],
  grille: [29, 0],
  dish:   [30, 0],
  // Built-in Everbrick parts with explicit semantic legacy hints:
  seat:   [22, 1],
  nozzle: [10, 2],
  tube:   [8, 3],
  tank:   [8, 4],
  screw:  [10, 5],
  rotor:  [1, 6],
  wing:   [6, 7],
  lamp:   [9, 8],
  crate:  [0, 9],
  blade:  [6, 10],
  sail:   [28, 11],
};

function resolvePartKindAndHint(p) {
  if (typeof p.kind === 'number' && p.kind >= 0 && p.kind <= 31) {
    return [p.kind | 0, 0];
  }
  if (typeof p.catKind === 'number' && p.catKind >= 0 && p.catKind <= 31) {
    return [p.catKind | 0, 0];
  }
  if (p.catalog && typeof p.catalog.kind === 'number') {
    return [p.catalog.kind & 31, 0];
  }
  const m = LEGACY_MAP[p.id];
  if (m) return m;
  return [0, 0];
}

function safeDims(p) {
  if (p && p.s) {
    try { return dims(p); } catch {}
    const [w, h, l] = p.s;
    return p.f === 1 || p.f === 3 ? [l, h, w] : p.f > 3 ? [w, l * 3, Math.max(1, Math.round(h / 3))] : [w, h, l];
  }
  return [1, 3, 1];
}

function packPartsForImagine(parts, targetBuf) {
  const n = Math.min(parts.length, IMAGINE_MAX_PARTS);
  let maxY = 0;
  for (let i = 0; i < n; i++) {
    const p = parts[i], d = safeDims(p);
    maxY = Math.max(maxY, (p.y | 0) + (d[1] | 0));
  }
  for (let i = 0; i < n; i++) {
    const p = parts[i];
    const d = safeDims(p);
    const s = p.s || [d[0], d[1], d[2]];
    const [kind, hint] = resolvePartKindAndHint(p);
    const P = PARTS[p.id];
    const denC = typeof p.density_x100 === 'number'
      ? (p.density_x100 | 0)
      : Math.round((p.catalog?.density ?? P?.den ?? 0.45) * 100);
    const param0 = (p.param0 ?? p.catalog?.p0 ?? (kind === 17 ? (s[0] | 0) * 8 : 0)) | 0;
    const ovRole = (typeof p.imagineRole === 'number' && p.imagineRole >= 0 && p.imagineRole <= 23)
      ? (p.imagineRole | 0)
      : -1;
    const elevated = maxY >= 6 && ((p.y | 0) + (d[1] | 0) * 0.5) >= maxY * 0.72;
    const onJoint = !!(p.onJoint || (p.flags & 1));
    const flags = (onJoint ? 1 : 0) | (elevated ? 2 : 0) | ((hint & 15) << 8);
    const o = i * IMAGINE_PART_STRIDE;
    targetBuf[o]      = p.x | 0;
    targetBuf[o + 1]  = p.y | 0;
    targetBuf[o + 2]  = p.z | 0;
    targetBuf[o + 3]  = Math.max(1, d[0] | 0);
    targetBuf[o + 4]  = Math.max(1, d[1] | 0);
    targetBuf[o + 5]  = Math.max(1, d[2] | 0);
    targetBuf[o + 6]  = Math.max(1, s[0] | 0);
    targetBuf[o + 7]  = Math.max(1, s[1] | 0);
    targetBuf[o + 8]  = Math.max(1, s[2] | 0);
    targetBuf[o + 9]  = (p.f | 0) % 6;
    targetBuf[o + 10] = kind;
    targetBuf[o + 11] = (p.c ?? 0) | 0;
    targetBuf[o + 12] = ovRole;
    targetBuf[o + 13] = param0;
    targetBuf[o + 14] = Math.max(5, denC);
    targetBuf[o + 15] = flags;
  }
  return n;
}

// ============================================================================
// Pure-JS Fallback Mirroring `engine/src/imagination.blood` 1:1
// ============================================================================

const isGlow = c => c >= 14 && c <= 17;
const isWarm = c => c === 0 || c === 1 || c === 2 || c === 15;
const isCool = c => c === 4 || c === 5 || c === 14;
const isMetal = c => c === 9 || c === 10;
const isDark = c => c === 11;
const clampNum = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

function boxesNearJS(ax, ay, az, adx, ady, adz, bx, by, bz, bdx, bdy, bdz) {
  const ox = Math.min(ax + adx, bx + bdx) - Math.max(ax, bx);
  if (ox < -1) return false;
  const oz = Math.min(az + adz, bz + bdz) - Math.max(az, bz);
  if (oz < -1) return false;
  const oy = Math.min(ay + ady, by + bdy) - Math.max(ay, by);
  if (oy < -2) return false;
  const touchAxes = (ox >= 0 ? 1 : 0) + (oy >= 0 ? 1 : 0) + (oz >= 0 ? 1 : 0);
  const posAxes = (ox > 0 ? 1 : 0) + (oy > 0 ? 1 : 0) + (oz > 0 ? 1 : 0);
  return touchAxes === 3 && posAxes >= 1;
}

function comboHashJS(kind, col, sw, sh, sl, facing, param0, nmask, scaleTier, archetype) {
  let h = (Math.imul(kind >>> 0, 2654435761)
    ^ Math.imul(col >>> 0, 2246822519)
    ^ Math.imul((sw * 31 + sh * 17 + sl * 13) >>> 0, 3266489917)
    ^ Math.imul((facing * 97 + param0 * 7) >>> 0, 668265263)
    ^ Math.imul(nmask >>> 0, 374761393)
    ^ Math.imul((scaleTier * 131 + archetype * 19) >>> 0, 1274126177)) >>> 0;
  h = Math.imul((h ^ (h >>> 15)) >>> 0, 2246822519) >>> 0;
  return ((h ^ (h >>> 13)) >>> 0) & 0x00FFFFFF;
}

function scanNeighborsJS(buf, n, i) {
  const ab = i * IMAGINE_PART_STRIDE;
  const ax = buf[ab], ay = buf[ab + 1], az = buf[ab + 2];
  const adx = buf[ab + 3], ady = buf[ab + 4], adz = buf[ab + 5];
  const af = buf[ab + 9], aflags = buf[ab + 15];
  let mask = (aflags & 1) ? 64 : 0;
  let touches = 0;
  let aligned = (af === 1 || af === 3) ? adx : af > 3 ? ady * PLATE_H : adz;
  const step = n > 1024 ? 2 : 1;

  for (let j = 0; j < n; j += step) {
    if (j === i) continue;
    const bb = j * IMAGINE_PART_STRIDE;
    const bx = buf[bb], bdx = buf[bb + 3];
    if (bx > ax + adx + 1 || bx + bdx + 1 < ax) continue;
    const bz = buf[bb + 2], bdz = buf[bb + 5];
    if (bz > az + adz + 1 || bz + bdz + 1 < az) continue;
    const by = buf[bb + 1], bdy = buf[bb + 4];
    if (!boxesNearJS(ax, ay, az, adx, ady, adz, bx, by, bz, bdx, bdy, bdz)) continue;

    touches++;
    mask |= 2048;
    const bk = buf[bb + 10], bc = buf[bb + 11], bf = buf[bb + 9], bh = (buf[bb + 15] >> 8) & 15;
    if (bk === 24 || bh === 1) mask |= 1;
    if (bk === 10 || bh === 2) mask |= 2;
    if (isGlow(bc)) mask |= 4;
    if (bk === 11) mask |= 8;
    if (bk === 8 || bh === 4) mask |= 16;
    if (bk === 15 || bk === 17) mask |= 32;
    if (bk === 18 || bk === 19 || bk === 20) mask |= 64;
    if (bk === 6 || bh === 7) mask |= 128;
    if (bk === 7 || bk === 23) mask |= 256;
    if (bk === 10 || bk === 15 || bk === 27 || bh === 3) mask |= 512;
    if (bk === 29 || bh === 9) mask |= 4096;
    if (bk === 25 || bk === 26) mask |= 8192;

    if (bf === af && (bk === 8 || bk === 10 || bk === 15 || bk === 27 || bh === 3 || bh === 2)) {
      const blen = (bf === 1 || bf === 3) ? bdx : bf > 3 ? bdy * PLATE_H : bdz;
      aligned += blen * 0.75;
    }
    if ((af === 0 && bz + bdz <= az + 1) || (af === 2 && bz >= az + adz - 1) ||
        (af === 1 && bx + bdx <= ax + 1) || (af === 3 && bx >= ax + adx - 1)) {
      mask |= 1024;
    }
  }
  return { mask, touches, alignedLen: aligned };
}

function analyzeBuildContextJS(buf, n, intent, worldCtx) {
  let minX = 1e9, maxX = -1e9, minY = 1e9, maxY = -1e9, minZ = 1e9, maxZ = -1e9;
  let mass = 0, vol = 0, comX = 0, comY = 0, comZ = 0;
  let cntWheel = 0, cntWing = 0, cntRotor = 0, cntSail = 0, cntNozzle = 0, cntSeat = 0;
  let cntArchFrame = 0, cntArmor = 0, cntGear = 0, cntTechMech = 0, cntDomeDish = 0;
  let cntGlow = 0, cntWeaponShape = 0, cntBaseplate = 0, kindMask = 0;

  for (let i = 0; i < n; i++) {
    const b = i * IMAGINE_PART_STRIDE;
    const x = buf[b], y = buf[b + 1] * PLATE_H, z = buf[b + 2];
    const dx = Math.max(1, buf[b + 3]), dy = Math.max(PLATE_H, buf[b + 4] * PLATE_H), dz = Math.max(1, buf[b + 5]);
    const sw = Math.max(1, buf[b + 6]), sh = Math.max(1, buf[b + 7]), sl = Math.max(1, buf[b + 8]);
    const facing = buf[b + 9], kind = buf[b + 10], col = buf[b + 11], denC = buf[b + 14];
    const hint = (buf[b + 15] >> 8) & 15;

    if (x < minX) minX = x; if (x + dx > maxX) maxX = x + dx;
    if (y < minY) minY = y; if (y + dy > maxY) maxY = y + dy;
    if (z < minZ) minZ = z; if (z + dz > maxZ) maxZ = z + dz;

    const v = sw * sh * sl / 3;
    const den = denC > 0 ? denC * 0.01 : 0.45;
    const m = Math.max(0.15, v * den);
    mass += m; vol += v;
    comX += (x + dx * 0.5) * m; comY += (y + dy * 0.5) * m; comZ += (z + dz * 0.5) * m;

    if (kind >= 0 && kind < 32) kindMask |= (1 << kind);
    if (isGlow(col)) cntGlow++;

    if (hint === 1) cntSeat++;
    else if (hint === 2) cntNozzle++;
    else if (hint === 6) cntRotor++;
    else if (hint === 7) cntWing++;
    else if (hint === 11) cntSail++;
    else if (hint === 3 || hint === 5 || hint === 10) cntWeaponShape++;

    if (kind === 25 || kind === 26) cntWheel++;
    else if (kind === 6) cntWing++;
    else if (kind === 10) { if (facing === 2 || facing === 5) cntNozzle++; else cntWeaponShape++; }
    else if (kind === 24) cntSeat++;
    else if (kind === 7 || kind === 23) cntArchFrame++;
    else if (kind === 28 || kind === 12) cntArmor++;
    else if (kind === 17) cntGear++;
    else if (kind === 14 || kind === 15 || kind === 16 || kind === 18 || kind === 19 || kind === 20) cntTechMech++;
    else if (kind === 11 || kind === 30) cntDomeDish++;
    else if (kind === 27) cntWeaponShape++;
    else if (kind === 31) cntBaseplate++;
  }
  if (mass < 0.5) mass = 0.5;
  comX /= mass; comY /= mass; comZ /= mass;

  const spanX = Math.max(1, maxX - minX), spanY = Math.max(PLATE_H, maxY - minY), spanZ = Math.max(1, maxZ - minZ);
  const maxDim = Math.max(spanX, spanY, spanZ), footprint = spanX * spanZ;
  const isSpace = !!(worldCtx & CTX_SPACE), isWater = !!(worldCtx & CTX_WATER), isGround = !!(worldCtx & CTX_GROUND);
  const hasFlight = cntNozzle > 0 || cntWing > 0 || cntRotor > 0 || isSpace;
  const hasWheels = cntWheel >= 2;

  let scaleTier = 2;
  if (n >= 160 || footprint >= 900 || (n >= 80 && cntArchFrame >= 6) || (intent === 5 && (n >= 24 || footprint >= 144))) scaleTier = 5;
  else if ((intent === 4 && n >= 12) || (n >= 45 && !hasWheels && cntWing === 0 && (cntArchFrame + cntArmor + cntBaseplate >= 4 || (isGround && cntNozzle === 0 && cntRotor === 0)))) scaleTier = 4;
  else if ((intent === 1 && (n >= 24 || maxDim >= 14)) || ((n >= 40 || maxDim >= 18) && (hasFlight || isSpace || cntDomeDish >= 2) && !hasWheels)) scaleTier = 3;
  else if ((n <= 12 && maxDim <= 9.5 && vol <= 36) || (intent === 2 && n <= 16 && maxDim <= 12)) scaleTier = 0;
  else if ((n <= 20 && cntSeat === 0 && maxDim <= 11.5 && vol <= 52) || (intent === 2 && n <= 28)) scaleTier = 1;

  let archetype = 2;
  if (scaleTier === 5 || intent === 5) archetype = 8;
  else if (scaleTier === 4 || intent === 4) archetype = 7;
  else if (scaleTier === 3) archetype = 6;
  else if (intent === 6 || (cntGear >= 1 && cntGear + cntTechMech >= 3 && scaleTier <= 2)) archetype = 9;
  else if (scaleTier === 0 && (intent === 0 || intent === 2)) archetype = (cntSeat === 0 && cntWeaponShape >= 1 && cntNozzle === 0 && cntWheel === 0) ? 1 : 0;
  else if (scaleTier === 1 && intent !== 1 && intent !== 3) archetype = 1;
  else if (intent === 1 || (isSpace && (cntNozzle > 0 || cntWing > 0 || cntGlow > 0))) archetype = 5;
  else if (intent === 3) archetype = 2;
  else if (cntSail >= 1 || (isWater && !hasWheels && cntWing === 0 && cntRotor === 0)) archetype = 4;
  else if (cntWing >= 1 || cntRotor >= 1 || (intent === 7 && cntNozzle >= 1 && !hasWheels)) archetype = isSpace ? 5 : 3;
  else if (hasWheels) archetype = 2;
  else if (cntNozzle >= 1) archetype = 5;
  else archetype = scaleTier === 0 ? 0 : 2;

  let distinctKinds = 0;
  for (let bit = 0; bit < 32; bit++) if ((kindMask >>> bit) & 1) distinctKinds++;
  const expressBonus = Math.min(0.30, distinctKinds * 0.03 + (cntGlow > 0 ? 0.12 : 0));

  let imagMult = 1.0;
  if (scaleTier === 0) {
    imagMult = 1.8 + 1.4 * clampNum((12 - n) / 11, 0, 1) + expressBonus + (intent === 2 ? 0.15 : 0);
  } else if (scaleTier === 1) {
    imagMult = 1.35 + 0.45 * clampNum((20 - n) / 14, 0, 1) + expressBonus * 0.6;
  } else if (scaleTier === 2) imagMult = 1.05 + expressBonus * 0.8;
  else if (scaleTier === 3) imagMult = 1.12 + expressBonus * 0.9;
  else if (scaleTier === 4) imagMult = 1.15 + expressBonus * 0.8;
  else imagMult = 1.20 + expressBonus * 0.9;
  imagMult = clampNum(imagMult, 1.0, 3.5);

  return { scaleTier, archetype, imagMult, mass, vol, comX, comY, comZ, minX, maxX, minY, maxY, minZ, maxZ, spanX, spanY, spanZ, hasFlight, hasWheels };
}

function resolveSubClassJS(role, kind, hint, col, vol, sl, facing, ny, scaleTier, archetype, nmask, alignedLen, flags, worldCtx, intent) {
  const glow = isGlow(col), glowCyan = col === 14, glowEmber = col === 15;
  const warm = isWarm(col), cool = isCool(col);
  const onJoint = !!(flags & 1) || !!(nmask & 64);
  const rooftop = !!(flags & 2) || ny > 0.68;
  const isSpace = !!(worldCtx & CTX_SPACE), isWater = !!(worldCtx & CTX_WATER);

  switch (role) {
    case 4:
      if (onJoint) return 7;
      if (scaleTier >= 3 && (vol >= 4.0 || rooftop)) return 10;
      if (archetype === 4 || isWater) return 9;
      if (facing === 4 || (rooftop && (archetype === 2 || archetype === 7) && vol >= 2.5)) return 8;
      if ((kind === 15 || kind === 27 || kind === 8 || hint === 3) && (alignedLen >= 4.0 || sl >= 4.0) && (glowCyan || (nmask & 12))) return 5;
      if ((kind === 10 || kind === 8 || hint === 3 || hint === 4) && (warm || glowEmber || (nmask & 16))) return 4;
      if (glow || kind === 9 || kind === 30 || kind === 11 || hint === 8) return 6;
      if (scaleTier === 0 || vol < 1.5) return 1;
      if (vol >= 6.0 || alignedLen >= 5.0) return 3;
      return 2;
    case 7:
      if (glowCyan || (nmask & 8) || isSpace || scaleTier === 3) return 14;
      if (archetype === 4 || isWater) return 16;
      return 12;
    case 8: return hint === 6 ? 13 : 17;
    case 10: return 11;
    case 11: return (isSpace || scaleTier === 3 || intent === 1 || cool || glow) ? 21 : 16;
    case 19: return 15;
    case 15: return (scaleTier >= 3 || vol >= 4.0) ? 18 : 19;
    case 14: return (kind === 17 || (nmask & 32)) ? 22 : 20;
    case 20: return (kind === 15 || kind === 16 || kind === 17) ? 22 : 7;
    case 6: return 23;
    case 17: return 24;
    case 2: case 3: return scaleTier >= 3 ? 25 : 26;
    case 21: return 27;
    case 22: return 28;
    case 23: return 29;
    case 1: return scaleTier >= 4 ? 30 : 0;
    case 5: return 31;
    default: return 0;
  }
}

function decidePartRoleJS(buf, i, ctx, ni, intent, worldCtx) {
  const b = i * IMAGINE_PART_STRIDE;
  const x = buf[b], y = buf[b + 1] * PLATE_H, z = buf[b + 2];
  const dx = buf[b + 3], dy = buf[b + 4], dz = buf[b + 5];
  const sw = Math.max(1, buf[b + 6]), sh = Math.max(1, buf[b + 7]), sl = Math.max(1, buf[b + 8]);
  const facing = buf[b + 9], kind = buf[b + 10], col = buf[b + 11], ovRole = buf[b + 12], flags = buf[b + 15];
  const hint = (flags >> 8) & 15;

  const cx = x + Math.max(1, dx) * 0.5, cy = y + Math.max(PLATE_H, dy * PLATE_H) * 0.5, cz = z + Math.max(1, dz) * 0.5;
  const nz = clampNum((cz - ctx.minZ) / Math.max(0.5, ctx.spanZ), 0, 1);
  const ny = clampNum((cy - ctx.minY) / Math.max(0.4, ctx.spanY), 0, 1);
  const nxOff = clampNum(Math.abs(cx - (ctx.minX + ctx.maxX) * 0.5) / Math.max(0.5, ctx.spanX * 0.5), 0, 1);
  const vol = sw * sh * sl / 3;

  const creative = !!(worldCtx & CTX_CREATIVE);
  const isSpace = !!(worldCtx & CTX_SPACE), isWater = !!(worldCtx & CTX_WATER);
  const glow = isGlow(col), glowCyan = col === 14, glowEmber = col === 15, glowLime = col === 16, glowWhite = col === 17;
  const warm = isWarm(col), cool = isCool(col), metal = isMetal(col), dark = isDark(col);
  const onJoint = !!(flags & 1) || !!(ni.mask & 64), rooftop = !!(flags & 2) || ny > 0.72;
  const nearSeat = !!(ni.mask & 1), nearNozzle = !!(ni.mask & 2), nearGlow = !!(ni.mask & 4);
  const nearDome = !!(ni.mask & 8), nearTank = !!(ni.mask & 16), nearGear = !!(ni.mask & 32);
  const nearArch = !!(ni.mask & 256), nearBarrel = !!(ni.mask & 512);
  const nearFoundryPart = !!(ni.mask & 4096), nearWheel = !!(ni.mask & 8192);

  let role = 0, reason = 1;
  if (creative && ovRole >= 0 && ovRole <= 23) {
    role = ovRole; reason = 0;
  } else if (hint !== 0) {
    switch (hint) {
      case 1: role = 2; reason = 14; break;
      case 2:
        if (facing === 5) { role = 8; reason = 3; }
        else if (facing === 0 && nz > 0.65 && (warm || glow || intent === 3 || intent === 4)) { role = 4; reason = 2; }
        else if ((ctx.scaleTier === 3 || intent === 1 || isSpace) && (glowCyan || nearDome) && nz < 0.42) { role = 19; reason = 10; }
        else { role = 7; reason = 3; }
        break;
      case 3:
        if (facing === 2 && nz < 0.35 && (warm || glowEmber || nearNozzle)) { role = 7; reason = 3; }
        else if (onJoint) { role = 4; reason = 8; }
        else if (rooftop && ctx.scaleTier >= 4) { role = 4; reason = 5; }
        else if (facing === 0 || nz > 0.50 || intent === 3 || intent === 4) { role = 4; reason = 2; }
        else if (nearTank) { role = 12; reason = 1; }
        else { role = 4; reason = 1; }
        break;
      case 4:
        if (nearSeat || cool) { role = 13; reason = 14; }
        else if ((glowCyan || glowLime || nearDome) && (ctx.scaleTier === 3 || intent === 1 || isSpace)) { role = 19; reason = 10; }
        else if (glow) { role = 14; reason = 6; }
        else if (facing === 0 && nz > 0.68 && nearBarrel) { role = 4; reason = 2; }
        else { role = 12; reason = 1; }
        break;
      case 5: role = 6; reason = (nz > 0.65 && facing === 0) ? 2 : 1; break;
      case 6: role = 8; reason = 13; break;
      case 7: role = 9; reason = 13; break;
      case 8:
        if (nz > 0.66 && (glowEmber || glowLime || warm || ctx.scaleTier <= 1 || intent === 1 || intent === 3)) { role = 4; reason = ctx.scaleTier === 0 ? 7 : 2; }
        else if (nz < 0.30 && (glowCyan || glowEmber) && (ctx.scaleTier <= 1 || intent === 1)) { role = 7; reason = ctx.scaleTier === 0 ? 7 : 3; }
        else if (glowCyan && nxOff < 0.45 && ny > 0.3 && ctx.scaleTier === 0) { role = 14; reason = 7; }
        else { role = 16; reason = glow ? 6 : 1; }
        break;
      case 9: role = (ctx.scaleTier >= 4 && (nearGear || nearFoundryPart)) ? 23 : 18; reason = 15; break;
      case 10: role = 5; reason = nz > 0.6 ? 2 : 1; break;
      case 11: role = 11; reason = (isSpace || ctx.scaleTier === 3 || intent === 1 || cool || glow) ? 10 : 1; break;
      default: role = 0; reason = 1;
    }
  } else {
    switch (kind) {
      case 24: if (ctx.scaleTier >= 4 && !nearSeat && ny > 0.25) { role = 21; reason = 9; } else { role = 3; reason = 14; } break;
      case 25: case 26: role = 10; reason = nearGear ? 12 : 1; break;
      case 6: if (nz > 0.78 && nxOff < 0.35 && (metal || dark || intent === 3)) { role = 5; reason = 2; } else { role = 9; reason = 13; } break;
      case 18: case 19: case 20: role = 20; reason = 8; break;
      case 17:
        if (ctx.scaleTier >= 4 && nearFoundryPart) { role = 23; reason = 15; }
        else if (onJoint && !nearWheel) { role = 20; reason = 8; }
        else { role = 14; reason = 12; }
        break;
      case 15:
        if (onJoint) { role = 4; reason = 8; }
        else if ((facing === 0 || facing === 1 || facing === 3) && nz > 0.60 && (glow || nearGlow || nearDome || intent === 3 || intent === 1)) { role = 4; reason = 2; }
        else if (nearGear || nearWheel || intent === 6) { role = 20; reason = 12; }
        else { role = 0; reason = 1; }
        break;
      case 16:
        if (nz > 0.72 && facing === 0 && (ctx.scaleTier <= 1 || glow || onJoint)) { role = 4; reason = ctx.scaleTier === 0 ? 7 : 2; }
        else { role = 20; reason = 12; }
        break;
      case 13: case 14:
        if (onJoint) { role = 20; reason = 8; }
        else if (nearGear || intent === 6) { role = 1; reason = 12; }
        else { role = 0; reason = 1; }
        break;
      case 21: role = (onJoint || nearBarrel) ? 20 : 1; reason = (onJoint || nearBarrel) ? 8 : 1; break;
      case 22:
        if (nearSeat || (nxOff < 0.35 && ny > 0.35 && ctx.scaleTier <= 2 && !glow)) { role = 2; reason = 14; }
        else if (glow) { role = 16; reason = 6; }
        else { role = 0; reason = 1; }
        break;
      case 27:
        if (onJoint) { role = 4; reason = 8; }
        else if ((rooftop || facing === 4) && !glow && ctx.scaleTier >= 3) { role = 17; reason = 5; }
        else if (glow || nz > 0.55 || facing === 0 || intent === 3 || ctx.scaleTier <= 1) { role = 4; reason = ctx.scaleTier === 0 ? 7 : glow ? 6 : 2; }
        else { role = 17; reason = 1; }
        break;
      case 10:
        if (facing === 5) { role = 8; reason = 3; }
        else if (facing === 2 || nz < 0.32) {
          if ((ctx.scaleTier === 3 || intent === 1 || isSpace) && (glowCyan || nearDome)) { role = 19; reason = 10; }
          else { role = 7; reason = 3; }
        }
        else if (onJoint) { role = 4; reason = 8; }
        else if (facing === 0 && nz > 0.62 && (metal || dark) && (worldCtx & CTX_UNDERGROUND)) { role = 6; reason = 2; }
        else if (facing === 0 && (nz > 0.55 || ((nearTank || nearBarrel || intent === 3) && nz > 0.38)) && (warm || glow || nearBarrel || nearTank || intent === 3 || ctx.scaleTier <= 1)) { role = 4; reason = ctx.scaleTier === 0 ? 7 : 2; }
        else { role = 9; reason = 13; }
        break;
      case 11:
        if ((ctx.scaleTier === 3 || intent === 1 || isSpace) && (glowCyan || glowWhite) && !rooftop && nz < 0.80) { role = 19; reason = 10; }
        else if (glowCyan || col === 6 || col === 4 || (rooftop && ctx.scaleTier >= 4)) { role = 15; reason = ctx.scaleTier >= 4 ? 11 : 6; }
        else if (ctx.scaleTier === 0 && nz > 0.65) { role = 4; reason = 7; }
        else { role = 14; reason = 4; }
        break;
      case 30:
        if (glowCyan || col === 6) { role = 15; reason = 6; }
        else if (facing === 0 && nz > 0.62 && (glowEmber || glowLime || intent === 3)) { role = 4; reason = 2; }
        else { role = 17; reason = rooftop ? 5 : 1; }
        break;
      case 8:
        if (onJoint) { role = 4; reason = 8; }
        else if (glowCyan && (ctx.scaleTier === 3 || intent === 1)) { role = 19; reason = 10; }
        else if (nz > 0.62 && (facing === 0 || glow || nearBarrel || intent === 3)) { role = 4; reason = ctx.scaleTier === 0 ? 7 : 2; }
        else if (nz < 0.30 && (facing === 2 || glowEmber || warm || ctx.scaleTier <= 1 || intent === 1)) { role = 7; reason = 3; }
        else if (nearSeat || cool) { role = 13; reason = 14; }
        else if (glow) { role = 14; reason = 6; }
        else if (ctx.scaleTier >= 4 && ny > 0.55) { role = 21; reason = 9; }
        else { role = 12; reason = 1; }
        break;
      case 9:
        if (nz > 0.66 && (glow || warm || ctx.scaleTier <= 1 || intent === 1 || intent === 3)) { role = 4; reason = ctx.scaleTier === 0 ? 7 : glow ? 6 : 2; }
        else if (nz < 0.30 && (glowCyan || glowEmber || ctx.scaleTier <= 1 || intent === 1)) { role = 7; reason = ctx.scaleTier === 0 ? 7 : 3; }
        else if (ny < 0.25 && (glow || ctx.hasFlight)) { role = 8; reason = 6; }
        else if (glowCyan && nxOff < 0.45 && ctx.scaleTier === 0) { role = 14; reason = 7; }
        else if (glow) { role = 16; reason = 6; }
        else { role = 0; reason = 1; }
        break;
      case 29:
        if (ctx.scaleTier >= 4 || intent === 4 || intent === 5) { role = 23; reason = 15; }
        else if (ny < 0.35 && (glow || ctx.hasFlight)) { role = 8; reason = 13; }
        else if (nz < 0.35) { role = 7; reason = 3; }
        else { role = 14; reason = 4; }
        break;
      case 28:
        if ((isSpace || ctx.scaleTier === 3 || intent === 1) && (cool || glow) && nxOff > 0.45) { role = 11; reason = 10; }
        else if (isWater && ny > 0.5 && dy >= 6) { role = 11; reason = 1; }
        else { role = 1; reason = ctx.scaleTier >= 4 ? 11 : 1; }
        break;
      case 7: case 23:
        if (ctx.scaleTier === 5 || intent === 5) { role = 21; reason = 9; }
        else if (ctx.scaleTier === 4 || intent === 4) { role = (kind === 7 && ny < 0.35 && dx >= 4) ? 22 : 21; reason = 11; }
        else if (ctx.scaleTier === 3 && kind === 7) { role = 22; reason = 10; }
        else { role = 1; reason = 1; }
        break;
      case 3: case 4: case 5:
        if (nxOff > 0.55 && ctx.scaleTier <= 3 && (ctx.hasFlight || intent === 1 || intent === 7)) { role = 9; reason = 13; }
        else if (nz > 0.78 && (metal || dark || intent === 3)) { role = 5; reason = 2; }
        else if (ctx.scaleTier >= 4 && ny > 0.6) { role = 21; reason = 9; }
        else if (metal || dark) { role = 1; reason = 1; }
        else { role = 0; reason = 1; }
        break;
      case 31:
        if (ctx.scaleTier >= 3 || intent === 4 || intent === 5) { role = 22; reason = ctx.scaleTier === 3 ? 10 : 9; }
        else { role = 0; reason = 1; }
        break;
      case 1: case 2:
        if ((ctx.scaleTier >= 3 || intent === 4 || intent === 5) && dy <= 2 && ((dx >= 4 && dz >= 4 && ny > 0.45) || (dx >= 6 && dz >= 6))) { role = 22; reason = ctx.scaleTier === 3 ? 10 : 9; }
        else if (glow && nz > 0.68 && ctx.scaleTier <= 1) { role = 4; reason = 7; }
        else if (glow && ny < 0.25 && ctx.scaleTier <= 2) { role = 8; reason = 6; }
        else if (glow) { role = 16; reason = 6; }
        else if (nxOff > 0.6 && dy === 1 && (ctx.hasFlight || intent === 1 || intent === 7)) { role = 9; reason = 13; }
        else { role = 0; reason = 1; }
        break;
      case 12: role = ctx.scaleTier >= 4 ? 1 : 0; reason = ctx.scaleTier >= 4 ? 11 : 1; break;
      default:
        if (glowCyan && nxOff < 0.45 && nz >= 0.25 && nz <= 0.75) { role = 14; reason = 6; }
        else if (glowEmber && nz < 0.25) { role = 7; reason = 3; }
        else if (glow && nz > 0.72) { role = 4; reason = ctx.scaleTier === 0 ? 7 : 6; }
        else if (glow) { role = 15; reason = 6; }
        else if (ctx.scaleTier === 5 || (ctx.scaleTier === 4 && ny > 0.35 && nearArch)) { role = 21; reason = 9; }
        else if (ctx.scaleTier === 4 && (nxOff > 0.65 || nz > 0.75 || nz < 0.25)) { role = 1; reason = 11; }
        else if (metal || dark) { role = 1; reason = 1; }
        else { role = 0; reason = 1; }
    }
  }
  const subClass = resolveSubClassJS(role, kind, hint, col, vol, sl, facing, ny, ctx.scaleTier, ctx.archetype, ni.mask, ni.alignedLen, flags, worldCtx, intent);
  return { role, reason, subClass };
}

function computePartPowerJS(vol, param0, col, reason, subClass, ni, imagMult, chash) {
  const base = 1.0 + Math.sqrt(vol) * 1.45 + vol * 0.35;
  const choiceMult = reason === 0 ? 1.25 : 1.0;
  const glowMult = isGlow(col) ? 1.22 : 1.0;
  const neighborMult = 1.0 + Math.min(0.65, ni.touches * 0.07 + Math.max(0, ni.alignedLen - 1.0) * 0.05);
  const paramMult = 1.0 + Math.min(0.35, Math.max(0, param0) * 0.012);
  let subMult = 1.0;
  if (subClass === 5 || subClass === 10 || subClass === 15 || subClass === 18) subMult = 1.32;
  else if (subClass === 3 || subClass === 4 || subClass === 7 || subClass === 8 || subClass === 14 || subClass === 20) subMult = 1.20;
  else if (subClass === 1 || subClass === 6 || subClass === 9 || subClass === 12 || subClass === 17 || subClass === 22 || subClass === 23 || subClass === 29) subMult = 1.12;
  const flavor = 0.94 + ((chash & 255) / 255) * 0.12;
  return base * imagMult * choiceMult * glowMult * neighborMult * paramMult * subMult * flavor;
}

function imagineAssemblyJS(buf, n, intent, worldCtx, outRoles, outPowers, outSummary) {
  const ctx = analyzeBuildContextJS(buf, n, intent, worldCtx);
  const roleCounts = new Uint32Array(24);
  let overrideCount = 0;
  let thrust = 0, lift = 0, wingLift = 0, firepowerDps = 0, shieldCap = 0;
  let powerGridMw = 0, warpRating = 0, o2 = 0, fuel = 0, drill = 0;
  let sensor = 0, cargo = 0, housing = 0, hangars = 0, foundry = 0;
  let torque = 0, integrity = 0, armor = 0;

  for (let i = 0; i < n; i++) {
    const b = i * IMAGINE_PART_STRIDE;
    const sw = Math.max(1, buf[b + 6]), sh = Math.max(1, buf[b + 7]), sl = Math.max(1, buf[b + 8]);
    const vol = sw * sh * sl / 3;
    const facing = buf[b + 9], kind = buf[b + 10], col = buf[b + 11], param0 = buf[b + 13], hint = (buf[b + 15] >> 8) & 15;
    const ni = scanNeighborsJS(buf, n, i);
    const dec = decidePartRoleJS(buf, i, ctx, ni, intent, worldCtx);
    const chash = comboHashJS(kind, col, buf[b + 6], buf[b + 7], buf[b + 8], facing, param0, ni.mask, ctx.scaleTier, ctx.archetype);
    const pwr = computePartPowerJS(vol, param0, col, dec.reason, dec.subClass, ni, ctx.imagMult, chash);

    outRoles[i * 2] = dec.role;
    outRoles[i * 2 + 1] = (dec.reason & 255) | ((dec.subClass & 255) << 8);
    outPowers[i] = pwr;

    if (dec.role >= 0 && dec.role < 24) roleCounts[dec.role]++;
    if (dec.reason === 0) overrideCount++;

    integrity += (8 + vol * 4.5) * (1 + Math.min(0.5, ni.touches * 0.1));
    if (kind === 17) torque += (18 + (param0 > 0 ? param0 : sw * 8) * 2.4) * ctx.imagMult;
    else if (kind === 15 || kind === 18 || kind === 19 || kind === 20) torque += (10 + sl * 3) * ctx.imagMult;

    switch (dec.role) {
      case 0: integrity += vol * 6; break;
      case 1: armor += (14 + vol * 10.5) * ctx.imagMult; integrity += vol * 12; break;
      case 2: housing += ctx.scaleTier >= 3 ? 2 : 1; sensor += 18 * ctx.imagMult; break;
      case 3: armor += 6 + vol * 3; o2 += vol * 10; break;
      case 4: {
        const subDps = { 10: 2.2, 5: 1.75, 8: 1.65, 3: 1.55, 4: 1.45, 7: 1.35, 6: 1.25, 9: 1.40, 1: 1.15 }[dec.subClass] || 1.0;
        firepowerDps += 12 * pwr * subDps;
        break;
      }
      case 5: firepowerDps += 6.5 * pwr; armor += vol * 8; break;
      case 6: drill += 14 * pwr; break;
      case 7: {
        const f = (145 * vol + 120) * ctx.imagMult * (dec.reason === 0 ? 1.2 : 1.0);
        if (facing === 5) lift += f; else thrust += f;
        break;
      }
      case 8: lift += (hint === 6 ? (sw * sl * 58 + 90) : (130 * vol + 110)) * ctx.imagMult; break;
      case 9: wingLift += (sw * sl * 48 + 40) * ctx.imagMult; break;
      case 10: thrust += (68 * vol + 45) * ctx.imagMult; torque += (22 + vol * 10) * ctx.imagMult; break;
      case 11:
        if (dec.subClass === 21) { powerGridMw += (4.5 + sw * sh * 0.45) * ctx.imagMult; thrust += (22 + sw * sh * 2.5) * ctx.imagMult; }
        else thrust += (35 + sw * sh * 6.5) * ctx.imagMult;
        break;
      case 12: fuel += (24 + vol * 18) * ctx.imagMult; powerGridMw += (1.5 + vol * 0.8) * ctx.imagMult; break;
      case 13: o2 += (35 + vol * 32) * ctx.imagMult; if (ctx.scaleTier >= 3) housing += 1; break;
      case 14:
        powerGridMw += (10 + vol * 8.5) * ctx.imagMult * (isGlow(col) ? 1.3 : 1.0);
        if (dec.subClass === 22) torque += 35 * ctx.imagMult;
        break;
      case 15: shieldCap += (32 + vol * 24) * ctx.imagMult * (dec.subClass === 18 ? 1.5 : 1.0); break;
      case 16: sensor += (24 + vol * 8) * ctx.imagMult; break;
      case 17: sensor += (65 + vol * 26) * ctx.imagMult; break;
      case 18: cargo += (18 + vol * 15) * ctx.imagMult; break;
      case 19: warpRating += (1.6 + Math.sqrt(vol) * 0.9) * ctx.imagMult; powerGridMw += 8 * ctx.imagMult; thrust += 90 * ctx.imagMult; break;
      case 20: torque += (26 + vol * 12) * ctx.imagMult; firepowerDps += 4 * pwr; break;
      case 21: housing += Math.max(1, vol * 0.85) * (ctx.scaleTier === 5 ? 1.5 : 1.0); o2 += vol * 8; break;
      case 22: hangars += Math.max(1, Math.max(1, buf[b + 3] * buf[b + 5]) / 16); break;
      case 23: foundry += (3.5 + vol * 2.2) * ctx.imagMult; cargo += vol * 6; break;
    }
  }

  let distinctRoles = 0;
  for (let r = 0; r < 24; r++) if (roleCounts[r] > 0) distinctRoles++;
  let synergy = Math.min(24, distinctRoles * 3);
  if (roleCounts[14] && roleCounts[15]) synergy += 14;
  if (roleCounts[20] && roleCounts[4]) synergy += 14;
  if (roleCounts[2] && roleCounts[19]) synergy += 14;
  if (roleCounts[10] && (roleCounts[14] || roleCounts[20])) synergy += 12;
  if (roleCounts[21] && roleCounts[23]) synergy += 14;
  if (roleCounts[12] && roleCounts[7]) synergy += 10;
  if (roleCounts[17] && roleCounts[4]) synergy += 10;
  if (roleCounts[2] && roleCounts[3]) synergy += 8;
  if (roleCounts[9] && (roleCounts[7] || roleCounts[8])) synergy += 10;
  if (roleCounts[22] && roleCounts[14]) synergy += 10;
  synergy = clampNum(synergy, 0, 100);

  const powerBoost = 1 + Math.min(0.85, powerGridMw * 0.012) + synergy * 0.0025;
  thrust *= powerBoost; firepowerDps *= powerBoost; shieldCap *= powerBoost;
  warpRating *= 1 + Math.min(0.60, powerGridMw * 0.01);
  foundry *= 1 + Math.min(0.75, powerGridMw * 0.015);

  let shieldDomeRadius = 0;
  if (shieldCap > 0) {
    const tierRad = [2.5, 3.5, 6.0, 16.0, 22.0, 34.0][ctx.scaleTier] ?? 34.0;
    shieldDomeRadius = tierRad + Math.sqrt(shieldCap) * 0.95 + Math.max(ctx.spanX, ctx.spanZ) * 0.45;
  }

  outSummary[0] = ctx.scaleTier;
  outSummary[1] = ctx.imagMult;
  outSummary[2] = ctx.mass;
  outSummary[3] = ctx.vol;
  outSummary[4] = ctx.comX;
  outSummary[5] = ctx.comY;
  outSummary[6] = ctx.comZ;
  outSummary[7] = thrust;
  outSummary[8] = lift;
  outSummary[9] = wingLift;
  outSummary[10] = firepowerDps;
  outSummary[11] = shieldCap;
  outSummary[12] = shieldDomeRadius;
  outSummary[13] = powerGridMw;
  outSummary[14] = warpRating;
  outSummary[15] = o2;
  outSummary[16] = fuel;
  outSummary[17] = drill;
  outSummary[18] = sensor;
  outSummary[19] = cargo;
  outSummary[20] = housing;
  outSummary[21] = hangars;
  outSummary[22] = foundry;
  outSummary[23] = torque;
  outSummary[24] = integrity;
  outSummary[25] = armor;
  outSummary[26] = overrideCount;
  outSummary[27] = synergy;
  outSummary[28] = ctx.archetype;
  outSummary[29] = ctx.spanX;
  outSummary[30] = ctx.spanY;
  outSummary[31] = ctx.spanZ;
  return 1;
}

function imaginePartDetailJS(buf, n, idx, intent, worldCtx, out) {
  const ctx = analyzeBuildContextJS(buf, n, intent, worldCtx);
  const ni = scanNeighborsJS(buf, n, idx);
  const dec = decidePartRoleJS(buf, idx, ctx, ni, intent, worldCtx);
  const b = idx * IMAGINE_PART_STRIDE;
  const sw = Math.max(1, buf[b + 6]), sh = Math.max(1, buf[b + 7]), sl = Math.max(1, buf[b + 8]);
  const vol = sw * sh * sl / 3;
  const facing = buf[b + 9], kind = buf[b + 10], col = buf[b + 11], param0 = buf[b + 13];
  const chash = comboHashJS(kind, col, buf[b + 6], buf[b + 7], buf[b + 8], facing, param0, ni.mask, ctx.scaleTier, ctx.archetype);
  const pwr = computePartPowerJS(vol, param0, col, dec.reason, dec.subClass, ni, ctx.imagMult, chash);
  const neighborMult = 1 + Math.min(0.65, ni.touches * 0.07 + Math.max(0, ni.alignedLen - 1) * 0.05);
  const tuneA = 0.88 + ((chash & 63) / 63) * 0.24;
  const tuneB = 0.88 + (((chash >>> 6) & 63) / 63) * 0.24;

  let primaryOut = 10 * pwr * tuneA, rateHz = 1.0 * tuneB, speedRange = 20 + vol * 3, aoe = Math.max(1, Math.sqrt(vol));
  switch (dec.subClass) {
    case 1: primaryOut = 7.5 * pwr * tuneA; rateHz = 4.6 * tuneB; speedRange = 115 + ni.alignedLen * 8; aoe = 0.6; break;
    case 2: primaryOut = 10 * pwr * tuneA; rateHz = 3.2 * tuneB; speedRange = 105 + ni.alignedLen * 6; aoe = 0.8; break;
    case 3: primaryOut = 20 * pwr * tuneA; rateHz = 2.4 * tuneB; speedRange = 130 + ni.alignedLen * 10; aoe = 1.6; break;
    case 4: primaryOut = 34 * pwr * tuneA; rateHz = 0.95 * tuneB; speedRange = 75 + vol * 3; aoe = 4.2 + Math.sqrt(vol) * 0.8; break;
    case 5: primaryOut = 46 * pwr * tuneA; rateHz = 0.85 * tuneB; speedRange = 240 + ni.alignedLen * 22; aoe = 1.8; break;
    case 6: primaryOut = 13 * pwr * tuneA; rateHz = 6.0 * tuneB; speedRange = 280; aoe = 0.75; break;
    case 7: primaryOut = 14 * pwr * tuneA; rateHz = 5.2 * tuneB; speedRange = 145 + ni.alignedLen * 7; aoe = 2.4; break;
    case 8: primaryOut = 55 * pwr * tuneA; rateHz = 0.55 * tuneB; speedRange = 62 + vol * 2.5; aoe = 6.5 + Math.sqrt(vol); break;
    case 9: primaryOut = 40 * pwr * tuneA; rateHz = 0.75 * tuneB; speedRange = 52 + ni.alignedLen * 4; aoe = 5.0; break;
    case 10: primaryOut = 78 * pwr * tuneA; rateHz = 0.70 * tuneB; speedRange = 320 + ni.alignedLen * 15; aoe = 5.5 + Math.sqrt(vol); break;
    case 11: primaryOut = (70 * vol + 50) * ctx.imagMult * tuneA; rateHz = 4.0 * tuneB; speedRange = 42 + vol * 4; aoe = sw; break;
    case 12: primaryOut = (165 * vol + 130) * ctx.imagMult * tuneA; rateHz = 1.5 * tuneB; speedRange = 120; aoe = 2.2; break;
    case 13: primaryOut = (sw * sl * 62 + 95) * ctx.imagMult * tuneA; rateHz = 8.0 * tuneB; speedRange = 70; aoe = Math.max(sw, sl) * 0.5; break;
    case 14: primaryOut = (180 * vol + 140) * ctx.imagMult * tuneA; rateHz = 2.2 * tuneB; speedRange = 190; aoe = 1.4; break;
    case 15: primaryOut = (2 + Math.sqrt(vol)) * ctx.imagMult * tuneA; rateHz = 0.35 * tuneB; speedRange = 900 * ctx.imagMult; aoe = 12; break;
    case 16: primaryOut = (50 + sw * sh * 7) * ctx.imagMult * tuneA; rateHz = 1.2 * tuneB; speedRange = 55; aoe = 2; break;
    case 17: primaryOut = (145 * vol + 120) * ctx.imagMult * tuneA; rateHz = 3.0 * tuneB; speedRange = 35; aoe = 3.2; break;
    case 18: case 19:
      primaryOut = (36 + vol * 26) * ctx.imagMult * tuneA; rateHz = (2.4 + vol * 0.6) * tuneB;
      speedRange = dec.subClass === 18 ? 18 + Math.sqrt(vol) * 5 : 5 + Math.sqrt(vol) * 1.5; aoe = speedRange; break;
    case 20: case 21: primaryOut = (10 + vol * 8.5) * ctx.imagMult * tuneA; rateHz = 2.0 * tuneB; speedRange = 24; aoe = 4; break;
    case 23: primaryOut = 16 * pwr * tuneA; rateHz = 6.5 * tuneB; speedRange = 4.5 + sl; aoe = Math.max(1.2, sw * 0.8); break;
    case 24: primaryOut = 12 * pwr; rateHz = 1.5 * tuneB; speedRange = (70 + vol * 28) * ctx.imagMult * tuneA; aoe = speedRange; break;
  }
  out[0] = dec.role; out[1] = dec.reason; out[2] = dec.subClass; out[3] = pwr;
  out[4] = primaryOut; out[5] = rateHz; out[6] = speedRange; out[7] = aoe;
  out[8] = ni.alignedLen; out[9] = neighborMult; out[10] = ctx.imagMult; out[11] = chash;
  return 1;
}

// ============================================================================
// Public Engine API: `imagineBuild` & `imaginePartDetail`
// ============================================================================

function runRawImagine(parts, intent, worldCtx) {
  const n = Math.min(parts.length, IMAGINE_MAX_PARTS);
  const useWasm = wasmReady && typeof engine.eb_imagine_assembly === 'function';
  if (useWasm) {
    const pSlot = wasmBuf('imagine_parts', Int32Array, Math.max(64, n) * IMAGINE_PART_STRIDE);
    const rSlot = wasmBuf('imagine_roles', Int32Array, Math.max(64, n) * 2);
    const pwSlot = wasmBuf('imagine_powers', Float64Array, Math.max(64, n));
    const sSlot = wasmBuf('imagine_summary', Float64Array, 32);
    packPartsForImagine(parts, pSlot.view);
    const ok = engine.eb_imagine_assembly(
      pSlot.ptr, n * IMAGINE_PART_STRIDE, n, intent >>> 0, worldCtx >>> 0,
      rSlot.ptr, n * 2, pwSlot.ptr, n, sSlot.ptr, 32,
    );
    if (ok) {
      return {
        mode: 'blood-wasm',
        roles: wasmBuf('imagine_roles', Int32Array, Math.max(64, n) * 2).view,
        powers: wasmBuf('imagine_powers', Float64Array, Math.max(64, n)).view,
        summary: wasmBuf('imagine_summary', Float64Array, 32).view,
        n,
      };
    }
  }
  const packed = new Int32Array(n * IMAGINE_PART_STRIDE);
  packPartsForImagine(parts, packed);
  const roles = new Int32Array(n * 2);
  const powers = new Float64Array(n);
  const summary = new Float64Array(32);
  imagineAssemblyJS(packed, n, intent >>> 0, worldCtx >>> 0, roles, powers, summary);
  return { mode: 'js-fallback', roles, powers, summary, n };
}

/**
 * Evaluate the Child's Imagination & Multi-Scale Property Engine on `parts`.
 * Updates `p.fn`, `p.imagine`, and `p.power` on each part and returns a rich summary object.
 */
export function imagineBuild(parts, intent = 0, worldCtx = CTX_GROUND) {
  const emergent = analyzeEmergentVehicle(parts);
  if (!parts || !parts.length) {
    return {
      ok: false, mode: 'empty', creativeMode: !!(worldCtx & CTX_CREATIVE), intent, worldCtx, count: 0,
      scaleTier: 0, scale: SCALE_TIERS[0], archetypeId: 0, archetype: ARCHETYPES[0],
      imaginationMultiplier: 1.0, mass: 0, volume: 0, com: [0, 0, 0],
      thrust: 0, lift: 0, wingLift: 0, firepowerDps: 0, shieldCapacity: 0, shieldDomeRadius: 0,
      powerGridMw: 0, warpRating: 0, o2LifeSupport: 0, fuelCapacity: 0, drillPower: 0,
      sensorRange: 0, cargoCapacity: 0, crewHousing: 0, hangarSlots: 0, foundryRate: 0,
      mechanicalTorque: 0, structuralIntegrity: 0, armorRating: 0, overrideCount: 0,
      synergyScore: 0, span: [0, 0, 0], roleCounts: {}, emergent,
    };
  }

  const creative = !!(worldCtx & CTX_CREATIVE);
  const res = runRawImagine(parts, intent, worldCtx);

  // In Creative mode with any player overrides, also run a Survival pass so the UI can show
  // what the engine would have imagined automatically alongside the player's explicit override.
  let survRoles = null;
  if (creative && parts.some(p => typeof p.imagineRole === 'number' && p.imagineRole >= 0 && p.imagineRole <= 23)) {
    const surv = runRawImagine(parts, intent, worldCtx & ~CTX_CREATIVE);
    survRoles = new Int32Array(surv.roles.subarray(0, res.n * 2));
  }

  const s = res.summary;
  const scaleTier = Math.max(0, Math.min(5, Math.round(s[0])));
  const archetypeId = Math.max(0, Math.min(9, Math.round(s[28])));
  const imagMult = s[1];
  const roleCounts = {};

  for (let i = 0; i < res.n; i++) {
    const p = parts[i];
    const roleId = Math.max(0, Math.min(23, res.roles[i * 2] | 0));
    const packedReason = res.roles[i * 2 + 1] | 0;
    const reasonCode = packedReason & 255;
    const subClassId = Math.max(0, Math.min(31, (packedReason >> 8) & 255));
    const roleObj = ROLES[roleId] || ROLES[0];
    const subObj = SUBCLASSES[subClassId] || SUBCLASSES[0];
    const pwr = res.powers[i];

    const survRoleId = survRoles ? Math.max(0, Math.min(23, survRoles[i * 2] | 0)) : roleId;
    const survSubId = survRoles ? Math.max(0, Math.min(31, (survRoles[i * 2 + 1] >> 8) & 255)) : subClassId;

    // Keep p.fn compatible with rules.js FN table while exposing full 24-role metadata in p.imagine
    p.fn = FN[roleObj.key] ? roleObj.key : roleObj.compatFn;
    p.power = pwr;
    p.imagine = {
      roleId,
      key: roleObj.key,
      name: roleObj.name,
      short: roleObj.short,
      color: roleObj.color,
      icon: roleObj.icon,
      desc: roleObj.desc,
      reasonCode,
      reason: formatReason(reasonCode, roleId, imagMult),
      subClassId,
      subClass: subObj.name,
      subTag: subObj.tag,
      power: pwr,
      isOverridden: reasonCode === 0,
      survivalRoleId: survRoleId,
      survivalRole: (ROLES[survRoleId] || ROLES[0]).name,
      survivalSubClass: (SUBCLASSES[survSubId] || SUBCLASSES[0]).name,
    };
    roleCounts[roleObj.key] = (roleCounts[roleObj.key] || 0) + 1;
  }

  return {
    ok: true,
    mode: res.mode,
    creativeMode: creative,
    intent,
    worldCtx,
    count: res.n,
    scaleTier,
    scale: SCALE_TIERS[scaleTier],
    archetypeId,
    archetype: ARCHETYPES[archetypeId] || ARCHETYPES[0],
    imaginationMultiplier: imagMult,
    mass: s[2],
    volume: s[3],
    com: [s[4], s[5], s[6]],
    thrust: s[7],
    lift: s[8],
    wingLift: s[9],
    firepowerDps: s[10],
    shieldCapacity: s[11],
    shieldDomeRadius: s[12],
    powerGridMw: s[13],
    warpRating: s[14],
    o2LifeSupport: s[15],
    fuelCapacity: s[16],
    drillPower: s[17],
    sensorRange: s[18],
    cargoCapacity: s[19],
    crewHousing: s[20],
    hangarSlots: s[21],
    foundryRate: s[22],
    mechanicalTorque: s[23],
    structuralIntegrity: s[24],
    armorRating: s[25],
    overrideCount: Math.round(s[26]),
    synergyScore: s[27],
    span: [s[29], s[30], s[31]],
    roleCounts,
    emergent,
    rawSummary: new Float64Array(s.subarray(0, 32)),
  };
}

/**
 * Query continuous procedural stats (damage, rate, velocity/range, blast/dome radius,
 * aligned barrel length, neighbor synergy, micro boost, combo hash) for one brick `idx`.
 */
export function imaginePartDetail(parts, idx, intent = 0, worldCtx = CTX_GROUND) {
  if (!parts || idx < 0 || idx >= parts.length) return null;
  const n = Math.min(parts.length, IMAGINE_MAX_PARTS);
  let out = new Float64Array(12);
  let mode = 'js-fallback';
  if (wasmReady && typeof engine.eb_imagine_part_detail === 'function') {
    const pSlot = wasmBuf('imagine_parts', Int32Array, Math.max(64, n) * IMAGINE_PART_STRIDE);
    const dSlot = wasmBuf('imagine_detail', Float64Array, 12);
    packPartsForImagine(parts, pSlot.view);
    if (engine.eb_imagine_part_detail(pSlot.ptr, n * IMAGINE_PART_STRIDE, n, idx >>> 0, intent >>> 0, worldCtx >>> 0, dSlot.ptr, 12)) {
      out = new Float64Array(wasmBuf('imagine_detail', Float64Array, 12).view);
      mode = 'blood-wasm';
    }
  }
  if (mode !== 'blood-wasm') {
    const packed = new Int32Array(n * IMAGINE_PART_STRIDE);
    packPartsForImagine(parts, packed);
    imaginePartDetailJS(packed, n, idx, intent >>> 0, worldCtx >>> 0, out);
  }
  const roleId = Math.max(0, Math.min(23, Math.round(out[0])));
  const reasonCode = Math.max(0, Math.min(15, Math.round(out[1])));
  const subClassId = Math.max(0, Math.min(31, Math.round(out[2])));
  return {
    mode,
    roleId,
    role: ROLES[roleId],
    reasonCode,
    reason: formatReason(reasonCode, roleId, out[10]),
    subClassId,
    subClass: SUBCLASSES[subClassId],
    power: out[3],
    primaryOutput: out[4],
    rateHz: out[5],
    speedOrRange: out[6],
    aoeOrRadius: out[7],
    alignedClusterLen: out[8],
    neighborSynergyMult: out[9],
    microBoostMult: out[10],
    comboHash: (out[11] >>> 0).toString(16).padStart(6, '0').toUpperCase(),
  };
}

// ============================================================================
// Sleek Workbench UI: "Imagination & Scale" Panel
// ============================================================================

const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

function ensureStyles() {
  if (typeof document === 'undefined' || document.getElementById('eb-imagine-css')) return;
  const st = document.createElement('style');
  st.id = 'eb-imagine-css';
  st.textContent = `
.eb-im{display:flex;flex-direction:column;gap:8px;font:500 13px/1.3 Rubik,system-ui,sans-serif;color:var(--ink,#14242a)}
.eb-im-mode{display:grid;grid-template-columns:1fr 1fr;gap:4px;background:#e4dcc8;padding:3px;border-radius:9px}
.eb-im-mode button{min-height:34px;padding:6px 8px;font-size:12px;border-radius:7px;box-shadow:none;background:transparent;color:var(--ink,#14242a);font-weight:700}
.eb-im-mode button[aria-pressed=true]{background:var(--teal,#0f7f84);color:#fff;box-shadow:0 2px 6px #0b1a1f33}
.eb-im-mode button.cre[aria-pressed=true]{background:var(--hot,#ef5a2f);color:#fff}
.eb-im-hero{background:linear-gradient(135deg,#14242a,#1e3b46);color:#fff;border-radius:10px;padding:10px 11px;display:flex;flex-direction:column;gap:5px;box-shadow:inset 0 -3px 0 #081317}
.eb-im-hero-top{display:flex;align-items:center;justify-content:space-between;gap:6px}
.eb-im-tier{font:400 17px/1.1 "Lilita One",Rubik,sans-serif;color:#ffe08a}
.eb-im-pill{font-size:11px;font-weight:700;padding:2px 7px;border-radius:999px;background:#ffffff22;color:#fff;white-space:nowrap}
.eb-im-sub{font-size:12px;opacity:.92;display:flex;flex-wrap:wrap;gap:6px}
.eb-im-metrics{display:grid;grid-template-columns:repeat(2,1fr);gap:4px;margin-top:2px}
.eb-im-m{background:#ffffff14;border-radius:6px;padding:4px 6px;display:flex;justify-content:space-between;align-items:center;font-size:11px}
.eb-im-m b{font-size:12px;color:#ffe08a;font-variant-numeric:tabular-nums}
.eb-im-sec{font:700 11px/1.1 Rubik,sans-serif;text-transform:uppercase;letter-spacing:.05em;color:#51636a;margin:2px 0 0}
.eb-im-intents{display:grid;grid-template-columns:repeat(2,1fr);gap:4px}
.eb-im-intents button{min-height:32px;padding:5px 6px;font-size:12px;text-align:left;display:flex;align-items:center;gap:5px}
.eb-im-card{background:#fff;border-radius:9px;padding:8px 9px;border:1.5px solid var(--line,#cfc6b2);display:flex;flex-direction:column;gap:5px}
.eb-im-card-hdr{display:flex;align-items:center;justify-content:space-between;gap:6px}
.eb-im-role-tag{display:inline-flex;align-items:center;gap:4px;padding:2px 7px;border-radius:6px;color:#fff;font-weight:700;font-size:12px;text-shadow:0 1px 2px #0006}
.eb-im-subtag{font-size:11px;font-weight:700;padding:2px 6px;border-radius:5px;background:#14242a14;color:var(--ink,#14242a)}
.eb-im-reason{font-size:12px;color:#3d5057;margin:0}
.eb-im-telem{display:flex;flex-wrap:wrap;gap:5px;font-size:11px;color:#4a5d63}
.eb-im-telem span{background:#f4efe3;padding:2px 6px;border-radius:5px;font-variant-numeric:tabular-nums}
.eb-im-chips{display:flex;gap:4px;overflow-x:auto;padding-bottom:2px}
.eb-im-chips button{min-height:28px;padding:3px 7px;font-size:11px;flex:none;border-radius:6px;border-bottom:3px solid var(--rc,#9aa3a9)}
.eb-im-lock{background:#fff6dc;border:1px solid #e6c66a;border-radius:8px;padding:7px 8px;font-size:12px;color:#5c4507;display:flex;flex-direction:column;gap:5px}
.eb-im-lock button{min-height:30px;padding:5px 8px;font-size:12px;background:var(--hot,#ef5a2f);color:#fff}
.eb-im-roles{display:grid;grid-template-columns:repeat(3,1fr);gap:4px;max-height:210px;overflow-y:auto;padding:1px}
.eb-im-roles button{min-height:32px;padding:4px 5px;font-size:11px;display:flex;align-items:center;gap:4px;border-left:4px solid var(--rc,#9aa3a9);text-align:left}
.eb-im-roles button:disabled{opacity:.48;cursor:not-allowed;background:#eae4d6;box-shadow:none}
.eb-im-roles button.auto-btn{grid-column:1/-1;justify-content:center;border-left:0;background:#14242a;color:#fff;font-weight:700}
.eb-im-roles button.auto-btn:disabled{background:#7d8b90;color:#fff}
.eb-im-surv-hint{font-size:11px;color:#0f7f84;background:#0f7f8414;padding:3px 6px;border-radius:5px}
`;
  document.head.appendChild(st);
}

function getWorldCtxForBench(bench) {
  let ctx = bench.imagineWorldCtx ?? CTX_GROUND;
  if (bench.creativeMode) ctx |= CTX_CREATIVE;
  else ctx &= ~CTX_CREATIVE;
  return ctx >>> 0;
}

function buildHeadlineMetrics(sum) {
  const m = [];
  if (sum.scaleTier === 0) m.push(['Micro Boost', `${sum.imaginationMultiplier.toFixed(1)}×`]);
  if (sum.firepowerDps > 0) m.push(['Firepower', `${Math.round(sum.firepowerDps)} DPS`]);
  if (sum.warpRating > 0) m.push(['Warp Class', `${sum.warpRating.toFixed(1)}`]);
  if (sum.shieldDomeRadius > 0) m.push(['Shield Dome', `${Math.round(sum.shieldDomeRadius)}m`]);
  else if (sum.shieldCapacity > 0) m.push(['Shield', `${Math.round(sum.shieldCapacity)} HP`]);
  if (sum.crewHousing > 0 && sum.scaleTier >= 3) m.push(['Citizens/Crew', `${Math.round(sum.crewHousing)}`]);
  if (sum.hangarSlots > 0) m.push(['Launchpads', `${Math.round(sum.hangarSlots)}`]);
  if (sum.foundryRate > 0) m.push(['Foundry', `${sum.foundryRate.toFixed(1)}/s`]);
  if (sum.powerGridMw > 0) m.push(['Power Grid', `${Math.round(sum.powerGridMw)} MW`]);
  if (sum.mechanicalTorque > 0) m.push(['Torque', `${Math.round(sum.mechanicalTorque)} Nm`]);
  if (sum.thrust > 0 && m.length < 6) m.push(['Thrust', `${Math.round(sum.thrust)} N`]);
  if (sum.lift > 0 && m.length < 6) m.push(['Lift', `${Math.round(sum.lift)} N`]);
  if (sum.emergent) {
    const caps = [];
    if (sum.emergent.canRoll) caps.push('Rolls');
    if (sum.emergent.canSteer) caps.push('Steers');
    if (sum.emergent.canFly) caps.push('Flies');
    if (sum.emergent.canHover) caps.push('Hovers');
    if (sum.emergent.canFloat) caps.push('Floats');
    if (caps.length && m.length < 6) m.push(['Physics', caps.slice(0, 3).join(' · ')]);
  }
  if (m.length < 4) m.push(['Synergy', `${Math.round(sum.synergyScore)}/100`]);
  return m.slice(0, 6);
}

/**
 * Render the interactive "Imagination & Scale" panel into `container`, bound to `bench`.
 * Supports Survival Mode (context-only, overrides locked) and Creative Mode (24-power override deck).
 */
export function renderImaginationControls(container, bench) {
  if (!container || !bench) return null;
  ensureStyles();

  if (typeof bench.imagineIntent !== 'number') bench.imagineIntent = 0;
  if (typeof bench.creativeMode !== 'boolean') bench.creativeMode = false;

  const parts = bench.parts || [];
  const worldCtx = getWorldCtxForBench(bench);
  const summary = imagineBuild(parts, bench.imagineIntent, worldCtx);
  bench.imagination = summary;

  // Determine active inspected brick: hovered brick -> explicitly selected brick -> last placed brick
  let activeIdx = -1;
  if (bench.hover && parts.includes(bench.hover)) activeIdx = parts.indexOf(bench.hover);
  else if (typeof bench.imagineSelectedIdx === 'number' && bench.imagineSelectedIdx >= 0 && bench.imagineSelectedIdx < parts.length) {
    activeIdx = bench.imagineSelectedIdx;
  } else if (parts.length > 0) {
    activeIdx = parts.length - 1;
  }
  bench.imagineSelectedIdx = activeIdx;

  const activePart = activeIdx >= 0 ? parts[activeIdx] : null;
  const detail = activePart ? imaginePartDetail(parts, activeIdx, bench.imagineIntent, worldCtx) : null;
  const metrics = buildHeadlineMetrics(summary);
  const scaleBadge = summary.scaleTier === 0
    ? `${summary.imaginationMultiplier.toFixed(1)}× Micro Boost`
    : summary.warpRating > 0
      ? `Warp Class ${summary.warpRating.toFixed(1)}`
      : summary.shieldDomeRadius >= 15
        ? `${Math.round(summary.shieldDomeRadius)}m Dome`
        : summary.crewHousing >= 4
          ? `${Math.round(summary.crewHousing)} Citizens`
          : `Synergy ${Math.round(summary.synergyScore)}%`;

  const lockedTitle = "In Survival, Everbrick's engine reads your build's context — switch to Creative to override any brick!";

  const brickSectionHtml = activePart && activePart.imagine
    ? `
      <div class="eb-im-sec">Inspect Brick (${activeIdx + 1} of ${parts.length})</div>
      <div class="eb-im-chips">
        ${parts.slice(0, 24).map((p, idx) => {
          const im = p.imagine || ROLES[0];
          const label = PARTS[p.id]?.n || p.name || p.id || `Brick`;
          return `<button type="button" data-im-sel="${idx}" aria-pressed="${idx === activeIdx}" style="--rc:${im.color}">${im.icon || '🧱'} ${idx + 1}: ${esc(label)}</button>`;
        }).join('')}
      </div>
      <div class="eb-im-card">
        <div class="eb-im-card-hdr">
          <span class="eb-im-role-tag" style="background:${activePart.imagine.color}">${activePart.imagine.icon} ${esc(activePart.imagine.name)}</span>
          <span class="eb-im-subtag">${esc(activePart.imagine.subClass)}</span>
        </div>
        <p class="eb-im-reason">${esc(activePart.imagine.reason)}</p>
        ${bench.creativeMode && activePart.imagine.isOverridden ? `
          <div class="eb-im-surv-hint">🧭 Survival auto-guess: <b>${esc(activePart.imagine.survivalRole)}</b> (${esc(activePart.imagine.survivalSubClass)})</div>
        ` : ''}
        ${detail ? `
          <div class="eb-im-telem">
            <span>⚡ Power ${detail.power.toFixed(1)}</span>
            <span>🎯 Out ${detail.primaryOutput.toFixed(0)}</span>
            <span>⏱ ${detail.rateHz.toFixed(1)}/s</span>
            <span>📏 Range ${detail.speedOrRange.toFixed(0)}</span>
            <span>💫 AoE ${detail.aoeOrRadius.toFixed(1)}</span>
            <span>#${detail.comboHash}</span>
          </div>
        ` : ''}
      </div>
      ${!bench.creativeMode ? `
        <div class="eb-im-lock" title="${esc(lockedTitle)}">
          <span>🔒 <b>Survival Mode:</b> Everbrick's engine reads your build's context automatically.</span>
          <button type="button" data-im-mode="creative">Switch to Creative to Assign Any Power</button>
        </div>
      ` : ''}
      <div class="eb-im-sec">${bench.creativeMode ? 'Assign Any of 24 Powers (Creative)' : '24 Brick Powers (Locked in Survival)'}</div>
      <div class="eb-im-roles">
        <button type="button" class="auto-btn" data-im-role="-1" ${!bench.creativeMode ? `disabled title="${esc(lockedTitle)}"` : ''} aria-pressed="${!(typeof activePart.imagineRole === 'number' && activePart.imagineRole >= 0)}">
          ✨ Auto-Imagine From Context
        </button>
        ${ROLES.map(r => {
          const isSet = bench.creativeMode && activePart.imagineRole === r.id;
          return `<button type="button" data-im-role="${r.id}" style="--rc:${r.color}" aria-pressed="${isSet}" ${!bench.creativeMode ? `disabled title="${esc(lockedTitle)}"` : `title="${esc(r.name + ': ' + r.desc)}"`}><span>${r.icon}</span><span>${esc(r.short)}</span></button>`;
        }).join('')}
      </div>
    `
    : `<div class="eb-im-card"><p class="eb-im-reason">Place bricks on the plate to awaken the Imagination Engine — even a single glowing stud can become a Micro-Blaster!</p></div>`;

  container.innerHTML = `
    <div class="eb-im">
      <div class="eb-im-mode" role="group" aria-label="Game mode">
        <button type="button" data-im-mode="survival" aria-pressed="${!bench.creativeMode}" title="Engine decides every brick's power procedurally from context">🧭 Survival</button>
        <button type="button" class="cre" data-im-mode="creative" aria-pressed="${bench.creativeMode}" title="Assign any of 24 powers directly to any brick">🎨 Creative</button>
      </div>
      <div class="eb-im-hero">
        <div class="eb-im-hero-top">
          <span class="eb-im-tier">${summary.scale.badge} ${esc(summary.scale.short)}</span>
          <span class="eb-im-pill">${esc(scaleBadge)}</span>
        </div>
        <div class="eb-im-sub">
          <span>${esc(summary.archetype)}</span>
          <span>·</span>
          <span>${summary.count} bricks</span>
          <span>·</span>
          <span>${summary.mode === 'blood-wasm' ? 'Native WASM' : 'Compat'}</span>
        </div>
        <div class="eb-im-metrics">
          ${metrics.map(([k, v]) => `<div class="eb-im-m"><span>${esc(k)}</span><b>${esc(v)}</b></div>`).join('')}
        </div>
      </div>
      <div class="eb-im-sec">Build Intent</div>
      <div class="eb-im-intents">
        ${INTENTS.map(it => `<button type="button" data-im-intent="${it.id}" aria-pressed="${bench.imagineIntent === it.id}" title="${esc(it.desc)}"><span>${it.icon}</span><span>${esc(it.short)}</span></button>`).join('')}
      </div>
      ${brickSectionHtml}
    </div>
  `;

  if (!container._ebImagineBound) {
    container._ebImagineBound = true;
    container.addEventListener('click', ev => {
      const btn = ev.target.closest('button');
      if (!btn || btn.disabled) return;
      const b = container._ebImagineBench;
      if (!b) return;
      let changed = false;

      if (btn.dataset.imMode) {
        b.creativeMode = btn.dataset.imMode === 'creative';
        changed = true;
      } else if (btn.dataset.imIntent !== undefined) {
        b.imagineIntent = Number(btn.dataset.imIntent) | 0;
        changed = true;
      } else if (btn.dataset.imSel !== undefined) {
        b.imagineSelectedIdx = Number(btn.dataset.imSel) | 0;
        renderImaginationControls(container, b);
        return;
      } else if (btn.dataset.imRole !== undefined && b.creativeMode) {
        const idx = b.imagineSelectedIdx;
        if (b.parts && idx >= 0 && idx < b.parts.length) {
          const r = Number(btn.dataset.imRole) | 0;
          if (r < 0) delete b.parts[idx].imagineRole;
          else b.parts[idx].imagineRole = r;
          changed = true;
        }
      }

      if (changed) {
        imagineBuild(b.parts || [], b.imagineIntent || 0, getWorldCtxForBench(b));
        if (typeof b.refresh === 'function') b.refresh();
        else if (typeof b.panel === 'function') b.panel();
        renderImaginationControls(container, b);
      }
    });
  }
  container._ebImagineBench = bench;
  return summary;
}
