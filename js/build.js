import { libraryPanel, designs, standard } from './designs.js';
import { catalogPanel } from './catalog_db.js';
import { openSetsPanel, parseLDrawModel } from './opensets.js';
import { buildHullDebugOverlay, getPartHull, getPartPorts } from './sdf_mesh.js';
import { imagineBuild, renderImaginationControls, CTX_GROUND, CTX_CREATIVE } from './imagination.js';
import * as FlightPhysics from './flight_physics.js';
const { computeAllPartCapabilities } = FlightPhysics;
import {
  MATERIALS,
  MATERIAL_MAP,
  VEHICLE_MODE_META,
  analyzeStructuralStress,
  resolveRigVehicleMode,
} from './rig.js';
// The Pro Workbench. Snap parts together with multi-axis symmetry, 16 real materials,
// 2,869 open-source LEGO sets, 25,235 catalog bricks, ZERO height limit, and live Blood physics telemetry.
import * as THREE from 'three';
import { H, PL, clamp } from './util.js';
import { PARTS, COLORS, FQ, dims, volume, centre, buildGeometry, makeStudGeo } from './parts.js';
import { FN, judge, guess, bounds, stats, overlap, connected, because, model, topRules } from './rules.js';
import { KITS, makeKit } from './kits.js';
import { partMat, ghostMat } from './render.js';
import { rayBox, slim } from './game.js';
import { play, fitBrick } from './audio.js';

const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const WAY = ['forward', 'left', 'back', 'right', 'up', 'down'];
const hex = c => '#' + c.toString(16).padStart(6, '0');

const MAX_UNDO = 100;
const MIRROR_MODES = ['off', 'x', 'z', 'xz'];
const MIRROR_LABELS = { off: 'Mirror: Off', x: 'Mirror: X', z: 'Mirror: Z', xz: 'Mirror: XZ' };
const SNAP_MODES = ['stud', 'snot', 'technic'];
const SNAP_LABELS = { stud: 'Snap: Stud', snot: 'Snap: SNOT', technic: 'Snap: Technic' };

function slimPart(p) {
  const o = slim(p);
  if (p.mat && p.mat !== 'abs') o.mat = p.mat;
  return o;
}

function mirrorPartX(p, e) {
  return {
    ...p,
    s: [...p.s],
    x: -p.x - e[0],
    f: p.f === 1 ? 3 : p.f === 3 ? 1 : p.f,
    flip: p.id === 'wing' ? 1 - (p.flip ? 1 : 0) : (p.flip ? 1 : 0),
  };
}

function mirrorPartZ(p, e) {
  return {
    ...p,
    s: [...p.s],
    z: -p.z - e[2],
    f: p.f === 0 ? 2 : p.f === 2 ? 0 : p.f,
    flip: p.flip ? 1 : 0,
  };
}

function formatStress(pa) {
  if (pa >= 1e9) return `${(pa / 1e9).toFixed(2)} GPa`;
  if (pa >= 1e6) return `${(pa / 1e6).toFixed(2)} MPa`;
  if (pa >= 1e3) return `${(pa / 1e3).toFixed(1)} kPa`;
  return `${Math.round(pa)} Pa`;
}

// ============================================================================
// Real-Life LEGO Physical Connection Coach
// Evaluates true stud-to-anti-stud clutch, smooth-tile slip, running-bond overlap
// (no fake side-glue!), door frames (60596), wheel axle hubs (4488/32062),
// cantilever wing braces (3020/2780), and material crush limits!
// ============================================================================
function hasStudTop(p) {
  // Only smooth studless tiles and rubber wheel treads lack top studs!
  // Slopes (stepped tops), canopies (frame rim), wings, cones, lamps, rotors & dishes have studs/sockets.
  return p.id !== 'tile' && p.id !== 'wheel';
}

function xzOverlapArea(a, da, b, db) {
  const ox = Math.min(a.x + da[0], b.x + db[0]) - Math.max(a.x, b.x);
  const oz = Math.min(a.z + da[2], b.z + db[2]) - Math.max(a.z, b.z);
  return (ox > 0 && oz > 0) ? ox * oz : 0;
}

const HORIZ_BOND_PARTS = new Set([
  'axle', 'gear', 'wheel', 'rod', 'wing', 'nozzle', 'tube', 'frame', 'dish',
  'slope', 'glass', 'cone', 'lamp', 'rotor', 'sail', 'orb', 'seat', 'tank', 'plate',
  'steer', 'prop', 'engine', 'hull',
]);

// ============================================================================
// 1-Click Emergent Mechanical Starter Kits (100% Real Stud/Axle Connected!)
// ============================================================================
export const EMERGENT_STARTER_KITS = {
  soapbox: {
    name: 'Soapbox Hill-Roller',
    icon: '🛞',
    tag: 'Wheels + Seat + 3829 Steering Wheel · ZERO engine — rolls downhill!',
    kind: 'land',
    parts: [
      { id: 'plate', x: -2, y: 2, z: -4, s: [4, 1, 8], c: 0, f: 0 },
      { id: 'slope', x: -1, y: 3, z: 2,  s: [2, 3, 2], c: 2, f: 0 },
      { id: 'steer', dat: '3829c01', x: -1, y: 3, z: 0, s: [2, 3, 2], c: 11, f: 0 },
      { id: 'seat',  dat: '4079',    x: -1, y: 3, z: -2, s: [2, 4, 2], c: 10, f: 0 },
      { id: 'brick', x: -2, y: 3, z: -4, s: [4, 3, 2], c: 0, f: 0 },
      { id: 'axle',  x: -2, y: 0, z: 2,  s: [1, 2, 4], c: 10, f: 1 },
      { id: 'axle',  x: -2, y: 0, z: -3, s: [1, 2, 4], c: 10, f: 1 },
      { id: 'wheel', x: -3, y: 0, z: 1,  s: [1, 5, 2], c: 9, f: 0 },
      { id: 'wheel', x:  2, y: 0, z: 1,  s: [1, 5, 2], c: 9, f: 0 },
      { id: 'wheel', x: -3, y: 0, z: -4, s: [1, 5, 2], c: 9, f: 0 },
      { id: 'wheel', x:  2, y: 0, z: -4, s: [1, 5, 2], c: 9, f: 0 },
    ],
  },
  biplane: {
    name: 'Twin-Prop Biplane',
    icon: '✈️',
    tag: 'Twin 3480 Propellers + Symmetric Biplane Wings + V-Engine + 3829 Steer',
    kind: 'air',
    parts: [
      { id: 'plate',  x: -1, y: 5, z: -5, s: [2, 1, 10], c: 0, f: 0 },
      { id: 'engine', x: -1, y: 6, z: 2,  s: [2, 3, 2],  c: 10, f: 0 },
      { id: 'steer',  dat: '3829c01', x: -1, y: 6, z: 0, s: [2, 3, 2], c: 11, f: 0 },
      { id: 'seat',   dat: '4079',    x: -1, y: 6, z: -2, s: [2, 4, 2], c: 12, f: 0 },
      { id: 'brick',  x: -1, y: 6, z: -5, s: [2, 3, 3],  c: 0, f: 0 },
      { id: 'slope',  x: -1, y: 9, z: -5, s: [2, 3, 2],  c: 2, f: 2 },
      { id: 'wing',   x: -7, y: 5, z: 0,  s: [6, 1, 4],  c: 2, f: 0, flip: 1 },
      { id: 'wing',   x:  1, y: 5, z: 0,  s: [6, 1, 4],  c: 2, f: 0, flip: 0 },
      { id: 'plate',  x: -4, y: 4, z: 3,  s: [4, 1, 1],  c: 9, f: 0 },
      { id: 'plate',  x:  0, y: 4, z: 3,  s: [4, 1, 1],  c: 9, f: 0 },
      { id: 'plate',  x: -1, y: 4, z: 1,  s: [2, 1, 2],  c: 9, f: 0 },
      { id: 'brick',  x: -4, y: 6, z: 1,  s: [1, 6, 2],  c: 12, f: 0 },
      { id: 'brick',  x:  3, y: 6, z: 1,  s: [1, 6, 2],  c: 12, f: 0 },
      { id: 'plate',  x: -4, y: 12, z: 0, s: [4, 1, 4],  c: 0, f: 0 },
      { id: 'plate',  x:  0, y: 12, z: 0, s: [4, 1, 4],  c: 0, f: 0 },
      { id: 'wing',   x: -8, y: 12, z: 0, s: [4, 1, 3],  c: 2, f: 0, flip: 1 },
      { id: 'wing',   x:  4, y: 12, z: 0, s: [4, 1, 3],  c: 2, f: 0, flip: 0 },
      { id: 'prop',   dat: '3480', x: -4, y: 4, z: 4, s: [3, 8, 1], c: 11, f: 0 },
      { id: 'prop',   dat: '3480', x:  1, y: 4, z: 4, s: [3, 8, 1], c: 11, f: 0 },
      { id: 'axle',   x: -1, y: 2, z: 2,  s: [1, 2, 2],  c: 10, f: 1 },
      { id: 'wheel',  x: -2, y: 0, z: 1,  s: [1, 5, 2],  c: 9, f: 0 },
      { id: 'wheel',  x:  1, y: 0, z: 1,  s: [1, 5, 2],  c: 9, f: 0 },
    ],
  },
  monster6x6: {
    name: '6x6 Monster Truck',
    icon: '🛻',
    tag: '6 Giant Tires + Dual V-Engines + 3829 Steer + Roll-Cage',
    kind: 'land',
    parts: [
      { id: 'axle',   x: -3, y: 4, z: 5,  s: [1, 2, 6],  c: 10, f: 1 },
      { id: 'axle',   x: -3, y: 4, z: -1, s: [1, 2, 6],  c: 10, f: 1 },
      { id: 'axle',   x: -3, y: 4, z: -7, s: [1, 2, 6],  c: 10, f: 1 },
      { id: 'wheel',  x: -5, y: 0, z: 4,  s: [2, 10, 4], c: 11, f: 0 },
      { id: 'wheel',  x:  3, y: 0, z: 4,  s: [2, 10, 4], c: 11, f: 0 },
      { id: 'wheel',  x: -5, y: 0, z: -2, s: [2, 10, 4], c: 11, f: 0 },
      { id: 'wheel',  x:  3, y: 0, z: -2, s: [2, 10, 4], c: 11, f: 0 },
      { id: 'wheel',  x: -5, y: 0, z: -8, s: [2, 10, 4], c: 11, f: 0 },
      { id: 'wheel',  x:  3, y: 0, z: -8, s: [2, 10, 4], c: 11, f: 0 },
      { id: 'plate',  x: -3, y: 6, z: -8, s: [6, 1, 6],  c: 10, f: 0 },
      { id: 'plate',  x: -3, y: 6, z: -2, s: [6, 1, 10], c: 10, f: 0 },
      { id: 'engine', x: -2, y: 7, z: 4,  s: [2, 3, 3],  c: 0,  f: 0 },
      { id: 'engine', x:  0, y: 7, z: 4,  s: [2, 3, 3],  c: 0,  f: 0 },
      { id: 'grille', x: -2, y: 7, z: 7,  s: [2, 3, 1],  c: 9,  f: 0 },
      { id: 'grille', x:  0, y: 7, z: 7,  s: [2, 3, 1],  c: 9,  f: 0 },
      { id: 'steer',  dat: '3829c01', x: -1, y: 7, z: 1, s: [2, 3, 2], c: 11, f: 0 },
      { id: 'seat',   dat: '4079',    x: -1, y: 7, z: -1, s: [2, 4, 2], c: 11, f: 0 },
      { id: 'brick',  x: -3, y: 7, z: -8, s: [2, 3, 6],  c: 3,  f: 0 },
      { id: 'brick',  x:  1, y: 7, z: -8, s: [2, 3, 6],  c: 3,  f: 0 },
      { id: 'frame',  x: -2, y: 7, z: -2, s: [4, 9, 1],  c: 2,  f: 0 },
      { id: 'lamp',   x: -2, y: 16, z: -2, s: [1, 1, 1], c: 17, f: 0 },
      { id: 'lamp',   x:  1, y: 16, z: -2, s: [1, 1, 1], c: 17, f: 0 },
    ],
  },
};

