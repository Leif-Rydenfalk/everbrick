// End-to-end pure-Node Blood WASM v3.0 tests for:
// 1. Child's Imagination Engine (Survival context-only vs Creative overrides + Scale Tiers)
// 2. Vitruvian Classical Architecture -> LEGO Brick quantization (all 4 styles)
// 3. 1.44-Trillion-Brick Multi-Scale Planetary/Asteroid LOD Destruction Physics
import assert from 'node:assert/strict';
import { engine, wasmReady, wasmBuf } from '../js/kernel.js';

assert.equal(wasmReady, true, 'Blood WASM v3.0 must be active');
assert.equal(engine.eb_engine_version() >>> 0, 300, 'Expected Blood engine v3.0 (300)');

const CTX_GROUND = 4;
const CTX_SPACE = 1;
const CTX_CREATIVE = 16;

// ============================================================================
// 1. Child's Imagination Engine — Survival vs Creative + Scale Tiers
// ============================================================================
// Stride 16 i32 per part:
// [x, y_plates, z, dx, dy_plates, dz, sw, sh_plates, sl, facing, kind, color_idx, override_role (-1=auto), param0, param1, flags]
const STRIDE = 16;
const count = 3;
const pSlot = wasmBuf('v3_im_p', Int32Array, count * STRIDE);
const rSlot = wasmBuf('v3_im_r', Int32Array, count * 2);
const powSlot = wasmBuf('v3_im_pow', Float64Array, count * 2);
const sumSlot = wasmBuf('v3_im_sum', Float64Array, 32);
const detSlot = wasmBuf('v3_im_det', Float64Array, 12);

const parts = [
  // Plate base 2x1x2 (kind=1, slate=10)
  [0, 0, 0, 2, 1, 2, 2, 1, 2, 0, 1, 10, -1, 0, 0, 0],
  // Glowing forward tube on nose (hint=3 -> flags=3<<8, glow ember=15, override=15 Shield!)
  [0, 1, 1, 1, 3, 3, 1, 3, 3, 0, 15, 15, 15, 0, 0, 3 << 8],
  // Glowing cyan lamp stud on top (kind=9, glow cyan=14)
  [1, 1, 0, 1, 1, 1, 1, 1, 1, 4, 9, 14, -1, 0, 0, 8 << 8],
];
for (let i = 0; i < count; i++) pSlot.view.set(parts[i], i * STRIDE);

// Survival mode (world_ctx = CTX_GROUND, bit 4 = 0): MUST ignore override_role=15!
engine.eb_imagine_assembly(
  pSlot.ptr, count * STRIDE, count, 0, CTX_GROUND,
  rSlot.ptr, count * 2, powSlot.ptr, count * 2, sumSlot.ptr, 32
);
const survRoles = Array.from(wasmBuf('v3_im_r', Int32Array, count * 2).view);
const survSum = Array.from(wasmBuf('v3_im_sum', Float64Array, 32).view);
const survRole1 = survRoles[2];
const survReason1 = survRoles[3] & 0xff;
assert.equal(Math.round(survSum[0]), 0, `3-brick creation must be Micro Wonder (tier 0), got ${survSum[0]}`);
assert.ok(survSum[1] >= 1.8, `Expected >=1.8x Micro Resonance boost, got ${survSum[1]}`);
assert.notEqual(survReason1, 0, 'Survival mode MUST NOT mark part as manually overridden (reason 0)');
assert.notEqual(survRole1, 15, 'Survival mode MUST ignore manual override_role=15');

// Creative mode (world_ctx = CTX_GROUND | CTX_CREATIVE): MUST honor override_role=15!
engine.eb_imagine_assembly(
  pSlot.ptr, count * STRIDE, count, 0, CTX_GROUND | CTX_CREATIVE,
  rSlot.ptr, count * 2, powSlot.ptr, count * 2, sumSlot.ptr, 32
);
const creRoles = Array.from(wasmBuf('v3_im_r', Int32Array, count * 2).view);
assert.equal(creRoles[2], 15, `Creative mode MUST apply override_role=15, got ${creRoles[2]}`);
assert.equal(creRoles[3] & 0xff, 0, 'Creative mode MUST set reason_code=0 (player declared)');

// Detailed per-part procedural weapon/module telemetry in Space context
engine.eb_imagine_part_detail(
  pSlot.ptr, count * STRIDE, count, 1, 1, CTX_SPACE,
  detSlot.ptr, 12
);
const det = Array.from(wasmBuf('v3_im_det', Float64Array, 12).view);
assert.ok(det[3] > 0 && det[10] >= 1.8, `Expected positive power & micro boost, got power=${det[3]} boost=${det[10]}`);

// ============================================================================
// 2. Vitruvian Classical Architecture -> LEGO Masonry (all 4 styles)
// ============================================================================
const voxSlot = wasmBuf('v3_vit_vox', Uint8Array, 32 * 48 * 32);
const vStSlot = wasmBuf('v3_vit_st', Uint32Array, 4);
const vitStats = [];
for (let style = 1; style <= 4; style++) {
  const ok = engine.eb_vitruvian_city_lot(style, 1, 4242, style, voxSlot.ptr, 32 * 48 * 32, vStSlot.ptr, 4) >>> 0;
  const st = wasmBuf('v3_vit_st', Uint32Array, 4).view;
  const solid = st[0] >>> 0;
  assert.equal(ok, 1, `Vitruvian style ${style} must return 1`);
  assert.ok(solid > 1000, `Vitruvian style ${style} should produce >1000 LEGO bricks, got ${solid}`);
  vitStats.push({ style, solid, arches: st[1], windows: st[2], layers: st[3] });
}

