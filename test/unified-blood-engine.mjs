// Headless Node Verification for the Thin WebGL2 GPU Presenter (js/blood_gpu_canvas.js)
// Verifies:
//   1. Zero-Three.js / zero-JS-physics / zero-JS-worldgen static purity & 0 "Blood" player labels
//   2. Faithful WebGL2 mock: shader compile/link, VAO/VBO/EBO upload (21 shapes + base_vertex rebase)
//   3. eb_urb_* 1:1 WASM ABI: mesh budget/build, init, tick, build_frame, warp (all 9 targets), blast
//   4. Shape-bucketed drawElementsInstanced <= 21 draw calls, zero NaN uniforms/buffers
//   5. Zero per-frame WASM/GL allocations across 60 steady-state frames + desktop/touch inputs
//   6. Clean resize & dispose (0 leaked GL objects, 0 leaked WASM allocations)
//   7. Auto-detects live eb_urb_* exports in engine/everbrick.wasm when available
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { performance } from 'node:perf_hooks';
import { UnifiedGpuPresenter, mountUnifiedEngine, WARP_TARGETS, SHAPE_COUNT, TIER_CAPS, GAME_MODES, TOOLS, MISSIONS } from '../js/blood_gpu_canvas.js';

function createMockWebGL2() {
  let nextId = 1;
  const stats = {
    shadersCreated: 0, shadersDeleted: 0,
    programsCreated: 0, programsDeleted: 0,
    vaosCreated: 0, vaosDeleted: 0,
    buffersCreated: 0, buffersDeleted: 0,
    bufferUploads: 0, subUploads: 0,
    drawArrays: 0, drawInstanced: 0,
    instancesDrawnThisFrame: 0, instancedCallsThisFrame: 0,
    nanValues: 0, lastViewport: [0, 0, 0, 0],
    lastUniforms: Object.create(null),
    vboFloats: 0, eboIndices: 0,
  };
  const liveBuffers = new Set();
  const liveVaos = new Set();
  const livePrograms = new Set();
  const bound = { ARRAY_BUFFER: null, ELEMENT_ARRAY_BUFFER: null, vao: null, prog: null };
  let activeProgName = '';

  const checkFinite = (arr, offset = 0, len = arr?.length ?? 0) => {
    if (!arr || typeof arr.length !== 'number') return;
    const end = Math.min(arr.length, offset + len);
    for (let i = offset; i < end; i++) {
      if (!Number.isFinite(arr[i])) stats.nanValues++;
    }
  };

  const gl = {
    VERTEX_SHADER: 0x8B31, FRAGMENT_SHADER: 0x8B30,
    COMPILE_STATUS: 0x8B81, LINK_STATUS: 0x8B82,
    ARRAY_BUFFER: 0x8892, ELEMENT_ARRAY_BUFFER: 0x8893,
    STATIC_DRAW: 0x88E4, DYNAMIC_DRAW: 0x88E8,
    FLOAT: 0x1406, UNSIGNED_INT: 0x1405, TRIANGLES: 0x0004,
    BLEND: 0x0BE2, DEPTH_TEST: 0x0B71, CULL_FACE: 0x0B44, BACK: 0x0405,
    LESS: 0x0201, DEPTH_BUFFER_BIT: 0x0100,
    SRC_ALPHA: 0x0302, ONE_MINUS_SRC_ALPHA: 0x0303,

    createShader(type) { stats.shadersCreated++; return { id: nextId++, type, src: '' }; },
    shaderSource(sh, src) { sh.src = String(src); },
    compileShader(sh) {
      assert(sh.src.startsWith('#version 300 es'), 'Shader must be WebGL2 GLSL ES 3.00');
      sh.compiled = true;
    },
    getShaderParameter(sh, p) { return p === gl.COMPILE_STATUS ? !!sh.compiled : true; },
    getShaderInfoLog() { return ''; },
    deleteShader(sh) { if (sh && !sh.deleted) { sh.deleted = true; stats.shadersDeleted++; } },

    createProgram() { const p = { id: nextId++, shaders: [], linked: false }; stats.programsCreated++; livePrograms.add(p); return p; },
    attachShader(p, sh) { p.shaders.push(sh); },
    linkProgram(p) { assert.equal(p.shaders.length, 2); p.linked = true; },
    getProgramParameter(p, param) { return param === gl.LINK_STATUS ? !!p.linked : true; },
    getProgramInfoLog() { return ''; },
    useProgram(p) { bound.prog = p; activeProgName = p ? `prog_${p.id}` : ''; },
    deleteProgram(p) { if (livePrograms.delete(p)) stats.programsDeleted++; },
    getUniformLocation(p, name) { return { progId: p.id, name }; },

    createVertexArray() { const v = { id: nextId++ }; stats.vaosCreated++; liveVaos.add(v); return v; },
    bindVertexArray(v) { bound.vao = v; },
    deleteVertexArray(v) { if (liveVaos.delete(v)) stats.vaosDeleted++; },

    createBuffer() { const b = { id: nextId++, byteLength: 0 }; stats.buffersCreated++; liveBuffers.add(b); return b; },
    bindBuffer(target, b) {
      if (target === gl.ARRAY_BUFFER) bound.ARRAY_BUFFER = b;
      else if (target === gl.ELEMENT_ARRAY_BUFFER) bound.ELEMENT_ARRAY_BUFFER = b;
    },
    deleteBuffer(b) { if (liveBuffers.delete(b)) stats.buffersDeleted++; },
    bufferData(target, data) {
      stats.bufferUploads++;
      if (typeof data === 'number') {
        if (target === gl.ARRAY_BUFFER && bound.ARRAY_BUFFER) bound.ARRAY_BUFFER.byteLength = data;
        return;
      }
      if (data instanceof Float32Array) {
        checkFinite(data);
        if (target === gl.ARRAY_BUFFER) stats.vboFloats = data.length;
      } else if (data instanceof Uint32Array && target === gl.ELEMENT_ARRAY_BUFFER) {
        stats.eboIndices = data.length;
      }
    },
    bufferSubData(_target, _dst, data, srcOffset = 0, length = data?.length ?? 0) {
      stats.subUploads++;
      if (data instanceof Float32Array) checkFinite(data, srcOffset, length);
    },

    enableVertexAttribArray() {},
    vertexAttribPointer() {},
    vertexAttribDivisor() {},
    viewport(x, y, w, h) { stats.lastViewport = [x, y, w, h]; },
    enable() {}, disable() {}, depthMask() {}, depthFunc() {}, cullFace() {}, blendFunc() {}, clear() {},

    uniformMatrix4fv(loc, _t, val) { checkFinite(val); stats.lastUniforms[`${activeProgName}.${loc?.name}`] = val.slice(0, 4); },
    uniform3f(loc, x, y, z) { checkFinite([x, y, z]); stats.lastUniforms[`${activeProgName}.${loc?.name}`] = [x, y, z]; },
    uniform3fv(loc, val) { checkFinite(val); stats.lastUniforms[`${activeProgName}.${loc?.name}`] = Array.from(val); },
    uniform1f(loc, v) { if (!Number.isFinite(v)) stats.nanValues++; stats.lastUniforms[`${activeProgName}.${loc?.name}`] = v; },
    uniform1i(loc, v) { stats.lastUniforms[`${activeProgName}.${loc?.name}`] = v; },

    drawArrays(_mode, _first, count) {
      assert(count > 0);
      stats.drawArrays++;
      stats.instancesDrawnThisFrame = 0;
      stats.instancedCallsThisFrame = 0;
    },
    drawElementsInstanced(_mode, count, _type, _offset, instCount) {
      assert(count > 0 && instCount > 0);
      stats.drawInstanced++;
      stats.instancedCallsThisFrame++;
      stats.instancesDrawnThisFrame += instCount;
    },
  };

  const listeners = new Map();
  const canvas = {
    width: 1280, height: 720, clientWidth: 1280, clientHeight: 720,
    getContext(kind) { return kind === 'webgl2' ? gl : null; },
    addEventListener(ev, fn) { if (!listeners.has(ev)) listeners.set(ev, []); listeners.get(ev).push(fn); },
    removeEventListener(ev, fn) {
      const arr = listeners.get(ev);
      if (arr) { const i = arr.indexOf(fn); if (i >= 0) arr.splice(i, 1); }
    },
    dispatch(ev, payload) { for (const fn of (listeners.get(ev) || [])) fn(payload); },
  };
  return { gl, canvas, stats, liveBuffers, liveVaos, livePrograms, listeners };
}

