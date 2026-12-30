// The rule engine. Part-role inference + Blood WASM structural clutch connectivity and vehicle stats.
import { PARTS, COLKIND, dims, volume, centre, FDIR } from './parts.js';
import { makeKit, KITS } from './kits.js';
import { PL } from './util.js';
import { engine, wasmReady, wasmBuf } from './kernel.js';

export const FN = {
  hull:   ['Body', '#9aa3a9', 'Holds the build together and floats on water'],
  armor:  ['Armour', '#4d565d', 'Takes hits so other parts do not'],
  seat:   ['Seat', '#ec7fae', 'Somebody has to drive'],
  canopy: ['Canopy', '#7fd4e6', 'Protects the driver'],
  gun:    ['Cannon', '#d8402b', 'Bigger cannon, bigger boom'],
  blade:  ['Ram', '#c9cfd3', 'Hurts what you drive into'],
  drill:  ['Drill', '#b98a3a', 'Chews through rock and metal'],
  engine: ['Engine', '#f0801f', 'Pushes away from where it points'],
  hover:  ['Lifter', '#14b4b6', 'Pushes the build off the ground'],
  wing:   ['Wing', '#2f6fd8', 'Lifts more the faster you go'],
  wheel:  ['Wheel', '#1f2327', 'Rolls, grips and springs'],
  sail:   ['Sail', '#d9bd87', 'Free push from the wind on water'],
  fuel:   ['Fuel tank', '#f6b91c', 'Feeds boost. Explodes when hit'],
  oxygen: ['Oxygen tank', '#5cb8ff', 'Lets the crew breathe'],
  power:  ['Power core', '#7bc52e', 'Faster cannons, stronger shield and engines'],
  shield: ['Shield', '#7a5fd0', 'Soaks up damage, then recharges'],
  light:  ['Light', '#e8d9a0', 'Shows the way at night and underground'],
  sensor: ['Sensor', '#3f9d46', 'Marks ore, enemies and treasure nearby'],
  cargo:  ['Cargo', '#8a5631', 'Carries more and pulls in loose bricks'],
};
const LIST = Object.keys(FN);
const FN_IDX = Object.fromEntries(LIST.map((k, i) => [k, i]));
const gap = (a, b) => { const d = dims(a), e = dims(b), g = (p, s, q, t) => Math.max(0, q - (p + s), p - (q + t)); return Math.max(g(a.x, d[0], b.x, e[0]), g(a.y, d[1], b.y, e[1]) / 3, g(a.z, d[2], b.z, e[2])); };

export function look(p, parts, bb) {
  const c = centre(p), t = (v, a, b) => b - a < .01 ? .5 : (v - a) / (b - a), P = PARTS[p.id];
  const z = t(c[2], bb[4], bb[5]), y = t(c[1], bb[2], bb[3]), side = Math.abs(c[0] - (bb[0] + bb[1]) / 2) > Math.max(1, (bb[1] - bb[0]) * .22);
  const k = p.id, seat = parts.some(q => q.id === 'seat' && q !== p && gap(p, q) < 1.1), bell = parts.some(q => q.id === 'nozzle' && q !== p && gap(p, q) < 1.1);
  const v = volume(p);
  return { shape: k, aim: k + '|' + (P.dir ? ['forward','sideways','backward','sideways','up','down'][p.f] : 'any'), along: k + '|' + (z > .66 ? 'front' : z < .33 ? 'back' : 'middle'), height: k + '|' + (y > .6 ? 'top' : y < .3 ? 'bottom' : 'middle'),
    side: k + '|' + (side ? 'side' : 'centre'), colour: k + '|' + COLKIND[p.c], beside: k + '|' + (seat ? 'seat' : bell ? 'nozzle' : 'none'), size: k + '|' + (v < 2 ? 'small' : v < 9 ? 'medium' : 'big') };
}
const FE = ['shape','aim','along','height','side','colour','beside','size'], WT = { shape: 1.6, aim: 1.5, along: .5, height: .5, side: .3, colour: .9, beside: .6, size: .3 };
export const bounds = parts => { const b = [1e9, -1e9, 1e9, -1e9, 1e9, -1e9]; for (const p of parts) { const d = dims(p); b[0] = Math.min(b[0], p.x); b[1] = Math.max(b[1], p.x + d[0]); b[2] = Math.min(b[2], p.y * PL); b[3] = Math.max(b[3], (p.y + d[1]) * PL); b[4] = Math.min(b[4], p.z); b[5] = Math.max(b[5], p.z + d[2]); } return b; };