// ============================================================================
// Live Emergent Physics X-Ray Analyzer (Integrates cleanly with flight_physics.js)
// ============================================================================
export function analyzeBenchEmergentPhysics(parts, statsObj = null, imagination = null) {
  const list = Array.isArray(parts) ? parts : [];
  const ext = typeof FlightPhysics.analyzeEmergentVehicle === 'function'
    ? (() => { try { return FlightPhysics.analyzeEmergentVehicle(list, statsObj, imagination); } catch { return null; } })()
    : null;

  if (!list.length) {
    return {
      wheels: 0, steering: 0, seats: 0, engines: 0, props: 0, nozzles: 0, rotors: 0,
      hulls: 0, sails: 0, wingArea: 0, leftWingArea: 0, rightWingArea: 0, wingAsymmetric: false,
      poweredThrust: 0, vacuumThrust: 0, buoyancyPct: 0, liftWeightRatio: 0,
      hints: ['Add a Seat (4079), Wheels, or Wings to start an emergent build.'],
      external: ext,
    };
  }

  const bb = bounds(list);
  const cx = (bb[0] + bb[1]) * 0.5;
  let wheels = 0, steering = 0, seats = 0, engines = 0, props = 0, nozzles = 0, rotors = 0;
  let hulls = 0, sails = 0, wingArea = 0, leftWingArea = 0, rightWingArea = 0;
  let poweredThrust = 0, vacuumThrust = 0, buoyantVol = 0, totalMass = 0;

  for (const p of list) {
    const d = dims(p), v = volume(p), c = centre(p);
    const den = PARTS[p.id]?.den ?? 0.5;
    totalMass += Math.max(0.15, v * den);
    const isWheel = p.id === 'wheel' || p.fn === 'wheel' || p.cat?.kind === 25;
    const isSteer = p.id === 'steer' || p.dat === '3829c01' || p.dat === '3829';
    const isSeat = p.id === 'seat' || p.fn === 'seat' || p.dat === '4079';
    const isProp = p.id === 'prop' || p.dat === '3480';
    const isNozzle = p.id === 'nozzle';
    const isEngine = p.id === 'engine' || isProp || isNozzle || p.fn === 'engine';
    const isRotor = p.id === 'rotor' || p.fn === 'hover';
    const isWing = p.id === 'wing' || p.fn === 'wing';
    const isSail = p.id === 'sail' || p.fn === 'sail';
    const isHull = p.id === 'hull';

    if (isWheel) wheels++;
    if (isSteer) steering++;
    if (isSeat) seats++;
    if (isProp) { props++; poweredThrust += Math.max(220, p.s[0] * p.s[1] * 18); }
    if (isNozzle) { nozzles++; const f = 330 * v + 180; poweredThrust += f; vacuumThrust += f; }
    if (p.id === 'engine') { poweredThrust += 280 * v + 180; }
    else if (p.fn === 'engine' && !isProp && !isNozzle) { poweredThrust += 300 * v + 140; }
    if (isEngine) engines++;
    if (isRotor) rotors++;
    if (isSail) sails++;
    if (isHull) { hulls++; buoyantVol += v * 3.6; }
    else { buoyantVol += v * (p.id === 'tank' ? 1.8 : 0.75); }
    if (isWing) {
      const area = d[0] * d[2];
      wingArea += area;
      if (c[0] < cx - 0.35) leftWingArea += area;
      else if (c[0] > cx + 0.35) rightWingArea += area;
      else { leftWingArea += area * 0.5; rightWingArea += area * 0.5; }
    }
  }

  const maxSideWing = Math.max(leftWingArea, rightWingArea);
  const wingAsymmetric = wingArea >= 4 && maxSideWing > 0 && (Math.abs(leftWingArea - rightWingArea) / maxSideWing) > 0.25;
  const mass = Math.max(1, statsObj?.mass || totalMass);
  const weight = mass * 24;
  const buoyancyPct = Math.round(Math.min(280, (buoyantVol * 16 / Math.max(1, weight)) * 100));
  const liftWeightRatio = +(Math.max(statsObj?.liftR || 0, statsObj?.wingR || 0, (wingArea * 55 + rotors * 900) / Math.max(1, weight))).toFixed(2);

  // Merge sibling analyzeEmergentVehicle fields if present
  if (ext && typeof ext === 'object') {
    if (typeof ext.wheelCount === 'number') wheels = Math.max(wheels, ext.wheelCount);
    if (typeof ext.steeringCount === 'number') steering = Math.max(steering, ext.steeringCount);
    if (typeof ext.seatCount === 'number') seats = Math.max(seats, ext.seatCount);
    if (typeof ext.vacuumThrust === 'number') vacuumThrust = Math.max(vacuumThrust, ext.vacuumThrust);
  }

  const hints = [];
  if (wheels >= 2 && engines === 0 && wingArea === 0 && rotors === 0) {
    hints.push('Rolls freely — add an Engine for powered drive');
  }
  if ((wheels >= 2 || engines > 0 || hulls > 0) && steering === 0 && rotors === 0) {
    hints.push('Add a Steering Wheel (3829) to steer!');
  }
  if (wingAsymmetric) {
    hints.push('Wings asymmetric — will roll in flight!');
  }
  if (wingArea > 0 && engines === 0 && rotors === 0) {
    hints.push('Glider only — add a Propeller (3480) or Jet Nozzle for powered flight');
  }
  if (seats === 0 && (wheels > 0 || wingArea > 0 || rotors > 0 || hulls > 0 || engines > 0)) {
    hints.push('Add a Driver Seat (4079) to drive or fly!');
  }
  if (hulls > 0 && sails === 0 && engines === 0) {
    hints.push('Floats buoyantly — add a Sail or Propeller to move on water');
  }
  if ((props > 0 || sails > 0) && vacuumThrust === 0 && wingArea > 0) {
    hints.push('Atmospheric propulsion only — add Jet Nozzles for Vacuum Space Thrust');
  }
  if (Array.isArray(ext?.hints)) {
    for (const h of ext.hints) if (h && !hints.includes(h)) hints.push(h);
  }
  if (!hints.length) {
    hints.push('All mechanical systems balanced — ready to launch!');
  }

  return {
    wheels, steering, seats, engines, props, nozzles, rotors,
    hulls, sails, wingArea: Math.round(wingArea), leftWingArea: Math.round(leftWingArea),
    rightWingArea: Math.round(rightWingArea), wingAsymmetric,
    poweredThrust: Math.round(poweredThrust), vacuumThrust: Math.round(vacuumThrust),
    buoyancyPct, liftWeightRatio,
    hints: hints.slice(0, 4),
    external: ext,
  };
}

function isRealPhysicalBond(a, da, b, db) {
  const xz = xzOverlapArea(a, da, b, db);
  // 1. Vertical stud-to-anti-stud interlock (bottom brick MUST have studs, not a smooth tile!)
  if (xz > 0) {
    if (a.y + da[1] === b.y && hasStudTop(a)) return true;
    if (b.y + db[1] === a.y && hasStudTop(b)) return true;
  }
  // 2. Technic pin/axle/SNOT/aerodynamic/cockpit/fuselage horizontal mechanical coupling
  // Plain vertical brick-to-brick side contact STILL fails (no fake side-glue!)
  const mech = p => HORIZ_BOND_PARTS.has(p.id) || (p.f | 0) >= 4 || (p.cat && p.cat.kind >= 13);
  if (mech(a) || mech(b)) {
    const ox = Math.min(a.x + da[0], b.x + db[0]) - Math.max(a.x, b.x);
    const oy = Math.min(a.y + da[1], b.y + db[1]) - Math.max(a.y, b.y);
    const oz = Math.min(a.z + da[2], b.z + db[2]) - Math.max(a.z, b.z);
    if (ox >= 0 && oy >= 0 && oz >= 0 && (ox > 0) + (oy > 0) + (oz > 0) >= 2) return true;
  }
  return false;
}

