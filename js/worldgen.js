// The world: endless, seeded, made only of bricks.
// World generation, slope grading, running-bond courses, and chunk meshing run in Blood WASM.
import { H, SEED, hash, setSeed, hashi, rng, noise2, noise3, fbm, ridge, smooth, clamp, lerp } from './util.js';
import { registerTerrain, shapes, grade, courses, ramp, directions } from './terrain.js';
import { engine, wasmReady, wasmBuf, engineStats } from './kernel.js';

export const C = 16, WH = 100, SEA = 30, LOT = 32, REG = 460;
// [name, colour, flags] t terrain, s smooth top (no studs), g glow, h hardness
export const M = [null,
  ['meadow',0x5faf3f,{t:1}],['earth',0x8a5a35,{t:1}],['stone',0x8f979c,{t:1,h:2}],['deepstone',0x4b5259,{t:1,h:3}],['bedrock',0x1b1e22,{t:1,h:99}],
  ['sand',0xe6cf94,{t:1}],['snow',0xf3f6f7,{t:1}],['red rock',0xc4633a,{t:1,h:2}],['moon dust',0xb9b7b4,{t:1}],['ash',0x37343a,{t:1,h:2}],
  ['road',0x3f454b,{t:1,s:1}],['road paint',0xf2efe6,{t:1,s:1}],['pavement',0xb4babd,{t:1}],['pellet ore',0xe8488a,{t:1,h:2,g:.12}],['metal ore',0xd9a441,{t:1,h:4,g:.15}],
  ['glow crystal',0x59e6ff,{t:1,h:2,g:1.4}],['lava',0xff5a1a,{t:1,s:1,g:2.2,h:99}],['fern',0x2f7d3b,{t:1}],
  ['timber',0x7b4c2a],['leaf',0x3c9440],['window',0x7cc7dd,{s:1,g:.05,w:1}],['chalk',0xeeeae0],['tomato',0xcf3f2c],['sunflower',0xf2b72a],['cobalt',0x2b5fb5],['lagoon',0x1d9b98],['tangerine',0xec8129],
  ['slate',0x4d565d],['fog',0xa4acb1],['plum',0x7a4796],['bubblegum',0xea86b2],['coal',0x24282d],['dune',0xd6b981],['plank',0xa9713f],['pine',0x276349],['ice',0xa9dcf0,{s:1}],
  ['lamp',0xffe2a0,{s:1,g:1.8}],['neon rose',0xff4f8a,{s:1,g:1.3}],['neon mint',0x54f0b8,{s:1,g:1.3}],['roof',0xa8432f],['moss',0x6d9441],['rust',0x9c5230],['mint',0x9ad9bd],
];
export const ID = {}; M.forEach((m, i) => { if (m) ID[m[0].replace(/ (\w)/g, (_, c) => c.toUpperCase())] = i; });
registerTerrain(M, ID);
export const FL = M.map(m => (m && m[2]) || {});
const lin = v => { v /= 255; return v < .04045 ? v / 12.92 : Math.pow((v + .055) / 1.055, 2.4); };
const COL = M.map(m => m ? { r: lin(m[1] >> 16), g: lin(m[1] >> 8 & 255), b: lin(m[1] & 255) } : null);
export const flags = id => FL[id], isTerrain = id => !!FL[id].t, hardness = id => FL[id].h || 1, colorOf = id => COL[id];

export const THEMES = [
  { k: 'city', n: 'Clatterford', d: 'a city that never stops adding floors', top: ID.meadow, sky: [0x4aa7e0, 0xd5eef5] },
  { k: 'keep', n: 'Keepmoor', d: 'castles, bakers and old grudges', top: ID.meadow, sky: [0x5b9fd8, 0xe6eede] },
  { k: 'isles', n: 'the Saltbrick Isles', d: 'warm water and badly buried treasure', top: ID.sand, sky: [0x1f9fd6, 0xd8f5ee] },
  { k: 'dust', n: 'Dustwick Frontier', d: 'red mesas and one good saloon', top: ID.redRock, sky: [0x5aa6d2, 0xf8dcb0] },
  { k: 'orbit', n: 'the Quiet Crater', d: 'thin gravity and no air at all', top: ID.moonDust, sky: [0x05070f, 0x1c2136], g: .42, air: 0 },
  { k: 'grow', n: 'the Overgrow', d: 'flowers taller than towers', top: ID.moss, sky: [0x3fa7b8, 0xdff2c4] },
  { k: 'frost', n: 'Frostcog Reach', d: 'snow, pines and sleeping machines', top: ID.snow, sky: [0x7fb4da, 0xf0f5f8] },
  { k: 'ember', n: 'the Ember Steps', d: 'where the first bricks were melted', top: ID.ash, sky: [0x3b2a3a, 0xe0764a] },
];
const KIND_NAMES = [null,'city','vaultcity','castle','village','mill','hut','lighthouse','wreck','saloon','tower','dome','launch','mast','ruin','cabin','sleeper','forge'];
const RING = [[4,6,7],[1,0,2],[3,5,1]];
export function region(i, j) {
  const a = Math.abs(i) <= 1 && Math.abs(j) <= 1, t = a ? RING[j + 1][i + 1] : Math.floor(hash(i, j, 91) * 8);
  const x = (i + (a && !i && !j ? 0 : (hash(i, j, 92) - .5) * .5)) * REG, z = (j + (a && !i && !j ? 0 : (hash(i, j, 93) - .5) * .5)) * REG;
  return { i, j, t, x, z, id: i + ',' + j };
}
const regCache = new Map();
const reg = (i, j) => { const k = i * 4099 + j; let r = regCache.get(k); if (!r) regCache.set(k, r = region(i, j)); return r; };
export function clearCaches() { regCache.clear(); lots.clear(); }

