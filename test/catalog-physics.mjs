// Everbrick Blood WASM v3.0 — Comprehensive 25,235-Part Catalog & Mechanical Physics Verification Suite.
// Pure Node.js + Blood WASM test (no WebGL / Three.js required).
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { engine, wasmReady, wasmBuf, engineStats } from '../js/kernel.js';

const BODY_STRIDE = 24;
const JOINT_STRIDE = 20;

function parseDesignId(id) {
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

function resolveId(id, specSlot) {
  const { designNum, variantHash } = parseDesignId(id);
  const ok = engine.eb_catalog_resolve(designNum, variantHash, specSlot.ptr, 8) >>> 0;
  const v = wasmBuf('test_spec', Int32Array, 8).view;
  return {
    ok,
    id,
    designNum,
    variantHash,
    kind: v[0],
    w: v[1],
    h_plates: v[2],
    l: v[3],
    p0: v[4],
    p1: v[5],
    density_x100: v[6],
    clutch_n_x10: v[7]
  };
}

function writeBody(buf, idx, cfg) {
  const o = idx * BODY_STRIDE;
  buf[o] = cfg.px ?? 0; buf[o + 1] = cfg.py ?? 0; buf[o + 2] = cfg.pz ?? 0;
  buf[o + 3] = cfg.qx ?? 0; buf[o + 4] = cfg.qy ?? 0; buf[o + 5] = cfg.qz ?? 0; buf[o + 6] = cfg.qw ?? 1;
  buf[o + 7] = cfg.vx ?? 0; buf[o + 8] = cfg.vy ?? 0; buf[o + 9] = cfg.vz ?? 0;
  buf[o + 10] = cfg.wx ?? 0; buf[o + 11] = cfg.wy ?? 0; buf[o + 12] = cfg.wz ?? 0;
  buf[o + 13] = cfg.hx ?? 0.5; buf[o + 14] = cfg.hy ?? 0.6; buf[o + 15] = cfg.hz ?? 0.5;
  buf[o + 16] = cfg.mass ?? 1.0;
  buf[o + 17] = cfg.rad ?? Math.hypot(buf[o + 13], buf[o + 14], buf[o + 15]);
  buf[o + 18] = cfg.e ?? 0.25;
  buf[o + 19] = cfg.mu ?? 0.6;
  buf[o + 20] = cfg.flags ?? 0;
  buf[o + 21] = cfg.still ?? 0;
  buf[o + 22] = 0; buf[o + 23] = 0;
}

function writeJoint(buf, idx, cfg) {
  const o = idx * JOINT_STRIDE;
  buf[o] = cfg.bodyA;
  buf[o + 1] = cfg.bodyB;
  buf[o + 2] = cfg.anchorA?.[0] ?? 0; buf[o + 3] = cfg.anchorA?.[1] ?? 0; buf[o + 4] = cfg.anchorA?.[2] ?? 0;
  buf[o + 5] = cfg.anchorB?.[0] ?? 0; buf[o + 6] = cfg.anchorB?.[1] ?? 0; buf[o + 7] = cfg.anchorB?.[2] ?? 0;
  buf[o + 8] = cfg.axisA?.[0] ?? 0; buf[o + 9] = cfg.axisA?.[1] ?? 1; buf[o + 10] = cfg.axisA?.[2] ?? 0;
  buf[o + 11] = cfg.axisB?.[0] ?? 0; buf[o + 12] = cfg.axisB?.[1] ?? 1; buf[o + 13] = cfg.axisB?.[2] ?? 0;
  buf[o + 14] = cfg.type;
  buf[o + 15] = cfg.param0 ?? 0;
  buf[o + 16] = cfg.param1 ?? 0;
  buf[o + 17] = cfg.flags ?? 1;
  buf[o + 18] = cfg.lastImpulse ?? 0;
  buf[o + 19] = cfg.angle ?? 0;
}

// ============================================================================
// Pre-flight: Verify Blood WASM v3.0 Engine & Required Exports
// ============================================================================
assert.equal(wasmReady, true, 'Blood WASM engine must be active');
const requiredExports = [
  'eb_catalog_resolve',
  'eb_part_sdf',
  'eb_part_sdf_normal',
  'eb_part_bounds_hull',
  'eb_part_ports',
  'eb_bake_part_mesh',
  'eb_solve_compound_pair',
  'eb_solve_joints_batch',
  'eb_match_ports',
  'eb_integrate_body'
];
for (const fn of requiredExports) {
  assert.equal(typeof engine[fn], 'function', `Missing required Blood WASM v3.0 export: ${fn}`);
}

const catalogUrl = new URL('../engine/catalog.json', import.meta.url);
const catalog = JSON.parse(await readFile(catalogUrl, 'utf8'));
assert.equal(catalog.ids.length, 25235, `Expected 25,235 catalog IDs, got ${catalog.ids.length}`);

// ============================================================================
// TEST 1: ALL 25,235 Catalog Parts Resolved & Validated
// ============================================================================
const specSlot = wasmBuf('test_spec', Int32Array, 8);
const kindCounts = new Uint32Array(32);
const kindSamples = new Map();

const t1Start = performance.now();
for (let i = 0; i < catalog.ids.length; i++) {
  const id = catalog.ids[i];
  const spec = resolveId(id, specSlot);
  assert.ok(spec.ok !== 0, `eb_catalog_resolve failed for ${id}`);
  assert.ok(spec.kind >= 0 && spec.kind <= 31, `Invalid kind ${spec.kind} for ${id}`);
  assert.ok(spec.w >= 1 && spec.h_plates >= 1 && spec.l >= 1, `Non-positive dims (${spec.w},${spec.h_plates},${spec.l}) for ${id}`);
  assert.ok(spec.density_x100 > 0, `Non-positive density ${spec.density_x100} for ${id}`);
  assert.ok(spec.clutch_n_x10 > 0, `Non-positive clutch ${spec.clutch_n_x10} for ${id}`);

  kindCounts[spec.kind]++;
  if (!kindSamples.has(spec.kind)) kindSamples.set(spec.kind, spec);
}
const t1Ms = performance.now() - t1Start;

// ============================================================================
// TEST 2: All 32 Brick Families — SDF + Normal + Compound Hull + Ports + Bake
// ============================================================================
// Curated iconic LDraw IDs for key families (plus automatic fill for all 32 kinds 0..31).
const curatedConcaveIds = {
  Arch: '3307',
  WindowFrame: '60592',
  CornerL: '2357',
  BracketSnot: '99780',
  Slope: '3039'
};

const dnSlot = wasmBuf('test_dn', Float64Array, 4);
const aabbSlot = wasmBuf('test_aabb', Float64Array, 6);
const boxesSlot = wasmBuf('test_boxes', Float64Array, 56);
const portsSlot = wasmBuf('test_ports', Float64Array, 512);
const MAX_VERTS = 32768;
const posSlot = wasmBuf('test_pos', Float32Array, MAX_VERTS * 3);
const nrmSlot = wasmBuf('test_nrm', Float32Array, MAX_VERTS * 3);
const tintSlot = wasmBuf('test_tint', Uint8Array, MAX_VERTS);
const cntSlot = wasmBuf('test_cnt', Uint32Array, 3);

let totalBakedTris = 0;
let totalBakedVerts = 0;
let totalPortsAll32 = 0;
let multiBoxFamilies = 0;

const t2Start = performance.now();
for (let kind = 0; kind < 32; kind++) {
  const spec = kindSamples.get(kind) || {
    id: `kind-${kind}`,
    kind, w: 2, h_plates: 3, l: 2, p0: 0, p1: 0, density_x100: 50, clutch_n_x10: 15
  };

  // 2a. SDF evaluation (origin + far exterior point)
  const dCenter = engine.eb_part_sdf(spec.kind, spec.w, spec.h_plates, spec.l, spec.p0, spec.p1, 0, 0, 0);
  const farX = spec.w + 4.0, farY = spec.h_plates * 0.4 + 4.0, farZ = spec.l + 4.0;
  const dFar = engine.eb_part_sdf(spec.kind, spec.w, spec.h_plates, spec.l, spec.p0, spec.p1, farX, farY, farZ);
  assert.ok(Number.isFinite(dCenter), `Non-finite center SDF for kind ${kind} (${spec.id})`);
  assert.ok(Number.isFinite(dFar) && dFar > 0.5, `Expected positive exterior SDF for kind ${kind} (${spec.id}), got ${dFar}`);

  // 2b. SDF normal evaluation (unit length ~1.0)
  const qx = spec.w * 0.6 + 0.35, qy = spec.h_plates * 0.25 + 0.25, qz = spec.l * 0.6 + 0.3;
  const dQuery = engine.eb_part_sdf(spec.kind, spec.w, spec.h_plates, spec.l, spec.p0, spec.p1, qx, qy, qz);
  const nOk = engine.eb_part_sdf_normal(spec.kind, spec.w, spec.h_plates, spec.l, spec.p0, spec.p1, qx, qy, qz, dnSlot.ptr, 4) >>> 0;
  assert.ok(nOk !== 0, `eb_part_sdf_normal failed for kind ${kind} (${spec.id})`);
  const dn = wasmBuf('test_dn', Float64Array, 4).view;
  for (let c = 0; c < 4; c++) assert.ok(Number.isFinite(dn[c]), `Non-finite dn[${c}] for kind ${kind}`);
  // Support [d, nx, ny, nz] (primary) or [nx, ny, nz, d] cleanly
  const isDLeading = Math.abs(dn[0] - dQuery) <= Math.abs(dn[3] - dQuery);
  const nLen = isDLeading
    ? Math.hypot(dn[1], dn[2], dn[3])
    : Math.hypot(dn[0], dn[1], dn[2]);
  assert.ok(nLen >= 0.95 && nLen <= 1.05, `Expected unit SDF normal (~1.0) for kind ${kind} (${spec.id}), got ${nLen}`);

  // 2c. Compound Hull & Tight AABB
  const boxCnt = engine.eb_part_bounds_hull(
    spec.kind, spec.w, spec.h_plates, spec.l, spec.p0, spec.p1,
    aabbSlot.ptr, 6, boxesSlot.ptr, 56
  ) >>> 0;
  assert.ok(boxCnt >= 1 && boxCnt <= 8, `Expected 1..8 hull boxes for kind ${kind} (${spec.id}), got ${boxCnt}`);
  const aabb = wasmBuf('test_aabb', Float64Array, 6).view;
  const boxes = wasmBuf('test_boxes', Float64Array, 56).view;
  assert.ok(aabb[3] > aabb[0] && aabb[4] > aabb[1] && aabb[5] > aabb[2], `Degenerate AABB for kind ${kind} (${spec.id})`);
  for (let bi = 0; bi < boxCnt; bi++) {
    const bo = bi * 7;
    assert.ok(boxes[bo + 3] > 0 && boxes[bo + 4] > 0 && boxes[bo + 5] > 0, `Non-positive hull box half-extents for kind ${kind}`);
  }
  if (boxCnt >= 2) multiBoxFamilies++;

  // 2d. Mechanical Ports
  const portCnt = engine.eb_part_ports(
    spec.kind, spec.w, spec.h_plates, spec.l, spec.p0, spec.p1,
    portsSlot.ptr, 512
  ) >>> 0;
  assert.ok(portCnt >= 1 && portCnt <= 64, `Expected 1..64 ports for kind ${kind} (${spec.id}), got ${portCnt}`);
  const ports = wasmBuf('test_ports', Float64Array, 512).view;
  for (let pi = 0; pi < portCnt; pi++) {
    const po = pi * 8;
    const dLen = Math.hypot(ports[po + 3], ports[po + 4], ports[po + 5]);
    assert.ok(Number.isFinite(ports[po]) && Number.isFinite(ports[po + 1]) && Number.isFinite(ports[po + 2]));
    assert.ok(dLen >= 0.95 && dLen <= 1.05, `Expected unit port dir for kind ${kind} port ${pi}, got ${dLen}`);
  }
  totalPortsAll32 += portCnt;

  // 2e. GPU Mesh Bake (re-fetch pointers after all allocations in case WASM memory grew)
  const pPtr = wasmBuf('test_pos', Float32Array, MAX_VERTS * 3).ptr;
  const nPtr = wasmBuf('test_nrm', Float32Array, MAX_VERTS * 3).ptr;
  const tPtr = wasmBuf('test_tint', Uint8Array, MAX_VERTS).ptr;
  const cPtr = wasmBuf('test_cnt', Uint32Array, 3).ptr;
  const bakeRet = engine.eb_bake_part_mesh(
    spec.kind, spec.w, spec.h_plates, spec.l, spec.p0, spec.p1,
    1,
    pPtr, MAX_VERTS * 3,
    nPtr, MAX_VERTS * 3,
    tPtr, MAX_VERTS,
    cPtr, 3
  ) >>> 0;
  const cnt = wasmBuf('test_cnt', Uint32Array, 3).view;
  const vCount = cnt[0] >>> 0;
  const triCount = (cnt[1] >>> 0) || Math.floor(vCount / 3);
  const overflow = cnt[2] >>> 0;
  assert.ok(bakeRet !== 0 && vCount >= 3 && triCount >= 1, `Invalid mesh bake for kind ${kind} (${spec.id}): ret=${bakeRet} v=${vCount} tri=${triCount}`);
  assert.equal(overflow, 0, `Mesh buffer overflow for kind ${kind} (${spec.id})`);
  assert.equal(vCount % 3, 0, `Vertex count ${vCount} not divisible by 3 for kind ${kind}`);

  const pos = wasmBuf('test_pos', Float32Array, MAX_VERTS * 3).view;
  const nrm = wasmBuf('test_nrm', Float32Array, MAX_VERTS * 3).view;
  const strideStep = Math.max(1, Math.floor(vCount / 128));
  for (let vi = 0; vi < vCount; vi += strideStep) {
    const vo = vi * 3;
    assert.ok(Number.isFinite(pos[vo]) && Number.isFinite(pos[vo + 1]) && Number.isFinite(pos[vo + 2]), `Non-finite vertex in kind ${kind}`);
    const nl = Math.hypot(nrm[vo], nrm[vo + 1], nrm[vo + 2]);
    assert.ok(nl >= 0.9 && nl <= 1.1, `Non-unit mesh normal (${nl}) in kind ${kind} (${spec.id}) at v=${vi}`);
  }
  totalBakedVerts += vCount;
  totalBakedTris += triCount;
}

// Verify concave multi-box hulls (>= 2 sub-boxes) for Arch, WindowFrame, CornerL, BracketSnot, Slope
const concaveHullCounts = {};
for (const [name, ldrawId] of Object.entries(curatedConcaveIds)) {
  const spec = resolveId(ldrawId, specSlot);
  const boxCnt = engine.eb_part_bounds_hull(
    spec.kind, spec.w, spec.h_plates, spec.l, spec.p0, spec.p1,
    aabbSlot.ptr, 6, boxesSlot.ptr, 56
  ) >>> 0;
  concaveHullCounts[name] = { id: ldrawId, kind: spec.kind, boxes: boxCnt };
  assert.ok(boxCnt >= 2, `Expected concave family ${name} (${ldrawId}, kind=${spec.kind}) to have >= 2 compound hull boxes, got ${boxCnt}`);
}
const t2Ms = performance.now() - t2Start;

// ============================================================================
// TEST 3: Concave Arch Compound Collision (3307 Arch vs 3005 1x1 Brick)
// ============================================================================
const archSpec = resolveId('3307', specSlot);
const brick1x1Spec = resolveId('3005', specSlot);

const archBoxCnt = engine.eb_part_bounds_hull(
  archSpec.kind, archSpec.w, archSpec.h_plates, archSpec.l, archSpec.p0, archSpec.p1,
  aabbSlot.ptr, 6, boxesSlot.ptr, 56
) >>> 0;
assert.ok(archBoxCnt >= 3, `Expected 6-stud Arch 3307 to have >= 3 compound hull boxes (left/right pillars + lintel), got ${archBoxCnt}`);
const archAabb = wasmBuf('test_aabb', Float64Array, 6).view.slice(0, 6);
const archBoxes = wasmBuf('test_boxes', Float64Array, 56).view.slice(0, archBoxCnt * 7);

const b1BoxCnt = engine.eb_part_bounds_hull(
  brick1x1Spec.kind, brick1x1Spec.w, brick1x1Spec.h_plates, brick1x1Spec.l, brick1x1Spec.p0, brick1x1Spec.p1,
  aabbSlot.ptr, 6, boxesSlot.ptr, 56
) >>> 0;
const b1Boxes = wasmBuf('test_boxes', Float64Array, 56).view.slice(0, b1BoxCnt * 7);

const pairBodiesSlot = wasmBuf('test_pair_bodies', Float64Array, 2 * BODY_STRIDE);
const pairBoxASlot = wasmBuf('test_pair_boxA', Float64Array, 56);
const pairBoxBSlot = wasmBuf('test_pair_boxB', Float64Array, 56);
const pairOutSlot = wasmBuf('test_pair_out', Float64Array, 8);
pairBoxASlot.view.set(archBoxes);
pairBoxBSlot.view.set(b1Boxes);

// 3a. Place 1x1 brick INSIDE the open archway cavity -> must produce 0 collisions!
const openX = (archAabb[0] + archAabb[3]) * 0.5;
const openY = archAabb[1] + (archAabb[4] - archAabb[1]) * 0.25;
const openZ = (archAabb[2] + archAabb[5]) * 0.5;

writeBody(pairBodiesSlot.view, 0, {
  px: 0, py: 0, pz: 0,
  hx: (archAabb[3] - archAabb[0]) * 0.5,
  hy: (archAabb[4] - archAabb[1]) * 0.5,
  hz: (archAabb[5] - archAabb[2]) * 0.5,
  mass: 0, flags: 9 // bit0 asleep (1) | bit3 static (8); never bit1 skip!
});
writeBody(pairBodiesSlot.view, 1, {
  px: openX, py: openY, pz: openZ,
  vx: 0, vy: 0, vz: 3.0,
  hx: 0.48, hy: 0.58, hz: 0.48,
  mass: 1.0, flags: 0
});

const openHit = engine.eb_solve_compound_pair(
  pairBodiesSlot.ptr, 2 * BODY_STRIDE, 0, 1,
  pairBoxASlot.ptr, archBoxCnt * 7, archBoxCnt,
  pairBoxBSlot.ptr, b1BoxCnt * 7, b1BoxCnt,
  pairOutSlot.ptr, 8
) >>> 0;
assert.equal(openHit, 0, `1x1 brick inside open archway cavity of 3307 must have 0 collisions, got ${openHit}`);

// 3b. Place 1x1 brick overlapping the left pillar sub-box -> must collide & apply real impulse!
let leftPillarIdx = 0;
let minCx = Infinity;
for (let bi = 0; bi < archBoxCnt; bi++) {
  if (archBoxes[bi * 7] < minCx) { minCx = archBoxes[bi * 7]; leftPillarIdx = bi; }
}
const lpX = archBoxes[leftPillarIdx * 7];
const lpY = archBoxes[leftPillarIdx * 7 + 1];
const lpZ = archBoxes[leftPillarIdx * 7 + 2];
const lpHx = archBoxes[leftPillarIdx * 7 + 3];

writeBody(pairBodiesSlot.view, 1, {
  px: lpX + lpHx + 0.2, py: lpY, pz: lpZ,
  vx: -5.0, vy: 0, vz: 0,
  hx: 0.48, hy: 0.58, hz: 0.48,
  mass: 1.0, flags: 0
});

const pillarHit = engine.eb_solve_compound_pair(
  pairBodiesSlot.ptr, 2 * BODY_STRIDE, 0, 1,
  pairBoxASlot.ptr, archBoxCnt * 7, archBoxCnt,
  pairBoxBSlot.ptr, b1BoxCnt * 7, b1BoxCnt,
  pairOutSlot.ptr, 8
) >>> 0;
const bAfterPillar = wasmBuf('test_pair_bodies', Float64Array, 2 * BODY_STRIDE).view;
const contactOut = wasmBuf('test_pair_out', Float64Array, 8).view;
assert.ok(pillarHit >= 1, `1x1 brick overlapping Arch 3307 left pillar must collide, got ${pillarHit}`);
assert.ok(bAfterPillar[BODY_STRIDE + 7] > -4.9, `Expected pillar collision impulse to change brick vx from -5.0, got ${bAfterPillar[BODY_STRIDE + 7]}`);

// ============================================================================
// TEST 4: Stud-Clutch Lock & Break-Force Physics (joint_type = 0)
// ============================================================================
const clutchBodiesSlot = wasmBuf('test_clutch_b', Float64Array, 2 * BODY_STRIDE);
const clutchJointsSlot = wasmBuf('test_clutch_j', Float64Array, 1 * JOINT_STRIDE);
const clutchBrokenSlot = wasmBuf('test_clutch_brk', Uint32Array, 8);
const clutchStatsSlot = wasmBuf('test_clutch_st', Uint32Array, 3);

writeBody(clutchBodiesSlot.view, 0, {
  px: 0, py: 0.6, pz: 0, vx: 2.4, vy: 0, vz: 0,
  hx: 1.0, hy: 0.6, hz: 2.0, mass: 2.0, flags: 0
});
writeBody(clutchBodiesSlot.view, 1, {
  px: 0, py: 1.8, pz: 0, vx: 0, vy: 0, vz: 0,
  hx: 1.0, hy: 0.6, hz: 2.0, mass: 2.0, flags: 0
});
writeJoint(clutchJointsSlot.view, 0, {
  bodyA: 0, bodyB: 1,
  anchorA: [0, 0.6, 0], anchorB: [0, -0.6, 0],
  axisA: [0, 1, 0], axisB: [0, 1, 0],
  type: 0, // stud-clutch
  param0: 14.0, // break force/impulse threshold
  param1: 0.0,
  flags: 1
});

// Phase A: Gentle push below break threshold -> stays locked and moves together!
let gentleBroken = 0;
for (let step = 0; step < 12; step++) {
  engine.eb_solve_joints_batch(
    clutchBodiesSlot.ptr, 2 * BODY_STRIDE, 2,
    clutchJointsSlot.ptr, JOINT_STRIDE, 1,
    1 / 60, 8,
    clutchBrokenSlot.ptr, 8,
    clutchStatsSlot.ptr, 3
  );
  gentleBroken += wasmBuf('test_clutch_st', Uint32Array, 3).view[1] >>> 0;
  engine.eb_integrate_body(clutchBodiesSlot.ptr, 2 * BODY_STRIDE, 0, 1 / 60, 0);
  engine.eb_integrate_body(clutchBodiesSlot.ptr, 2 * BODY_STRIDE, 1, 1 / 60, 0);
}
const cbGentle = wasmBuf('test_clutch_b', Float64Array, 2 * BODY_STRIDE).view;
const cjGentle = wasmBuf('test_clutch_j', Float64Array, JOINT_STRIDE).view;
assert.equal(gentleBroken, 0, 'Stud-clutch joint should NOT break under gentle push');
assert.equal((cjGentle[17] | 0) & 2, 0, 'Stud-clutch broken flag should remain 0');
assert.ok(cbGentle[BODY_STRIDE] > 0.10, `Top brick should move together with bottom brick, got x=${cbGentle[BODY_STRIDE]}`);
// Locked bricks spin together with identical angular velocity as one rigid monolith; check world-space seam anchor lock!
const rotY = (qx, qy, qz, qw, ly) => [
  2 * (qx * qy - qw * qz) * ly,
  (1 - 2 * (qx * qx + qz * qz)) * ly,
  2 * (qy * qz + qw * qx) * ly,
];
const a0 = rotY(cbGentle[3], cbGentle[4], cbGentle[5], cbGentle[6], 0.6);
const a1 = rotY(cbGentle[BODY_STRIDE + 3], cbGentle[BODY_STRIDE + 4], cbGentle[BODY_STRIDE + 5], cbGentle[BODY_STRIDE + 6], -0.6);
const seamErr = Math.hypot(
  (cbGentle[0] + a0[0]) - (cbGentle[BODY_STRIDE] + a1[0]),
  (cbGentle[1] + a0[1]) - (cbGentle[BODY_STRIDE + 1] + a1[1]),
  (cbGentle[2] + a0[2]) - (cbGentle[BODY_STRIDE + 2] + a1[2])
);
assert.ok(seamErr < 0.05, `Locked stud-clutch seam drifted apart too much: seamErr=${seamErr}`);
assert.ok(Math.abs(cbGentle[12] - cbGentle[BODY_STRIDE + 12]) < 0.05, `Locked bricks angular velocity diverged: w0=${cbGentle[12]} w1=${cbGentle[BODY_STRIDE + 12]}`);

// Phase B: Strong impact far above param0 -> snaps cleanly apart & reports in outBroken!
cbGentle[BODY_STRIDE + 7] += 60.0;
cbGentle[BODY_STRIDE + 8] += 40.0;
engine.eb_solve_joints_batch(
  clutchBodiesSlot.ptr, 2 * BODY_STRIDE, 2,
  clutchJointsSlot.ptr, JOINT_STRIDE, 1,
  1 / 60, 8,
  clutchBrokenSlot.ptr, 8,
  clutchStatsSlot.ptr, 3
);
const snapBroken = wasmBuf('test_clutch_st', Uint32Array, 3).view[1] >>> 0;
const brkList = wasmBuf('test_clutch_brk', Uint32Array, 8).view;
const cjAfter = wasmBuf('test_clutch_j', Float64Array, JOINT_STRIDE).view;
assert.ok(snapBroken >= 1, `Expected strong impact to snap clutch joint, broken=${snapBroken}`);
assert.equal(brkList[0], 0, `Expected broken joint index 0 in outBroken, got ${brkList[0]}`);
assert.ok(((cjAfter[17] | 0) & 2) !== 0, 'Expected joint broken flag bit1 to be set after snap');

// ============================================================================
// TEST 5: Technic Gear Ratio Torque Transfer (8T Pinion -> 24T Gear = -1/3)
// ============================================================================
const gearBodiesSlot = wasmBuf('test_gear_b', Float64Array, 2 * BODY_STRIDE);
const gearJointsSlot = wasmBuf('test_gear_j', Float64Array, 4 * JOINT_STRIDE);
const gearBrokenSlot = wasmBuf('test_gear_brk', Uint32Array, 8);
const gearStatsSlot = wasmBuf('test_gear_st', Uint32Array, 3);

writeBody(gearBodiesSlot.view, 0, {
  px: 0, py: 2.0, pz: 0, wx: 0, wy: 0, wz: 6.0,
  hx: 0.5, hy: 0.5, hz: 0.3, mass: 1.0, flags: 0
});
writeBody(gearBodiesSlot.view, 1, {
  px: 2.0, py: 2.0, pz: 0, wx: 0, wy: 0, wz: 0.0,
  hx: 1.5, hy: 1.5, hz: 0.3, mass: 1.0, flags: 0
});

// Joint 0: FreePin holding 8T pinion hub to world
writeJoint(gearJointsSlot.view, 0, {
  bodyA: 0, bodyB: -1,
  anchorA: [0, 0, 0], anchorB: [0, 2.0, 0],
  axisA: [0, 0, 1], axisB: [0, 0, 1],
  type: 1, flags: 1
});
// Joint 1: FreePin holding 24T gear hub to world
writeJoint(gearJointsSlot.view, 1, {
  bodyA: 1, bodyB: -1,
  anchorA: [0, 0, 0], anchorB: [2.0, 2.0, 0],
  axisA: [0, 0, 1], axisB: [0, 0, 1],
  type: 1, flags: 1
});
// Joint 2: MotorHub driving 8T pinion at +6.0 rad/s
writeJoint(gearJointsSlot.view, 2, {
  bodyA: 0, bodyB: -1,
  anchorA: [0, 0, 0], anchorB: [0, 2.0, 0],
  axisA: [0, 0, 1], axisB: [0, 0, 1],
  type: 6, param0: 6.0, param1: 200.0, flags: 1
});
// Joint 3: GearMesh coupling 8T (r=8) -> 24T (r=24)
writeJoint(gearJointsSlot.view, 3, {
  bodyA: 0, bodyB: 1,
  anchorA: [0.5, 0, 0], anchorB: [-1.5, 0, 0],
  axisA: [0, 0, 1], axisB: [0, 0, 1],
  type: 5, param0: 8.0, param1: 24.0, flags: 1
});

for (let step = 0; step < 60; step++) {
  engine.eb_solve_joints_batch(
    gearBodiesSlot.ptr, 2 * BODY_STRIDE, 2,
    gearJointsSlot.ptr, 4 * JOINT_STRIDE, 4,
    1 / 60, 10,
    gearBrokenSlot.ptr, 8,
    gearStatsSlot.ptr, 3
  );
  engine.eb_integrate_body(gearBodiesSlot.ptr, 2 * BODY_STRIDE, 0, 1 / 60, 0);
  engine.eb_integrate_body(gearBodiesSlot.ptr, 2 * BODY_STRIDE, 1, 1 / 60, 0);
}
const gbOut = wasmBuf('test_gear_b', Float64Array, 2 * BODY_STRIDE).view;
const omega8 = gbOut[12];
const omega24 = gbOut[BODY_STRIDE + 12];
const measuredRatio = omega24 / omega8;
assert.ok(Math.abs(omega8 - 6.0) < 0.25, `Expected 8T pinion omega ~+6.0 rad/s, got ${omega8}`);
assert.ok(Math.abs(omega24 - (-2.0)) < 0.25, `Expected 24T gear omega ~-2.0 rad/s, got ${omega24}`);
assert.ok(Math.abs(measuredRatio - (-1 / 3)) < 0.04, `Expected exact -1/3 gear ratio, got ${measuredRatio}`);

// ============================================================================
// TEST 6: Auto Port Matching (`eb_match_ports`) — Stud Clutch & Gear Mesh
// ============================================================================
const poseASlot = wasmBuf('test_m_poseA', Float64Array, 7);
const poseBSlot = wasmBuf('test_m_poseB', Float64Array, 7);
const mPortsASlot = wasmBuf('test_m_pA', Float64Array, 512);
const mPortsBSlot = wasmBuf('test_m_pB', Float64Array, 512);
const matchesSlot = wasmBuf('test_m_out', Float64Array, 32 * 6);

// 6a. Two stacked 2x4 bricks (3001) -> auto-match Stud <-> Anti-Stud (jointType = 0)
const brick2x4 = resolveId('3001', specSlot);
const pCnt2x4 = engine.eb_part_ports(
  brick2x4.kind, brick2x4.w, brick2x4.h_plates, brick2x4.l, brick2x4.p0, brick2x4.p1,
  mPortsASlot.ptr, 512
) >>> 0;
assert.ok(pCnt2x4 >= 2, `Expected >= 2 ports on 2x4 brick 3001, got ${pCnt2x4}`);
mPortsBSlot.view.set(mPortsASlot.view.subarray(0, pCnt2x4 * 8));

poseASlot.view.set([0, 0, 0, 0, 0, 0, 1]);
poseBSlot.view.set([0, 1.2, 0, 0, 0, 0, 1]);

const studMatches = engine.eb_match_ports(
  poseASlot.ptr, 7, mPortsASlot.ptr, pCnt2x4 * 8, pCnt2x4,
  poseBSlot.ptr, 7, mPortsBSlot.ptr, pCnt2x4 * 8, pCnt2x4,
  0.45, matchesSlot.ptr, 32 * 6
) >>> 0;
const mOut1 = wasmBuf('test_m_out', Float64Array, 32 * 6).view;
let hasClutchMatch = false;
for (let m = 0; m < Math.min(studMatches, 32); m++) {
  if (Math.round(mOut1[m * 6 + 2]) === 0) hasClutchMatch = true;
}
assert.ok(studMatches >= 1 && hasClutchMatch, `Expected stacked 2x4 bricks to auto-match Stud<->Anti-Stud (jointType=0), matches=${studMatches}`);

// 6b. Adjacent 8T (3647) & 24T (3648) gears -> auto-match GearMesh (jointType = 5)
const g8Spec = resolveId('3647', specSlot);
const g24Spec = resolveId('3648', specSlot);
const pCntG8 = engine.eb_part_ports(
  g8Spec.kind, g8Spec.w, g8Spec.h_plates, g8Spec.l, g8Spec.p0, g8Spec.p1,
  mPortsASlot.ptr, 512
) >>> 0;
const pCntG24 = engine.eb_part_ports(
  g24Spec.kind, g24Spec.w, g24Spec.h_plates, g24Spec.l, g24Spec.p0, g24Spec.p1,
  mPortsBSlot.ptr, 512
) >>> 0;

// Determine meshing center-to-center spacing perpendicular to gear spin axis (pitch_sum = (pA + pB) * 0.0625)
let teethA = 8, teethB = 24;
let gearAxis = [0, 0, 1];
const gpA = wasmBuf('test_m_pA', Float64Array, 512).view;
const gpB = wasmBuf('test_m_pB', Float64Array, 512).view;
for (let i = 0; i < pCntG8; i++) {
  if (Math.round(gpA[i * 8 + 6]) === 6 && gpA[i * 8 + 7] > 0) {
    teethA = gpA[i * 8 + 7];
    gearAxis = [gpA[i * 8 + 3], gpA[i * 8 + 4], gpA[i * 8 + 5]];
    break;
  }
}
for (let i = 0; i < pCntG24; i++) {
  if (Math.round(gpB[i * 8 + 6]) === 6 && gpB[i * 8 + 7] > 0) {
    teethB = gpB[i * 8 + 7];
    break;
  }
}
const pitchDist = (teethA + teethB) * 0.0625;
const sepX = Math.abs(gearAxis[0]) < 0.5 ? pitchDist : 0;
const sepY = Math.abs(gearAxis[0]) < 0.5 ? 0 : pitchDist;

poseASlot.view.set([0, 0, 0, 0, 0, 0, 1]);
poseBSlot.view.set([sepX, sepY, 0, 0, 0, 0, 1]);

const gearMatches = engine.eb_match_ports(
  poseASlot.ptr, 7, mPortsASlot.ptr, pCntG8 * 8, pCntG8,
  poseBSlot.ptr, 7, mPortsBSlot.ptr, pCntG24 * 8, pCntG24,
  0.45, matchesSlot.ptr, 32 * 6
) >>> 0;
const mOut2 = wasmBuf('test_m_out', Float64Array, 32 * 6).view;
let hasGearMatch = false;
for (let m = 0; m < Math.min(gearMatches, 32); m++) {
  if (Math.round(mOut2[m * 6 + 2]) === 5) hasGearMatch = true;
}
assert.ok(gearMatches >= 1 && hasGearMatch, `Expected adjacent 8T & 24T gears at dist=${pitchDist} to auto-match GearMesh (jointType=5), matches=${gearMatches}`);

// ============================================================================
// Crisp JSON Benchmark Summary
// ============================================================================
const kindsCoveredInCatalog = Array.from(kindCounts).filter(c => c > 0).length;
console.log(JSON.stringify({
  engine: 'Blood WASM v3.0',
  version: engineStats.version,
  testsPassed: 6,
  catalogPartsTotal: catalog.ids.length,
  catalogResolveAllMs: +t1Ms.toFixed(2),
  catalogResolvePerPartUs: +((t1Ms * 1000) / catalog.ids.length).toFixed(3),
  kindsCoveredInCatalog,
  familiesValidated32: {
    elapsedMs: +t2Ms.toFixed(2),
    multiBoxFamilies,
    totalPorts: totalPortsAll32,
    totalBakedVerts,
    totalBakedTris,
    concaveHulls: concaveHullCounts
  },
  concaveArchCollision: {
    archId: '3307',
    archHullBoxes: archBoxCnt,
    openArchwayCollisions: openHit,
    leftPillarCollisions: pillarHit,
    pillarContactDepth: +contactOut[6].toFixed(4),
    brickVxAfterImpact: +bAfterPillar[BODY_STRIDE + 7].toFixed(3)
  },
  studClutchPhysics: {
    gentleBroken,
    gentleLockedDeltaX: +Math.abs(cbGentle[BODY_STRIDE] - cbGentle[0]).toFixed(4),
    strongImpactBroken: snapBroken,
    brokenJointIndex: brkList[0]
  },
  technicGearRatio: {
    omega8T: +omega8.toFixed(4),
    omega24T: +omega24.toFixed(4),
    ratio: +measuredRatio.toFixed(4),
    expectedRatio: -0.3333
  },
  autoPortMatching: {
    stackedBrickMatches: studMatches,
    hasClutchMatch,
    adjacentGearMatches: gearMatches,
    hasGearMatch
  }
}, null, 2));