function createMockUrbWasm({ withDetailExports = true } = {}) {
  const memory = new WebAssembly.Memory({ initial: 384 }); // 24 MiB (fits 150k instances cleanly)
  let heap = 65536;
  const liveAllocs = new Map();
  let allocCount = 0, freeCount = 0, tickCount = 0, buildFrameCount = 0;
  let setDetailCalls = 0, autoTuneCalls = 0;
  let detailScale = 1.0, targetFps = 120.0, emaMs = 1000.0 / 120.0;
  const blasts = [];
  let destroyedBricks = 0;

  const WARP_POSE = [
    [0, 32, 0, 9.81, 0],        // 0 Metropolis
    [480, 38, 40, 9.81, 1],     // 1 Vitruvian
    [-480, 52, 120, 9.81, 2],   // 2 Harbor Bridge
    [160, 28, -520, 9.81, 3],   // 3 Spaceport
    [-320, 88, -420, 9.81, 4],  // 4 Alpine
    [620, 26, -340, 9.81, 5],   // 5 Giza
    [0, 420, 0, 4.10, 6],       // 6 Orbit Flat-Earth
    [0, 1450, 900, 1.62, 7],    // 7 Real Sphere Moon
    [0, 4800, 3600, 0.02, 8],   // 8 Full Solar System
  ];

  const exports = {
    memory,
    blood_alloc(bytes, align = 16) {
      const a = Math.max(16, align | 0);
      heap = (heap + a - 1) & ~(a - 1);
      const ptr = heap;
      heap += Math.max(16, bytes | 0);
      liveAllocs.set(ptr, bytes);
      allocCount++;
      return ptr;
    },
    blood_free(ptr, _bytes) {
      if (liveAllocs.delete(ptr >>> 0)) freeCount++;
    },
    eb_urb_version: () => 500,
    eb_urb_shape_count: () => 21,
    eb_urb_mesh_budget(outPtr, outLen) {
      assert(outLen >= 3);
      const out = new Uint32Array(memory.buffer, outPtr, outLen);
      out[0] = 21 * 24 * 8; // 24 verts/shape * 8 f32
      out[1] = 21 * 36;     // 36 indices/shape
      out[2] = 65;          // 21*3 + 2 totals
      return 1;
    },
    eb_urb_build_meshes(vPtr, vLen, iPtr, iLen, sPtr, sLen) {
      assert(vLen >= 21 * 24 * 8 && iLen >= 21 * 36 && sLen >= 65);
      const verts = new Float32Array(memory.buffer, vPtr, vLen);
      const idx = new Uint32Array(memory.buffer, iPtr, iLen);
      const slices = new Uint32Array(memory.buffer, sPtr, sLen);
      const tags = [0.0, 0.5, 1.0, 1.2];
      for (let s = 0; s < 21; s++) {
        const baseV = s * 24;
        for (let v = 0; v < 24; v++) {
          const o = (baseV + v) * 8;
          verts[o] = (v & 1) ? 0.98 : -0.98;
          verts[o + 1] = (v & 2) ? 0.98 : -0.98;
          verts[o + 2] = (v & 4) ? 0.98 : -0.98;
          verts[o + 3] = 0; verts[o + 4] = 1; verts[o + 5] = 0;
          verts[o + 6] = 0.85 + 0.15 * ((v & 1) ? 1 : 0);
          verts[o + 7] = tags[v & 3];
        }
        const fi = s * 36;
        for (let k = 0; k < 36; k++) idx[fi + k] = k % 24; // relative to baseV!
        slices[s * 3] = fi;
        slices[s * 3 + 1] = 36;
        slices[s * 3 + 2] = baseV;
      }
      slices[63] = 21 * 24;
      slices[64] = 21 * 36;
      return 21;
    },
    eb_urb_state_words: () => 160,
    eb_urb_init(sPtr, sLen, seed) {
      assert(sLen >= 160);
      const st = new Float64Array(memory.buffer, sPtr, sLen);
      st.fill(0);
      st[0] = 0; st[1] = 32; st[2] = 0; st[6] = 0; st[7] = -0.15;
      st[8] = 0; st[9] = 0; st[15] = seed >>> 0; st[18] = 32; st[19] = 9.81;
      return 1;
    },
    eb_urb_tick(sPtr, sLen, dt, inpPtr, inpLen) {
      assert(inpLen >= 12);
      tickCount++;
      const st = new Float64Array(memory.buffer, sPtr, sLen);
      const inp = new Float64Array(memory.buffer, inpPtr, inpLen);
      st[6] += inp[3] * dt;
      st[7] = Math.max(-1.48, Math.min(1.48, st[7] + inp[4] * dt));
      const speed = inp[5] > 0.5 ? 54 : 28;
      const cy = Math.cos(st[6]), sy = Math.sin(st[6]);
      st[0] += (cy * inp[0] - sy * inp[1]) * speed * dt;
      st[1] += inp[2] * speed * dt;
      st[2] += (sy * inp[0] + cy * inp[1]) * speed * dt;
      return 1;
    },
    eb_urb_warp(sPtr, sLen, targetId) {
      const st = new Float64Array(memory.buffer, sPtr, sLen);
      const p = WARP_POSE[targetId] || WARP_POSE[0];
      st[0] = p[0]; st[1] = p[1]; st[2] = p[2];
      st[9] = p[4]; st[18] = p[1]; st[19] = p[3]; st[20] = targetId;
      return 1;
    },
    eb_urb_blast(sPtr, _sLen, cx, cy, cz, radius) {
      blasts.push({ cx, cy, cz, radius });
      destroyedBricks += Math.min(64, Math.max(4, Math.round(radius * 3)));
      return destroyedBricks;
    },
    eb_urb_build_frame(sPtr, sLen, deviceTier, instPtr, instLen, maxInst, statsPtr, statsLen) {
      buildFrameCount++;
      const st = new Float64Array(memory.buffer, sPtr, sLen);
      const inst = new Float32Array(memory.buffer, instPtr, instLen);
      const stats = new Float64Array(memory.buffer, statsPtr, statsLen);
      const target = st[9] | 0;
      const baseCount = deviceTier === 0 ? 1200 : (deviceTier === 1 ? 2400 : 3600);
      const scaledBase = Math.max(21, Math.round(baseCount * detailScale));
      const total = Math.max(21, Math.min(maxInst, scaledBase - destroyedBricks));
      // Shapes 0..17 opaque, 18..20 translucent (glass/water) -> strictly <= 21 instanced draw calls total!
      for (let i = 0; i < total; i++) {
        const o = i * 16;
        const shapeId = i % 21;
        const isTrans = shapeId >= 18;
        inst[o] = st[0] + ((i % 64) - 32) * 2.0;
        inst[o + 1] = Math.max(0, st[1] - 12 + ((i >> 6) % 12) * 1.2);
        inst[o + 2] = st[2] - 24 - ((i >> 10) * 6);
        inst[o + 3] = 1.0; inst[o + 4] = 1.2; inst[o + 5] = 2.0;
        inst[o + 6] = (i % 4) * 1.5707963; inst[o + 7] = 0.0;
        inst[o + 8] = ((i * 37) % 255) / 255;
        inst[o + 9] = ((i * 73) % 255) / 255;
        inst[o + 10] = ((i * 113) % 255) / 255;
        inst[o + 11] = isTrans ? -0.45 : (shapeId === 10 ? 1.8 : 0.0);
        inst[o + 12] = shapeId;
        inst[o + 13] = isTrans ? 1 : (shapeId === 11 ? 5 : 0); // glass/metal/ABS
        inst[o + 14] = i < 1800 ? 0 : (target >= 6 ? 3 : 1);
        inst[o + 15] = 0;
      }
      stats[0] = total;
      stats[1] = Math.min(total, 1800);
      stats[2] = Math.max(0, total - 1800);
      stats[3] = target >= 6 ? 6 : 0;
      stats[4] = target;
      stats[5] = st[19];
      stats[6] = st[18];
      stats[7] = 1;
      return total;
    },
  };
  if (withDetailExports) {
    exports.eb_urb_set_detail = (_sPtr, _sLen, ds, tf) => {
      setDetailCalls++;
      if (Number.isFinite(ds)) detailScale = Math.max(0.15, Math.min(4.0, ds));
      targetFps = (Number.isFinite(tf) && tf > 0) ? Math.max(30.0, Math.min(240.0, tf)) : 0.0;
      if (targetFps > 0) emaMs = 1000.0 / targetFps;
      return 1;
    };
    exports.eb_urb_auto_tune_detail = (_sPtr, _sLen, frameMs) => {
      autoTuneCalls++;
      if (!Number.isFinite(frameMs) || frameMs <= 0) return detailScale;
      const safeMs = Math.max(0.5, Math.min(250.0, frameMs));
      emaMs = emaMs * 0.85 + safeMs * 0.15;
      if (targetFps <= 0) return detailScale;
      const targetMs = 1000.0 / targetFps;
      if (emaMs > targetMs * 1.06) {
        const over = Math.min(2.5, (emaMs - targetMs) / targetMs);
        const stepDown = Math.max(0.012, Math.min(0.10, over * 0.065));
        detailScale = Math.max(0.15, detailScale * (1.0 - stepDown));
      } else if (emaMs < targetMs * 0.88) {
        const head = Math.min(1.0, (targetMs - emaMs) / targetMs);
        const stepUp = Math.max(0.008, Math.min(0.06, head * 0.055));
        detailScale = Math.min(4.0, detailScale * (1.0 + stepUp));
      }
      return detailScale;
    };
  }
  return {
    exports,
    getMeta: () => ({ allocCount, freeCount, liveAllocs: liveAllocs.size, tickCount, buildFrameCount, setDetailCalls, autoTuneCalls, blasts }),
  };
}