export function evaluateRealLifeConnections(parts, structural = null, opts = {}) {
  const list = Array.isArray(parts) ? parts : [];
  if (!list.length) return { ok: true, issues: [], totalIssues: 0, looseIndices: [] };
  const isOpenSet = !!opts?.isOpenSet;
  const D = list.map(dims);
  const issues = [];
  const looseSet = new Set();

  // Official LDraw OMR / Rebrickable open-source sets are pre-validated real LEGO builds — never auto-shatter!
  if (!isOpenSet) {
    // Build real physical stud/pin graph (NO smooth-tile clutch, NO fake side-glue!)
    const coreIdx = Math.max(0, list.findIndex(p => p.id === 'seat' || p.id === 'plate'));
    const adj = Array.from({ length: list.length }, () => []);
    for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length; j++) {
        if (isRealPhysicalBond(list[i], D[i], list[j], D[j])) {
          adj[i].push(j);
          adj[j].push(i);
        }
      }
    }
    const bonded = new Set([coreIdx]);
    const q = [coreIdx];
    while (q.length) {
      const u = q.pop();
      for (const v of adj[u]) if (!bonded.has(v)) { bonded.add(v); q.push(v); }
    }

    for (let i = 0; i < list.length; i++) {
      const p = list[i], d = D[i];
      if (!bonded.has(i)) {
        looseSet.add(i);
        const onSmoothTile = list.find((other, j) => j !== i && other.id === 'tile' && other.y + D[j][1] === p.y && xzOverlapArea(p, d, other, D[j]) > 0);
        if (onSmoothTile) {
          issues.push({
            idx: i,
            kind: 'smooth_tile',
            title: 'Sitting on Smooth Tile (No Studs!)',
            msg: `${PARTS[p.id]?.n || p.id} cannot grip a smooth Tile — swap Tile for studded Plate 3020.`,
            partCode: '3020',
            fixLabel: 'Add 3020 Studded Plate',
            fixTargetIdx: list.indexOf(onSmoothTile),
          });
        } else {
          issues.push({
            idx: i,
            kind: 'side_glue',
            title: 'No Fake Side-Glue!',
            msg: `${PARTS[p.id]?.n || p.id} only touches a smooth side wall — bridge with Plate 3020 or Pin 2780!`,
            partCode: '3020',
            fixLabel: 'Add 3020 Bridge Plate',
          });
        }
        continue;
      }

      // Specific Real-Life LEGO Mechanical Connector Checks
      if (p.id === 'wheel') {
        const hasHub = list.some((o, j) => j !== i && (o.id === 'axle' || o.id === 'plate' || o.id === 'brick') && Math.abs(o.y - (p.y + Math.floor(d[1] * 0.4))) <= 4 && Math.abs((o.x + D[j][0] / 2) - (p.x + d[0] / 2)) <= (d[0] + D[j][0]) * 0.7);
        if (!hasHub) {
          issues.push({
            idx: i,
            kind: 'wheel_hub',
            title: 'Wheel Needs Axle Hub',
            msg: 'Wheel needs 4488 Bearing Plate / 32062 Cross Axle Hub to spin & hold load.',
            partCode: '32062',
            fixLabel: 'Add 32062 Axle Hub',
          });
        }
      }
      if (p.id === 'frame') {
        const hasBase = list.some((o, j) => j !== i && o.y + D[j][1] === p.y && xzOverlapArea(p, d, o, D[j]) >= 2);
        if (!hasBase && p.y > 0) {
          issues.push({
            idx: i,
            kind: 'door_frame',
            title: 'Door Needs 60596 Frame Support',
            msg: 'Door/window frame needs 60596 Frame base + 3020 header tie plate to stay locked.',
            partCode: '60596',
            fixLabel: 'Add 60596 Support Base',
          });
        }
      }
      if (p.id === 'wing' && p.s[0] >= 6) {
        let supportStuds = 0;
        for (let j = 0; j < list.length; j++) {
          if (j === i) continue;
          if (list[j].y + D[j][1] === p.y || p.y + d[1] === list[j].y) {
            supportStuds += xzOverlapArea(p, d, list[j], D[j]);
          }
        }
        if (supportStuds < 2) {
          issues.push({
            idx: i,
            kind: 'wing_brace',
            title: 'Heavy Wing Cantilever',
            msg: 'Long wing needs a 3020 Support Plate / 2780 Technic Pin brace underneath.',
            partCode: '3020',
            fixLabel: 'Add 3020 Wing Brace',
          });
        }
      }
    }
  }

  if (structural && structural.status === 'crush') {
    issues.unshift({
      idx: structural.weakestIdx,
      kind: 'crush',
      title: `${structural.weakestMat.name} Crush Failure (${Math.round(structural.crushPct)}%)`,
      msg: `Bottom ${structural.crushedCount} brick(s) exceed real compressive yield — will burst in physics!`,
      partCode: '3001 ABS',
      fixLabel: 'Upgrade to LEGO ABS',
    });
  }

  return { ok: issues.length === 0, issues: issues.slice(0, 4), totalIssues: issues.length, looseIndices: [...looseSet] };
}