export const model = { n: {}, c: {}, total: 0, kits: 0, hit: 0, tested: 0 };
export function learn(kit) {
  const bb = bounds(kit.parts); model.kits++;
  for (const p of kit.parts) { const f = look(p, kit.parts, bb); model.n[p.fn] = (model.n[p.fn] || 0) + 1; model.total++; for (const e of FE) { const key = e + ':' + f[e]; (model.c[key] ||= {})[p.fn] = (model.c[key][p.fn] || 0) + 1; } }
}
export function guess(p, parts, bb) {
  const f = look(p, parts, bb), s = {}; let best = -1e9, sum = 0;
  for (const fn of LIST) {
    const n = model.n[fn] || 0; if (!n) { s[fn] = -1e9; continue; }
    let v = Math.log(Math.sqrt(n)); for (const e of FE) v += WT[e] * Math.log((((model.c[e + ':' + f[e]] || {})[fn] || 0) + .04) / (n + 1)); s[fn] = v; if (v > best) best = v;
  }
  const out = LIST.map(fn => { const v = Math.exp(Math.max(-60, s[fn] - best)); sum += v; return [fn, v]; }).sort((a, b) => b[1] - a[1]);
  const fn = out[0][0], alt = out[1][0];
  const why = FE.filter(e => e !== 'shape').map(e => { const c = model.c[e + ':' + f[e]] || {}; return [e, f[e].split('|')[1], WT[e] * (Math.log(((c[fn] || 0) + .04) / (model.n[fn] + 1)) - Math.log(((c[alt] || 0) + .04) / ((model.n[alt] || 0) + 1)))]; }).sort((a, b) => b[2] - a[2]).filter(w => w[1] !== 'any' && w[1] !== 'none');
  return { fn, sure: out[0][1] / sum, alt, why: why.slice(0, 2) };
}
const SAY = { aim: v => 'it points ' + v, along: v => 'it sits at the ' + v, height: v => v === 'middle' ? 'it is halfway up' : 'it is near the ' + v, side: v => v === 'side' ? 'it is out on the side' : 'it is on the centre line', colour: v => ({ warm: 'it is a warm colour', cool: 'it is a cool colour', white: 'it is white', metal: 'it looks like metal', dark: 'it is dark', glowhot: 'it glows hot', glowcool: 'it glows blue', glowlime: 'it glows green', glowwhite: 'it glows white' }[v] || 'it is a muted colour'), beside: v => 'it is next to a ' + v, size: v => 'it is ' + v };
export const because = g => g.why.map(w => SAY[w[0]](w[1])).join(' and ');

export function judge(parts) {
  const bb = bounds(parts);
  for (const p of parts) { const g = guess(p, parts, bb); p.fn = g.fn; p.g = g; }
  return parts;
}
export function train() {
  if (model.kits) return model; const test = []; let s = 1;
  for (const id of Object.keys(KITS)) for (let i = 0; i < 14; i++) { const k = makeKit(id, 100 + s++ * 37); if (i < 11) learn(k); else test.push(k); }
  for (const k of test) { const bb = bounds(k.parts); for (const p of k.parts) { model.tested++; if (guess(p, k.parts, bb).fn === p.fn) model.hit++; } }
  return model;
}
export function topRules(n = 30) {
  const out = [], jobs = {}; for (const key of Object.keys(model.c)) if (key.startsWith('shape:')) jobs[key.slice(6)] = Object.values(model.c[key]).filter(v => v > 8).length;
  for (const id of Object.keys(PARTS)) for (const e of ['aim','colour','along','beside']) for (const key of Object.keys(model.c)) {
    if (!key.startsWith(e + ':' + id + '|')) continue; const c = model.c[key], sum = Object.values(c).reduce((a, b) => a + b, 0), [fn, v] = Object.entries(c).sort((a, b) => b[1] - a[1])[0], val = key.split('|')[1];
    if (val === 'any' || val === 'none' || jobs[id] < 2 || v / sum < .6 || sum < 8) continue; out.push({ part: id, when: SAY[e](val), fn, p: v / sum, seen: sum });
  }
  return out.sort((a, b) => a.part < b.part ? -1 : a.part > b.part ? 1 : b.p - a.p).slice(0, n);
}