export function regionAt(x, z) {
  if (wasmReady && typeof engine.eb_region_at === 'function') {
    const slot = wasmBuf('reg_out', Float64Array, 12);
    engine.eb_region_at(x, z, SEED, slot.ptr, 12);
    const o = wasmBuf('reg_out', Float64Array, 12).view;
    const ai = o[0] | 0, aj = o[1] | 0, bi = o[5] | 0, bj = o[6] | 0;
    return {
      a: { i: ai, j: aj, t: o[2] | 0, x: o[3], z: o[4], id: ai + ',' + aj },
      b: { i: bi, j: bj, t: o[7] | 0, x: o[8], z: o[9], id: bi + ',' + bj },
      w: o[10], da: o[11]
    };
  }
  const wx = x + noise2(x / 130, z / 130, 41) * 46, wz = z + noise2(x / 130, z / 130, 42) * 46, ci = Math.round(wx / REG), cj = Math.round(wz / REG);
  let a = null, b = null, da = 1e9, db = 1e9;
  for (let i = ci - 1; i <= ci + 1; i++) for (let j = cj - 1; j <= cj + 1; j++) { const r = reg(i, j), d = Math.hypot(r.x - wx, r.z - wz); if (d < da) { b = a; db = da; a = r; da = d; } else if (d < db) { b = r; db = d; } }
  return { a, b, w: .5 + .5 * smooth(0, 90, db - da), da };
}

function themeH(t, x, z, r) {
  const n = fbm(x / 70, z / 70, 3, 3), d = Math.hypot(x - r.x, z - r.z);
  switch (t) {
    case 0: return 34;
    case 1: return 35 + n * 7 + smooth(.5, .85, ridge(x / 210, z / 210, 4, 9)) * 40 * smooth(60, 140, d);
    case 2: { const v = fbm(x / 60, z / 60, 4, 5) + .5 * smooth(60, 20, d); return v > .05 ? 29 + Math.min(1, v * 2.2) * 13 : 29 + Math.max(-13, v * 38); }
    case 3: { const v = noise2(x / 48, z / 48, 7); return 34 + n * 3 + smooth(.2, .28, v) * 13 + smooth(.5, .56, v) * 12; }
    case 4: { let h = 35 + n * 4; const cx = Math.floor(x / 56), cz = Math.floor(z / 56); for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { const px = (cx + i + .5 + (hash(cx + i, cz + j, 61) - .5) * .7) * 56, pz = (cz + j + .5 + (hash(cx + i, cz + j, 62) - .5) * .7) * 56, R = 7 + hash(cx + i, cz + j, 63) * 14, q = Math.hypot(x - px, z - pz) / R; if (q < 1.35) h += q < 1 ? -R * .38 * (1 - q * q) + 1.5 * q : (1.35 - q) * 5; } return h; }
    case 5: return 34 + n * 10;
    case 6: return 36 + n * 6 + smooth(.55, .9, ridge(x / 170, z / 170, 4, 13)) * 44 * smooth(50, 120, d);
    default: { const cone = Math.max(0, 50 - Math.abs(d - 16) * .62) * (d < 16 ? smooth(4, 16, d) * .6 + .4 : 1); return 35 + n * 5 + cone + smooth(.55, .9, ridge(x / 120, z / 120, 3, 17)) * 14; }
  }
}

export function heightAt(x, z, R) {
  if (wasmReady && typeof engine.eb_height_at === 'function') {
    return engine.eb_height_at(x, z, SEED);
  }
  R ||= regionAt(x, z);
  let h = themeH(R.a.t, x, z, R.a); if (R.w < 1) h = lerp(themeH(R.b.t, x, z, R.b), h, R.w);
  return clamp(Math.round(h), 14, WH - 12);
}

