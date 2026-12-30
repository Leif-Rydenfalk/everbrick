// Everbrick Inter-Brick Mechanical Physics & Technic Assembly World (Blood WASM v3.0).
// Manages dynamic multi-part brick assemblies with real compound multi-box hulls,
// typed mechanical ports (studs, pins, axles, gears, hinges, balls), and Blood PGS joints.
import * as THREE from 'three';
import { engine, wasmReady, wasmBuf } from './kernel.js';
import { Body, boxPts } from './physics.js';
import { solveWorldContacts } from './contacts.js';
import { COLORS } from './parts.js';
import { partMat } from './render.js';
import { PL, H } from './util.js';
import { getPartGeometry, getPartHull, getPartPorts } from './sdf_mesh.js';

export const BODY_STRIDE = 24;
export const JOINT_STRIDE = 20;

export const JOINT_TYPE = Object.freeze({
  CLUTCH: 0,
  FREE_PIN: 1,
  FRICTION_PIN: 2,
  HINGE: 3,
  BALL: 4,
  GEAR_MESH: 5,
  MOTOR_HUB: 6
});

const JOINT_NAME_MAP = {
  clutch: JOINT_TYPE.CLUTCH,
  freePin: JOINT_TYPE.FREE_PIN,
  freepin: JOINT_TYPE.FREE_PIN,
  pin: JOINT_TYPE.FREE_PIN,
  frictionPin: JOINT_TYPE.FRICTION_PIN,
  frictionpin: JOINT_TYPE.FRICTION_PIN,
  hinge: JOINT_TYPE.HINGE,
  ball: JOINT_TYPE.BALL,
  gearMesh: JOINT_TYPE.GEAR_MESH,
  gearmesh: JOINT_TYPE.GEAR_MESH,
  gear: JOINT_TYPE.GEAR_MESH,
  motorHub: JOINT_TYPE.MOTOR_HUB,
  motorhub: JOINT_TYPE.MOTOR_HUB,
  motor: JOINT_TYPE.MOTOR_HUB
};

// Port debug marker palette (matches Blood catalog_sdf portType codes).
const PORT_COLORS = [
  0xffd84d, // 0: stud
  0xff8030, // 1: anti-stud
  0x42e6ff, // 2: technic pin hole
  0x00b4d8, // 3: technic pin
  0xff55dd, // 4: cross axle hole
  0xd633ff, // 5: cross axle
  0x66ff66, // 6: gear teeth
  0xffffff, // 7: hinge / clip / ball
  0xff5c77  // 8+: special
];

// Compat fallback specs for plaza showcase parts matching catalog_db.js FAMILIES (0..31).
const FALLBACK_SPECS = {
  '3001':  [0, 2, 3, 4, 0, 0, 52, 22],
  '3004':  [0, 1, 3, 2, 0, 0, 50, 16],
  '3005':  [0, 1, 3, 1, 0, 0, 50, 14],
  '3039':  [3, 2, 3, 2, 45, 0, 44, 16],
  '3062b': [8, 1, 3, 1, 0, 0, 42, 12],
  '3307':  [7, 6, 6, 1, 4, 0, 32, 16],
  '3647':  [17, 1, 3, 1, 8, 0, 50, 14],
  '3648':  [17, 3, 8, 1, 24, 0, 50, 18],
  '32270': [17, 2, 5, 1, 12, 0, 50, 14],
  '32269': [17, 3, 8, 1, 20, 0, 50, 14],
  '32498': [17, 5, 12, 1, 36, 0, 50, 14],
  '3649':  [17, 5, 13, 1, 40, 0, 50, 14],
  '3659':  [7, 4, 3, 1, 2, 0, 35, 14],
  '3700':  [13, 1, 3, 2, 1, 0, 52, 16],
  '3702':  [13, 1, 3, 8, 7, 0, 52, 22],
  '3937':  [18, 1, 3, 2, 0, 0, 50, 16],
  '32524': [14, 1, 2, 7, 7, 0, 46, 14],
  '94925': [17, 2, 5, 1, 16, 0, 50, 16]
};

const _v0 = new THREE.Vector3();
const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _torque = new THREE.Vector3();
const _q0 = new THREE.Quaternion();
const _up = new THREE.Vector3(0, 1, 0);

// One stud is 8 mm. A module-1 spur has a pitch diameter of N mm.
const MODULE = 1 / 8;
const STUD_CM = 0.8;
const PRESSURE = Math.PI / 9;
export const BACKLASH = Math.PI / 120;
export function pitchRadius(teeth) {
  if (wasmReady && typeof engine.eb_tm_pitch_mm === 'function') {
    const d = engine.eb_tm_pitch_mm(teeth >>> 0);
    if (d > 0 && Number.isFinite(d)) return d / 16;
  }
  return teeth * MODULE * 0.5;
}

// Reduced coordinates about bearing axes. Inertias include the coupled
// load, in N cm s². A locked shaft can be a prescribed-speed driver.
function shaft(inertia = 0.001) {
  return { angle: 0, omega: 0, inertia, locked: false, blocked: false, reaction: 0 };
}
function mobility(s) { return s.locked || s.blocked ? 0 : 1 / s.inertia; }
function drive(s, torque, dt) { s.omega += torque * dt * mobility(s); }
function servo(s, speed, limit, dt) {
  const maxJ = limit * dt;
  const j = Math.max(-maxJ, Math.min(maxJ, (speed - s.omega) * s.inertia));
  s.omega += j * mobility(s);
  if (s.blocked) s.reaction -= j;
  return j;
}

/**
 * Involute contact along the common tangent of the two base circles.
 * The normal impulse acts on BOTH inertias. Its two moment arms are
 * proportional to tooth counts, independently of stiffness or damping.
 */
export class GearMesh {
  constructor(teethA = 8, teethB = 24, a = shaft(), b = shaft()) {
    this.a = a;
    this.b = b;
    this.radiusA = pitchRadius(teethA);
    this.radiusB = pitchRadius(teethB);
    this.armA = this.radiusA * STUD_CM * Math.cos(PRESSURE);
    this.armB = this.radiusB * STUD_CM * Math.cos(PRESSURE);
    this.phase = this.armA * a.angle + this.armB * b.angle;
    this.backlash = BACKLASH;
    this.stiffness = 18000; // N/cm along the line of action
    this.torqueA = this.torqueB = this.force = 0;
    this.jammed = false;
  }

  // Test the nip (a segment spanning the face width) in the foreign
  // brick's local frame. A bounding sphere alone gives false jams on rods.
  blockedBy(body, aPosition, bPosition, axis) {
    _v0.lerpVectors(aPosition, bPosition, this.radiusA / (this.radiusA + this.radiusB));
    return GearMesh.obstructed(body, _v0, axis);
  }

  static obstructed(body, point, axis) {
    if (!body?.half || !body.p) return false;
    _v0.subVectors(point, body.p);
    if (_v0.lengthSq() > (body.rad + 0.4) ** 2) return false;
    _v1.copy(axis);
    if (body.q) {
      _q0.copy(body.q).conjugate();
      _v0.applyQuaternion(_q0);
      _v1.applyQuaternion(_q0);
    }
    let near = -0.22, far = 0.22;
    for (let k = 0; k < 3; k++) {
      const d = _v1.getComponent(k), p = _v0.getComponent(k);
      const edge = body.half[k] + MODULE;
      if (Math.abs(d) < 1e-10) {
        if (Math.abs(p) > edge) return false;
      } else {
        const t = -p / d, span = edge / Math.abs(d);
        near = Math.max(near, t - span);
        far = Math.min(far, t + span);
        if (near > far) return false;
      }
    }
    return true;
  }

  solve(dt) {
    this.torqueA = this.torqueB = this.force = 0;
    const { a, b, armA, armB } = this;
    if (this.jammed) {
      // Inelastic tooth lock. Reaction impulse goes into the obstruction
      // and the frame, independently of the transmission's speed ratio.
      this.torqueA = -a.omega * a.inertia / dt;
      this.torqueB = -b.omega * b.inertia / dt;
      a.omega = b.omega = 0;
      return;
    }
    const invMass = armA * armA * mobility(a) + armB * armB * mobility(b);
    if (!invMass) return;
    const x = armA * a.angle + armB * b.angle - this.phase;
    const v = armA * a.omega + armB * b.omega;
    const gap = armA * this.backlash;
    const predicted = x + dt * v;
    if (Math.abs(x) <= gap && Math.abs(predicted) <= gap) return;
    const side = Math.sign(Math.abs(predicted) > gap ? predicted : x);
    const penetration = side * x - gap;
    // Implicit Kelvin-Voigt solve. Shorten the contact interval to the
    // fraction AFTER closing the free play. Neither flank can pull.
    const h = penetration < 0 ? Math.max(0, dt + penetration / (side * v)) : dt;
    const k = this.stiffness;
    const damp = 2 * Math.sqrt(k / invMass);
    const c = damp + k * h;
    const normal = Math.max(0, h * (k * Math.max(0, penetration) + c * side * v) / (1 + h * c * invMass));
    const impulse = -side * normal;
    const da = impulse * armA * mobility(a), db = impulse * armB * mobility(b);
    // Integrators advance using the new velocities. Preserve the angle
    // swept at the old velocity before the flank touched.
    a.angle -= da * (dt - h);
    b.angle -= db * (dt - h);
    a.omega += da;
    b.omega += db;
    this.force = impulse / dt;
    this.torqueA = this.force * armA;
    this.torqueB = this.force * armB;
  }

  step(dt, torqueA = 0, torqueB = 0) {
    if (!(dt > 0)) return;
    const steps = Math.ceil(dt * 240), h = dt / steps;
    for (let i = 0; i < steps; i++) {
      drive(this.a, torqueA, h);
      drive(this.b, torqueB, h);
      this.solve(h);
      this.a.angle += h * this.a.omega;
      this.b.angle += h * this.b.omega;
    }
  }
}

// A 24T friction clutch transmits equal/opposite angular impulses through
// its rim and its axle. Slipping changes their relative angle permanently.
export class SlipClutch24 {
  constructor(hub = shaft(), rim = shaft()) {
    this.hub = hub;
    this.rim = rim;
    this.limit = 3.2;
    this.torque = 0;
    this.slipping = false;
  }
  solve(dt) {
    const { hub, rim, limit } = this;
    const invI = mobility(hub) + mobility(rim);
    const delta = hub.omega - rim.omega;
    const demand = invI ? delta / (dt * invI) : Math.sign(delta) * limit;
    this.torque = Math.min(limit, Math.max(-limit, demand));
    this.slipping = invI ? Math.abs(demand) > limit : delta !== 0;
    drive(hub, -this.torque, dt);
    drive(rim, this.torque, dt);
  }
  step(dt, driveTorque = 0, loadTorque = 0) {
    if (!(dt > 0)) return;
    drive(this.hub, driveTorque, dt);
    drive(this.rim, loadTorque, dt);
    this.solve(dt);
    this.hub.angle += this.hub.omega * dt;
    this.rim.angle += this.rim.omega * dt;
  }
}