function packParts(parts) {
  const n = Math.min(parts.length, 1024);
  const pSlot = wasmBuf('rules_parts', Int32Array, 1024 * 12);
  const buf = pSlot.view;
  for (let i = 0; i < n; i++) {
    const p = parts[i], d = dims(p), P = PARTS[p.id], o = i * 12;
    buf[o] = p.x | 0; buf[o + 1] = p.y | 0; buf[o + 2] = p.z | 0;
    buf[o + 3] = d[0] | 0; buf[o + 4] = d[1] | 0; buf[o + 5] = d[2] | 0;
    buf[o + 6] = p.s[0] | 0; buf[o + 7] = p.s[1] | 0; buf[o + 8] = p.s[2] | 0;
    buf[o + 9] = p.f | 0;
    buf[o + 10] = FN_IDX[p.fn] ?? 0;
    const denC = Math.round((P?.den || 0.5) * 100) & 255;
    buf[o + 11] = (P?.dir ? 1 : 0) | (p.id === 'rotor' ? 2 : 0) | (denC << 8);
  }
  return { pSlot, n };
}

export function touching(a, b) {
  const d = dims(a), e = dims(b);
  if (wasmReady && typeof engine.eb_parts_touching === 'function') {
    return !!engine.eb_parts_touching(a.x|0, a.y|0, a.z|0, d[0]|0, d[1]|0, d[2]|0, b.x|0, b.y|0, b.z|0, e[0]|0, e[1]|0, e[2]|0);
  }
  const o = (p, s, q, t) => Math.min(p + s, q + t) - Math.max(p, q); const x = o(a.x, d[0], b.x, e[0]), y = o(a.y, d[1], b.y, e[1]), z = o(a.z, d[2], b.z, e[2]);
  return x >= 0 && y >= 0 && z >= 0 && (x > 0) + (y > 0) + (z > 0) >= 2;
}
export function overlap(a, b) {
  const d = dims(a), e = dims(b);
  if (wasmReady && typeof engine.eb_parts_overlap === 'function') {
    return !!engine.eb_parts_overlap(a.x|0, a.y|0, a.z|0, d[0]|0, d[1]|0, d[2]|0, b.x|0, b.y|0, b.z|0, e[0]|0, e[1]|0, e[2]|0);
  }
  return a.x < b.x + e[0] && b.x < a.x + d[0] && a.y < b.y + e[1] && b.y < a.y + d[1] && a.z < b.z + e[2] && b.z < a.z + d[2];
}
export function connected(parts) {
  if (!parts.length) return new Set();
  const core = parts.find(p => p.fn === 'seat') || parts.find(p => p.fn === 'hull') || parts[0];
  if (wasmReady && parts.length <= 1024 && typeof engine.eb_connected_mask === 'function') {
    const coreIdx = parts.indexOf(core);
    const { pSlot, n } = packParts(parts);
    const mSlot = wasmBuf('rules_mask', Uint8Array, 1024);
    engine.eb_connected_mask(pSlot.ptr, n * 12, n, coreIdx, mSlot.ptr, n);
    const mask = wasmBuf('rules_mask', Uint8Array, 1024).view;
    const seen = new Set();
    for (let i = 0; i < n; i++) if (mask[i]) seen.add(parts[i]);
    return seen;
  }
  const seen = new Set([core]), st = [core];
  while (st.length) { const a = st.pop(); for (const b of parts) if (!seen.has(b) && touching(a, b)) { seen.add(b); st.push(b); } } return seen;
}