export const vaultOf = r => {
  if (wasmReady && typeof engine.eb_vault_of === 'function') {
    const slot = wasmBuf('vault_out', Int32Array, 5);
    engine.eb_vault_of(r.i | 0, r.j | 0, SEED, slot.ptr, 5);
    const o = wasmBuf('vault_out', Int32Array, 5).view;
    return { x: o[0], z: o[1], y: o[2], R: o[3], sx: o[4] };
  }
  const o = r.i || r.j ? 0 : 88, x = Math.round(r.x) + o, z = Math.round(r.z) + o;
  return { x, z, y: 6, R: 21, sx: x + 13 };
};

export function lotInfo(lx, lz) {
  if (wasmReady && typeof engine.eb_lot_info === 'function') {
    const slot = wasmBuf('lot_out', Int32Array, 12);
    engine.eb_lot_info(lx | 0, lz | 0, SEED, slot.ptr, 12);
    const o = wasmBuf('lot_out', Int32Array, 12).view;
    const t = o[4], ri = o[5], rj = o[6];
    return {
      lx: o[0], lz: o[1], x: o[2], z: o[3], T: THEMES[t], reg: reg(ri, rj),
      kind: KIND_NAMES[o[7]] || null, home: !!o[8], h: o[9], seed: o[10] >>> 0, nearVault: !!o[11]
    };
  }
  const x = lx * LOT + 16, z = lz * LOT + 16, R = regionAt(x, z), T = THEMES[R.a.t], home = lx === 0 && lz === 0;
  const hs = [[2,2],[29,2],[2,29],[29,29],[16,16]].map(([a, b]) => heightAt(lx * LOT + a, lz * LOT + b));
  return { lx, lz, x, z, T, reg: R.a, kind: T.k === 'city' ? 'city' : null, home, h: hs[4], seed: hashi(lx, lz, 73), nearVault: false };
}

const lots = new Map();
export function lotOf(lx, lz) { const k = lx + ',' + lz; let l = lots.get(k); if (!l) { if (lots.size > 900) lots.clear(); lots.set(k, l = lotInfo(lx, lz)); } return l; }
export function tops(d) { const top = new Uint8Array(C * C); for (let i = 0; i < C * C; i++) { let y = WH - 1; while (y > 0 && !d[y * C * C + i]) y--; top[i] = y; } return top; }

export function genChunk(cx, cz) {
  if (wasmReady && typeof engine.eb_gen_chunk === 'function') {
    const t0 = performance.now();
    const dSlot = wasmBuf('gen_d', Uint8Array, 25600);
    const hmSlot = wasmBuf('gen_hm', Uint8Array, 256);
    const thSlot = wasmBuf('gen_th', Uint8Array, 256);
    const topSlot = wasmBuf('gen_top', Uint8Array, 256);
    engine.eb_gen_chunk(cx | 0, cz | 0, SEED, dSlot.ptr, 25600, hmSlot.ptr, 256, thSlot.ptr, 256, topSlot.ptr, 256);
    const d = wasmBuf('gen_d', Uint8Array, 25600).view.slice();
    const hm = wasmBuf('gen_hm', Uint8Array, 256).view.slice();
    const th = wasmBuf('gen_th', Uint8Array, 256).view.slice();
    const top = wasmBuf('gen_top', Uint8Array, 256).view.slice();
    engineStats.chunksGen++;
    engineStats.genMsTotal += performance.now() - t0;
    return { cx, cz, d, hm, th, top };
  }
  // Minimal flat compatibility fallback only when everbrick.wasm is absent
  const d = new Uint8Array(C * C * WH), hm = new Uint8Array(C * C), th = new Uint8Array(C * C);
  for (let z = 0; z < C; z++) for (let x = 0; x < C; x++) {
    const h = 34; hm[z * C + x] = h; th[z * C + x] = 0;
    for (let y = 0; y <= h; y++) d[(y * C + z) * C + x] = y === 0 ? ID.bedrock : y === h ? ID.meadow : ID.stone;
  }
  return { cx, cz, d, hm, th, top: tops(d) };
}

const MAX_MESH_VERTS = 65536;
const MAX_MESH_IDX = 131072;
const MAX_MESH_STUDS = 16384;