// 1. Static purity & kid-safe label checks
const src = readFileSync(new URL('../js/blood_gpu_canvas.js', import.meta.url), 'utf8');
assert(!/from\s+['"]three/.test(src), 'blood_gpu_canvas.js must NOT import Three.js');
assert(!/mega_world|space_flight|brick_lod_near|physics\.js|worldgen\.js/.test(src), 'Must contain zero JS physics/worldgen imports');
assert.equal(SHAPE_COUNT, 21);
assert.equal(WARP_TARGETS.length, 9);
assert.deepEqual(Array.from(TIER_CAPS), [32000, 65000, 150000], 'Updated tier capacities: 32k phone / 65k iPad / 150k desktop');
for (const t of WARP_TARGETS) {
  assert(!/blood/i.test(t.label), `Kid-safe violation in warp label: ${t.label}`);
}
assert.equal(GAME_MODES.length, 3, '3 game modes: Survival, Creative, Chaos Arena');
assert.equal(TOOLS.length, 12, '12 tools in dock');
assert.equal(MISSIONS.length, 8, '8 missions');
assert.deepEqual(TOOLS.filter(t => t.chaosOnly).map(t => t.id), [9, 10, 11], 'Only tools 9,10,11 are chaosOnly');
for (const t of TOOLS) assert(!/blood|three/i.test(t.label), `Kid-safe violation in tool label: ${t.label}`);

// Verify v6.0 WebGL2 Animal Logic shader constraints: zero texture fetches, zero loops, guarded pow()
const shaderBlocks = [...src.matchAll(/const\s+(?:SKY_VERT|SKY_FRAG|BRICK_VERT|BRICK_FRAG|AGX_GLSL)\s*=\s*`([\s\S]*?)`;/g)].map(m => m[1]);
assert.equal(shaderBlocks.length, 5, 'Expected AGX_GLSL + 4 GLSL ES 3.00 shader blocks');
const allGlsl = shaderBlocks.join('\n').replace(/\/\/[^\n]*/g, '').replace(/\/\*[\s\S]*?\*\//g, '');
assert(!/\b(texture|texture2D|textureLod|texelFetch|sampler2D|samplerCube)\b/.test(allGlsl), 'WebGL2 shaders must use ZERO texture fetches');
assert(!/\b(for|while)\s*\(/.test(allGlsl), 'WebGL2 shaders must use ZERO loops');
for (const m of allGlsl.matchAll(/\bpow\s*\(([^;]+)\)/g)) {
  const arg = m[1];
  assert(/^(max\(|clamp\(|sdot\b|rSun\b)/.test(arg.trim()), `Mobile safety violation: unguarded pow(${arg})`);
}
assert(allGlsl.includes('warmAbs') && allGlsl.includes('studCollarRing') && allGlsl.includes('jointSeam'), 'v6.0 Animal Logic ABS SSS, stud collar rings & brick joint contact AO must be present');

// Verify index.html & v5.html are byte-identical v6.0 with 0 "three" and 0 visible "blood" strings
const indexHtml = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const v5Html = readFileSync(new URL('../v5.html', import.meta.url), 'utf8');
assert.equal(indexHtml, v5Html, 'v5.html must stay byte-identical to index.html');
assert(indexHtml.includes('<title>Everbrick v6.0</title>'), 'index.html title must be Everbrick v6.0');
assert(indexHtml.includes('<span class="brand-ver">v6.0</span>'), 'index.html HUD version pill must be v6.0');
assert(indexHtml.includes('href="./brand/"'), 'index.html must link directly to ./brand/');
assert(indexHtml.includes('href="./brand/compare.html"'), 'index.html must link cleanly to ./brand/compare.html');
assert(indexHtml.includes('data-mode="0"') && indexHtml.includes('data-mode="1"') && indexHtml.includes('data-mode="2"'), 'Mode switcher must include Survival/Creative/Chaos Arena');
assert(indexHtml.includes('chaosOnly') && indexHtml.includes("btn.style.display = hideChaos ? 'none' : ''"), 'Survival mode must hide chaos-only tools 9,10,11');
assert(!/three/i.test(indexHtml), 'index.html must contain ZERO "three" strings');
const htmlWithoutImports = indexHtml.replace(/from\s+['"][^'"]*blood_gpu_canvas\.js['"]/g, '');
assert(!/blood/i.test(htmlWithoutImports), 'index.html must contain ZERO visible "blood" strings');

// 2. Mount presenter against mock WebGL2 + mock eb_urb_* WASM
const mockGl = createMockWebGL2();
const mockWasm = createMockUrbWasm();
const app = await mountUnifiedEngine(mockGl.canvas, mockWasm.exports, { seed: 4242, deviceTier: 2, headless: true });

assert.equal(app.presenter instanceof UnifiedGpuPresenter, true);
assert.equal(mockGl.stats.programsCreated, 2, 'Sky + Brick WebGL2 programs compiled');
assert.equal(mockGl.stats.shadersDeleted, 4, 'Temporary shader handles cleaned up');
assert.equal(mockGl.stats.vboFloats, 21 * 24 * 8, 'All 21 shape meshes uploaded to VBO');
assert.equal(mockGl.stats.eboIndices, 21 * 36, 'All 21 shape indices uploaded to EBO');

// 3. Test all 9 warp destinations (0..8)
const warpSummary = [];
for (const target of WARP_TARGETS) {
  app.warpTo(target.id);
  const tel = app.stepFrame(1 / 60);
  assert.equal(tel.activeCityId, target.id, `Warp target ${target.label} activeCityId mismatch`);
  assert(tel.instancedDrawCalls >= 1 && tel.instancedDrawCalls <= 21,
    `Draw calls ${tel.instancedDrawCalls} must be in [1..21] at ${target.label}`);
  assert.equal(mockGl.stats.instancedCallsThisFrame, tel.instancedDrawCalls);
  assert.equal(mockGl.stats.instancesDrawnThisFrame, tel.opaqueInstances + tel.transInstances);
  assert(tel.totalInstances > 0, `Instances must be > 0 at ${target.label}`);
  if (target.id >= 6) assert(tel.camAlt >= 220 && tel.planetInstances > 0, `Space mode expected at ${target.label}`);
  else assert(tel.camAlt < 220, `Surface mode expected at ${target.label}`);
  warpSummary.push({ id: target.id, label: target.label, draws: tel.instancedDrawCalls, alt: tel.camAlt, inst: tel.totalInstances });
}

// 4. Test blastAhead()
app.warpTo(0);
app.setDetailScale(1.0); // Lock detail so blast delta is strictly from crater removal
const beforeBlast = app.stepFrame(1 / 60).totalInstances;
app.blastAhead(12, 20);
const afterBlast = app.stepFrame(1 / 60).totalInstances;
assert(afterBlast < beforeBlast, `blastAhead should destroy bricks (${afterBlast} < ${beforeBlast})`);
assert.equal(mockWasm.getMeta().blasts.length, 1);
assert(Number.isFinite(mockWasm.getMeta().blasts[0].cx));
app.setTargetFps(120);

// 5. Test desktop & multi-touch inputs (including 3-finger pinch-safe ignore)
mockGl.canvas.dispatch('mousedown', { button: 0, clientX: 400, clientY: 300, detail: 1 });
mockGl.canvas.dispatch('touchstart', { touches: [{ identifier: 1, clientX: 120, clientY: 500 }], changedTouches: [{ identifier: 1, clientX: 120, clientY: 500 }] });
mockGl.canvas.dispatch('touchmove', { touches: [{ identifier: 1, clientX: 170, clientY: 450 }], changedTouches: [{ identifier: 1, clientX: 170, clientY: 450 }] });
mockGl.canvas.dispatch('touchstart', { touches: [{}, {}, {}], changedTouches: [] }); // 3-finger pinch ignored
const inputTel = app.stepFrame(1 / 60);
assert(inputTel.totalInstances > 0);
mockGl.canvas.dispatch('touchend', { changedTouches: [{ identifier: 1 }] });

// 6. Test resize
app.resize(1920, 1080);
assert.deepEqual(mockGl.stats.lastViewport, [0, 0, 1920, 1080]);
app.resize(390, 844);
assert.deepEqual(mockGl.stats.lastViewport, [0, 0, 390, 844]);

// 7. Steady-state zero-per-frame-allocation & performance verification (60 frames)
for (let i = 0; i < 10; i++) app.stepFrame(1 / 60);
const allocsBefore = mockWasm.getMeta().allocCount;
const bufsBefore = mockGl.stats.buffersCreated;
const vaosBefore = mockGl.stats.vaosCreated;
const tStart = performance.now();
for (let i = 0; i < 60; i++) app.stepFrame(1 / 60);
const avgFrameMs = (performance.now() - tStart) / 60;
assert.equal(mockWasm.getMeta().allocCount, allocsBefore, 'Zero WASM allocations during steady-state frames');
assert.equal(mockGl.stats.buffersCreated, bufsBefore, 'Zero GL buffer allocations during steady-state frames');
assert.equal(mockGl.stats.vaosCreated, vaosBefore, 'Zero GL VAO allocations during steady-state frames');
assert.equal(mockGl.stats.nanValues, 0, 'Zero NaN/Infinity values in uniforms or GPU buffers');

// 8. Clean dispose (zero GL & WASM leaks)
app.dispose();
assert.equal(mockGl.liveBuffers.size, 0, 'All WebGL2 buffers deleted on dispose');
assert.equal(mockGl.liveVaos.size, 0, 'All WebGL2 VAOs deleted on dispose');
assert.equal(mockGl.livePrograms.size, 0, 'All WebGL2 programs deleted on dispose');
assert.equal(mockWasm.getMeta().liveAllocs, 0, 'All WASM linear-memory slots freed on dispose');

// 8b. Dynamic Target-FPS & detail_scale controller verification (both Pure-Blood WASM ABI & JS fallback)
const detailResults = {};
for (const modeName of ['wasmNative', 'jsFallback']) {
  const glD = createMockWebGL2();
  const wasmD = createMockUrbWasm({ withDetailExports: modeName === 'wasmNative' });
  const eng = await mountUnifiedEngine(glD.canvas, wasmD.exports, {
    seed: 9001, deviceTier: 2, targetFps: 120, detailScale: 1.0, headless: true,
  });

  // Verify initial state & telemetry fields
  const initSt = eng.getDetailState();
  assert.equal(initSt.autoMode, true);
  assert.equal(initSt.targetFps, 120);
  assert.equal(initSt.detailScale, 1.0);

  // Slow frames (22 ms vs target 120 FPS = 8.33 ms): must decrease smoothly toward 0.15 with zero NaN/oscillation
  let prev = eng.getDetailState().detailScale;
  for (let i = 0; i < 65; i++) {
    const tel = eng.stepFrame(0.022, null, 22.0);
    assert(Number.isFinite(tel.detailScale) && Number.isFinite(tel.emaFrameMs), `${modeName} NaN on slow frame`);
    assert(tel.detailScale <= prev + 1e-12, `${modeName} oscillated upward during slow frames (${tel.detailScale} > ${prev})`);
    assert(tel.detailScale >= 0.15 - 1e-12 && tel.detailScale <= 4.0 + 1e-12);
    prev = tel.detailScale;
  }
  const slowEnd = eng.getDetailState().detailScale;
  assert(slowEnd <= 0.20, `${modeName} slow frames must reduce detailScale toward 0.15 (got ${slowEnd})`);

  // Fast frames (2.5 ms vs target 120 FPS = 8.33 ms): must ramp smoothly UP toward 4.0 with zero NaN/oscillation
  eng.setDetailScale(1.0, true);
  eng.setTargetFps(120);
  // Let EMA settle below 0.88 * 8.33 ms first, then assert non-decreasing climb to 4.0
  let prevFast = eng.getDetailState().detailScale;
  for (let i = 0; i < 120; i++) {
    const tel = eng.stepFrame(0.0025, null, 2.5);
    assert(Number.isFinite(tel.detailScale) && Number.isFinite(tel.emaFrameMs), `${modeName} NaN on fast frame`);
    assert(tel.detailScale >= prevFast - 1e-12, `${modeName} oscillated downward during fast frames (${tel.detailScale} < ${prevFast})`);
    assert(tel.detailScale >= 0.15 - 1e-12 && tel.detailScale <= 4.0 + 1e-12);
    prevFast = tel.detailScale;
  }
  const fastEnd = eng.getDetailState().detailScale;
  assert(fastEnd >= 3.8, `${modeName} fast frames must ramp detailScale up toward 4.0 (got ${fastEnd})`);

  // Manual setDetailScale(2.75) locks autoMode = false and holds 2.75 under both slow and fast frames
  const manSt = eng.setDetailScale(2.75);
  assert.equal(manSt.autoMode, false);
  assert.equal(manSt.targetFps, 0);
  assert.equal(manSt.detailScale, 2.75);
  for (let i = 0; i < 15; i++) {
    const tSlow = eng.stepFrame(0.022, null, 22.0);
    assert.equal(tSlow.autoMode, false);
    assert.equal(tSlow.detailScale, 2.75, `${modeName} manual lock must hold 2.75 on slow frame`);
  }
  for (let i = 0; i < 15; i++) {
    const tFast = eng.stepFrame(0.0025, null, 2.5);
    assert.equal(tFast.autoMode, false);
    assert.equal(tFast.detailScale, 2.75, `${modeName} manual lock must hold 2.75 on fast frame`);
  }

  // Verify WASM exports were preferred when present
  if (modeName === 'wasmNative') {
    assert(wasmD.getMeta().setDetailCalls >= 3, 'Must invoke eb_urb_set_detail when exported');
    assert(wasmD.getMeta().autoTuneCalls >= 100, 'Must invoke eb_urb_auto_tune_detail when exported');
  }
  detailResults[modeName] = { slowEnd: +slowEnd.toFixed(3), fastEnd: +fastEnd.toFixed(3), manualHold: eng.getDetailState().detailScale };
  eng.dispose();
  assert.equal(glD.liveBuffers.size, 0);
  assert.equal(wasmD.getMeta().liveAllocs, 0);
}

// Verify phone device tier auto-defaults to 60 FPS and desktop/iPad auto-default to 120 FPS
{
  const glP = createMockWebGL2(), wasmP = createMockUrbWasm();
  const phoneEng = await mountUnifiedEngine(glP.canvas, wasmP.exports, { deviceTier: 0, headless: true });
  assert.equal(phoneEng.getDetailState().targetFps, 60, 'Phone tier auto-defaults to 60 FPS');
  assert.equal(phoneEng.presenter.maxInstances, 32000, 'Phone maxInstances = 32,000');
  phoneEng.dispose();

  const glI = createMockWebGL2(), wasmI = createMockUrbWasm();
  const ipadEng = await mountUnifiedEngine(glI.canvas, wasmI.exports, { deviceTier: 1, headless: true });
  assert.equal(ipadEng.getDetailState().targetFps, 120, 'iPad tier auto-defaults to 120 FPS');
  assert.equal(ipadEng.presenter.maxInstances, 65000, 'iPad maxInstances = 65,000');
  ipadEng.dispose();
}

// 9. Auto-detect live eb_urb_* + eb_gp_* exports in engine/everbrick.wasm
let liveWasmUrbPresent = false;
let liveWasmGpPresent = false;
let liveWasmDraws = 0;
let liveWasmInst = 0;
let liveWasmGpInst = 0;
let liveGameplaySummary = null;
const wasmPath = new URL('../engine/everbrick.wasm', import.meta.url);
if (existsSync(wasmPath)) {
  const bytes = readFileSync(wasmPath);
  const { instance } = await WebAssembly.instantiate(bytes, {});
  instance.exports.__wasm_call_ctors?.();
  if (typeof instance.exports.eb_urb_version === 'function') {
    liveWasmUrbPresent = true;
    const liveGl = createMockWebGL2();
    const liveApp = await mountUnifiedEngine(liveGl.canvas, instance.exports, { seed: 777, gameMode: 1, headless: true });

    // Verify all 9 warps <= 21 draw calls with unified world + gameplay buffer
    for (const target of WARP_TARGETS) {
      liveApp.warpTo(target.id);
      const t = liveApp.stepFrame(1 / 60);
      assert(t.instancedDrawCalls >= 1 && t.instancedDrawCalls <= 21, `Live WASM draw calls ${t.instancedDrawCalls} > 21 at ${target.label}`);
      assert.equal(t.opaqueInstances + t.transInstances, t.totalInstances, 'Zero dropped instances across opaque + trans buckets');
      liveWasmDraws = Math.max(liveWasmDraws, t.instancedDrawCalls);
      liveWasmInst = Math.max(liveWasmInst, t.totalInstances);
    }

    // Full Pure-Blood Gameplay v5.2 live WASM verification
    if (typeof instance.exports.eb_gp_version === 'function') {
      liveWasmGpPresent = true;
      assert.equal(liveApp.presenter.gpVersion, 520, 'Live eb_gp_version must be 520');
      liveApp.warpTo(0); // Metropolis Avenue
      liveApp.stepFrame(1 / 60);

      // A. Survival mode (0) strictly hides & blocks chaos tools 9, 10, 11
      const survHud = liveApp.setGameMode(0);
      assert.equal(survHud.mode, 0, 'Mode switched to Survival (0)');
      for (const chaosId of [9, 10, 11]) {
        assert.equal(liveApp.useActiveTool(chaosId), 0, `Survival mode MUST reject chaos tool ${chaosId}`);
        liveApp.selectTool(chaosId);
        assert(liveApp.getGameplayHud().activeTool < 9, `Survival selectTool MUST refuse tool ${chaosId}`);
      }

      // B. Creative (1) and Chaos Arena (2) allow all 12 tools (including 9, 10, 11)
      liveApp.setGameMode(1);
      assert.equal(liveApp.getGameplayHud().mode, 1);
      assert.equal(liveApp.useActiveTool(0), 1, 'Creative Build tool succeeds');
      assert.equal(liveApp.useActiveTool(2), 1, 'Creative Dynamite tool succeeds');
      assert.equal(liveApp.useActiveTool(4), 1, 'Creative Blaster tool succeeds');
      assert.equal(liveApp.useActiveTool(5), 1, 'Creative Rocket tool succeeds');
      assert.equal(liveApp.useActiveTool(8), 1, 'Creative Jetpack tool succeeds');
      assert.equal(liveApp.useActiveTool(10), 1, 'Creative Tornado tool succeeds');

      liveApp.setGameMode(2);
      assert.equal(liveApp.getGameplayHud().mode, 2);
      const spawned = liveApp.spawnEnemyWave(16);
      assert(spawned > 0, `spawnEnemyWave must spawn raiders (got ${spawned})`);
      assert.equal(liveApp.useActiveTool(9), 1, 'Chaos Arena Black Hole succeeds');
      assert.equal(liveApp.useActiveTool(11), 1, 'Chaos Arena Meteor succeeds');

      // Aim at an active enemy to test Freeze (7) cleanly, or verify non-throwing return
      liveApp.selectTool(7);
      const freezeRes = liveApp.useActiveTool(7);
      assert(freezeRes === 0 || freezeRes === 1);

      // C. Mega Volumetric LEGO Explosion + live concatenated GPU buffer (> 200 gp instances, <= 21 draw calls)
      assert(liveApp.triggerMegaExplosion(28.0, 14.0) > 0, 'triggerMegaExplosion must succeed');
      const combatTel = liveApp.stepFrame(1 / 60);
      liveWasmGpInst = combatTel.gpInstances;
      liveWasmDraws = Math.max(liveWasmDraws, combatTel.instancedDrawCalls);
      assert(combatTel.gpInstances > 200, `Live gpInstances must be > 200 during combat/explosion (got ${combatTel.gpInstances})`);
      assert.equal(combatTel.worldInstances + combatTel.gpInstances, combatTel.totalInstances, 'Unified buffer must concatenate world + gp instances');
      assert.equal(combatTel.opaqueInstances + combatTel.transInstances, combatTel.totalInstances, 'All world + gp instances drawn');
      assert(combatTel.instancedDrawCalls <= 21, `Unified world+gp draw calls must stay <= 21 (got ${combatTel.instancedDrawCalls})`);

      // D. Vehicle boarding, driving & smooth camera chase + clean exit
      liveApp.warpTo(0);
      const seat = liveApp.toggleVehicle();
      assert(seat >= 0, `toggleVehicle at Metropolis must board nearby vehicle (got ${seat})`);
      const driveInp = new Float64Array(12);
      driveInp[0] = 1.0; driveInp[2] = 1.0; driveInp[6] = -1;
      for (let i = 0; i < 15; i++) liveApp.stepFrame(1 / 30, driveInp);
      const driveHud = liveApp.getGameplayHud();
      assert.equal(driveHud.activeVehicleSlot, seat, 'HUD must report active seated vehicle');
      assert(driveHud.vehicleSpeed > 1.0, `Driving vehicle must gain speed (got ${driveHud.vehicleSpeed})`);
      assert(driveHud.activeOmrSetIdx >= 0, `Seated vehicle must report OMR set idx (got ${driveHud.activeOmrSetIdx})`);
      const exitSlot = liveApp.toggleVehicle();
      assert.equal(exitSlot, -1, 'toggleVehicle again must cleanly exit vehicle');
      assert.equal(liveApp.getGameplayHud().activeVehicleSlot, -1);

      const finalHud = liveApp.getGameplayHud();
      assert(finalHud.aliveNpcs === 32, `32 live Metropolis NPCs expected (got ${finalHud.aliveNpcs})`);
      assert(finalHud.activeVfxBricks > 0, `Volumetric VFX bricks must be active (got ${finalHud.activeVfxBricks})`);
      assert(finalHud.activeDebris > 0, `Bouncing LEGO debris must be active (got ${finalHud.activeDebris})`);
      liveGameplaySummary = {
        gpVersion: liveApp.presenter.gpVersion,
        gpInstances: combatTel.gpInstances,
        worldInstances: combatTel.worldInstances,
        unifiedDrawCalls: combatTel.instancedDrawCalls,
        aliveNpcs: finalHud.aliveNpcs,
        aliveEnemies: finalHud.aliveEnemies,
        activeVfxBricks: finalHud.activeVfxBricks,
        activeDebris: finalHud.activeDebris,
        boardedSlot: seat,
        driveSpeed: driveHud.vehicleSpeed,
      };
    }

    assert.equal(liveGl.stats.nanValues, 0, 'Zero NaN in live WASM render');
    liveApp.dispose();
    assert.equal(liveGl.liveBuffers.size, 0, 'Zero leaked GL buffers on live dispose');
    assert.equal(liveGl.liveVaos.size, 0, 'Zero leaked GL VAOs on live dispose');
    assert.equal(liveGl.livePrograms.size, 0, 'Zero leaked GL programs on live dispose');
  }
}

console.log('PASS unified-blood-engine.mjs', JSON.stringify({
  presenterLines: src.trim().split('\n').length,
  shapesUploaded: SHAPE_COUNT,
  warpTargetsVerified: warpSummary.length,
  maxInstancedDrawCalls: Math.max(...warpSummary.map(w => w.draws)),
  steadyStateAvgMs: +avgFrameMs.toFixed(3),
  nanValues: mockGl.stats.nanValues,
  leakedGlObjects: mockGl.liveBuffers.size + mockGl.liveVaos.size + mockGl.livePrograms.size,
  leakedWasmAllocs: mockWasm.getMeta().liveAllocs,
  kidSafeLabels: WARP_TARGETS.length,
  liveWasmUrbPresent,
  liveWasmGpPresent,
  liveWasmDraws,
  liveWasmInst,
  liveWasmGpInst,
  liveGameplaySummary,
  detailResults,
}));
