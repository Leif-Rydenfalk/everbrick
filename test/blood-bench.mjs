// Comprehensive verification & performance benchmark for the rebuilt Blood WASM v2.0 engine.
import assert from 'node:assert/strict';
import { engine, wasmReady, wasmBuf, engineStats } from '../js/kernel.js';
import { genChunk, meshChunk, clearCaches, heightAt, regionAt, vaultOf, lotInfo, ID } from '../js/worldgen.js';
import { setSeed } from '../js/util.js';

assert.equal(wasmReady, true, 'Blood WASM v3.0 engine must be active');
assert.equal(engine.eb_engine_version() >>> 0, 300, 'Expected Blood engine v3.0 (300)');

setSeed(3939);
clearCaches();

// 1. Benchmark Blood WASM Chunk Generation (5x5 = 25 chunks)
const chunks = new Map();
const tGen0 = performance.now();
for (let cx = -2; cx <= 2; cx++) {
  for (let cz = -2; cz <= 2; cz++) {
    chunks.set(cx + ',' + cz, genChunk(cx, cz));
  }
}
const genMs = performance.now() - tGen0;
assert.equal(chunks.size, 25);

// 2. Benchmark Blood WASM Brick Chunk Meshing (3x3 = 9 chunks with full neighbors)
let totalTris = 0, totalStuds = 0, totalBytes = 0;
const tMesh0 = performance.now();
for (let cx = -1; cx <= 1; cx++) {
  for (let cz = -1; cz <= 1; cz++) {
    const c = chunks.get(cx + ',' + cz);
    const m = meshChunk(c, (dx, dz) => chunks.get((cx + dx) + ',' + (cz + dz)));
    totalTris += m.I.length / 3;
    totalStuds += m.S.length / 5;
    totalBytes += m.P.byteLength + m.N.byteLength + m.K.byteLength + m.X.byteLength + m.B.byteLength + m.I.byteLength + m.S.byteLength;
    assert.ok(m.P.every(Number.isFinite));
  }
}
const meshMs = performance.now() - tMesh0;
assert.ok(totalTris > 15000, 'Expected substantial brick geometry');
assert.ok(totalStuds > 1500, 'Expected thousands of exposed geometric LEGO studs');

// 3. Benchmark Blood WASM Spatial-Hash Broadphase + 15-Axis SAT Loose Brick Physics (620 bodies!)
const N = 620, STRIDE = 24;
const bSlot = wasmBuf('bench_b', Float64Array, N * STRIDE);
const iSlot = wasmBuf('bench_i', Float64Array, 128 * 5);
const sSlot = wasmBuf('bench_s', Uint32Array, 3);
const b = bSlot.view;
for (let i = 0; i < N; i++) {
  const o = i * STRIDE;
  b[o] = (i % 25) * 1.15;
  b[o + 1] = 10.0 + ((i / 25) | 0) * 1.05;
  b[o + 2] = ((i * 7) % 13) * 1.15;
  b[o + 3] = 0; b[o + 4] = 0; b[o + 5] = 0; b[o + 6] = 1;
  b[o + 7] = ((i % 3) - 1) * 3.0; b[o + 8] = -2.0; b[o + 9] = (((i * 5) % 3) - 1) * 2.5;
  b[o + 10] = 0; b[o + 11] = 0; b[o + 12] = 0;
  b[o + 13] = 0.55; b[o + 14] = 0.6; b[o + 15] = 0.55;
  b[o + 16] = 1.0; b[o + 17] = 0.99; b[o + 18] = 0.34; b[o + 19] = 0.6;
  b[o + 20] = 0; b[o + 21] = 0;
}
const tPhys0 = performance.now();
let totalPairs = 0, totalContacts = 0, totalImpacts = 0;
for (let step = 0; step < 30; step++) {
  for (let i = 0; i < N; i++) engine.eb_integrate_body(bSlot.ptr, N * STRIDE, i, 1 / 60, 24.0);
  engine.eb_solve_loose_batch(bSlot.ptr, N * STRIDE, N, iSlot.ptr, 128 * 5, sSlot.ptr, 3);
  const st = wasmBuf('bench_s', Uint32Array, 3).view;
  totalPairs += st[0];
  totalContacts += st[1];
  totalImpacts += st[2];
}
const physMs = performance.now() - tPhys0;
assert.ok(totalContacts > 0, 'Expected live SAT brick collisions in 620-body cluster');

// 4. Verify Blood WASM Raycast & Connectivity/Rules
const rSlot = wasmBuf('bench_r', Float64Array, 8);
const c0 = chunks.get('0,0');
const dSlot = wasmBuf('bench_d', Uint8Array, 25600);
dSlot.view.set(c0.d);
assert.equal(engine.eb_ray_chunk(8.5, 90, 8.5, 0, -1, 0, 100, 0, 0, dSlot.ptr, 25600, rSlot.ptr, 8), 1);
const hit = wasmBuf('bench_r', Float64Array, 8).view;
assert.ok(hit[3] > 0 && hit[4] > 0);

const rbSlot = wasmBuf('bench_rb', Float64Array, 4);
assert.equal(engine.eb_ray_box(-4, 0.5, 0.5, 1, 0, 0, 0, 0, 0, 2, 2, 2, rbSlot.ptr, 4), 1);
assert.equal(wasmBuf('bench_rb', Float64Array, 4).view[0], 4);

console.log(JSON.stringify({
  engine: 'Blood WASM v3.0',
  version: engineStats.version,
  chunksGen25Ms: +genMs.toFixed(2),
  genPerChunkMs: +(genMs / 25).toFixed(2),
  chunksMesh9Ms: +meshMs.toFixed(2),
  meshPerChunkMs: +(meshMs / 9).toFixed(2),
  totalTris,
  totalStuds,
  totalMeshKB: +(totalBytes / 1024).toFixed(1),
  loosePhysics620x30Ms: +physMs.toFixed(2),
  loosePhysicsPerStepMs: +(physMs / 30).toFixed(2),
  totalPairs,
  totalContacts,
  totalImpacts
}, null, 2));