// Complete LEGO brick-only chunk mesher running natively in Blood WASM.
export function meshChunk(c, nb) {
  const bond = courses(c, FL);
  let maxT = 0;
  for (let i = 0; i < 256; i++) if (c.top[i] > maxT) maxT = c.top[i];
  const padLen = 324 * (maxT + 4);

  if (wasmReady && typeof engine.eb_mesh_chunk === 'function') {
    const t0 = performance.now();
    const padSlot = wasmBuf('m_pad', Uint8Array, 324 * (WH + 4));
    const ptSlot = wasmBuf('m_pt', Uint8Array, 324);
    const ctSlot = wasmBuf('m_ct', Uint8Array, 256);
    const bdSlot = wasmBuf('m_bd', Uint8Array, 256);
    const posSlot = wasmBuf('m_pos', Float32Array, MAX_MESH_VERTS * 3);
    const nrmSlot = wasmBuf('m_nrm', Int8Array, MAX_MESH_VERTS * 3);
    const colSlot = wasmBuf('m_col', Float32Array, MAX_MESH_VERTS * 3);
    const auxSlot = wasmBuf('m_aux', Float32Array, MAX_MESH_VERTS * 2);
    const obSlot = wasmBuf('m_ob', Uint8Array, MAX_MESH_VERTS);
    const idxSlot = wasmBuf('m_idx', Uint32Array, MAX_MESH_IDX);
    const stSlot = wasmBuf('m_st', Float32Array, MAX_MESH_STUDS * 5);
    const cntSlot = wasmBuf('m_cnt', Uint32Array, 4);

    // Refresh views after any potential WASM linear memory growth above
    const pad = wasmBuf('m_pad', Uint8Array, 324 * (WH + 4)).view;
    const pt = wasmBuf('m_pt', Uint8Array, 324).view;
    const ct = wasmBuf('m_ct', Uint8Array, 256).view;
    const bd = wasmBuf('m_bd', Uint8Array, 256).view;

    pad.fill(0, 0, padLen);
    pad.fill(5, 0, 324);
    ct.set(c.top);
    bd.set(bond);

    for (let z = -1; z <= C; z++) for (let x = -1; x <= C; x++) {
      const i = x < 0 ? -1 : x > 15 ? 1 : 0, j = z < 0 ? -1 : z > 15 ? 1 : 0;
      const q = i || j ? nb(i, j) : c, k = (z & 15) * C + (x & 15), o = (z + 1) * 18 + x + 1;
      pt[o] = q ? q.top[k] : maxT;
      if (q) {
        const qd = q.d;
        for (let y = 0; y <= maxT + 2 && y < WH; y++) pad[(y + 1) * 324 + o] = qd[y * 256 + k];
      } else {
        for (let y = 0; y <= maxT + 2 && y < WH; y++) pad[(y + 1) * 324 + o] = 1;
      }
    }

    engine.eb_mesh_chunk(
      c.cx | 0, c.cz | 0, SEED, maxT | 0,
      padSlot.ptr, padLen,
      ptSlot.ptr, 324,
      ctSlot.ptr, 256,
      bdSlot.ptr, 256,
      posSlot.ptr, MAX_MESH_VERTS * 3,
      nrmSlot.ptr, MAX_MESH_VERTS * 3,
      colSlot.ptr, MAX_MESH_VERTS * 3,
      auxSlot.ptr, MAX_MESH_VERTS * 2,
      obSlot.ptr, MAX_MESH_VERTS,
      idxSlot.ptr, MAX_MESH_IDX,
      stSlot.ptr, MAX_MESH_STUDS * 5,
      cntSlot.ptr, 4
    );

    const cnt = wasmBuf('m_cnt', Uint32Array, 4).view;
    const vc = cnt[0], ic = cnt[1], sc = cnt[2];
    const P = wasmBuf('m_pos', Float32Array, MAX_MESH_VERTS * 3).view.slice(0, vc * 3);
    const N = wasmBuf('m_nrm', Int8Array, MAX_MESH_VERTS * 3).view.slice(0, vc * 3);
    const K = wasmBuf('m_col', Float32Array, MAX_MESH_VERTS * 3).view.slice(0, vc * 3);
    const X = wasmBuf('m_aux', Float32Array, MAX_MESH_VERTS * 2).view.slice(0, vc * 2);
    const B = wasmBuf('m_ob', Uint8Array, MAX_MESH_VERTS).view.slice(0, vc);
    const rawI = wasmBuf('m_idx', Uint32Array, MAX_MESH_IDX).view;
    const I = vc > 65535 ? rawI.slice(0, ic) : Uint16Array.from(rawI.subarray(0, ic));
    const S = wasmBuf('m_st', Float32Array, MAX_MESH_STUDS * 5).view.slice(0, sc * 5);

    engineStats.chunksMeshed++;
    engineStats.meshMsTotal += performance.now() - t0;
    engineStats.lastMeshTris = (ic / 3) | 0;
    engineStats.lastMeshStuds = sc;
    return { P, B, N, K, X, I, S };
  }

  return { P: new Float32Array(0), B: new Uint8Array(0), N: new Int8Array(0), K: new Float32Array(0), X: new Float32Array(0), I: new Uint16Array(0), S: new Float32Array(0) };
}