// ============================================================================
// 2b. Vitruvian City District Planner & Generator (Preserves Plaza (0,0))
// ============================================================================
const planSlot = wasmBuf('v3_vit_plan', Int32Array, 6);
assert.equal(engine.eb_vitruvian_district_plan(0, 0, 3939, planSlot.ptr, 6) >>> 0, 0, 'Starting plaza (0,0) must stay untouched');
assert.equal(engine.eb_vitruvian_district_plan(1, 1, 3939, planSlot.ptr, 6) >>> 0, 0, 'Showcase lot (1,1) must stay reserved');
const districtRing = [
  [-1, 1, 2],
  [1, -1, 3],
  [-2, 0, 4],
  [0, 2, 1],
];
for (const [lx, lz, expectedStyle] of districtRing) {
  const ok = engine.eb_vitruvian_district_plan(lx, lz, 3939, planSlot.ptr, 6) >>> 0;
  const pv = wasmBuf('v3_vit_plan', Int32Array, 6).view;
  assert.equal(ok, 1, `Outer city ring lot (${lx},${lz}) should plan a Vitruvian landmark`);
  assert.equal(pv[1], expectedStyle, `Lot (${lx},${lz}) should pick style ${expectedStyle}, got ${pv[1]}`);
}
const genSty = engine.eb_gen_vitruvian_district(
  -1, 1, 3939, 0,
  voxSlot.ptr, 32 * 48 * 32,
  vStSlot.ptr, 4,
  planSlot.ptr, 6
) >>> 0;
assert.equal(genSty, 2, 'eb_gen_vitruvian_district(-1,1) must generate Colonnade Citadel (style 2)');
assert.ok((wasmBuf('v3_vit_st', Uint32Array, 4).view[0] >>> 0) > 1000, 'Generated district must have >1000 bricks');

// ============================================================================
// 3. Trillion-Brick Multi-Scale Planetary/Asteroid LOD Destruction Physics
// ============================================================================
const MAX_NODES = 1024;
const NODE_STRIDE = 24;
const nodesSlot = wasmBuf('v3_lod_n', Float64Array, MAX_NODES * NODE_STRIDE);
const metaSlot = wasmBuf('v3_lod_m', Float64Array, 4);
const evSlot = wasmBuf('v3_lod_e', Float64Array, 256 * 8);
const cntSlot = wasmBuf('v3_lod_c', Uint32Array, 3);
const stepStSlot = wasmBuf('v3_lod_s', Float64Array, 6);

const n0 = engine.eb_lod_spawn_celestial(0, 120, 0, 7000.0, 777, 15, nodesSlot.ptr, MAX_NODES * NODE_STRIDE, metaSlot.ptr, 4) >>> 0;
const meta = wasmBuf('v3_lod_m', Float64Array, 4).view;
const totalVirtual0 = meta[1];
assert.ok(n0 >= 12, `Expected >=12 tectonic shell plates, got ${n0}`);
assert.ok(totalVirtual0 > 1e12, `Expected >1 trillion virtual bricks for 7000-stud moon, got ${totalVirtual0}`);

// Shatter the 7,000-stud trillion-brick moon with a planetary-scale core blast
const n1 = engine.eb_lod_impact_fracture(
  0, 120, 0, 16000.0, 80000.0,
  0, 40, 0,
  nodesSlot.ptr, MAX_NODES * NODE_STRIDE, n0, MAX_NODES,
  evSlot.ptr, 256 * 8,
  cntSlot.ptr, 3
) >>> 0;
const cnts = wasmBuf('v3_lod_c', Uint32Array, 3).view;
assert.ok(n1 > n0, `Fracture must split Tier-3 plates into Tier-2/1 fragments (${n0} -> ${n1})`);
assert.ok(cnts[1] > 0, 'Expected fractured node count > 0');

// Step simulation 10 ticks and verify conservation + zero NaNs
let curN = n1;
for (let i = 0; i < 10; i++) {
  curN = engine.eb_lod_step_world(
    nodesSlot.ptr, MAX_NODES * NODE_STRIDE, curN, MAX_NODES, 1 / 60,
    0, 120, 0, 14.0, 35.0,
    0, 40, 0,
    evSlot.ptr, 256 * 8,
    stepStSlot.ptr, 6
  ) >>> 0;
}
const stFinal = wasmBuf('v3_lod_s', Float64Array, 6).view;
const relErr = Math.abs(stFinal[1] - totalVirtual0) / totalVirtual0;
assert.ok(relErr < 1e-6, `Virtual brick conservation drift too large: ${(relErr * 100).toFixed(8)}%`);

console.log(JSON.stringify({
  engine: 'Blood WASM v3.0 Systems',
  imagination: {
    survivalMicroTier: Math.round(survSum[0]),
    survivalMicroBoost: +survSum[1].toFixed(2),
    survivalAutoRole: survRole1,
    creativeOverrideRole: creRoles[2],
    subClassId: Math.round(det[2]),
    comboHash: (det[11] >>> 0).toString(16).toUpperCase(),
  },
  vitruvianStyles: vitStats,
  trillionLod: {
    initialPlates: n0,
    afterShatterNodes: curN,
    virtualBricksTrillions: +(totalVirtual0 / 1e12).toFixed(3),
    conservationErrPct: +(relErr * 100).toFixed(9),
    tiers: { t3: stFinal[2], t2: stFinal[3], t1: stFinal[4] },
  },
}, null, 2));