export class WormGear {
  constructor() {
    this.input = shaft();
    this.output = shaft();
    this.ratio = -24; // 4716, one start
  }
  step(dt, inputTorque = 0, outputTorque = 0) {
    if (!(dt > 0)) return;
    const { input, output, ratio } = this;
    const inertia = input.inertia + output.inertia / (ratio * ratio);
    const free = input.omega + dt * inputTorque / inertia;
    const load = dt * outputTorque / (ratio * inertia);
    // Static friction absorbs all reverse drive. A resisting load can
    // stall the worm, but the wheel cannot accelerate or reverse it.
    if (!input.locked) input.omega = Math.sign(free) * Math.max(0, Math.abs(free) + Math.min(0, Math.sign(free) * load));
    if (output.locked) input.omega = 0;
    output.omega = input.omega ? input.omega / ratio : 0;
    input.angle += input.omega * dt;
    output.angle += output.omega * dt;
  }
}

// A three-bevel open differential. Project the velocity error along
// J = [-2,1,1], which gives equal output torques even on unequal loads.
export function solveDifferential(carrier, left, right) {
  const c = mobility(carrier), l = mobility(left), r = mobility(right);
  const invI = 4 * c + l + r;
  if (!invI) return;
  const j = (2 * carrier.omega - left.omega - right.omega) / invI;
  left.omega += j * l;
  right.omega += j * r;
  carrier.omega -= 2 * j * c;
}

export function rackTravel(teeth, angle) { return pitchRadius(teeth) * angle; }

export function pistonPosition(angle, crank = 0.75, rod = 2.5) {
  if (wasmReady && typeof engine.eb_tm_piston === 'function') {
    const slot = wasmBuf('tm_piston', Float64Array, 4);
    if (slot && engine.eb_tm_piston(angle, 0, crank, rod, 0, slot.ptr, 4)) {
      const out = wasmBuf('tm_piston', Float64Array, 4).view[0];
      if (Number.isFinite(out)) return out;
    }
  }
  const offset = crank * Math.sin(angle);
  return crank * Math.cos(angle) + Math.sqrt(rod * rod - offset * offset);
}

function extrude(shape, width) {
  return new THREE.ExtrudeGeometry(shape, { depth: width, bevelEnabled: false, curveSegments: 8 })
    .translate(0, 0, -width / 2);
}

// Sample both flanks from the involute of the base circle. Tooth thickness
// at pitch is half a circular pitch less the running clearance.
function gearGeometry(teeth, phase = 0, bevel = false) {
  const radius = pitchRadius(teeth), base = radius * Math.cos(PRESSURE);
  const root = radius - 1.25 * MODULE, tip = radius + MODULE;
  const shape = new THREE.Shape();
  const half = Math.PI / (2 * teeth) + Math.tan(PRESSURE) - PRESSURE - 0.004 / radius;
  const start = Math.max(root, base);
  for (let tooth = 0; tooth < teeth; tooth++) {
    const theta = phase + 2 * Math.PI * tooth / teeth;
    for (let side = -1; side <= 1; side += 2) {
      for (let j = 0; j <= 6; j++) {
        const k = side === -1 ? j : 6 - j;
        const r = k === 0 ? root : start + (tip - start) * (k - 1) / 5;
        const u = Math.sqrt(Math.max(0, (r / base) ** 2 - 1));
        const angle = theta + side * (half - u + Math.atan(u));
        const x = r * Math.cos(angle), y = r * Math.sin(angle);
        if (tooth === 0 && side === -1 && j === 0) shape.moveTo(x, y);
        else if (k !== 1 || start !== root) shape.lineTo(x, y);
      }
    }
  }
  shape.closePath();
  const axle = new THREE.Path();
  for (let i = 0; i < 4; i++) {
    const c = Math.cos(i * Math.PI / 2), s = Math.sin(i * Math.PI / 2);
    if (!i) axle.moveTo(0.09, -0.09);
    axle.lineTo(0.23 * c + 0.09 * s, 0.23 * s - 0.09 * c);
    axle.lineTo(0.23 * c - 0.09 * s, 0.23 * s + 0.09 * c);
    axle.lineTo(0.09 * (c - s), 0.09 * (s + c));
  }
  shape.holes.push(axle);
  if (teeth >= 16) {
    const count = Math.floor(teeth / 4);
    for (let i = 0; i < count; i++) {
      const a = i * 2 * Math.PI / count;
      const hole = new THREE.Path();
      hole.absarc(radius * 0.61 * Math.cos(a), radius * 0.61 * Math.sin(a), 0.18, 0, Math.PI * 2, true);
      shape.holes.push(hole);
    }
  }
  const geo = extrude(shape, bevel ? 0.32 : 0.55);
  if (bevel) {
    // Equal tooth counts on perpendicular shafts give 45° pitch cones.
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const scale = 1 + pos.getZ(i) / radius;
      pos.setXY(i, pos.getX(i) * scale, pos.getY(i) * scale);
    }
    geo.computeVertexNormals();
  }
  return geo;
}

function rackGeometry() {
  const s = new THREE.Shape(), pitch = Math.PI * MODULE;
  const taper = MODULE * Math.tan(PRESSURE);
  s.moveTo(-2, -0.42);
  for (let i = -5; i < 5; i++) {
    const x = (i + 0.5) * pitch;
    s.lineTo(x - pitch * 0.25 - taper, -MODULE);
    s.lineTo(x - pitch * 0.25 + taper, MODULE);
    s.lineTo(x + pitch * 0.25 - taper, MODULE);
    s.lineTo(x + pitch * 0.25 + taper, -MODULE);
  }
  s.lineTo(2, -0.42);
  return extrude(s, 0.46);
}