export const G = 24;
export function stats(parts) {
  const s = { mass: 0, com: [0, 0, 0], n: {}, thrust: 0, rev: 0, lift: 0, wing: 0, wheels: [], guns: [], drill: 0, o2: 0, fuel: 0, power: 0, shield: 0, light: 0, sensor: 0, cargo: 0, seats: 0, sail: 0, blade: 0, armor: 0, vol: 0, engines: [] };
  if (wasmReady && parts.length > 0 && parts.length <= 1024 && typeof engine.eb_rig_stats === 'function') {
    const { pSlot, n } = packParts(parts);
    const oSlot = wasmBuf('rules_stats', Float64Array, 24);
    engine.eb_rig_stats(pSlot.ptr, n * 12, n, oSlot.ptr, 24);
    const out = wasmBuf('rules_stats', Float64Array, 24).view;
    s.mass = out[0]; s.vol = out[1]; s.com = [out[2], out[3], out[4]];
    s.thrust = out[5]; s.lift = out[6]; s.wing = out[7]; s.drill = out[8];
    s.o2 = out[9]; s.fuel = out[10]; s.power = out[11]; s.shield = out[12];
    s.light = out[13]; s.sensor = out[14]; s.cargo = out[15]; s.seats = out[16];
    s.sail = out[17]; s.blade = out[18]; s.armor = out[19];
    s.liftR = out[20]; s.wingR = out[21]; s.acc = out[22];
    const fm = out[23] | 0;
    s.rolls = !!(fm & 1); s.flies = !!(fm & 2); s.glides = !!(fm & 4); s.boat = !!(fm & 8);
  } else {
    for (const p of parts) { const v = volume(p), m = Math.max(.15, v * PARTS[p.id].den), c = centre(p); s.mass += m; s.vol += v; for (let i = 0; i < 3; i++) s.com[i] += c[i] * m; }
    s.mass = Math.max(1, s.mass); for (let i = 0; i < 3; i++) s.com[i] /= s.mass;
  }
  const guns = [];
  for (const p of parts) {
    s.n[p.fn] = (s.n[p.fn] || 0) + 1;
    const v = volume(p), c = centre(p), rel = [c[0] - s.com[0], c[1] - s.com[1], c[2] - s.com[2]];
    switch (p.fn) {
      case 'engine': { const d = FDIR[p.f], F = 330 * v + 160; if (!wasmReady) { if (d[1] < 0) s.lift += F; else s.thrust += PARTS[p.id].dir && d[1] === 0 ? F : F * .5; } s.engines.push({ rel, d, F, p }); break; }
      case 'hover': if (!wasmReady) s.lift += p.id === 'rotor' ? p.s[0] * p.s[2] * 62 : v * 300 + 60; s.engines.push({ rel, d: [0, -1, 0], F: v * 200, p }); break;
      case 'wing': if (!wasmReady) s.wing += p.s[0] * p.s[2] * 55; break;
      case 'wheel': s.wheels.push({ rel, r: p.s[1] * PL / 2, p }); if (!wasmReady) s.thrust += 70 * v; break;
      case 'gun': guns.push(p); break;
      case 'drill': if (!wasmReady) s.drill += v; break; case 'oxygen': if (!wasmReady) s.o2 += v * 30; break; case 'fuel': if (!wasmReady) s.fuel += v * 14; break;
      case 'power': if (!wasmReady) s.power += v; break; case 'shield': if (!wasmReady) s.shield += 18 + v * 16; break; case 'light': if (!wasmReady) s.light++; break; case 'sensor': if (!wasmReady) s.sensor += v; break;
      case 'cargo': if (!wasmReady) s.cargo += v * 12; break; case 'seat': if (!wasmReady) s.seats++; break; case 'sail': if (!wasmReady) s.sail += p.s[0] * p.s[1]; break; case 'blade': if (!wasmReady) s.blade += v * 9; break; case 'armor': if (!wasmReady) s.armor += v; break;
    }
  }
  const used = new Set();
  for (const g of guns) { if (used.has(g)) continue; const cl = [g]; used.add(g); for (let i = 0; i < cl.length; i++) for (const h of guns) if (!used.has(h) && h.f === cl[i].f && touching(cl[i], h)) { used.add(h); cl.push(h); }
    let v = 0, tip = null, bt = -1e9, d = FDIR[g.f], subClassId = 0, bestPwr = -1;
    for (const h of cl) { v += volume(h); const c = centre(h), e = dims(h), t = c[0] * d[0] + c[1] * d[1] + c[2] * d[2] + (d[0] ? e[0] : d[1] ? e[1] * PL : e[2]) / 2; if (t > bt) { bt = t; tip = [c[0] + d[0] * (d[0] ? e[0] / 2 : 0), c[1] + d[1] * (d[1] ? e[1] * PL / 2 : 0), c[2] + d[2] * (d[2] ? e[2] / 2 : 0)]; }
      const sid = h.imagine?.subClassId | 0, pwr = h.imagine?.power ?? h.power ?? 0;
      if (sid >= 1 && sid <= 10 && (subClassId === 0 || pwr > bestPwr)) { subClassId = sid; bestPwr = pwr; }
    }
    s.guns.push({ d, rel: tip.map((q, i) => q - s.com[i]), v, dmg: 5 + 3.4 * Math.pow(v, .85), speed: 95 + v, every: (.16 + .075 * Math.sqrt(v)) / (1 + Math.min(1.2, s.power * .07)), cd: 0, subClassId, parts: cl }); }
  if (!wasmReady) {
    const pw = 1 + Math.min(.6, s.power * .04); s.thrust *= pw; s.shield *= pw;
    const W = s.mass * G; s.liftR = s.lift / W; s.wingR = s.wing / W; s.acc = s.thrust / s.mass; s.rolls = s.wheels.length >= 3;
    s.flies = s.liftR >= 1; s.glides = !s.flies && s.liftR + s.wingR >= 1 && s.acc > 5; s.boat = s.vol * 16 > W * .55;
  }
  return s;
}