export class Bench {
  constructor(g) {
    this.g = g;
    this.parts = [];
    this.undo = [];
    this.redo = [];
    this.id = 'plate';
    this.size = 2;
    this.f = 0;
    this.c = 0;
    this.mirrorMode = 'x'; // 'off' | 'x' | 'z' | 'xz'
    this.snapMode = 'stud'; // 'stud' | 'snot' | 'technic'
    this.materialId = 'abs';
    this.isOpenSet = false;
    this.xray = false;
    this.showHulls = false;
    this.imagineIntent = 0;
    this.creativeMode = !!g.creative;
    this.catalogSpec = null;
    this.tab = 'parts';
    this.yaw = 2.5;
    this.pit = .5;
    this.dist = 24;
    this.panY = 0;
    this._buildExtent = 14;
    this.name = 'My first machine';

    this.root = new THREE.Group();
    this.mesh = new THREE.Mesh(new THREE.BufferGeometry(), partMat);
    this.mesh.castShadow = this.mesh.receiveShadow = true;

    // Up to 4 simultaneous live ghost previews (Primary + Mirror X + Mirror Z + Mirror XZ)
    this.gh = new THREE.Mesh(new THREE.BufferGeometry(), ghostMat);
    this.gh2 = new THREE.Mesh(new THREE.BufferGeometry(), ghostMat);
    this.gh3 = new THREE.Mesh(new THREE.BufferGeometry(), ghostMat);
    this.gh4 = new THREE.Mesh(new THREE.BufferGeometry(), ghostMat);
    this.ghMeshes = [this.gh, this.gh2, this.gh3, this.gh4];
    for (const m of this.ghMeshes) m.visible = false;

    this.hullGroup = new THREE.Group();
    this.hullGroup.visible = false;

    // 3D Live Center-of-Mass (COM) Marker inside the Workbench viewport
    this.comMarker = new THREE.Group();
    const comSphere = new THREE.Mesh(
      new THREE.SphereGeometry(0.42, 14, 10),
      new THREE.MeshBasicMaterial({ color: 0xffc83d, transparent: true, opacity: 0.92, depthTest: false })
    );
    const comRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.75, 0.06, 8, 24),
      new THREE.MeshBasicMaterial({ color: 0x5fe9ff, transparent: true, opacity: 0.85, depthTest: false })
    );
    comRing.rotation.x = Math.PI / 2;
    this.comMarker.add(comSphere, comRing);
    this.comMarker.renderOrder = 20;
    this.comMarker.visible = false;

    this.root.add(this.mesh, ...this.ghMeshes, this.hullGroup, this.comMarker);

    const pl = new THREE.Mesh(
      new THREE.BoxGeometry(28, .5, 28),
      new THREE.MeshPhysicalMaterial({ color: 0x1e434d, roughness: .24, clearcoat: .78, clearcoatRoughness: .14 })
    );
    pl.position.y = -.25;
    pl.receiveShadow = true;
    const st = new THREE.InstancedMesh(
      makeStudGeo(12),
      new THREE.MeshPhysicalMaterial({ color: 0x265460, roughness: .20, clearcoat: .86, clearcoatRoughness: .12 }),
      784
    );
    const M = new THREE.Matrix4();
    for (let i = 0; i < 784; i++) st.setMatrixAt(i, M.makeTranslation(i % 28 - 13.5, 0, (i / 28 | 0) - 13.5));
    st.receiveShadow = true;
    const ar = new THREE.Mesh(
      new THREE.ConeGeometry(1, 2.2, 3).rotateX(Math.PI / 2).scale(1, .1, 1),
      new THREE.MeshBasicMaterial({ color: 0xffc83d })
    );
    ar.position.set(0, .12, 12.4);
    this.pad = new THREE.Group();
    this.pad.add(pl, st, ar);
    this.root.add(this.pad);
    this.root.visible = false;
    g.view.scene.add(this.root);

    this.mx = innerWidth / 2;
    this.my = innerHeight / 2;
    this.ghosts = [];
    this.bind();
  }

  // Backward-compatible mirror boolean getter/setter
  get mirror() { return this.mirrorMode !== 'off'; }
  set mirror(v) { this.mirrorMode = v ? 'x' : 'off'; }

  _maxZoomDist() {
    // ZERO build height limit: dynamically scale camera distance to any skyscraper/orbital tower!
    return Math.max(480, this._buildExtent * 4.5);
  }

  fitCamera() {
    if (!this.parts.length) {
      this.dist = 24;
      this.panY = 0;
      this._buildExtent = 14;
      return;
    }
    const b = bounds(this.parts);
    const dx = b[1] - b[0], dy = b[3] - b[2], dz = b[5] - b[4];
    const extent = Math.max(10, Math.hypot(dx, dy, dz) * 0.65);
    this._buildExtent = extent;
    this.dist = clamp(extent * 2.15 + 6, 12, this._maxZoomDist());
    this.panY = 0;
  }

  bind() {
    const cv = this.g.view.r.domElement;
    let drag = null;
    cv.addEventListener('contextmenu', e => e.preventDefault());
    const F = new Map();
    let pin = 0;
    const at = e => { this.mx = e.clientX; this.my = e.clientY; };
    this.drop = () => { F.clear(); drag = null; pin = 0; };

    cv.addEventListener('pointerdown', e => {
      if (!this.open) return;
      F.set(e.pointerId, [e.clientX, e.clientY]);
      try { cv.setPointerCapture(e.pointerId); } catch {}
      if (F.size > 1) {
        drag = null;
        const [p, q] = [...F.values()];
        pin = Math.hypot(p[0] - q[0], p[1] - q[1]);
        return;
      }
      at(e);
      drag = { x: e.clientX, y: e.clientY, b: e.button, m: 0, shift: e.shiftKey };
    });

    cv.addEventListener('pointermove', e => {
      if (!this.open) return;
      if (F.has(e.pointerId)) F.set(e.pointerId, [e.clientX, e.clientY]);
      if (F.size > 1) {
        const [p, q] = [...F.values()];
        const d = Math.hypot(p[0] - q[0], p[1] - q[1]);
        if (pin && d) this.dist = clamp(this.dist * pin / d, 5, this._maxZoomDist());
        pin = d;
        return;
      }
      if (e.pointerType !== 'touch') at(e);
      if (drag) {
        const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
        if (Math.hypot(dx, dy) > (e.pointerType === 'touch' ? 9 : 5)) drag.m = 9;
        if (drag.m) {
          if (drag.shift || drag.b === 1) {
            // Shift+Drag or Middle-Drag pans vertically along infinitely tall towers!
            this.panY = Math.max(-4, this.panY + dy * Math.max(0.05, this.dist * 0.0025));
          } else {
            this.yaw -= dx * .007;
            this.pit = clamp(this.pit + dy * .006, -1.25, 1.48);
          }
          drag.x = e.clientX;
          drag.y = e.clientY;
        }
      }
    });

    const lift = e => {
      F.delete(e.pointerId);
      if (!this.open || !drag) return;
      if (!drag.m && e.type === 'pointerup') {
        this.pick();
        drag.b === 2 || drag.shift || this.erase ? this.remove() : this.place();
      }
      drag = null;
    };
    cv.addEventListener('pointerup', lift);
    cv.addEventListener('pointercancel', lift);
    cv.addEventListener('lostpointercapture', lift);
    cv.addEventListener('wheel', e => {
      if (this.open) {
        this.dist = clamp(this.dist * (1 + e.deltaY * .001), 5, this._maxZoomDist());
        e.preventDefault();
      }
    }, { passive: false });

    const benchEl = $('bench');
    benchEl.addEventListener('click', e => {
      const b = e.target.closest('[data-a]');
      if (!b) return;
      play('click');
      this.do(b.dataset.a, b.dataset.v);
    });
    benchEl.addEventListener('input', e => {
      if (e.target.id === 'bname') this.name = e.target.value;
      if (e.target.type === 'range') this.mould();
    });
    benchEl.addEventListener('change', e => {
      if (e.target.id === 'bmat-sel') {
        play('click');
        this.do('mat', e.target.value);
      }
    });

    // Global drag-and-drop .ldr / .mpd import directly onto the Workbench!
    benchEl.addEventListener('dragover', e => {
      if (this.open && e.dataTransfer?.types?.includes('Files')) e.preventDefault();
    });
    benchEl.addEventListener('drop', async e => {
      if (!this.open) return;
      const file = e.dataTransfer?.files?.[0];
      if (!file || !/\.(ldr|mpd|dat)$/i.test(file.name)) return;
      if (e.target.closest('.eb-os-drop')) return; // let openSetsPanel drop handler handle its own target
      e.preventDefault();
      try {
        const text = await file.text();
        const parsed = parseLDrawModel(text);
        if (parsed.parts.length) {
          this.load({ name: parsed.name || file.name.replace(/\.(ldr|mpd)$/i, ''), parts: parsed.parts, isOpenSet: true });
          this.fitCamera();
          this.render();
          this.g.toast('LDraw Imported', `${this.name} (${parsed.parts.length} bricks)`);
        }
      } catch (err) {
        this.g.toast('LDraw import failed', err.message || String(err));
      }
    });
  }

  key(e) {
    const k = e.code;
    if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT' || e.target.tagName === 'TEXTAREA') return;
    if ((e.metaKey || e.ctrlKey) && k === 'KeyZ') {
      e.preventDefault();
      this.do(e.shiftKey ? 'redo' : 'undo');
      return;
    }
    if ((e.metaKey || e.ctrlKey) && k === 'KeyY') {
      e.preventDefault();
      this.do('redo');
      return;
    }
    if (k === 'KeyD') {
      e.preventDefault();
      this.do(e.shiftKey ? 'clone10' : 'clone');
      return;
    }
    const m = {
      KeyR: ['turn'],
      KeyT: ['tilt'],
      KeyM: ['mirror'],
      KeyG: ['snap'],
      KeyX: ['erase'],
      KeyV: ['xray'],
      KeyH: ['hulls'],
      KeyF: ['size'],
      PageUp: ['pan_up'],
      BracketRight: ['pan_up'],
      PageDown: ['pan_down'],
      BracketLeft: ['pan_down'],
      Home: ['fit'],
      Escape: ['close'],
      KeyB: ['close'],
      Enter: ['launch'],
      Delete: ['rm'],
      Backspace: ['rm'],
    }[k];
    if (m) {
      e.preventDefault();
      this.do(...m);
    }
  }

  show(initialTab = null) {
    const g = this.g, P = g.player;
    this.creativeMode = !!g.creative;
    if (initialTab) this.tab = initialTab;
    if (P.rig) { this.adopt = null; }
    let best = null;
    const W = g.world;
    for (let k = 0; k < 40; k++) {
      const a = P.yaw + (k % 10) * .628, q = 16 + (k / 10 | 0) * 12;
      const x = Math.round(P.pos.x + Math.sin(a) * q), z = Math.round(P.pos.z + Math.cos(a) * q);
      if (!W.chunk(x >> 4, z >> 4)) continue;
      let y = 0;
      for (let i = -14; i <= 14; i += 2) for (let j = -14; j <= 14; j += 2) y = Math.max(y, W.topAt(x + i, z + j) + 1);
      const s = y + k * .12;
      if (!best || s < best.s) best = { s, x, y, z };
    }
    best ||= { x: P.pos.x, y: P.pos.y / H + 3, z: P.pos.z };
    this.at = new THREE.Vector3(best.x, Math.max(best.y, 31) * H + .6, best.z);
    this.root.position.copy(this.at);
    this.root.visible = true;
    this.open = true;
    g.building = this;
    $('bench').hidden = false;
    document.body.classList.add('building');
    if (!this.parts.length && !this.undo.length) {
      this.load(makeKit('dunebug', 21));
      this.undo = [];
    }
    this.refresh();
    this.render();
  }

  hide() {
    this.open = false;
    this.drop();
    this.root.visible = false;
    this.g.building = null;
    $('bench').hidden = true;
    $('tip').hidden = true;
    this._t = '';
    document.body.classList.remove('building');
    this.g.emit('bench');
  }

  snap() {
    this.undo.push(this.parts.map(slimPart));
    if (this.undo.length > MAX_UNDO) this.undo.shift();
    this.redo = [];
  }

  load(k) {
    this.snap();
    this.parts = k.parts.map(p => ({ ...slimPart(p), s: [...p.s] }));
    this.name = k.name;
    this.isOpenSet = !!k.isOpenSet;
    if (k.materialId && MATERIAL_MAP[k.materialId]) this.materialId = k.materialId;
    let lo = 1e9;
    for (const p of this.parts) lo = Math.min(lo, p.y);
    if (Number.isFinite(lo)) for (const p of this.parts) p.y -= lo;
    if (this.parts.length) {
      const b = bounds(this.parts), dz = Math.round((b[4] + b[5]) / 2);
      for (const p of this.parts) p.z -= dz;
    }
    this.fitCamera();
    this.refresh();
  }

  sel() {
    const matExtra = this.materialId !== 'abs' ? { mat: this.materialId } : {};
    if (this.catalogSpec) {
      const sp = this.catalogSpec;
      return {
        id: sp.family?.legacyId || 'brick',
        dat: sp.id,
        cat: { kind: sp.kind, w: sp.s[0], h_plates: sp.s[1], l: sp.s[2], param0: sp.param0 || 0, param1: sp.param1 || 0, id: sp.id },
        s: [...sp.s], c: this.c, f: this.f, flip: 0, ...matExtra,
      };
    }
    if (this.design && (designs.get(this.design) || standard.get(this.design))) {
      return { id: this.id, dat: this.design, s: (designs.get(this.design) || standard.get(this.design)).s, c: this.c, f: this.f, flip: 0, ...matExtra };
    }
    const s = PARTS[this.id].sizes;
    this.size = Math.min(this.size, s.length - 1);
    return { id: this.id, s: s[this.size], c: this.c, f: this.f, flip: 0, ...matExtra };
  }

  cloneSelected(layers = 1) {
    if (!this.parts.length) {
      play('no');
      this.g.toast('Nothing to clone', 'Place a brick first');
      return;
    }
    const src = this.hover || this.parts[this.imagineSelectedIdx] || this.parts[this.parts.length - 1];
    if (!src) return;
    this.snap();
    const d = dims(src);
    let added = 0;
    let curY = src.y + d[1];
    for (let step = 0; step < layers; step++) {
      // Find lowest open vertical slot directly above src (zero height limit!)
      const cand = { ...slimPart(src), s: [...src.s], y: curY };
      while (this.parts.some(q => overlap(cand, q))) {
        cand.y += d[1];
      }
      this.parts.push(cand);
      added++;
      curY = cand.y + d[1];
      // Apply active symmetry twins cleanly
      const twins = this._mirrorTwins(cand, this.parts);
      for (const tw of twins) {
        this.parts.push(tw);
        added++;
      }
    }
    if (added) {
      fitBrick(volume(src), added > 1);
      this.refresh();
      if (this.structural?.heightMeters > this._buildExtent * 0.85) this.fitCamera();
    }
  }

  loadTomatoStack(count = 50) {
    const parts = [];
    for (let i = 0; i < count; i++) {
      parts.push({ id: 'brick', x: -1, y: i * 3, z: -1, s: [2, 3, 2], c: 0, f: 0, flip: 0, mat: 'tomato' });
    }
    this.load({ name: `${count}-Tomato Crush Stack`, parts, materialId: 'tomato', isOpenSet: true });
    this.g.toast('Tomato Crush Test Loaded', `${this.structural?.label || 'High crush ratio!'}`);
  }

  do(a, v) {
    const g = this.g;
    switch (a) {
      case 'part':
        this.design = null; this.catalogSpec = null; this.id = v; this.erase = false;
        if (!PARTS[v].dir && this.f > 3) this.f = 0;
        break;
      case 'sz': this.design = null; this.catalogSpec = null; this.size = +v; break;
      case 'size': this.design = null; this.catalogSpec = null; this.size = (this.size + 1) % PARTS[this.id].sizes.length; break;
      case 'col': this.c = +v; break;
      case 'turn': this.f = this.f > 3 ? 0 : (this.f + 1) % 4; break;
      case 'tilt': this.f = PARTS[this.id].dir ? (this.f === 4 ? 5 : this.f === 5 ? 0 : 4) : this.f; break;
      case 'mirror': {
        const idx = MIRROR_MODES.indexOf(this.mirrorMode);
        this.mirrorMode = MIRROR_MODES[(idx + 1) % MIRROR_MODES.length];
        break;
      }
      case 'snap': {
        const idx = SNAP_MODES.indexOf(this.snapMode);
        this.snapMode = SNAP_MODES[(idx + 1) % SNAP_MODES.length];
        break;
      }
      case 'mat':
        if (MATERIAL_MAP[v]) {
          this.materialId = v;
          this.refresh();
        }
        break;
      case 'mat_all': {
        const mat = MATERIAL_MAP[this.materialId] || MATERIAL_MAP.abs;
        if (this.parts.length) {
          this.snap();
          for (const p of this.parts) {
            if (mat.id === 'abs') delete p.mat;
            else p.mat = mat.id;
          }
          this.refresh();
          g.toast('Material Applied', `All ${this.parts.length} bricks set to ${mat.icon} ${mat.name} (${this.structural?.label || ''})`);
        }
        break;
      }
      case 'tomato50':
        this.loadTomatoStack(50);
        break;
      case 'fix_conn': {
        const issueIdx = Number(v) | 0;
        const issue = this.coach?.issues?.[issueIdx];
        if (!issue) break;
        this.snap();
        if (issue.kind === 'crush') {
          this.materialId = 'abs';
          for (const p of this.parts) delete p.mat;
          this.g.toast('Reinforced with LEGO ABS!', 'All bricks upgraded to 45 MPa LEGO ABS — structurally safe!');
        } else if (issue.kind === 'smooth_tile' && issue.fixTargetIdx >= 0 && this.parts[issue.fixTargetIdx]) {
          // Convert smooth tile into real studded 3020 plate so brick above clutches!
          this.parts[issue.fixTargetIdx].id = 'plate';
          this.parts[issue.fixTargetIdx].dat = '3020';
          this.g.toast('Connector Fixed!', 'Replaced smooth Tile with studded 3020 Plate — stud clutch locked!');
        } else {
          const p = this.parts[issue.idx];
          if (p) {
            const d = dims(p);
            let conn;
            if (issue.kind === 'wheel_hub') {
              conn = { id: 'axle', dat: '32062', x: p.x + (p.x >= 0 ? -2 : d[0]), y: p.y + 1, z: p.z, s: [1, 2, 2], c: 10, f: 1, flip: 0 };
            } else if (issue.kind === 'door_frame') {
              conn = { id: 'plate', dat: '3020', x: p.x, y: Math.max(0, p.y - 1), z: p.z, s: [Math.max(2, d[0]), 1, Math.max(2, d[2])], c: 9, f: 0, flip: 0 };
            } else {
              // Bridge across seam with real 2x4 3020 studded plate directly on top (or underneath)
              const bx = p.x > 0 ? p.x - 1 : p.x;
              conn = { id: 'plate', dat: '3020', x: bx, y: p.y + d[1], z: p.z, s: [Math.min(4, d[0] + 2), 1, Math.min(4, Math.max(2, d[2]))], c: 9, f: 0, flip: 0 };
              if (this.parts.some(q => overlap(conn, q))) conn.y = Math.max(0, p.y - 1);
            }
            if (conn && !this.parts.some(q => overlap(conn, q))) {
              this.parts.push(conn);
              this.g.toast('Connector Added!', `Placed real ${issue.partCode} connector to lock the joint!`);
            } else {
              this.g.toast('Adjust brick slightly', `Place a ${issue.partCode} bridging across both parts so studs overlap!`);
            }
          }
        }
        this.refresh();
        break;
      }
      case 'clone':
        this.cloneSelected(1);
        break;
      case 'clone10':
        this.cloneSelected(10);
        break;
      case 'fit':
        this.fitCamera();
        break;
      case 'pan_up':
        this.panY += Math.max(2, this.dist * 0.14);
        return;
      case 'pan_down':
        this.panY = Math.max(-4, this.panY - Math.max(2, this.dist * 0.14));
        return;
      case 'xray': this.xray = !this.xray; this.refresh(); break;
      case 'hulls': this.showHulls = !this.showHulls; this.hullGroup.visible = this.showHulls; this.refresh(); break;
      case 'erase': this.erase = !this.erase; break;
      case 'tab': this.tab = v; break;
      case 'ldraw_zip': libraryPanel($('btray'), this); return;
      case 'undo':
        if (this.undo.length) {
          this.redo.push(this.parts.map(slimPart));
          if (this.redo.length > MAX_UNDO) this.redo.shift();
          this.parts = this.undo.pop();
          this.refresh();
        }
        break;
      case 'redo':
        if (this.redo.length) {
          this.undo.push(this.parts.map(slimPart));
          if (this.undo.length > MAX_UNDO) this.undo.shift();
          this.parts = this.redo.pop();
          this.refresh();
        }
        break;
      case 'clear':
        this.snap();
        this.parts = [];
        this.isOpenSet = false;
        this.panY = 0;
        this.refresh();
        break;
      case 'rm': this.remove(); return;
      case 'close': this.hide(); return;
      case 'kit': this.load({ ...makeKit(v, (Math.random() * 1e6) | 0), isOpenSet: false }); break;
      case 'starter_kit': {
        const sk = EMERGENT_STARTER_KITS[v];
        if (sk) {
          this.load({ name: sk.name, kind: sk.kind, parts: sk.parts.map(p => ({ ...p, s: [...p.s] })), isOpenSet: false });
          g.toast(`${sk.icon} ${sk.name}`, sk.tag);
        }
        break;
      }
      case 'saveb': {
        const l = this.mine();
        const i = l.findIndex(b => b.name === this.name);
        const o = { name: this.name, kind: this.stats?.seats ? 'mine' : 'gear', materialId: this.materialId, parts: this.parts.map(slimPart) };
        i >= 0 ? l[i] = o : l.unshift(o);
        try { localStorage.setItem('clutch.builds', JSON.stringify(l.slice(0, 30))); } catch {}
        g.toast('Saved', this.name);
        break;
      }
      case 'mineb': this.load(this.mine()[+v]); break;
      case 'delb': {
        const l = this.mine();
        l.splice(+v, 1);
        try { localStorage.setItem('clutch.builds', JSON.stringify(l)); } catch {}
        break;
      }
      case 'cast': this.cast(); break;
      case 'launch': this.launch(); return;
      case 'wear': this.wearIt(); return;
      case 'unwear': g.wear(null); break;
    }
    this.render();
  }

  mine() { try { return JSON.parse(localStorage.getItem('clutch.builds') || '[]'); } catch { return []; } }
  cost() { return Math.round(this.parts.reduce((s, p) => s + volume(p), 0)); }

  ok() {
    if (!this.parts.length) return 'Add some parts first';
    const c = this.cost();
    if (!this.creativeMode && !this.isOpenSet && c > this.g.inv.bricks) return `Needs ${c} bricks, you have ${this.g.inv.bricks}`;
    if (connected(this.parts).size < this.parts.length) return 'Some parts are not touching the rest';
    return null;
  }

  launch() {
    const g = this.g;
    const mode = this.modeInfo?.mode || 'ground';
    const isStructureOrCrush = mode === 'structure' || this.structural?.status === 'crush';
    const needsSeatBlock = !this.stats?.seats && !isStructureOrCrush && !this.isOpenSet && mode === 'micro_gear';
    const no = this.ok() || (needsSeatBlock && 'It needs a seat to drive — or click Wear it!');
    if (no) {
      play('no');
      g.toast('Not yet', no);
      return;
    }
    if (g.player.rig) g.leave();
    if (!this.creativeMode && !this.isOpenSet) g.inv.bricks -= this.cost();
    const s = this.stats;
    const kit = {
      name: this.name,
      kind: (mode === 'plane' || mode === 'helicopter' || mode === 'starship' || s.flies) ? 'air' : (mode === 'boat' || mode === 'submarine') ? 'sea' : 'land',
      imagineIntent: this.imagineIntent || 0,
      materialId: this.materialId,
      isOpenSet: !!this.isOpenSet,
      allowSeatless: isStructureOrCrush || this.isOpenSet || !s.seats,
      looseOnLaunchIndices: !this.isOpenSet && this.coach?.looseIndices?.length ? [...this.coach.looseIndices] : [],
      parts: this.parts.map(p => ({ ...slimPart(p), s: [...p.s] })),
    };
    const pos = this.spot(s, mode);
    pos.y += (s?.com?.[1] || 0) + .4;
    this.hide();
    try {
      g.assemble(kit, pos, 0, r => {
        if (!r || !r.alive) return;
        g.count.launch++;
        if (isStructureOrCrush) {
          g.toast(
            r.name,
            r.structural?.status === 'crush'
              ? `Crush test live! ${r.structural.label}`
              : 'Structure placed & anchored in the world!'
          );
        } else {
          g.enter(r);
        }
      });
    } catch (err) {
      console.error('[Everbrick] Launch recovered cleanly:', err);
      g.toast('Launch recovered', 'Build had a malformed part — try adjusting on the Workbench.');
    }
  }

  spot(s, mode = null) {
    const W = this.g.world, p = this.g.player.pos, b = bounds(this.parts);
    const w = Math.ceil((b[1] - b[0]) / 2) + 1, l = Math.ceil((b[5] - b[4]) / 2) + 1;
    if (mode === 'helicopter' || mode === 'starship' || (s.flies && mode !== 'plane')) return this.at.clone();
    const sea = mode === 'boat' || mode === 'submarine' || (!s.rolls && s.boat);
    for (const wet of sea ? [1, 0] : [0]) {
      for (let r = 6; r < (wet ? 90 : 60); r += 3) {
        for (let k = 0; k < 20; k++) {
          const x = Math.round(p.x + Math.sin(k * .314) * r), z = Math.round(p.z + Math.cos(k * .314) * r);
          if (!W.chunk(x >> 4, z >> 4)) continue;
          let lo = 999, hi = 0, ok = true;
          for (let i = -w; i <= w; i += 2) for (let j = -l; j <= l; j += 2) {
            const t = W.topAt(x + i, z + j);
            lo = Math.min(lo, t);
            hi = Math.max(hi, t);
          }
          if (wet ? hi >= 28 : hi - lo > 1 || hi < 31 || hi * H > p.y + 8) ok = false;
          if (ok) return new THREE.Vector3(x, wet ? 31 * H : (hi + 1) * H, z);
        }
      }
    }
    return this.at.clone();
  }

  wearIt() {
    const g = this.g;
    const no = this.ok() || (!this.creativeMode && this.cost() > 34 && 'Too big to carry. Keep it under 34 bricks');
    if (no) { play('no'); g.toast('Not yet', no); return; }
    if (!this.creativeMode && !this.isOpenSet) g.inv.bricks -= this.cost();
    g.wear({ imagineIntent: this.imagineIntent || 0, parts: this.parts.map(p => ({ ...slimPart(p), s: [...p.s] })) });
    g.count.launch++;
    this.hide();
    g.toast('Strapped on', 'Its parts now work for you on foot. 3 selects the cannon');
  }

  mould() {
    for (const k of ['mw', 'mh', 'ml']) $(k + 'o').textContent = $(k).value;
    const v = $('mw').value * $('mh').value * $('ml').value / 3;
    $('mcost').textContent = `${Math.ceil(v / 5)} metal, ${Math.ceil(v / 3)} pellets`;
  }

  cast() {
    const s = [+$('mw').value, +$('mh').value, +$('ml').value];
    const v = s[0] * s[1] * s[2] / 3, m = Math.ceil(v / 5), p = Math.ceil(v / 3), I = this.g.inv;
    if (I.metal < m || I.pellets < p) { play('no'); this.g.toast('The crucible is hungry', `Needs ${m} metal and ${p} pellets`); return; }
    I.metal -= m; I.pellets -= p;
    PARTS[this.id].sizes.push(s);
    this.g.custom.push({ id: this.id, s });
    this.size = PARTS[this.id].sizes.length - 1;
    this.tab = 'parts';
    play('win');
    this.g.toast('Mould cast', `${PARTS[this.id].n} ${s.join(' x ')} is yours to use forever`);
  }

  // --- Multi-Axis Mirror Symmetry Helpers (Off / X / Z / XZ) ---
  _mirrorTwins(primary, existingParts) {
    if (this.mirrorMode === 'off') return [];
    const e = dims(primary);
    const out = [];
    const tryAdd = cand => {
      if (overlap(primary, cand)) return;
      if (out.some(q => overlap(cand, q))) return;
      if (existingParts.some(q => overlap(cand, q))) return;
      out.push(cand);
    };
    const mx = (this.mirrorMode === 'x' || this.mirrorMode === 'xz') && (primary.x + e[0] / 2 !== 0);
    const mz = (this.mirrorMode === 'z' || this.mirrorMode === 'xz') && (primary.z + e[2] / 2 !== 0);
    if (mx) tryAdd(mirrorPartX(primary, e));
    if (mz) tryAdd(mirrorPartZ(primary, e));
    if (this.mirrorMode === 'xz' && mx && mz) {
      const m1 = mirrorPartX(primary, e);
      tryAdd(mirrorPartZ(m1, dims(m1)));
    }
    return out;
  }

  // --- Placing (ZERO Height Limit + Stud / SNOT Side / Technic Snap!) ---
  ray() {
    const c = this.g.view.cam;
    const v = new THREE.Vector3(this.mx / innerWidth * 2 - 1, 1 - this.my / innerHeight * 2, .5).unproject(c).sub(c.position).normalize();
    return [c.position.clone().sub(this.at), v];
  }

  pick() {
    const [o, d] = this.ray();
    let best = 1e9, hit = null, n = null;
    for (const p of this.parts) {
      const e = dims(p), t = rayBox(o, d, p.x, p.y * PL, p.z, p.x + e[0], (p.y + e[1]) * PL, p.z + e[2]);
      if (t && t[0] < best) { best = t[0]; hit = p; n = t[1]; }
    }
    if (d.y < 0) {
      const t = -o.y / d.y;
      if (t < best && Math.abs(o.x + d.x * t) < 14 && Math.abs(o.z + d.z * t) < 14) {
        best = t; hit = 'pad'; n = [0, 1, 0];
      }
    }
    this.hover = hit && hit !== 'pad' ? hit : null;
    this.g1 = this.g2 = null;
    this.ghosts = [];
    if (!hit || this.erase) return;

    const p = this.sel();
    // SNOT Side Snap: auto-orient directional/panel parts outward from side face normal
    if (this.snapMode === 'snot' && hit !== 'pad' && n) {
      if (n[0] > 0) p.f = 1;
      else if (n[0] < 0) p.f = 3;
      else if (n[2] > 0) p.f = 0;
      else if (n[2] < 0) p.f = 2;
      else if (PARTS[p.id]?.dir && n[1] > 0) p.f = 4;
      else if (PARTS[p.id]?.dir && n[1] < 0) p.f = 5;
    }

    const e = dims(p), w = o.clone().addScaledVector(d, best), r = (v, s) => Math.round(v - s / 2);
    p.x = r(w.x, e[0]);
    p.z = r(w.z, e[2]);
    p.y = Math.round(w.y / PL - e[1] / 2);

    if (hit === 'pad') {
      p.y = 0;
    } else {
      const q = dims(hit);
      if (n[1] > 0) p.y = hit.y + q[1];
      else if (n[1] < 0) p.y = hit.y - e[1];
      if (n[0]) {
        p.x = n[0] > 0 ? hit.x + q[0] : hit.x - e[0];
        p.y = clamp(p.y, hit.y - e[1] + 1, hit.y + q[1] - 1);
      }
      if (n[2]) {
        p.z = n[2] > 0 ? hit.z + q[2] : hit.z - e[2];
        p.y = clamp(p.y, hit.y - e[1] + 1, hit.y + q[1] - 1);
      }
    }

    // Technic Snap: align vertical height to 3-plate Technic beam pin spacing
    if (this.snapMode === 'technic' && hit !== 'pad' && (n[0] || n[2])) {
      p.y = Math.max(0, Math.round(p.y / 3) * 3);
    }

    if (this.id === 'wing' && p.x + e[0] / 2 < 0) p.flip = 1;
    if ((this.mirrorMode === 'x' || this.mirrorMode === 'xz') && Math.abs(p.x + e[0] / 2) <= .5) p.x = Math.round(-e[0] / 2);
    if ((this.mirrorMode === 'z' || this.mirrorMode === 'xz') && Math.abs(p.z + e[2] / 2) <= .5) p.z = Math.round(-e[2] / 2);

    this.g1 = p;
    this.bad = this.parts.some(q => overlap(p, q));
    const twins = this._mirrorTwins(p, this.parts);
    this.g2 = twins[0] || null;
    this.ghosts = [p, ...twins];
  }

  place() {
    if (!this.g1) return;
    if (this.bad) { play('no'); return; }
    this.snap();
    for (const gp of this.ghosts) this.parts.push(gp);
    let lo = 0;
    for (const p of this.parts) lo = Math.min(lo, p.y);
    if (lo < 0) for (const p of this.parts) p.y -= lo;
    fitBrick(volume(this.g1), this.ghosts.length > 1);
    this.refresh();
    this.render();
  }

  remove() {
    this.pick();
    const h = this.hover;
    if (!h) return;
    this.snap();
    const e = dims(h);
    const toDrop = new Set([h]);
    if (this.mirrorMode !== 'off') {
      const mx = -h.x - e[0], mz = -h.z - e[2];
      for (const p of this.parts) {
        if (p === h || p.id !== h.id || p.y !== h.y) continue;
        if ((this.mirrorMode === 'x' || this.mirrorMode === 'xz') && p.x === mx && p.z === h.z) toDrop.add(p);
        if ((this.mirrorMode === 'z' || this.mirrorMode === 'xz') && p.z === mz && p.x === h.x) toDrop.add(p);
        if (this.mirrorMode === 'xz' && p.x === mx && p.z === mz) toDrop.add(p);
      }
    }
    this.parts = this.parts.filter(p => !toDrop.has(p));
    fitBrick(volume(h), toDrop.size > 1, true);
    this.refresh();
    this.render();
  }

  refresh() {
    this.g.creative = !!this.creativeMode;
    judge(this.parts);
    const prevFn = this.parts.map(p => p.fn);
    const wCtx = (this.imagineWorldCtx ?? CTX_GROUND) | (this.creativeMode ? CTX_CREATIVE : 0);
    this.imagination = imagineBuild(this.parts, this.imagineIntent || 0, wCtx);
    for (let i = 0; i < this.parts.length; i++) {
      const p = this.parts[i], pf = prevFn[i];
      if ((pf === 'hover' || pf === 'seat' || pf === 'wheel') && p.fn !== pf && !p.imagine?.isOverridden) p.fn = pf;
    }
    this.stats = this.parts.length ? stats(this.parts) : null;
    this.modeInfo = this.parts.length ? resolveRigVehicleMode(this.parts, this.stats, this.imagination) : null;
    this.capabilities = this.parts.length ? computeAllPartCapabilities(this.parts, this.imagination, this.stats) : null;
    this.emergent = analyzeBenchEmergentPhysics(this.parts, this.stats, this.imagination);
    this.structural = analyzeStructuralStress(this.parts, this.materialId);
    this.coach = this.parts.length
      ? evaluateRealLifeConnections(this.parts, this.structural, { isOpenSet: this.isOpenSet })
      : { ok: true, issues: [], totalIssues: 0, looseIndices: [] };

    if (this.parts.length) {
      const b = bounds(this.parts);
      this._buildExtent = Math.max(12, Math.hypot(b[1] - b[0], b[3] - b[2], b[5] - b[4]) * 0.65);
    } else {
      this._buildExtent = 14;
    }

    // Update 3D COM indicator marker
    if (this.stats?.com) {
      this.comMarker.position.set(this.stats.com[0], this.stats.com[1], this.stats.com[2]);
      this.comMarker.visible = true;
    } else {
      this.comMarker.visible = false;
    }

    const ps = this.parts;
    this.mesh.geometry.dispose();
    this.mesh.geometry = buildGeometry(ps);
    if (this.xray && ps.length) {
      const a = this.mesh.geometry.attributes.color, col = new THREE.Color();
      let i = 0;
      for (const p of ps) {
        const n = buildGeometry([p]).attributes.position.count;
        col.set(p.imagine?.color || FN[p.fn][1]);
        for (let k = 0; k < n; k++) a.setXYZ(i++, col.r, col.g, col.b);
      }
    }

    this.hullGroup.clear();
    this.hullGroup.visible = !!this.showHulls;
    if (this.showHulls && ps.length) {
      const legacyKind = { brick: 0, plate: 1, tile: 2, slope: 3, arch: 7, round: 8, cone: 10, orb: 11, axle: 15, gear: 17, frame: 23, glass: 24, wheel: 25, rod: 27, armor: 28, grille: 29, dish: 30, wing: 6, steer: 23, prop: 17, engine: 0, hull: 0 };
      for (const p of ps) {
        const spec = p.cat || { kind: legacyKind[p.id] ?? 0, w: p.s[0], h_plates: p.s[1], l: p.s[2], param0: p.id === 'gear' ? p.s[0] * 8 : 0, param1: 0 };
        const ov = buildHullDebugOverlay(getPartHull(spec), getPartPorts(spec));
        const c = centre(p);
        ov.position.set(c[0], c[1], c[2]);
        ov.quaternion.copy(FQ[p.f] || FQ[0]);
        this.hullGroup.add(ov);
      }
    }

    this.panel();
    if ($('bcost')) {
      $('bcost').textContent = this.creativeMode
        ? `${this.cost()} bricks · Unlimited (Creative)`
        : this.isOpenSet
          ? `${this.cost()} bricks · Free Open Set Test`
          : `${this.cost()} of ${this.g.inv.bricks} bricks`;
    }
  }

  frame() {
    const c = this.g.view.cam;
    const b = this.parts.length ? bounds(this.parts) : [0, 0, 0, 3, 0, 0];
    const centerY = (b[2] + b[3]) / 2 + this.panY;
    const t = this.at.clone().add(new THREE.Vector3(0, centerY, 0));
    const wide = innerWidth > 900, tch = document.body.classList.contains('touch'), land = tch && innerWidth > innerHeight;
    const far = Math.max(1, .95 * innerHeight / innerWidth);

    c.position.set(
      Math.sin(this.yaw) * Math.cos(this.pit),
      Math.sin(this.pit),
      Math.cos(this.yaw) * Math.cos(this.pit)
    ).multiplyScalar(this.dist * far).add(t);
    if (c.position.y < this.at.y + .5) c.position.y = this.at.y + .5;
    {
      const d = c.position.clone().sub(t), L = d.length();
      d.normalize();
      const h = this.g.world.ray(t, d, Math.min(L, 90));
      if (h) c.position.copy(t).addScaledVector(d, Math.max(7, h.t - .6));
    }
    c.lookAt(t);
    if (Math.abs(c.fov - 45) > .1) { c.fov = 45; c.updateProjectionMatrix(); }
    c.setViewOffset(innerWidth, innerHeight, 0, land ? 0 : wide ? 40 : 40, innerWidth, innerHeight);
    c.updateMatrixWorld();
    this.pick();

    const k = JSON.stringify(this.ghosts);
    if (k !== this._k) {
      this._k = k;
      for (let i = 0; i < this.ghMeshes.length; i++) {
        const m = this.ghMeshes[i], gp = this.ghosts[i] || null;
        m.visible = !!gp;
        if (gp) {
          m.geometry.dispose();
          m.geometry = buildGeometry([gp]);
        }
      }
    }
    ghostMat.color.set(this.bad ? 0xff4433 : COLORS[this.c][1]);
    ghostMat.emissive.set(this.bad ? 0x881100 : 0x224455);

    const tip = $('tip');
    let h = '';
    if (this.g1 && !this.bad && !this.hoverHold) {
      const all = [...this.parts, this.g1];
      const kk = this._k + this.parts.length;
      if (kk !== this._gk) { this._gk = kk; this._g = guess(this.g1, all, bounds(all)); }
      const q = this._g;
      const mat = MATERIAL_MAP[this.materialId] || MATERIAL_MAP.abs;
      h = `<b style="--c:${FN[q.fn][1]}">${FN[q.fn][0]}</b> ${q.why.length ? esc(because(q)) : ''} <small style="opacity:.8">· ${mat.icon} ${mat.name} · y=${this.g1.y}p</small>`;
    } else if (this.hover) {
      const q = this.hover.g;
      const mat = MATERIAL_MAP[this.hover.mat || this.materialId] || MATERIAL_MAP.abs;
      h = `<b style="--c:${FN[this.hover.fn][1]}">${FN[this.hover.fn][0]}</b> ${esc(because(q))} <small style="opacity:.8">· ${mat.icon} ${mat.name}</small>`;
    }
    if (h !== this._t) { this._t = h; tip.innerHTML = h; }
    tip.hidden = !h;
    if (tch) { tip.style.transform = ''; return; }
    tip.style.transform = `translate(${Math.min(this.mx + 18, innerWidth - 270)}px,${Math.min(this.my + 18, innerHeight - 90)}px)`;
  }

  panel() {
    const s = this.stats, el = $('verdict');
    const mi = this.modeInfo, st = this.structural, cap = this.capabilities;
    const meta = mi ? (VEHICLE_MODE_META[mi.mode] || VEHICLE_MODE_META.ground) : null;
    const mat = MATERIAL_MAP[this.materialId] || MATERIAL_MAP.abs;

    let proHud = '';
    const em = this.emergent || analyzeBenchEmergentPhysics(this.parts, s, this.imagination);
    const xrayHtml = `
      <div class="eb-xray-card" aria-label="Live Emergent Physics X-Ray">
        <div class="eb-xray-hdr"><b>🔬 Emergent Physics X-Ray</b><span>Real-Time Part Audit</span></div>
        <div class="eb-xray-grid">
          <span class="${em.wheels ? 'on' : ''}">🛞 Wheels: <b>${em.wheels}</b></span>
          <span class="${em.steering ? 'on' : 'warn'}">🎛️ Steering: <b>${em.steering ? `${em.steering} (3829)` : 'None'}</b></span>
          <span class="${em.seats ? 'on' : 'warn'}">💺 Seat: <b>${em.seats ? `${em.seats} (4079)` : 'None'}</b></span>
          <span class="${em.engines ? 'on' : ''}">⚙️ Engine/Thrust: <b>${em.engines ? `${em.engines} (${em.poweredThrust}N)` : '0 (Coast)'}</b></span>
          <span class="${em.wingAsymmetric ? 'bad' : (em.wingArea ? 'on' : '')}">✈️ Wing Area: <b>${em.wingArea}${em.wingAsymmetric ? ' ⚠️Asym' : ''}</b></span>
          <span class="${em.rotors ? 'on' : ''}">🚁 Rotors: <b>${em.rotors}</b></span>
          <span class="${em.hulls || em.buoyancyPct >= 80 ? 'on' : ''}">⛵ Buoyancy: <b>${em.buoyancyPct}%</b></span>
          <span class="${em.vacuumThrust ? 'on' : ''}">🚀 Vacuum Thrust: <b>${em.vacuumThrust ? `${em.vacuumThrust}N` : '0'}</b></span>
        </div>
        <div class="eb-xray-hints">${em.hints.map(h => `<div>• ${esc(h)}</div>`).join('')}</div>
      </div>`;
    if (s && mi && meta && st) {
      const comStr = `[${s.com[0].toFixed(1)}, ${s.com[1].toFixed(1)}, ${s.com[2].toFixed(1)}]`;
      const vToStr = mi.mode === 'plane' ? ` · Vₜₒ ${(mi.metrics?.vTakeoff || 12).toFixed(1)} st/s` : '';
      const liftPct = Math.round(Math.max(s.liftR || 0, s.wingR || 0) * 100);
      const stressCls = st.status === 'crush' ? 'crush' : st.status === 'warn' ? 'warn' : 'safe';
      proHud = `
        <div class="eb-pro-badges">
          <div class="eb-mode-pill" style="background:${meta.color}">
            <span>${meta.icon} <b>${meta.label}</b></span>
            <small>${esc(mi.subMode.replace(/_/g, ' '))}${vToStr}</small>
          </div>
          ${xrayHtml}
          <div class="eb-stress-pill ${stressCls}" title="Peak compressive load ${formatStress(st.maxStressPa)} vs ${formatStress(st.weakestMat.compPa)} yield">
            <span>${esc(st.label)}</span>
            <small>${formatStress(st.maxStressPa)} · ${st.totalMassKg >= 1000 ? (st.totalMassKg / 1000).toFixed(2) + 't' : st.totalMassKg.toFixed(1) + 'kg'}</small>
          </div>
          <div class="eb-mini-telem">
            <span>🎯 COM ${comStr}</span>
            <span>🛫 Lift ${liftPct}%</span>
            <span>📏 H ${st.heightPlates}p (${st.heightMeters.toFixed(1)}m · ∞)</span>
            <span>⚡ ${cap?.activeRoleCount || 0}/24 Roles</span>
          </div>
          ${this.coach && !this.coach.ok ? `
            <div style="background:#fff4d4;border:1.5px solid #f0801f;border-radius:8px;padding:7px 8px;display:flex;flex-direction:column;gap:5px;color:#5c3200;font-size:11.5px">
              <b>🔧 Real-Life Connection Coach (${this.coach.totalIssues} issue${this.coach.totalIssues > 1 ? 's' : ''})</b>
              ${this.coach.issues.slice(0, 2).map((iss, idx) => `
                <div style="display:flex;flex-direction:column;gap:3px;border-top:1px solid #f0801f44;padding-top:4px">
                  <span><b>${esc(iss.title)}:</b> ${esc(iss.msg)}</span>
                  <button type="button" data-a="fix_conn" data-v="${idx}" style="min-height:30px;padding:4px 8px;font-size:11.5px;background:#ef5a2f;color:#fff;font-weight:700;border-radius:6px;box-shadow:none">➕ ${esc(iss.fixLabel)}</button>
                </div>
              `).join('')}
            </div>
          ` : `<div style="font-size:11px;font-weight:700;color:#145a28;background:#e4f7e7;padding:4px 8px;border-radius:6px">🔗 Real-Life Stud &amp; Pin Clutch Verified</div>`}
        </div>`;
    } else {
      proHud = `
        <div class="eb-pro-badges">
          ${xrayHtml}
          <div class="eb-stress-pill safe"><span>${mat.icon} ${esc(mat.name)} · ∞ No Height Limit</span></div>
        </div>`;
    }

    el.innerHTML = `${proHud}<div id="eb-im-host"></div><div id="eb-verdict-stats"></div>`;
    renderImaginationControls($('eb-im-host'), this);
    const stEl = $('eb-verdict-stats');
    if (!s) {
      stEl.innerHTML = '<h3 style="margin-top:10px">Empty plate</h3><p>Place bricks, load any of 2,869 Open Sets, or drag a .ldr/.mpd file anywhere.</p>';
      return;
    }
    const can = [];
    if (mi?.mode === 'plane') can.push(`Fixed-wing aircraft (rotates at ${(mi.metrics?.vTakeoff || 12).toFixed(1)} st/s)`);
    else if (mi?.mode === 'helicopter') can.push('Hovers & VTOL flies');
    else if (mi?.mode === 'starship') can.push('6-DOF Starship flight & Warp');
    else if (mi?.mode === 'submarine') can.push('Dives & surfaces underwater');
    else if (mi?.mode === 'boat') can.push(s.sail ? 'Floats & sails on wind' : 'Floats & motors on water');
    else if (mi?.mode === 'structure') can.push('Anchored Fortress / Structure');
    else if (s.rolls) can.push('Drives & drifts');
    if (s.o2) can.push('Pressurized O₂');
    if (s.drill) can.push('Digs tunnels');
    if (!s.seats && mi?.mode === 'micro_gear') can.push('Wearable Pocket Wonder');

    const bar = (n, v, t) => `<div class="bar"><span>${n}</span><i style="--v:${clamp(v, 0, 1) * 100}%"></i><em>${t}</em></div>`;
    const dps = s.guns.reduce((a, q) => a + q.dmg / q.every, 0);
    stEl.innerHTML = `<h3 style="margin-top:10px">What it does</h3><p>${can.join('. ')}.</p>${bar('Push', s.acc / 60, s.acc.toFixed(0))}${bar('Lift', Math.max(s.liftR, s.wingR) / 2.5, Math.round(Math.max(s.liftR, s.wingR) * 100) + '%')}${bar('Firepower', dps / 300, dps.toFixed(0))}${bar('Shield', s.shield / 150, s.shield.toFixed(0))}${bar('Weight', s.mass / 250, s.mass.toFixed(0))}<ul>${Object.entries(s.n).sort((a, b) => b[1] - a[1]).map(([f, n]) => `<li style="--c:${FN[f][1]}"><b>${n}</b> ${FN[f][0]}<small>${FN[f][2]}</small></li>`).join('')}</ul>`;
  }

  render() {
    const g = this.g, P = PARTS[this.id];
    const T = {
      parts: 'Parts',
      opensets: 'Open Sets',
      library: '25k Bricks',
      kits: 'Kits',
      mine: 'Saved',
      cast: 'Mould',
      rules: 'Rules',
    };
    $('btabs').innerHTML = Object.entries(T).map(([k, n]) => `<button data-a="tab" data-v="${k}" aria-pressed="${this.tab === k}">${n}</button>`).join('');

    let h = '';
    if (this.tab === 'parts') {
      const starterBar = `<div class="eb-starter-bar"><b>⚡ 1-Click Emergent Starter Kits</b><div class="eb-starter-btns">${Object.entries(EMERGENT_STARTER_KITS).map(([k, sk]) => `<button type="button" data-a="starter_kit" data-v="${k}" title="${esc(sk.tag)}">${sk.icon} ${esc(sk.name)}</button>`).join('')}</div></div>`;
      const mechIds = ['steer', 'seat', 'wheel', 'engine', 'prop', 'nozzle', 'rotor', 'wing', 'sail', 'hull'];
      const otherIds = Object.keys(PARTS).filter(k => !mechIds.includes(k));
      const renderBtn = k => {
        const p = PARTS[k];
        const code = p.dat ? ` <small style="opacity:.7">(${p.dat})</small>` : '';
        return `<button data-a="part" data-v="${k}" aria-pressed="${this.id === k && !this.catalogSpec}"><img alt="" src="${this.thumb(k)}"><span>${p.n}${code}</span></button>`;
      };
      h = `${starterBar}<p class="eb-part-sec">⚙️ Functional Mechanical Parts</p><div class="tray">${mechIds.filter(k => PARTS[k]).map(renderBtn).join('')}</div><p class="eb-part-sec">🧱 Structural &amp; Detail Bricks</p><div class="tray">${otherIds.map(renderBtn).join('')}</div>`;
    } else if (this.tab === 'kits') {
      const starterList = Object.entries(EMERGENT_STARTER_KITS).map(([k, sk]) => `<button data-a="starter_kit" data-v="${k}">${sk.icon} ${esc(sk.name)}<small>${esc(sk.tag)}</small></button>`).join('');
      h = `<p><b>Emergent Starter Kits</b> — 1-click mechanical test rigs:</p><div class="list">${starterList}</div><p style="margin-top:10px">Procedural kits — load one, then customize:</p><div class="list">${Object.entries(KITS).filter(([k]) => k !== 'warden').map(([k, v]) => `<button data-a="kit" data-v="${k}">${v.n}<small>${v.tag || { land: 'drives', air: 'flies', sea: 'floats', dig: 'digs', gear: 'worn on your back' }[v.kind]}</small></button>`).join('')}</div>`;
    } else if (this.tab === 'mine') {
      const l = this.mine();
      h = `<button class="go" data-a="saveb">Save this build</button><div class="list">${l.map((b, i) => `<span class="row"><button data-a="mineb" data-v="${i}">${esc(b.name)}<small>${b.parts.length} parts</small></button><button data-a="delb" data-v="${i}" aria-label="Delete ${esc(b.name)}">Delete</button></span>`).join('') || '<p>Nothing saved yet.</p>'}</div>`;
    } else if (this.tab === 'cast') {
      const mx = 4 + g.giant * 2;
      h = g.giant
        ? `<p>Melt metal and pellets into a new mould for the ${P.n.toLowerCase()}. Bigger parts do more of whatever they do.</p>${[['mw', 'Width', mx, 4], ['mh', 'Height in plates', mx * 3, 9], ['ml', 'Length', mx * 2, 6]].map(([i, n, m, v]) => `<label>${n} <output id="${i}o">${v}</output><input id="${i}" type="range" min="1" max="${m}" value="${v}"></label>`).join('')}<p id="mcost">15 metal, 24 pellets</p><button class="go" data-a="cast">Cast the mould</button>`
        : '<p>The crucible is cold. Recover a master mould from a vault, then come back with metal ore and pellets from deep underground to cast parts in any size.</p>';
    } else if (this.tab === 'rules') {
      h = `<p>Read from ${model.kits} kits and ${model.total} parts. Checked on kits it had never seen: ${(model.hit / model.tested * 100).toFixed(1)}% right.</p><div class="rules">${topRules(60).map(r => `<p style="--c:${FN[r.fn][1]}"><b>${PARTS[r.part].n}</b>, ${r.when}: <b class="f">${FN[r.fn][0]}</b> <small>${Math.round(r.p * 100)}% of ${r.seen}</small></p>`).join('')}</div>`;
    }

    const tray = $('btray');
    if (this.tab === 'opensets') {
      if (!tray.querySelector('.eb-os')) {
        tray.innerHTML = '<div id="eb-os-host" style="height:100%"></div>';
        openSetsPanel($('eb-os-host'), this, (metaSet, parts) => {
          const title = metaSet?.id && metaSet.id !== 'custom-ldraw'
            ? `${metaSet.name} (#${metaSet.id})`
            : (metaSet?.name || 'Open Set Build');
          this.load({ name: title, parts, isOpenSet: true });
          const modeMeta = this.modeInfo ? (VEHICLE_MODE_META[this.modeInfo.mode] || VEHICLE_MODE_META.ground) : null;
          this.render();
          this.g.toast(
            `${modeMeta?.icon || '🧱'} ${title}`,
            `${parts.length} bricks · Mode: ${modeMeta?.label || 'READY'} — Click Launch to test!`
          );
        });
      }
    } else if (this.tab === 'library') {
      if (!tray.querySelector('#eb-cat-host')) {
        tray.innerHTML = '<div id="eb-cat-host" style="height:calc(100% - 42px)"></div><button data-a="ldraw_zip" style="width:100%;margin-top:6px;min-height:34px;font-size:12px">Import LDraw complete.zip…</button>';
        catalogPanel($('eb-cat-host'), this, spec => {
          this.catalogSpec = spec;
          this.design = spec.id;
          this.id = spec.family?.legacyId || 'brick';
          this._k = null;
        });
      }
    } else {
      tray.innerHTML = h;
    }

    $('bsize').innerHTML = P.sizes.map((s, i) => `<button data-a="sz" data-v="${i}" aria-pressed="${i === this.size && !this.catalogSpec}">${s[0]}x${s[2]}<small>${s[1] % 3 ? s[1] + 'p' : s[1] / 3 + 'h'}</small></button>`).join('');
    $('bcol').innerHTML = COLORS.map((c, i) => `<button data-a="col" data-v="${i}" aria-pressed="${i === this.c}" title="${c[0]}" aria-label="${c[0]}" style="background:${hex(c[1])}"></button>`).join('');

    // Render 16-Material Selector Dock (`#bmat`)
    const matEl = $('bmat');
    if (matEl) {
      const curMat = MATERIAL_MAP[this.materialId] || MATERIAL_MAP.abs;
      matEl.innerHTML = `
        <label class="eb-mat-lbl"><span>Material</span>
          <select id="bmat-sel" aria-label="Brick material">
            ${MATERIALS.map(m => `<option value="${m.id}" ${m.id === curMat.id ? 'selected' : ''}>${m.icon} ${esc(m.name)} (${formatStress(m.compPa)})</option>`).join('')}
          </select>
        </label>
        <button type="button" data-a="mat_all" title="Apply selected material to every brick in build">Apply All</button>
        <button type="button" data-a="tomato50" title="Load a 50-brick Tomato tower to test live compressive crush!">🍅 50-Tomato Test</button>
      `;
    }

    $('btools').innerHTML = [
      ['turn', `Facing ${WAY[this.f]}`, 'R'],
      ['tilt', 'Tilt', 'T'],
      ['mirror', MIRROR_LABELS[this.mirrorMode], 'M', this.mirrorMode !== 'off'],
      ['snap', SNAP_LABELS[this.snapMode], 'G', this.snapMode !== 'stud'],
      ['clone', 'Clone', 'D'],
      ['fit', 'Fit View', ''],
      ['erase', 'Remove', 'X', this.erase],
      ['xray', 'Jobs', 'V', this.xray],
      ['hulls', 'Hulls', 'H', this.showHulls],
      ['undo', `Undo${this.undo.length ? ` (${this.undo.length})` : ''}`, 'Z'],
      ['redo', `Redo${this.redo.length ? ` (${this.redo.length})` : ''}`, ''],
      ['clear', 'Clear', ''],
    ].map(([a, n, k, on]) => `<button data-a="${a}" ${on === undefined ? '' : `aria-pressed="${!!on}"`}>${n}${k ? `<kbd>${k}</kbd>` : ''}</button>`).join('');

    if (document.activeElement !== $('bname')) $('bname').value = this.name;
    $('bcost').textContent = this.creativeMode
      ? `${this.cost()} bricks · Unlimited (Creative)`
      : this.isOpenSet
        ? `${this.cost()} bricks · Free Open Set Test`
        : `${this.cost()} of ${g.inv.bricks} bricks`;
  }

  thumb(id) {
    this.th ||= {};
    if (this.th[id]) return this.th[id];
    if (!this.tr) {
      const c = this.tr = new THREE.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true });
      c.setSize(96, 96, false);
      this.ts = new THREE.Scene();
      this.ts.add(new THREE.HemisphereLight(0xffffff, 0x99aabb, 2.4));
      const l = new THREE.DirectionalLight(0xffffff, 2.6);
      l.position.set(3, 5, 4);
      this.ts.add(l);
      this.tc = new THREE.PerspectiveCamera(30, 1, .1, 100);
      this.tm = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .35 });
    }
    const p = { id, x: 0, y: 0, z: 0, s: PARTS[id].sizes[0], c: { wheel: 9, steer: 11, seat: 10, engine: 0, prop: 11, hull: 5, glass: 14, orb: 16, lamp: 17, tank: 5, screw: 9, crate: 12, sail: 8, dish: 14 }[id] ?? 0, f: 0 };
    const c = centre(p), m = new THREE.Mesh(buildGeometry([p], c), this.tm);
    this.ts.add(m);
    m.geometry.computeBoundingSphere();
    const r = m.geometry.boundingSphere.radius * 4.1;
    this.tc.position.set(r * .6, r * .5, r * .65);
    this.tc.lookAt(0, 0, 0);
    this.tr.render(this.ts, this.tc);
    this.ts.remove(m);
    return this.th[id] = this.tr.domElement.toDataURL();
  }
}