function wormGeometry() {
  // Single-start helical ridge along X. Axial lead = one circular pitch.
  const vertices = [], indices = [];
  for (let i = 0; i <= 160; i++) {
    const theta = i * Math.PI / 16;
    for (let k = 0; k < 4; k++) {
      const r = k === 0 || k === 3 ? 0.36 : 0.61;
      const dx = (k < 2 ? -1 : 1) * (0.094 - (r - 0.5) * Math.tan(PRESSURE));
      vertices.push((i - 80) * Math.PI * MODULE / 32 + dx, r * Math.cos(theta), -r * Math.sin(theta));
      if (i && k) {
        const j = i * 4 + k;
        indices.push(j - 5, j, j - 1, j - 5, j - 4, j);
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Parse any LDraw design ID (e.g. '3001', '3062b', '003238a', 's12a') into
 * Blood `eb_catalog_resolve(designNum, variantHash, ...)` arguments.
 */
export function parseDesignId(id) {
  const s = String(id).trim().toLowerCase();
  const m = s.match(/^(\d+)(.*)$/);
  const designNum = m ? (parseInt(m[1], 10) >>> 0) : 0;
  const suffix = m ? m[2] : s;
  let variantHash = 0;
  if (suffix.length > 0) {
    let h = 2166136261 >>> 0;
    for (let i = 0; i < suffix.length; i++) {
      h ^= suffix.charCodeAt(i);
      h = Math.imul(h, 16777619) >>> 0;
    }
    variantHash = h >>> 0;
  }
  return { designNum, variantHash };
}

/**
 * Resolve an LDraw design ID, Int32Array(8), or partial spec object into a canonical
 * spec carrying both compact (`h`, `p0`, `p1`) and verbose (`h_plates`, `param0`, `param1`) keys.
 */
export function resolvePartSpec(input) {
  if (input && typeof input === 'object' && !Array.isArray(input) && !(input instanceof Int32Array)) {
    const kind = (input.kind ?? 0) | 0;
    const w = Math.max(1, (input.w ?? 1) | 0);
    const hPlates = Math.max(1, (input.h_plates ?? input.h ?? 3) | 0);
    const l = Math.max(1, (input.l ?? 1) | 0);
    const p0 = (input.param0 ?? input.p0 ?? 0) | 0;
    const p1 = (input.param1 ?? input.p1 ?? 0) | 0;
    const densityX100 = Math.max(1, (input.density_x100 ?? Math.round((input.density ?? 0.5) * 100)) | 0);
    const clutchNX10 = Math.max(1, (input.clutch_n_x10 ?? Math.round((input.clutch ?? 1.5) * 10)) | 0);
    return {
      id: input.id ?? String(input.designNum ?? kind),
      designNum: input.designNum ?? 0,
      variantHash: input.variantHash ?? 0,
      kind, w, h: hPlates, h_plates: hPlates, l,
      p0, param0: p0, p1, param1: p1,
      density_x100: densityX100, density: densityX100 / 100,
      clutch_n_x10: clutchNX10, clutch: clutchNX10 / 10
    };
  }

  if (Array.isArray(input) || input instanceof Int32Array) {
    return resolvePartSpec({
      kind: input[0], w: input[1], h_plates: input[2], l: input[3],
      param0: input[4], param1: input[5], density_x100: input[6], clutch_n_x10: input[7]
    });
  }

  const id = String(input ?? '3001').trim();
  const { designNum, variantHash } = parseDesignId(id);
  if (wasmReady && typeof engine.eb_catalog_resolve === 'function') {
    const slot = wasmBuf('mech_spec', Int32Array, 8);
    if (engine.eb_catalog_resolve(designNum, variantHash, slot.ptr, 8)) {
      const out = wasmBuf('mech_spec', Int32Array, 8).view;
      return resolvePartSpec({
        id, designNum, variantHash,
        kind: out[0], w: out[1], h_plates: out[2], l: out[3],
        param0: out[4], param1: out[5], density_x100: out[6], clutch_n_x10: out[7]
      });
    }
  }
  const fb = FALLBACK_SPECS[id.toLowerCase()] || FALLBACK_SPECS['3001'];
  return resolvePartSpec({
    id, designNum, variantHash,
    kind: fb[0], w: fb[1], h_plates: fb[2], l: fb[3],
    param0: fb[4], param1: fb[5], density_x100: fb[6], clutch_n_x10: fb[7]
  });
}

function toVec3Array(v, fallback) {
  if (!v) return [fallback[0], fallback[1], fallback[2]];
  if (Array.isArray(v) || ArrayBuffer.isView(v)) return [Number(v[0]) || 0, Number(v[1]) || 0, Number(v[2]) || 0];
  return [Number(v.x) || 0, Number(v.y) || 0, Number(v.z) || 0];
}

function normalizeAxis(a, fallback) {
  const v = toVec3Array(a, fallback);
  const len = Math.hypot(v[0], v[1], v[2]);
  if (len < 1e-8) return [fallback[0], fallback[1], fallback[2]];
  return [v[0] / len, v[1] / len, v[2] / len];
}

function resolveJointType(t) {
  if (typeof t === 'number') return t | 0;
  if (typeof t === 'string' && t in JOINT_NAME_MAP) return JOINT_NAME_MAP[t];
  return JOINT_TYPE.CLUTCH;
}

function normalizeHullData(raw, spec) {
  const defaultHx = Math.max(0.25, spec.w * 0.5);
  const defaultHy = Math.max(0.15, spec.h_plates * PL * 0.5);
  const defaultHz = Math.max(0.25, spec.l * 0.5);
  const fallbackAabb = new Float64Array([-defaultHx, -defaultHy, -defaultHz, defaultHx, defaultHy, defaultHz]);
  const fallbackBoxes = new Float64Array([0, 0, 0, defaultHx, defaultHy, defaultHz, 0]);

  if (!raw) return { aabb: fallbackAabb, boxes: fallbackBoxes, count: 1 };

  // Shape 1: { aabb, boxes: Float64Array, count }
  if (raw.boxes instanceof Float64Array || raw.boxes instanceof Float32Array) {
    const count = raw.count ?? Math.floor(raw.boxes.length / 7);
    if (count > 0) {
      const boxes = raw.boxes instanceof Float64Array
        ? raw.boxes.slice(0, count * 7)
        : Float64Array.from(raw.boxes.subarray(0, count * 7));
      const aabb = raw.aabb && raw.aabb.length >= 6 ? Float64Array.from(raw.aabb.slice(0, 6)) : computeAabbFromBoxes(boxes, count);
      return { aabb, boxes, count };
    }
  }

  // Shape 2: { aabb, boxes: [{ cx, cy, cz, hx, hy, hz, flags }] } or Array of boxes
  const arr = Array.isArray(raw) ? raw : Array.isArray(raw.boxes) ? raw.boxes : null;
  if (arr && arr.length > 0) {
    if (typeof arr[0] === 'number') {
      const count = Math.floor(arr.length / 7);
      const boxes = Float64Array.from(arr.slice(0, count * 7));
      return { aabb: computeAabbFromBoxes(boxes, count), boxes, count };
    }
    const count = Math.min(8, arr.length);
    const boxes = new Float64Array(count * 7);
    for (let i = 0; i < count; i++) {
      const b = arr[i], o = i * 7;
      boxes[o] = b.c ? b.c[0] : (b.cx ?? b.x ?? 0);
      boxes[o + 1] = b.c ? b.c[1] : (b.cy ?? b.y ?? 0);
      boxes[o + 2] = b.c ? b.c[2] : (b.cz ?? b.z ?? 0);
      boxes[o + 3] = b.h ? b.h[0] : (b.hx ?? b.halfX ?? defaultHx);
      boxes[o + 4] = b.h ? b.h[1] : (b.hy ?? b.halfY ?? defaultHy);
      boxes[o + 5] = b.h ? b.h[2] : (b.hz ?? b.halfZ ?? defaultHz);
      boxes[o + 6] = b.flags ?? 0;
    }
    const aabb = raw.aabb && raw.aabb.length >= 6 ? Float64Array.from(raw.aabb.slice(0, 6)) : computeAabbFromBoxes(boxes, count);
    return { aabb, boxes, count };
  }

  // Shape 3: raw Float64Array(count * 7)
  if (raw instanceof Float64Array || raw instanceof Float32Array) {
    const count = Math.floor(raw.length / 7);
    if (count > 0) {
      const boxes = Float64Array.from(raw.subarray(0, count * 7));
      return { aabb: computeAabbFromBoxes(boxes, count), boxes, count };
    }
  }

  return { aabb: fallbackAabb, boxes: fallbackBoxes, count: 1 };
}

function computeAabbFromBoxes(boxes, count) {
  const aabb = new Float64Array([1e9, 1e9, 1e9, -1e9, -1e9, -1e9]);
  for (let i = 0; i < count; i++) {
    const o = i * 7;
    const cx = boxes[o], cy = boxes[o + 1], cz = boxes[o + 2];
    const hx = boxes[o + 3], hy = boxes[o + 4], hz = boxes[o + 5];
    if (cx - hx < aabb[0]) aabb[0] = cx - hx;
    if (cy - hy < aabb[1]) aabb[1] = cy - hy;
    if (cz - hz < aabb[2]) aabb[2] = cz - hz;
    if (cx + hx > aabb[3]) aabb[3] = cx + hx;
    if (cy + hy > aabb[4]) aabb[4] = cy + hy;
    if (cz + hz > aabb[5]) aabb[5] = cz + hz;
  }
  return aabb;
}

function normalizePortData(raw) {
  if (!raw) return { ports: new Float64Array(0), count: 0 };

  if (raw.ports instanceof Float64Array || raw.ports instanceof Float32Array) {
    const count = raw.count ?? Math.floor(raw.ports.length / 8);
    const ports = raw.ports instanceof Float64Array
      ? raw.ports.slice(0, count * 8)
      : Float64Array.from(raw.ports.subarray(0, count * 8));
    return { ports, count };
  }

  if (raw instanceof Float64Array || raw instanceof Float32Array) {
    const count = Math.floor(raw.length / 8);
    return { ports: Float64Array.from(raw.subarray(0, count * 8)), count };
  }

  const arr = Array.isArray(raw) ? raw : Array.isArray(raw.ports) ? raw.ports : null;
  if (arr && arr.length > 0) {
    if (typeof arr[0] === 'number') {
      const count = Math.floor(arr.length / 8);
      return { ports: Float64Array.from(arr.slice(0, count * 8)), count };
    }
    const count = Math.min(64, arr.length);
    const ports = new Float64Array(count * 8);
    for (let i = 0; i < count; i++) {
      const p = arr[i], o = i * 8;
      ports[o] = p.p ? p.p[0] : (p.px ?? p.x ?? 0);
      ports[o + 1] = p.p ? p.p[1] : (p.py ?? p.y ?? 0);
      ports[o + 2] = p.p ? p.p[2] : (p.pz ?? p.z ?? 0);
      ports[o + 3] = p.d ? p.d[0] : (p.dx ?? p.nx ?? 0);
      ports[o + 4] = p.d ? p.d[1] : (p.dy ?? p.ny ?? 1);
      ports[o + 5] = p.d ? p.d[2] : (p.dz ?? p.nz ?? 0);
      ports[o + 6] = p.portType ?? p.type ?? 0;
      ports[o + 7] = p.param ?? 0;
    }
    return { ports, count };
  }

  return { ports: new Float64Array(0), count: 0 };
}

function queryBloodHull(spec) {
  if (wasmReady && typeof engine.eb_part_bounds_hull === 'function') {
    const aabbSlot = wasmBuf('mech_aabb', Float64Array, 6);
    const boxSlot = wasmBuf('mech_boxes', Float64Array, 56);
    const cnt = engine.eb_part_bounds_hull(
      spec.kind, spec.w, spec.h_plates, spec.l, spec.param0, spec.param1,
      aabbSlot.ptr, 6, boxSlot.ptr, 56
    ) >>> 0;
    if (cnt > 0 && cnt <= 8) {
      const aabb = wasmBuf('mech_aabb', Float64Array, 6).view.slice(0, 6);
      const boxes = wasmBuf('mech_boxes', Float64Array, 56).view.slice(0, cnt * 7);
      return { aabb, boxes, count: cnt };
    }
  }
  return null;
}

function queryBloodPorts(spec) {
  if (wasmReady && typeof engine.eb_part_ports === 'function') {
    const pSlot = wasmBuf('mech_ports', Float64Array, 512);
    const cnt = engine.eb_part_ports(
      spec.kind, spec.w, spec.h_plates, spec.l, spec.param0, spec.param1,
      pSlot.ptr, 512
    ) >>> 0;
    if (cnt > 0 && cnt <= 64) {
      const ports = wasmBuf('mech_ports', Float64Array, 512).view.slice(0, cnt * 8);
      return { ports, count: cnt };
    }
  }
  return null;
}

function safeCallGetGeometry(spec, colorIdx, lod = 1) {
  try {
    if (typeof getPartGeometry === 'function') {
      const g = getPartGeometry(spec, colorIdx, lod);
      if (g && g.isBufferGeometry) return g;
    }
  } catch {
    // Fallback below if sdf_mesh geometry isn't ready in compat mode.
  }
  const w = Math.max(0.5, spec.w - 0.03);
  const h = Math.max(0.25, spec.h_plates * PL - 0.02);
  const l = Math.max(0.5, spec.l - 0.03);
  return new THREE.BoxGeometry(w, h, l);
}

function safeCallGetHull(spec) {
  try {
    if (typeof getPartHull === 'function') {
      const raw = getPartHull(spec);
      if (raw) return normalizeHullData(raw, spec);
    }
  } catch {
    // Fall back to direct Blood WASM hull query.
  }
  return normalizeHullData(queryBloodHull(spec), spec);
}

function safeCallGetPorts(spec) {
  try {
    if (typeof getPartPorts === 'function') {
      const raw = getPartPorts(spec);
      if (raw) return normalizePortData(raw);
    }
  } catch {
    // Fall back to direct Blood WASM port query.
  }
  return normalizePortData(queryBloodPorts(spec));
}

export class MechanismWorld {
  constructor(game) {
    this.game = game || null;
    this.scene = game?.view?.scene || game?.scene || null;
    this.world = game?.world || null;

    this.bricks = [];
    this.joints = [];
    this.displays = [];
    this.geometries = new Map();
    this.showDebug = false;
    this._materials = new Map();
    this._debugBoxMat = new THREE.LineBasicMaterial({ color: 0x39ff7a, transparent: true, opacity: 0.9 });
    this._debugPinGeo = new THREE.SphereGeometry(0.11, 8, 6);
    this._debugPortMats = PORT_COLORS.map(c => new THREE.MeshBasicMaterial({ color: c }));
    this._debugDirMats = PORT_COLORS.map(c => new THREE.LineBasicMaterial({ color: c }));

    this.rootGroup = new THREE.Group();
    this.rootGroup.name = 'EverbrickMechanisms';
    this.debugGroup = new THREE.Group();
    this.debugGroup.name = 'EverbrickMechanismsDebug';
    this.debugGroup.visible = false;

    if (this.scene) {
      this.scene.add(this.rootGroup);
      this.scene.add(this.debugGroup);
    }

    this.stats = {
      bodies: 0,
      activeJoints: 0,
      brokenJoints: 0,
      contacts: 0,
      lastStepMs: 0
    };
  }

  _getMaterial(colorIdx, geo) {
    const idx = ((colorIdx ?? 0) | 0);
    const entry = COLORS[idx] || COLORS[0];
    const hex = entry[1];
    const isGlow = !!entry[2];
    const hasVertColors = !!geo.attributes?.color;
    const hasAux = !!geo.attributes?.aX;

    // If geometry matches Everbrick's `partMat` vertex attributes (`color` + `aX`) AND is pre-colored,
    // use `partMat` directly; otherwise use an ABS clearcoat material tinted by `hex` so vertex tinting shines.
    if (hasVertColors && hasAux && this._looksPreColored(geo.attributes.color)) {
      return partMat;
    }

    const key = `${idx}:${hasVertColors ? 1 : 0}:${isGlow ? 1 : 0}`;
    let mat = this._materials.get(key);
    if (!mat) {
      mat = new THREE.MeshPhysicalMaterial({
        color: hex,
        vertexColors: hasVertColors,
        roughness: isGlow ? 0.16 : 0.22,
        metalness: 0.0,
        clearcoat: 0.84,
        clearcoatRoughness: 0.12,
        reflectivity: 0.7,
        envMapIntensity: 1.18,
        emissive: isGlow ? new THREE.Color(hex) : new THREE.Color(0x000000),
        emissiveIntensity: isGlow ? 0.65 : 0.0
      });
      this._materials.set(key, mat);
    }
    return mat;
  }

  _looksPreColored(colorAttr) {
    // Neutral tint arrays have R==G==B across sampled vertices; pre-colored LEGO meshes vary across RGB channels.
    const step = Math.max(1, Math.floor(colorAttr.count / 16));
    for (let i = 0; i < colorAttr.count; i += step) {
      const r = colorAttr.getX(i), g = colorAttr.getY(i), b = colorAttr.getZ(i);
      if (Math.abs(r - g) > 0.04 || Math.abs(g - b) > 0.04) return true;
    }
    return false;
  }

  _buildDebugNode(hull, ports) {
    const g = new THREE.Group();
    // Green wireframe for each compound hull sub-box
    for (let i = 0; i < hull.count; i++) {
      const o = i * 7;
      const cx = hull.boxes[o], cy = hull.boxes[o + 1], cz = hull.boxes[o + 2];
      const hx = hull.boxes[o + 3], hy = hull.boxes[o + 4], hz = hull.boxes[o + 5];
      const boxGeo = new THREE.BoxGeometry(hx * 2, hy * 2, hz * 2);
      const edges = new THREE.EdgesGeometry(boxGeo);
      boxGeo.dispose();
      const wire = new THREE.LineSegments(edges, this._debugBoxMat);
      wire.position.set(cx, cy, cz);
      g.add(wire);
    }
    // Color-coded port pins & direction ticks
    for (let i = 0; i < ports.count; i++) {
      const o = i * 8;
      const px = ports.ports[o], py = ports.ports[o + 1], pz = ports.ports[o + 2];
      const dx = ports.ports[o + 3], dy = ports.ports[o + 4], dz = ports.ports[o + 5];
      const pType = Math.max(0, Math.min(PORT_COLORS.length - 1, Math.round(ports.ports[o + 6])));

      const pin = new THREE.Mesh(this._debugPinGeo, this._debugPortMats[pType]);
      pin.position.set(px, py, pz);
      g.add(pin);

      const lineGeo = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(px, py, pz),
        new THREE.Vector3(px + dx * 0.42, py + dy * 0.42, pz + dz * 0.42)
      ]);
      g.add(new THREE.Line(lineGeo, this._debugDirMats[pType]));
    }
    return g;
  }

  /**
   * Create a rigid-body brick backed by Blood SDF mesh, compound multi-box hull, and mechanical ports.
   */
  addBrick(specInput, colorIdx = 0, pos = [0, 0, 0], quat = null, opts = { isStatic: false, mass: undefined }) {
    const spec = resolvePartSpec(specInput);
    const isStatic = !!opts?.isStatic;
    const hull = safeCallGetHull(spec);
    const ports = safeCallGetPorts(spec);
    let geo;
    if (spec.kind === 17 && spec.param0 >= 8 && spec.param0 <= 40) {
      const key = 'spur-' + spec.param0 + '-' + (opts?.toothPhase || 0);
      geo = this.geometries.get(key);
      if (!geo) {
        geo = gearGeometry(spec.param0, opts?.toothPhase || 0);
        this.geometries.set(key, geo);
      }
    } else geo = safeCallGetGeometry(spec, colorIdx, opts?.lod ?? 1);
    const mat = this._getMaterial(colorIdx, geo);

    const hx = Math.max(0.18, (hull.aabb[3] - hull.aabb[0]) * 0.5);
    const hy = Math.max(0.12, (hull.aabb[4] - hull.aabb[1]) * 0.5);
    const hz = Math.max(0.18, (hull.aabb[5] - hull.aabb[2]) * 0.5);

    const estMass = Math.max(0.25, spec.w * (spec.h_plates / 3) * spec.l * Math.max(0.15, spec.density));
    const mass = isStatic ? 0 : (opts?.mass > 0 ? opts.mass : estMass);

    const pArr = toVec3Array(pos, [0, 0, 0]);
    const body = new Body(
      new THREE.Vector3(pArr[0], pArr[1], pArr[2]),
      isStatic ? 1e9 : mass,
      [hx, hy, hz],
      boxPts(hx, hy, hz)
    );
    if (quat) {
      if (quat.isQuaternion) body.q.copy(quat);
      else if (Array.isArray(quat) || ArrayBuffer.isView(quat)) body.q.set(quat[0], quat[1], quat[2], quat[3]);
      else body.q.set(quat.x || 0, quat.y || 0, quat.z || 0, quat.w ?? 1);
      body.q.normalize();
    }
    body.e = opts?.restitution ?? 0.22;
    body.mu = opts?.friction ?? 0.6;
    body.asleep = isStatic;
    body.canSleep = !isStatic && (opts?.canSleep ?? true);

    const mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.position.copy(body.p);
    mesh.quaternion.copy(body.q);
    this.rootGroup.add(mesh);

    let debugNode = null;
    if (this.showDebug) {
      debugNode = this._buildDebugNode(hull, ports);
      debugNode.position.copy(body.p);
      debugNode.quaternion.copy(body.q);
      this.debugGroup.add(debugNode);
    }

    const idx = this.bricks.length;
    const record = {
      idx,
      index: idx,
      spec,
      colorIdx,
      colorHex: (COLORS[colorIdx] || COLORS[0])[1],
      body,
      isStatic,
      mass,
      mesh,
      shaft: null,
      mounted: false,
      hull,
      ports,
      debugNode,
      label: opts?.label || spec.id || ''
    };
    this.bricks.push(record);
    this.stats.bodies = this.bricks.length;
    return record;
  }

  /**
   * Register any of the 7 Blood WASM mechanical joint types between two mechanism bricks
   * (or between brick A and the world when `bodyBIdx === -1`).
   */
  addJoint(bodyAIdx, bodyBIdx, jointCfg = {}) {
    const ia = typeof bodyAIdx === 'object' && bodyAIdx !== null ? bodyAIdx.idx : (bodyAIdx | 0);
    const ib = bodyBIdx === -1 || bodyBIdx === null || bodyBIdx === undefined
      ? -1
      : (typeof bodyBIdx === 'object' ? bodyBIdx.idx : (bodyBIdx | 0));

    const type = resolveJointType(jointCfg.type);
    const defaultAxis = (type === JOINT_TYPE.CLUTCH || type === JOINT_TYPE.BALL) ? [0, 1, 0] : [0, 0, 1];
    const anchorA = toVec3Array(jointCfg.anchorA, [0, 0, 0]);
    const anchorB = toVec3Array(jointCfg.anchorB, [0, 0, 0]);
    const axisA = normalizeAxis(jointCfg.axisA, defaultAxis);
    const axisB = normalizeAxis(jointCfg.axisB, axisA);

    let param0 = jointCfg.param0;
    let param1 = jointCfg.param1;
    if (param0 === undefined) {
      if (type === JOINT_TYPE.CLUTCH) {
        const brickA = this.bricks[ia];
        param0 = Math.max(4.0, (brickA?.spec?.clutch || 1.5) * 6.0);
      } else if (type === JOINT_TYPE.FRICTION_PIN) {
        param0 = 2.0;
      } else if (type === JOINT_TYPE.HINGE) {
        param0 = -Math.PI * 0.5;
      } else if (type === JOINT_TYPE.BALL) {
        param0 = Math.PI * 0.35;
      } else if (type === JOINT_TYPE.GEAR_MESH) {
        param0 = this.bricks[ia]?.spec.kind === 17 ? this.bricks[ia].spec.param0 : 8;
      } else if (type === JOINT_TYPE.MOTOR_HUB) {
        param0 = 6.0;
      } else {
        param0 = 0;
      }
    }
    if (param1 === undefined) {
      if (type === JOINT_TYPE.HINGE) param1 = Math.PI * 0.5;
      else if (type === JOINT_TYPE.GEAR_MESH) param1 = this.bricks[ib]?.spec.kind === 17 ? this.bricks[ib].spec.param0 : 24;
      else if (type === JOINT_TYPE.MOTOR_HUB) param1 = 60.0;
      else param1 = 0;
    }

    const active = jointCfg.active !== false;
    const joint = {
      idx: this.joints.length,
      bodyA: ia,
      bodyB: ib,
      anchorA,
      anchorB,
      axisA,
      axisB,
      type,
      param0: Number(param0) || 0,
      param1: Number(param1) || 0,
      flags: active ? 1 : 0,
      lastImpulse: 0,
      angle: Number(jointCfg.angle) || 0,
      broken: false
    };
    if (type === JOINT_TYPE.GEAR_MESH && param0 > 0 && param1 > 0 && this.bricks[ia] && this.bricks[ib]) {
      const a = this._gearShaft(this.bricks[ia], axisA, param0);
      const b = this._gearShaft(this.bricks[ib], axisB, param1);
      joint.mesh = new GearMesh(param0, param1, a, b);
    }
    this.joints.push(joint);
    return joint;
  }

  _gearShaft(brick, axis, teeth) {
    if (brick.shaft) return brick.shaft;
    // Solid disk plus the reflected inertia of the attached axle and hub.
    const s = shaft(0.001 + 0.0005 * brick.mass * (pitchRadius(teeth) * STUD_CM) ** 2);
    s.locked = brick.isStatic;
    s.localAxis = new THREE.Vector3().fromArray(axis);
    s.axis = new THREE.Vector3();
    brick.shaft = s;
    return s;
  }

  _obstructed(joint) {
    const a = this.bricks[joint.bodyA], b = this.bricks[joint.bodyB];
    const pa = a.body.p, pb = b.body.p, axis = a.shaft.axis;
    const m = joint.mesh;
    const loose = this.game?.loose;
    for (let k = 0; k < (loose?.length || 0); k++) {
      const item = loose[k];
      if (item.got || !m.blockedBy(item.b, pa, pb, axis)) continue;
      const body = item.b;
      if (!m.jammed && body.impulse && body.invI && body.m > 0 && a.mass + b.mass > 0) {
        // The two pitch surfaces move in the same tangent direction.
        // Transfer their incident momentum to the loose brick before
        // the frame absorbs the remaining angular impulse.
        _v0.lerpVectors(pa, pb, m.radiusA / (m.radiusA + m.radiusB));
        _v2.crossVectors(axis, _v1.subVectors(pb, pa)).normalize();
        _v1.subVectors(_v0, body.p).cross(_v2);
        const speed = body.v.dot(_v2) + body.w.dot(_v1);
        const total = a.mass + b.mass;
        const incident = (a.mass * m.radiusA * m.a.omega - b.mass * m.radiusB * m.b.omega) / total;
        if (incident * (incident - speed) > 0) {
          // A disk's effective tangential mass is I/r² = m/2.
          const invMass = 2 / total + 1 / body.m + body.invI(_torque.copy(_v1)).dot(_v1);
          body.impulse(_v2.multiplyScalar((incident - speed) / invMass), _v0);
        }
      }
      return true;
    }
    for (let k = 0; k < this.bricks.length; k++) {
      const other = this.bricks[k];
      if (other !== a && other !== b && m.blockedBy(other.body, pa, pb, axis)) return true;
    }
    if (this.world?.solid) {
      _v0.lerpVectors(pa, pb, m.radiusA / (m.radiusA + m.radiusB));
      if (this.world.solid(Math.floor(_v0.x), Math.floor(_v0.y / H), Math.floor(_v0.z))) return true;
    }
    return false;
  }

  // Both the native and compatibility paths use this solver for axial
  // spin. Unmounted gears keep the original rigid body's translation.
  _stepGears(dt) {
    for (let i = 0; i < this.bricks.length; i++) {
      const brick = this.bricks[i], s = brick.shaft;
      if (!s) continue;
      s.axis.copy(s.localAxis).applyQuaternion(brick.body.q);
      s.omega = brick.isStatic ? 0 : s.axis.dot(brick.body.w);
      s.before = s.angle;
      s.reaction = 0;
      s.blocked = brick.mounted = false;
    }
    for (let k = 0; k < this.joints.length; k++) {
      const j = this.joints[k];
      if (j.broken || !(j.flags & 1)) continue;
      if (j.mesh) {
        j.mesh.jammed = this._obstructed(j);
        if (j.mesh.jammed) {
          j.mesh.a.reaction -= j.mesh.a.omega * j.mesh.a.inertia;
          j.mesh.b.reaction -= j.mesh.b.omega * j.mesh.b.inertia;
          j.mesh.a.blocked = j.mesh.b.blocked = true;
          j.mesh.a.omega = j.mesh.b.omega = 0;
        }
      } else if (j.type === JOINT_TYPE.MOTOR_HUB || j.type === JOINT_TYPE.FREE_PIN) {
        const a = this.bricks[j.bodyA];
        if (a?.shaft && (j.bodyB === -1 || this.bricks[j.bodyB]?.isStatic) &&
            j.anchorA[0] === 0 && j.anchorA[1] === 0 && j.anchorA[2] === 0) {
          a.mounted = true;
          const support = this.bricks[j.bodyB]?.body;
          a.body.p.fromArray(j.anchorB);
          if (support) a.body.p.applyQuaternion(support.q).add(support.p);
        }
      }
    }
    const steps = Math.ceil(dt * 240), h = dt / steps;
    // Small viscous bearing loss keeps unloaded wheels from coasting
    // indefinitely across the backlash after an impact.
    const drag = Math.exp(-0.08 * h);
    for (let i = 0; i < steps; i++) {
      for (let k = 0; k < this.bricks.length; k++) {
        const brick = this.bricks[k];
        if (brick.mounted) brick.shaft.omega *= drag;
      }
      for (let k = 0; k < this.joints.length; k++) {
        const j = this.joints[k];
        if (j.broken || !(j.flags & 1)) continue;
        if (j.type === JOINT_TYPE.MOTOR_HUB) {
          const s = this.bricks[j.bodyA]?.shaft;
          if (s) j.lastImpulse = Math.abs(servo(s, j.param0, j.param1, h));
        } else if (j.mesh) {
          j.mesh.solve(h);
          j.lastImpulse = Math.max(Math.abs(j.mesh.torqueA), Math.abs(j.mesh.torqueB)) * h;
        }
      }
      for (let k = 0; k < this.bricks.length; k++) {
        const s = this.bricks[k].shaft;
        if (s) s.angle += s.omega * h;
      }
    }
    for (let k = 0; k < this.joints.length; k++) {
      const j = this.joints[k], m = j.mesh;
      if (m?.jammed && !j.broken && (j.flags & 1)) {
        m.torqueA = m.a.reaction / dt;
        m.torqueB = m.b.reaction / dt;
        j.lastImpulse = Math.max(Math.abs(m.a.reaction), Math.abs(m.b.reaction));
      }
    }
    for (let i = 0; i < this.bricks.length; i++) {
      const brick = this.bricks[i], s = brick.shaft;
      if (!s || brick.isStatic) continue;
      const b = brick.body;
      if (brick.mounted) {
        b.v.set(0, 0, 0);
        b.w.copy(s.axis).multiplyScalar(s.omega);
        b.q.multiply(_q0.setFromAxisAngle(s.localAxis, s.angle - s.before)).normalize();
      } else b.w.addScaledVector(s.axis, s.omega - b.w.dot(s.axis));
      if (s.omega) b.asleep = false;
    }
    for (let k = 0; k < this.displays.length; k++) this._advanceDisplay(this.displays[k], dt);
  }

  /**
   * Automatically detect touching stud-clutch, Technic pin, axle, or gear-mesh connections
   * between brick A and brick B using Blood WASM `eb_match_ports`.
   */
  autoSnap(idxA, idxB, tol = 0.45) {
    const ia = typeof idxA === 'object' ? idxA.idx : (idxA | 0);
    const ib = typeof idxB === 'object' ? idxB.idx : (idxB | 0);
    const a = this.bricks[ia], b = this.bricks[ib];
    if (!a || !b || ia === ib) return [];
    if (!a.ports.count || !b.ports.count) return [];

    const created = [];
    if (wasmReady && typeof engine.eb_match_ports === 'function') {
      const maxM = 32;
      const poseASlot = wasmBuf('mech_poseA', Float64Array, 7);
      const poseBSlot = wasmBuf('mech_poseB', Float64Array, 7);
      const pASlot = wasmBuf('mech_portsA', Float64Array, Math.max(8, a.ports.count * 8));
      const pBSlot = wasmBuf('mech_portsB', Float64Array, Math.max(8, b.ports.count * 8));
      const outSlot = wasmBuf('mech_matches', Float64Array, maxM * 6);

      // Re-fetch views/ptrs after all allocations so none are stale on memory growth
      const poseA = wasmBuf('mech_poseA', Float64Array, 7);
      const poseB = wasmBuf('mech_poseB', Float64Array, 7);
      const pA = wasmBuf('mech_portsA', Float64Array, Math.max(8, a.ports.count * 8));
      const pB = wasmBuf('mech_portsB', Float64Array, Math.max(8, b.ports.count * 8));
      const outS = wasmBuf('mech_matches', Float64Array, maxM * 6);

      poseA.view.set([a.body.p.x, a.body.p.y, a.body.p.z, a.body.q.x, a.body.q.y, a.body.q.z, a.body.q.w]);
      poseB.view.set([b.body.p.x, b.body.p.y, b.body.p.z, b.body.q.x, b.body.q.y, b.body.q.z, b.body.q.w]);
      pA.view.set(a.ports.ports.subarray(0, a.ports.count * 8));
      pB.view.set(b.ports.ports.subarray(0, b.ports.count * 8));

      const count = engine.eb_match_ports(
        poseA.ptr, 7, pA.ptr, a.ports.count * 8, a.ports.count,
        poseB.ptr, 7, pB.ptr, b.ports.count * 8, b.ports.count,
        tol, outS.ptr, maxM * 6
      ) >>> 0;

      const out = wasmBuf('mech_matches', Float64Array, maxM * 6).view;
      for (let m = 0; m < Math.min(count, maxM); m++) {
        const o = m * 6;
        const piA = Math.round(out[o]);
        const piB = Math.round(out[o + 1]);
        const jType = Math.round(out[o + 2]);
        const param0 = out[o + 3];
        const param1 = out[o + 4];
        if (piA < 0 || piA >= a.ports.count || piB < 0 || piB >= b.ports.count) continue;

        const dup = this.joints.some(j =>
          !j.broken && (j.flags & 1) &&
          ((j.bodyA === ia && j.bodyB === ib) || (j.bodyA === ib && j.bodyB === ia)) &&
          j.type === jType
        );
        if (dup) continue;

        const oa = piA * 8, ob = piB * 8;
        const joint = this.addJoint(ia, ib, {
          type: jType,
          anchorA: [a.ports.ports[oa], a.ports.ports[oa + 1], a.ports.ports[oa + 2]],
          anchorB: [b.ports.ports[ob], b.ports.ports[ob + 1], b.ports.ports[ob + 2]],
          axisA: [a.ports.ports[oa + 3], a.ports.ports[oa + 4], a.ports.ports[oa + 5]],
          axisB: [b.ports.ports[ob + 3], b.ports.ports[ob + 4], b.ports.ports[ob + 5]],
          param0,
          param1
        });
        created.push(joint);
      }
      return created;
    }

    // Compatibility JS fallback: match closest stud (type 0) to anti-stud (type 1)
    for (let i = 0; i < a.ports.count; i++) {
      const oa = i * 8;
      if (Math.round(a.ports.ports[oa + 6]) !== 0) continue;
      _v0.set(a.ports.ports[oa], a.ports.ports[oa + 1], a.ports.ports[oa + 2]).applyQuaternion(a.body.q).add(a.body.p);
      for (let j = 0; j < b.ports.count; j++) {
        const ob = j * 8;
        if (Math.round(b.ports.ports[ob + 6]) !== 1) continue;
        _v1.set(b.ports.ports[ob], b.ports.ports[ob + 1], b.ports.ports[ob + 2]).applyQuaternion(b.body.q).add(b.body.p);
        if (_v0.distanceTo(_v1) <= tol) {
          created.push(this.addJoint(ia, ib, {
            type: JOINT_TYPE.CLUTCH,
            anchorA: [a.ports.ports[oa], a.ports.ports[oa + 1], a.ports.ports[oa + 2]],
            anchorB: [b.ports.ports[ob], b.ports.ports[ob + 1], b.ports.ports[ob + 2]],
            axisA: [0, 1, 0],
            axisB: [0, 1, 0],
            param0: Math.max(6, a.spec.clutch * 6)
          }));
          return created;
        }
      }
    }
    return created;
  }

  /**
   * Spawn the live interactive LEGO Technic & Clutch Physics Showcase beside Clatterford Plaza:
   *  1) Motorized 3-gear Technic gear train (8T 3647 -> 24T 3648 -> 16T 94925 on 3702 frame)
   *  2) Concave LEGO Archway (3307 + 3659) with hinged Technic barrier arm (32524 + 3937)
   *  3) Breakable stud-clutched mini tower (3001 + 3039 + 3062b)
   */
  spawnPlazaShowcase(originX = 0, originY = null, originZ = 0) {
    const ox = originX + 8;
    const oz = originZ - 6;
    const groundY = (originY !== null && originY !== undefined && Number.isFinite(originY))
      ? originY
      : (this.world?.topAt ? (this.world.topAt(ox, oz) + 1) * H : 0);

    // ------------------------------------------------------------------
    // 1. Live Spinning 3-Gear Technic Gear Train (exact 3:1 reduction!)
    // ------------------------------------------------------------------
    const gx = ox - 4.0;
    const gy = groundY;
    const gz = oz;

    // Static Technic support columns & 1x8 Technic beam rail (3702)
    const railBaseL = this.addBrick('3700', 10, [gx - 3.0, gy + 0.6, gz], null, { isStatic: true, label: 'technic-pillar-L' });
    const railBaseR = this.addBrick('3700', 10, [gx + 3.0, gy + 0.6, gz], null, { isStatic: true, label: 'technic-pillar-R' });
    const railBeam = this.addBrick('3702', 10, [gx, gy + 1.8, gz], new THREE.Quaternion().setFromAxisAngle(_up, Math.PI / 2), { isStatic: true, label: 'technic-rail-3702' });

    // Gears mounted along the front face (z = gz + 0.85), rotating about Z axis:
    // 8T pitch radius = 0.5, 24T pitch radius = 1.5 -> center spacing = 2.0 studs
    // 24T pitch radius = 1.5, 16T pitch radius = 1.0 -> center spacing = 2.5 studs
    const gearY = gy + 2.2;
    const gearZ = gz + 0.9;
    const gear8 = this.addBrick('3647', 2, [gx - 2.25, gearY, gearZ], null, { isStatic: false, mass: 0.6, canSleep: false, label: 'gear-8T-pinion' });
    const gear24 = this.addBrick('3648', 0, [gx - 0.25, gearY, gearZ], null, { isStatic: false, mass: 1.4, canSleep: false, toothPhase: Math.PI / 24, label: 'gear-24T-spur' });
    const gear16 = this.addBrick('94925', 4, [gx + 2.25, gearY, gearZ], null, { isStatic: false, mass: 1.0, canSleep: false, label: 'gear-16T-output' });

    // Free-pin hubs mounting each gear to the static Technic rail
    const pin8 = this.addJoint(gear8.idx, railBeam.idx, {
      type: JOINT_TYPE.FREE_PIN,
      anchorA: [0, 0, 0],
      anchorB: [-0.9, 0.4, -2.25],
      axisA: [0, 0, 1],
      axisB: [-1, 0, 0]
    });
    const pin24 = this.addJoint(gear24.idx, railBeam.idx, {
      type: JOINT_TYPE.FREE_PIN,
      anchorA: [0, 0, 0],
      anchorB: [-0.9, 0.4, -0.25],
      axisA: [0, 0, 1],
      axisB: [-1, 0, 0]
    });
    const pin16 = this.addJoint(gear16.idx, railBeam.idx, {
      type: JOINT_TYPE.FREE_PIN,
      anchorA: [0, 0, 0],
      anchorB: [-0.9, 0.4, 2.25],
      axisA: [0, 0, 1],
      axisB: [-1, 0, 0]
    });

    // MotorHub driving the 8T pinion at +6.0 rad/s -> 24T at -2.0 rad/s -> 16T at +3.0 rad/s
    const motor = this.addJoint(gear8.idx, -1, {
      type: JOINT_TYPE.MOTOR_HUB,
      anchorA: [0, 0, 0],
      anchorB: [gx - 2.25, gearY, gearZ],
      axisA: [0, 0, 1],
      axisB: [0, 0, 1],
      param0: 6.0,
      param1: 80.0
    });
    const mesh8to24 = this.addJoint(gear8.idx, gear24.idx, {
      type: JOINT_TYPE.GEAR_MESH,
      anchorA: [0.5, 0, 0],
      anchorB: [-1.5, 0, 0],
      axisA: [0, 0, 1],
      axisB: [0, 0, 1],
      param0: 8,
      param1: 24
    });
    const mesh24to16 = this.addJoint(gear24.idx, gear16.idx, {
      type: JOINT_TYPE.GEAR_MESH,
      anchorA: [1.5, 0, 0],
      anchorB: [-1.0, 0, 0],
      axisA: [0, 0, 1],
      axisB: [0, 0, 1],
      param0: 24,
      param1: 16
    });
    const linkage = this._addDisplay(gear16);

    // ------------------------------------------------------------------
    // 2. Concave LEGO Archway (3307 + 3659) + Hinged Technic Barrier Arm
    // ------------------------------------------------------------------
    const ax = ox + 3.2;
    const ay = groundY;
    const az = oz + 1.0;

    const archPillarL = this.addBrick('3004', 8, [ax - 2.5, ay + 0.6, az], null, { isStatic: true, label: 'arch-pillar-L' });
    const archPillarR = this.addBrick('3004', 8, [ax + 2.5, ay + 0.6, az], null, { isStatic: true, label: 'arch-pillar-R' });
    const archMain = this.addBrick('3307', 5, [ax, ay + 2.4, az], null, { isStatic: true, label: 'arch-3307-concave' });
    const archCrown = this.addBrick('3659', 1, [ax, ay + 4.2, az], null, { isStatic: true, label: 'arch-3659-crown' });

    // Hinged Technic barrier arm (3937 hinge base + 32524 1x7 Technic liftarm)
    const hingeBase = this.addBrick('3937', 10, [ax - 2.5, ay + 1.8, az + 0.9], null, { isStatic: true, label: 'barrier-hinge-3937' });
    const armQuat = new THREE.Quaternion().setFromAxisAngle(_up, Math.PI * 0.5);
    const barrierArm = this.addBrick('32524', 0, [ax + 0.5, ay + 1.8, az + 0.9], armQuat, { isStatic: false, mass: 0.9, canSleep: false, label: 'barrier-arm-32524' });
    const barrierHinge = this.addJoint(barrierArm.idx, hingeBase.idx, {
      type: JOINT_TYPE.HINGE,
      anchorA: [0, 0, -3.0],
      anchorB: [0, 0, 0],
      axisA: [1, 0, 0],
      axisB: [0, 0, 1],
      param0: -0.15,
      param1: 1.45
    });

    // ------------------------------------------------------------------
    // 3. Stud-Clutched Mini Tower (3001 + 3039 + 3062b)
    // ------------------------------------------------------------------
    const tx = ox + 0.5;
    const ty = groundY;
    const tz = oz + 4.2;

    const towerBase = this.addBrick('3001', 3, [tx, ty + 0.6, tz], null, { isStatic: true, label: 'tower-base-3001' });
    const towerMid = this.addBrick('3001', 2, [tx, ty + 1.8, tz], null, { isStatic: false, mass: 1.8, label: 'tower-mid-3001' });
    const slopeL = this.addBrick('3039', 0, [tx, ty + 3.0, tz - 1.0], null, { isStatic: false, mass: 0.9, label: 'tower-slope-L-3039' });
    const slopeR = this.addBrick('3039', 5, [tx, ty + 3.0, tz + 1.0], new THREE.Quaternion().setFromAxisAngle(_up, Math.PI), { isStatic: false, mass: 0.9, label: 'tower-slope-R-3039' });
    const beaconTop = this.addBrick('3062b', 14, [tx, ty + 4.2, tz], null, { isStatic: false, mass: 0.45, label: 'tower-beacon-3062b' });

    const clutchBaseMid = this.addJoint(towerBase.idx, towerMid.idx, {
      type: JOINT_TYPE.CLUTCH,
      anchorA: [0, 0.6, 0],
      anchorB: [0, -0.6, 0],
      axisA: [0, 1, 0],
      axisB: [0, 1, 0],
      param0: 14.0
    });
    const clutchMidSlopeL = this.addJoint(towerMid.idx, slopeL.idx, {
      type: JOINT_TYPE.CLUTCH,
      anchorA: [0, 0.6, -1.0],
      anchorB: [0, -0.6, 0],
      axisA: [0, 1, 0],
      axisB: [0, 1, 0],
      param0: 10.0
    });
    const clutchMidSlopeR = this.addJoint(towerMid.idx, slopeR.idx, {
      type: JOINT_TYPE.CLUTCH,
      anchorA: [0, 0.6, 1.0],
      anchorB: [0, -0.6, 0],
      axisA: [0, 1, 0],
      axisB: [0, 1, 0],
      param0: 10.0
    });
    const clutchSlopeTop = this.addJoint(slopeL.idx, beaconTop.idx, {
      type: JOINT_TYPE.CLUTCH,
      anchorA: [0, 0.6, 0.5],
      anchorB: [0, -0.6, 0],
      axisA: [0, 1, 0],
      axisB: [0, 1, 0],
      param0: 7.0
    });

    return {
      origin: [ox, groundY, oz],
      gearTrain: { bricks: [railBaseL, railBaseR, railBeam, gear8, gear24, gear16], joints: [pin8, pin24, pin16, motor, mesh8to24, mesh24to16] },
      linkage,
      archway: { bricks: [archPillarL, archPillarR, archMain, archCrown, hingeBase, barrierArm], joints: [barrierHinge] },
      tower: { bricks: [towerBase, towerMid, slopeL, slopeR, beaconTop], joints: [clutchBaseMid, clutchMidSlopeL, clutchMidSlopeR, clutchSlopeTop] },
      brickCount: this.bricks.length,
      jointCount: this.joints.length
    };
  }

  // Two cutaways: a crank driving a 3743 rack and a 4716 worm driving
  // a clutch and open differential. Only assembly allocates geometry.
  _addDisplay(output) {
    const root = new THREE.Group();
    root.position.copy(output.body.p);
    this.rootGroup.add(root);
    const part = (parent, name, geometry, color, x, y, z) => {
      const mesh = new THREE.Mesh(geometry, this._getMaterial(color, geometry));
      mesh.name = name;
      mesh.position.set(x, y, z);
      parent.add(mesh);
      return mesh;
    };
    const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
    const pin = (r, h) => new THREE.CylinderGeometry(r, r, h, 16).rotateX(Math.PI / 2);
    const crank = part(root, 'crank-pin', pin(0.13, 0.6), 2, 0, 0, 0.5);
    const rod = part(root, 'connecting-rod', box(0.24, 2.5, 0.18), 9, 0, 0, 0.59);
    const piston = part(root, 'piston', box(0.66, 0.68, 0.6), 0, 0, 0, 1.03);
    part(piston, 'wrist-pin', pin(0.13, 1.0), 2, 0, 0, -0.14);
    const rack = part(piston, '3743-rack', rackGeometry(), 8, 0.75, 0, 0);
    rack.rotation.z = -Math.PI / 2;
    const pinion = part(root, 'rack-pinion', gearGeometry(8), 5, 1.25, 2.5, 1.03);
    part(root, 'pinion-axle', pin(0.1, 1.45), 9, 1.25, 2.5, 0.65);
    part(root, 'cylinder-guide', box(0.18, 2.3, 0.74), 10, -0.45, 2.5, 1.03);
    part(root, 'cylinder-frame', box(2.1, 0.32, 0.24), 10, 0.4, 2.5, 0.06);
    part(root, 'cylinder-pillar', box(0.4, 4.7, 0.36), 10, 1.25, 0.15, -0.4);

    const stand = new THREE.Group();
    stand.position.set(-7.9, 0, 0.3);
    stand.rotation.y = -0.58;
    root.add(stand);
    part(stand, 'gearbox-base', box(3.9, 0.45, 2), 10, 0, -1.975, 0);
    part(stand, 'gearbox-frame', box(3.9, 3.95, 0.38), 10, 0, 0, -0.56);
    const screw = part(stand, '4716-worm', wormGeometry(), 2, 0, 2, 0);
    part(screw, 'worm-shaft', new THREE.CylinderGeometry(0.367, 0.367, 2.2, 24).rotateZ(Math.PI / 2), 9, 0, 0, 0);
    part(stand, 'worm-motor', box(0.6, 0.98, 1.4), 5, -1.4, 2, 0);
    part(stand, 'worm-bearing', box(0.6, 0.98, 1.4), 10, 1.4, 2, 0);
    const wheel = part(stand, '24T-clutch-rim', gearGeometry(24, Math.PI / 24), 8, 0, 0, 0);
    const cage = part(stand, 'differential-carrier', pin(0.14, 2.65), 0, 0, 0, 1.2);
    part(cage, 'spider-spindle', new THREE.CylinderGeometry(0.11, 0.11, 1.1, 12), 9, 0, 0.55, 0);
    const bevel = gearGeometry(12, 0, true);
    const rear = part(stand, 'bevel-left', bevel, 2, 0, 0, 0.45);
    rear.rotation.x = Math.PI;
    const front = part(stand, 'bevel-right', bevel, 4, 0, 0, 1.95);
    const spider = part(cage, 'bevel-spider', bevel, 5, 0, 0.75, 0);
    spider.rotation.x = -Math.PI / 2;

    const worm = new WormGear(), clutch = new SlipClutch24(shaft(), worm.output);
    const d = {
      root, output, crank, rod, piston, rack, pinion, screw, wheel, cage, rear, front, spider,
      worm, clutch, carrier: clutch.hub, left: shaft(), right: shaft(),
      nip: new THREE.Vector3(), axis: new THREE.Vector3(0, 0, 1).applyQuaternion(stand.quaternion)
    };
    this.displays.push(d);
    this._advanceDisplay(d, 0);
    return d;
  }

  _advanceDisplay(d, dt) {
    const angle = d.output.shaft.angle;
    const x = -0.75 * Math.sin(angle), y = 0.75 * Math.cos(angle);
    const head = pistonPosition(angle);
    d.crank.position.set(x, y, 0.5);
    d.rod.position.set(x * 0.5, (head + y) * 0.5, 0.59);
    d.rod.rotation.z = Math.atan2(x, head - y);
    d.piston.position.y = head;
    d.pinion.rotation.z = -(head - 2.5) / pitchRadius(8);

    const { worm, clutch, carrier, left, right } = d;
    d.cage.localToWorld(d.nip.set(0, 0.75, 0.75));
    const loose = this.game?.loose;
    carrier.blocked = false;
    for (let k = 0; k < (loose?.length || 0); k++) {
      if (!loose[k].got && GearMesh.obstructed(loose[k].b, d.nip, d.axis)) {
        // A trapped brick on the bevel side stalls the carrier. The
        // independently driven clutch rim can still turn and slip.
        carrier.blocked = true;
        carrier.omega = left.omega = right.omega = 0;
        break;
      }
    }
    if (dt > 0) {
      const steps = Math.ceil(dt * 240), h = dt / steps;
      for (let i = 0; i < steps; i++) {
        const torque = Math.min(1.6, Math.max(-1.6, (18 - worm.input.omega) * 0.18));
        worm.step(h, torque, clutch.torque);
        // The self-locking worm prescribes the rim speed at this step.
        worm.output.locked = true;
        clutch.solve(h);
        worm.output.locked = false;
        // Unequal bearing loads make the third bevel rotate on its pin.
        left.omega *= Math.exp(-h * 4);
        right.omega *= Math.exp(-h);
        solveDifferential(carrier, left, right);
        carrier.angle += carrier.omega * h;
        left.angle += left.omega * h;
        right.angle += right.omega * h;
      }
    }
    d.screw.rotation.x = worm.input.angle;
    d.wheel.rotation.z = worm.output.angle;
    d.cage.rotation.z = carrier.angle;
    d.rear.rotation.z = -left.angle;
    d.front.rotation.z = right.angle;
    d.spider.rotation.z = carrier.angle - right.angle + Math.PI / 12;
  }

  _hasActiveJointBetween(ia, ib) {
    for (let k = 0; k < this.joints.length; k++) {
      const j = this.joints[k];
      if (j.broken || !(j.flags & 1)) continue;
      if ((j.bodyA === ia && j.bodyB === ib) || (j.bodyA === ib && j.bodyB === ia)) return true;
    }
    return false;
  }

  _onJointBroken(joint) {
    if (joint.broken) return;
    joint.broken = true;
    joint.flags = (joint.flags & ~1) | 2;
    this.stats.brokenJoints++;

    const a = this.bricks[joint.bodyA];
    const b = joint.bodyB >= 0 ? this.bricks[joint.bodyB] : null;
    if (a && !a.isStatic) { a.body.asleep = false; a.body.still = 0; }
    if (b && !b.isStatic) { b.body.asleep = false; b.body.still = 0; }

    if (a) {
      _v0.set(joint.anchorA[0], joint.anchorA[1], joint.anchorA[2]).applyQuaternion(a.body.q).add(a.body.p);
      this.game?.sfx?.('snap', _v0, 0.92);
      this.game?.fx?.burst?.(_v0, 8, b ? b.colorHex : a.colorHex, 5.5, 0.45, 0, 0.26, 14);
    }
  }

  /**
   * Step all mechanism rigid bodies, Blood WASM mechanical joints, and compound multi-box hull contacts.
   */
  step(dt) {
    if (!(dt > 0) || !Number.isFinite(dt)) return;
    const n = this.bricks.length;
    if (!n) {
      if (this.game) solveWorldContacts(this.game, dt);
      return;
    }
    const h = Math.min(Math.max(dt, 1e-4), 1 / 30);
    const t0 = performance.now();
    const g = 24 * (this.game?.th?.g || 1);

    const useBlood = wasmReady &&
      typeof engine.eb_integrate_body === 'function' &&
      typeof engine.eb_solve_joints_batch === 'function';

    let contactsCount = 0;
    this._stepGears(h);
    if (this.game) solveWorldContacts(this.game, dt);

    if (useBlood) {
      const bSlot = wasmBuf('mech_bodies', Float64Array, n * BODY_STRIDE);
      const buf = bSlot.view;
      for (let i = 0; i < n; i++) {
        const brick = this.bricks[i], b = brick.body, o = i * BODY_STRIDE;
        buf[o] = b.p.x; buf[o + 1] = b.p.y; buf[o + 2] = b.p.z;
        buf[o + 3] = b.q.x; buf[o + 4] = b.q.y; buf[o + 5] = b.q.z; buf[o + 6] = b.q.w;
        if (brick.isStatic || brick.mounted) {
          buf[o + 7] = 0; buf[o + 8] = 0; buf[o + 9] = 0;
          buf[o + 10] = 0; buf[o + 11] = 0; buf[o + 12] = 0;
          buf[o + 16] = 0;
          buf[o + 20] = 9; // bit0 asleep (1) | bit3 static/kinematic (8); never bit1 skip!
        } else {
          buf[o + 7] = b.v.x; buf[o + 8] = b.v.y; buf[o + 9] = b.v.z;
          buf[o + 10] = b.w.x; buf[o + 11] = b.w.y; buf[o + 12] = b.w.z;
          buf[o + 16] = brick.mass;
          buf[o + 20] = (b.asleep ? 1 : 0) | (b.canSleep ? 4 : 0);
        }
        buf[o + 13] = b.half[0]; buf[o + 14] = b.half[1]; buf[o + 15] = b.half[2];
        buf[o + 17] = b.rad; buf[o + 18] = b.e; buf[o + 19] = b.mu;
        buf[o + 21] = b.still || 0;
        buf[o + 22] = 0; buf[o + 23] = 0;
      }

      // 1) Integrate dynamic kinematics via Blood `eb_integrate_body`
      for (let i = 0; i < n; i++) {
        const brick = this.bricks[i];
        if (brick.isStatic || brick.mounted || brick.body.asleep) continue;
        engine.eb_integrate_body(bSlot.ptr, n * BODY_STRIDE, i, h, g);
      }

      // 2) Solve all mechanical joints in one Blood PGS batch (6 iterations)
      const jc = this.joints.length;
      let activeJoints = 0;
      if (jc > 0) {
        const maxBroken = Math.max(8, jc);
        wasmBuf('mech_joints', Float64Array, jc * JOINT_STRIDE);
        wasmBuf('mech_broken', Uint32Array, maxBroken);
        wasmBuf('mech_jstats', Uint32Array, 3);
        const bCur = wasmBuf('mech_bodies', Float64Array, n * BODY_STRIDE);
        const jSlot = wasmBuf('mech_joints', Float64Array, jc * JOINT_STRIDE);
        const brokenSlot = wasmBuf('mech_broken', Uint32Array, maxBroken);
        const statsSlot = wasmBuf('mech_jstats', Uint32Array, 3);
        const jb = jSlot.view;
        for (let k = 0; k < jc; k++) {
          const j = this.joints[k], o = k * JOINT_STRIDE;
          if (!j.broken && (j.flags & 1)) activeJoints++;
          jb[o] = j.bodyA;
          jb[o + 1] = j.bodyB;
          jb[o + 2] = j.anchorA[0]; jb[o + 3] = j.anchorA[1]; jb[o + 4] = j.anchorA[2];
          jb[o + 5] = j.anchorB[0]; jb[o + 6] = j.anchorB[1]; jb[o + 7] = j.anchorB[2];
          jb[o + 8] = j.axisA[0]; jb[o + 9] = j.axisA[1]; jb[o + 10] = j.axisA[2];
          jb[o + 11] = j.axisB[0]; jb[o + 12] = j.axisB[1]; jb[o + 13] = j.axisB[2];
          // Retain a motor's bearing rows but leave spin and backlash
          // to the shared solver. Never solve a gear velocity row twice.
          jb[o + 14] = j.type === JOINT_TYPE.MOTOR_HUB && this.bricks[j.bodyA]?.shaft ? JOINT_TYPE.FREE_PIN : j.type;
          jb[o + 15] = j.param0;
          jb[o + 16] = j.param1;
          jb[o + 17] = j.mesh ? 0 : j.flags;
          jb[o + 18] = j.lastImpulse;
          jb[o + 19] = j.angle;
        }

        engine.eb_solve_joints_batch(
          bCur.ptr, n * BODY_STRIDE, n,
          jSlot.ptr, jc * JOINT_STRIDE, jc,
          h, 6,
          brokenSlot.ptr, maxBroken,
          statsSlot.ptr, 3
        );

        const jOut = wasmBuf('mech_joints', Float64Array, jc * JOINT_STRIDE).view;
        const brkView = wasmBuf('mech_broken', Uint32Array, maxBroken).view;
        const stView = wasmBuf('mech_jstats', Uint32Array, 3).view;

        for (let k = 0; k < jc; k++) {
          const j = this.joints[k], o = k * JOINT_STRIDE;
          if (j.mesh || (j.type === JOINT_TYPE.MOTOR_HUB && this.bricks[j.bodyA]?.shaft)) continue;
          const prevBroken = j.broken;
          j.flags = jOut[o + 17] | 0;
          j.lastImpulse = jOut[o + 18];
          j.angle = jOut[o + 19];
          if (!prevBroken && (j.flags & 2)) this._onJointBroken(j);
        }

        // joints.blood writes out_stats = [active_cnt, broken_cnt, impulses_applied]
        const reportedBroken = Math.min(maxBroken, stView[1] >>> 0);
        for (let bi = 0; bi < reportedBroken; bi++) {
          const jIdx = brkView[bi] >>> 0;
          if (jIdx < jc) {
            const j = this.joints[jIdx];
            if (!j.broken) this._onJointBroken(j);
          }
        }
      }
      this.stats.activeJoints = activeJoints;

      // 3) Resolve compound multi-box hull collisions via Blood `eb_solve_compound_pair`
      if (typeof engine.eb_solve_compound_pair === 'function' && n >= 2) {
        wasmBuf('mech_hullA', Float64Array, 56);
        wasmBuf('mech_hullB', Float64Array, 56);
        wasmBuf('mech_contact', Float64Array, 8);
        const bCur = wasmBuf('mech_bodies', Float64Array, n * BODY_STRIDE);
        const boxASlot = wasmBuf('mech_hullA', Float64Array, 56);
        const boxBSlot = wasmBuf('mech_hullB', Float64Array, 56);
        const contactSlot = wasmBuf('mech_contact', Float64Array, 8);
        const bView = bCur.view;

        for (let i = 0; i < n; i++) {
          const a = this.bricks[i], oa = i * BODY_STRIDE;
          for (let j = i + 1; j < n; j++) {
            const b = this.bricks[j], ob = j * BODY_STRIDE;
            if (a.isStatic && b.isStatic) continue;
            if (a.body.asleep && b.body.asleep) continue;
            if (this._hasActiveJointBetween(i, j)) continue;

            const dx = bView[ob] - bView[oa];
            const dy = bView[ob + 1] - bView[oa + 1];
            const dz = bView[ob + 2] - bView[oa + 2];
            const rSum = a.body.rad + b.body.rad;
            if (dx * dx + dy * dy + dz * dz > rSum * rSum) continue;

            const cntA = Math.min(8, a.hull.count);
            const cntB = Math.min(8, b.hull.count);
            boxASlot.view.set(a.hull.boxes.subarray(0, cntA * 7));
            boxBSlot.view.set(b.hull.boxes.subarray(0, cntB * 7));

            const hit = engine.eb_solve_compound_pair(
              bCur.ptr, n * BODY_STRIDE, i, j,
              boxASlot.ptr, cntA * 7, cntA,
              boxBSlot.ptr, cntB * 7, cntB,
              contactSlot.ptr, 8
            ) >>> 0;
            if (hit > 0) contactsCount++;
          }
        }
      }

      // 4) Unpack Blood WASM state back into JS `Body` objects
      const outBuf = wasmBuf('mech_bodies', Float64Array, n * BODY_STRIDE).view;
      for (let i = 0; i < n; i++) {
        const brick = this.bricks[i], b = brick.body, o = i * BODY_STRIDE;
        if (brick.isStatic || brick.mounted) continue;
        b.p.set(outBuf[o], outBuf[o + 1], outBuf[o + 2]);
        b.q.set(outBuf[o + 3], outBuf[o + 4], outBuf[o + 5], outBuf[o + 6]).normalize();
        b.v.set(outBuf[o + 7], outBuf[o + 8], outBuf[o + 9]);
        b.w.set(outBuf[o + 10], outBuf[o + 11], outBuf[o + 12]);
        b.asleep = !!(outBuf[o + 20] & 1);
        b.still = outBuf[o + 21];
      }
    } else {
      // Compatibility fallback for unattached motors and free bricks.
      for (const j of this.joints) {
        if (j.broken || !(j.flags & 1)) continue;
        if (j.type === JOINT_TYPE.MOTOR_HUB) {
          const a = this.bricks[j.bodyA];
          if (a && !a.isStatic && !a.shaft) a.body.w.set(j.axisA[0] * j.param0, j.axisA[1] * j.param0, j.axisA[2] * j.param0);
        }
      }
      for (const brick of this.bricks) {
        if (brick.isStatic || brick.mounted || brick.body.asleep) continue;
        const b = brick.body;
        const hasJoint = this.joints.some(j => !j.broken && (j.flags & 1) && (j.bodyA === brick.idx || j.bodyB === brick.idx));
        if (!hasJoint) {
          b.v.y -= g * h;
          b.p.addScaledVector(b.v, h);
        }
        _q0.set(b.w.x * h * 0.5, b.w.y * h * 0.5, b.w.z * h * 0.5, 0).multiply(b.q);
        b.q.set(b.q.x + _q0.x, b.q.y + _q0.y, b.q.z + _q0.z, b.q.w + _q0.w).normalize();
      }
    }

    // 5) Terrain contacts + Three.js mesh & debug wireframe sync
    for (let i = 0; i < n; i++) {
      const brick = this.bricks[i], b = brick.body;
      if (!brick.isStatic && !b.asleep && this.world?.solid) {
        // Only apply voxel terrain contact when not pinned to a static frame via freePin/motor/hinge
        const isPinned = this.joints.some(j =>
          !j.broken && (j.flags & 1) &&
          (j.bodyA === i || j.bodyB === i) &&
          (j.type === JOINT_TYPE.FREE_PIN || j.type === JOINT_TYPE.MOTOR_HUB || j.type === JOINT_TYPE.HINGE)
        );
        if (!isPinned) b.contact(this.world);
      }
      brick.mesh.position.copy(b.p);
      brick.mesh.quaternion.copy(b.q);
      if (brick.debugNode) {
        brick.debugNode.position.copy(b.p);
        brick.debugNode.quaternion.copy(b.q);
      }
    }

    this.stats.contacts = contactsCount;
    this.stats.lastStepMs = performance.now() - t0;
  }

  /**
   * Toggle green compound collision hull wireframes & color-coded mechanical port pins.
   */
  toggleDebug(force) {
    this.showDebug = typeof force === 'boolean' ? force : !this.showDebug;
    this.debugGroup.visible = this.showDebug;
    if (this.showDebug) {
      for (const brick of this.bricks) {
        if (!brick.debugNode) {
          brick.debugNode = this._buildDebugNode(brick.hull, brick.ports);
          brick.debugNode.position.copy(brick.body.p);
          brick.debugNode.quaternion.copy(brick.body.q);
          this.debugGroup.add(brick.debugNode);
        }
      }
    }
    return this.showDebug;
  }

  /**
   * Apply a radial shock impulse (hammer strike, vehicle bump, or explosion) to nearby mechanism bricks,
   * snapping stud-clutch joints cleanly when impact exceeds clutch strength!
   */
  impulseAt(point, radius = 5.0, force = 18.0) {
    const pArr = toVec3Array(point, [0, 0, 0]);
    _v1.set(pArr[0], pArr[1], pArr[2]);
    let affected = 0;

    for (const brick of this.bricks) {
      if (brick.isStatic) continue;
      const b = brick.body;
      _v2.copy(b.p).sub(_v1);
      const dist = _v2.length();
      const effR = radius + b.rad;
      if (dist >= effR) continue;

      const falloff = 1 - dist / effR;
      if (dist > 1e-4) _v2.multiplyScalar(1 / dist);
      else _v2.set(0, 1, 0);
      _v2.y = Math.max(_v2.y, 0.35);
      _v2.normalize();

      const impMag = force * falloff;
      _v0.copy(_v2).multiplyScalar(impMag);
      b.impulse(_v0, b.p);
      affected++;

      // Break stud-clutch joints in compat mode (or on massive direct blast) so player feedback is instant.
      if (!wasmReady || impMag > 1.0) {
        for (const j of this.joints) {
          if (j.broken || !(j.flags & 1) || j.type !== JOINT_TYPE.CLUTCH) continue;
          if (j.bodyA !== brick.idx && j.bodyB !== brick.idx) continue;
          if (!wasmReady && impMag >= j.param0) {
            this._onJointBroken(j);
          } else if (impMag >= j.param0 * 1.35) {
            this._onJointBroken(j);
          }
        }
      }
    }
    return affected;
  }

  clear() {
    for (const display of this.displays) {
      this.rootGroup.remove(display.root);
      display.root.traverse(node => node.geometry?.dispose());
    }
    this.displays.length = 0;
    for (const geo of this.geometries.values()) geo.dispose();
    this.geometries.clear();
    for (const brick of this.bricks) {
      this.rootGroup.remove(brick.mesh);
      if (brick.debugNode) {
        this.debugGroup.remove(brick.debugNode);
        brick.debugNode.traverse(obj => {
          if (obj.geometry && obj.geometry !== this._debugPinGeo) obj.geometry.dispose();
        });
      }
    }
    this.bricks.length = 0;
    this.joints.length = 0;
    this.stats.bodies = 0;
    this.stats.activeJoints = 0;
    this.stats.brokenJoints = 0;
    this.stats.contacts = 0;
  }

  dispose() {
    this.clear();
    if (this.scene) {
      this.scene.remove(this.rootGroup);
      this.scene.remove(this.debugGroup);
    }
    this._debugPinGeo.dispose();
    this._debugBoxMat.dispose();
    for (const m of this._debugPortMats) m.dispose();
    for (const m of this._debugDirMats) m.dispose();
    for (const m of this._materials.values()) m.dispose();
    this._materials.clear();
  }
}
