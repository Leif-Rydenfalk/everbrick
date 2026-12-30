// Boot, input, heads-up display, iPad touch controls, 6 City Styles, 40 live OMR Sets & Physics Lab.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { setSeed, clamp, angDiff, H } from './util.js';
import { Game } from './game.js';
import { Bench, analyzeBenchEmergentPhysics } from './build.js';
import { ID, M, WH, THEMES, colorOf, heightAt, regionAt, region, vaultOf, SEA } from './world.js';
import { worldMat, partMat } from './render.js';
import { Soup, makeStudGeo } from './parts.js';
import { initAudio, play, pauseAudio, setMuted, muted } from './audio.js';
import { engine, engineStats, wasmReady, wasmBuf } from './kernel.js';
import { loadOpenSets } from './opensets.js';
import { VEHICLE_MODE_META, analyzeStructuralStress, MATERIALS } from './rig.js';
import { roomSession, startCoop, setupRooms } from './coop.js';

const touchDevice = matchMedia('(pointer:coarse)').matches ||
  (navigator.maxTouchPoints > 1 && /Macintosh|iPad|iPhone/.test(navigator.userAgent));
import { SHIP_TEMPLATES } from './space_flight.js';
import { MEGA_CITIES, findNearestMegaCity, getMegaCityTeleport } from './mega_world.js';
import { MonsterWorld } from './monsters.js';
import { makeKit, KITS } from './kits.js';
const $ = id => document.getElementById(id);
const MODE_KEY = 'everbrick.mode';
const MODES = {
  survival: { label: '⚔️ Survival', hint: 'Collect bricks, fight monsters and explore the world.' },
  creative: { label: '🎨 Creative', hint: 'Build with unlimited bricks and summon disasters in your adventure world.' },
  test_world: { label: '🧪 Test Scenario World', hint: 'Try 100 physics tests and unleash chaos in a separate sandbox.' },
};
const validMode = mode => Object.hasOwn(MODES, mode) ? mode : 'survival';
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

const session = roomSession(location);
const room = session?.code;
// World streaming starts behind the title. Keep this key immutable, including on
// pagehide, so a switch can never save a crater over the other world's terrain.
let preferredMode;
try { preferredMode = localStorage.getItem(MODE_KEY); } catch {}
const resumeMode = history.state?.everbrickResume;
if (resumeMode) {
  const { everbrickResume, ...rest } = history.state;
  history.replaceState(rest, '');
}
const bootMode = validMode(resumeMode ?? preferredMode);
const KEY = bootMode === 'test_world' ? 'clutch.save.test_world' : 'clutch.save';
let saved = null;
if (!room) try { saved = JSON.parse(localStorage.getItem(KEY)); } catch {}
const seed = session?.seed ?? saved?.seed ?? ((Math.random() * 1e6) | 0) + 1;
setSeed(seed);

const g = window.G = new Game($('c'), seed);
g.gameMode = bootMode;
g.creative = bootMode !== 'survival';
const monsters = g.monsters = new MonsterWorld(g);
if (saved) g.load(saved);
const bench = window.B = new Bench(g);
const P = g.player, I = g.input;

// Silky 60 FPS WKWebView / iPad Performance Budget (DPR <= 1.5 + 1024x1024 shadow map)
{
  const origResize = g.view.resize.bind(g.view);
  g.view.resize = () => {
    origResize();
    const w = innerWidth, h = innerHeight;
    const capDpr = Math.min(devicePixelRatio || 1, 1.5) * (g.view.scale || 1);
    g.view.r.setPixelRatio(capDpr);
    g.view.r.setSize(w, h, false);
    if (g.view.rt) g.view.rt.setSize(Math.max(4, (w * capDpr) | 0), Math.max(4, (h * capDpr) | 0));
    if (g.view.comp) { g.view.comp.setPixelRatio(capDpr); g.view.comp.setSize(w, h); }
    if (g.view.sun?.shadow?.mapSize && g.view.sun.shadow.mapSize.x > 1024) {
      g.view.sun.shadow.mapSize.set(1024, 1024);
      g.view.sun.shadow.map?.dispose?.();
      g.view.sun.shadow.map = null;
    }
  };
  g.view.resize();
}

// ============================================================================
// ZERO-CRASH FRAME GUARD & LIVE CRASH / LAG TELEMETRY REPORTER
// Tracks rolling frameMs, physicsMs, renderMs, drawCalls, triangles & activeRigs,
// categorizes every crash & >50ms lag spike with exact `why` for engineering teams!
// ============================================================================
const CRASH_LOG_KEY = 'everbrick.crash_lag_log';
const crashLagLog = window.__ebCrashLagLog = (() => {
  try {
    const prev = JSON.parse(localStorage.getItem(CRASH_LOG_KEY) || '[]');
    return Array.isArray(prev) ? prev.slice(-40) : [];
  } catch { return []; }
})();
const perfStats = { fps: 60, frameMs: 16, physicsMs: 0, renderMs: 0, drawCalls: 0, triangles: 0, spikes: 0, crashes: 0, lastSpikeT: 0 };

function classifyIncidentWhy(msg, ms = 0) {
  const s = String(msg || '');
  if (/reading '0'|com|shed/i.test(s)) return 'NULL_COM_SHED';
  if (/webgl|context/i.test(s)) return 'WEBGL_OVERLOAD';
  if (/buildGeometry|mesh|buffer/i.test(s)) return 'GEOM_REBUILD_STALL';
  if (/spawn|omr|rig/i.test(s)) return 'SPAWN_STORM';
  if (ms > 50) return perfStats.drawCalls > 180 ? 'WEBGL_OVERLOAD' : perfStats.physicsMs > 28 ? 'PHYSICS_EXCEPTION' : 'GEOM_REBUILD_STALL';
  return 'PHYSICS_EXCEPTION';
}

function recordCrashOrLag(kind, detail, extra = {}) {
  const entry = {
    ts: new Date().toISOString(),
    kind,
    why: extra.why || classifyIncidentWhy(detail, extra.frameMs || 0),
    detail: String(detail || '').slice(0, 260),
    frameMs: +(extra.frameMs ?? perfStats.frameMs).toFixed(1),
    physicsMs: +(extra.physicsMs ?? perfStats.physicsMs).toFixed(1),
    renderMs: +(extra.renderMs ?? perfStats.renderMs).toFixed(1),
    drawCalls: g.view?.r?.info?.render?.calls ?? 0,
    triangles: g.view?.r?.info?.render?.triangles ?? 0,
    activeRigs: g.rigs?.length ?? 0,
    activeBricks: g.rigs?.reduce((a, r) => a + (r.parts?.length || 0), 0) ?? 0,
    zone: P.pos ? `${Math.round(P.pos.x)},${Math.round(P.pos.y)},${Math.round(P.pos.z)}` : 'boot',
    wasm: wasmReady ? `v4.6-WASM` : 'v4.6-compat',
  };
  crashLagLog.push(entry);
  if (crashLagLog.length > 80) crashLagLog.shift();
  if (kind === 'crash') perfStats.crashes++;
  else perfStats.spikes++;
  try { localStorage.setItem(CRASH_LOG_KEY, JSON.stringify(crashLagLog.slice(-40))); } catch {}
}

window.addEventListener('error', e => recordCrashOrLag('crash', e.message || e.error?.stack || 'window.error'));
window.addEventListener('unhandledrejection', e => recordCrashOrLag('crash', e.reason?.stack || e.reason || 'unhandledrejection'));
$('c')?.addEventListener('webglcontextlost', e => {
  e.preventDefault();
  recordCrashOrLag('crash', 'WebGL context lost', { why: 'WEBGL_OVERLOAD' });
});
g.on('rig_error', (rig, err) => {
  recordCrashOrLag('crash', `Rig "${rig?.name}": ${err?.message || err}`, { why: classifyIncidentWhy(err?.message) });
});

async function copyCrashLagReport() {
  const report = {
    generatedAt: new Date().toISOString(),
    engine: wasmReady ? `Everbrick v4.6 Native Brick Engine` : 'v4.6-compat',
    userAgent: navigator.userAgent,
    perf: { ...perfStats, activeRigs: g.rigs.length },
    incidents: crashLagLog.slice(-40),
  };
  const text = JSON.stringify(report, null, 2);
  try {
    await navigator.clipboard?.writeText(text);
    g.toast('📋 Crash & Lag Report Copied!', `${crashLagLog.length} event(s) · ${Math.round(perfStats.fps)} FPS · ${perfStats.drawCalls} draw calls`);
  } catch {
    console.info('[EVERBRICK_CRASH_LAG_REPORT]', text);
    g.toast('📋 Report Logged to Console', `${crashLagLog.length} event(s) saved in window.__ebCrashLagLog`);
  }
  return report;
}
$('perfcopy')?.addEventListener('click', e => { e.currentTarget.blur(); copyCrashLagReport(); focusGame(); });

// P0 Spawn-Above-Ground Helper + Anti-Burial Guard (NEVER spawn underground!)
let antiBurialTicks = 40;
function safeSurfaceY(x, z, extra = 0.65) {
  const W = g.world;
  const cx = Math.floor(x) >> 4, cz = Math.floor(z) >> 4;
  for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) W.ensure(cx + dx, cz + dz);
  const top = Math.max(
    W.topAt(x, z),
    W.topAt(x + 1, z),
    W.topAt(x - 1, z),
    W.topAt(x, z + 1),
    W.topAt(x, z - 1)
  );
  return Math.max((top + 1) * H + extra, (SEA + 1) * H + extra);
}

function checkAntiBurial() {
  if (antiBurialTicks <= 0 || P.rig || P.dead) return;
  antiBurialTicks--;
  const W = g.world;
  const px = Math.floor(P.pos.x), pz = Math.floor(P.pos.z);
  const torsoSolid = W.solid(px, Math.floor((P.pos.y + 1.6) / H), pz);
  const headSolid = W.solid(px, Math.floor((P.pos.y + 3.4) / H), pz);
  const surf = (W.topAt(P.pos.x, P.pos.z) + 1) * H;
  if (torsoSolid || headSolid || P.pos.y < surf - 0.5) {
    P.pos.y = safeSurfaceY(P.pos.x, P.pos.z, 0.8);
    if (P.vel.y < 0) P.vel.y = 0;
  }
}

let touch = false;
const touchOn = () => {
  if (touch) return;
  touch = true;
  placePerfBar();
  document.body.classList.add('touch');
  g.view.resize();
  hot();
  help();
  if ($('how')) $('how').hidden = true;
  if ($('howt')) $('howt').hidden = false;
  if ($('mtouch')) $('mtouch').textContent = 'On';
};
const touchOff = () => {
  touch = false;
  document.body.classList.remove('touch');
  g.view.resize();
  hot();
  help();
  if ($('how')) $('how').hidden = false;
  if ($('howt')) $('howt').hidden = true;
  if ($('mtouch')) $('mtouch').textContent = 'Off';
};
const toggleTouchUI = () => { if (touch) touchOff(); else touchOn(); placePerfBar(); };

let modeVersion = 0;
let started = false, paused = false, map = false, wipe = false, labOpen = false, wardrobeOpen = false, invOpen = false;
let multiplayer;
let currentCityStyle = 'modern';
let camZoomBoost = 0;

// ============================================================================
// AUTHENTIC 4-BRICK ADULT LEGO MINIFIGURE + 16 VARIATIONS + BLOOD WASM BRIDGE
// Exact real adult LEGO proportions (4.80 studs = 4 bricks tall, matching engine/src/minifig.blood)
// Built from physical ABS brick parts using the exact same PBR pipeline (no special baby hack!).
// ============================================================================
const MF_KEY = 'everbrick.minifig';
const MF_SKINS = [
  ['Classic Yellow', 0xf7c92a], ['Warm Yellow', 0xf2b72a], ['Light Nougat', 0xf3c8a0],
  ['Warm Tan', 0xd89b6a], ['Deep Brown', 0x7c4a2a], ['Metallic Fog', 0xa4acb1],
];
const MF_COLORS = [
  ['Cobalt', 0x2358b8], ['Tomato', 0xd8402b], ['Lagoon', 0x149a9c], ['Meadow', 0x3f9d46],
  ['Sunflower', 0xf6b91c], ['Tangerine', 0xf0801f], ['Chalk', 0xf1eee6], ['Slate', 0x4d565d],
  ['Coal', 0x1f2327], ['Plum', 0x7a3f98], ['Timber', 0x8a5631], ['Dune', 0xd9bd87],
];
const MF_FACES = [
  'Classic Grin', 'Cool Shades', 'Knight Beard', 'Pilot Goggles', 'Pirate Eyepatch',
  'Cyberpunk Visor', 'Chef Moustache', 'Professor Glasses', 'Ninja Mask',
  'Space Comms', 'Action Stubble', 'Neon Robot',
];
const MF_TORSOS = [
  'Builder Overalls', 'Classic Space Logo', 'Royal Knight Crest', 'Flight Jacket',
  'Firefighter Stripes', 'City Police Badge', 'Shadow Ninja Gi', 'Cyberpunk Circuits',
  'Pirate Captain Coat', 'Master Chef Coat', 'Racing Checkers', 'Jungle Explorer',
];
const MF_HATS = [
  'Classic Swept Hair', 'Builder Hard Hat', 'Classic Space Helmet', 'Aviator Pilot Helmet',
  'Medieval Knight Helm', 'Firefighter Helmet', 'Police Peaked Cap', 'Ninja Hood',
  'Cyberpunk Tech Visor', 'Pirate Tricorne', 'Chef Toque', 'Racing Crash Helmet',
];
const MF_GEARS = [
  'None', 'Classic Space Air Tanks', 'Explorer Backpack', 'Royal Hero Cape',
  'Twin Rocket Jetpack', 'Crossed Katanas', 'Cyber Wing Pack', 'Scuba Dive Tank',
];
export const MINIFIG_PRESETS = [
  { id: 'builder',   icon: '👷', name: 'Master Builder',    skin: 0xf7c92a, top: 0x2358b8, low: 0x1f3c7a, hatC: 0xf6b91c, face: 0,  torso: 0,  hat: 1,  gear: 2 },
  { id: 'spaceman',  icon: '🚀', name: 'Classic Spaceman',  skin: 0xf7c92a, top: 0x2358b8, low: 0x2358b8, hatC: 0x2358b8, face: 9,  torso: 1,  hat: 2,  gear: 1 },
  { id: 'aviator',   icon: '✈️', name: 'Ace Aviator',       skin: 0xf2b72a, top: 0x8a5631, low: 0x3b434a, hatC: 0x4d565d, face: 3,  torso: 3,  hat: 3,  gear: 0 },
  { id: 'knight',    icon: '⚔️', name: 'Lion Knight',       skin: 0xf7c92a, top: 0x4d565d, low: 0x2f363d, hatC: 0x9aa3a9, face: 2,  torso: 2,  hat: 4,  gear: 3 },
  { id: 'firechief', icon: '🚒', name: 'Fire Chief',        skin: 0xd89b6a, top: 0x1f2327, low: 0x1f2327, hatC: 0xd8402b, face: 10, torso: 4,  hat: 5,  gear: 1 },
  { id: 'police',    icon: '🚔', name: 'Metro Officer',     skin: 0xf7c92a, top: 0x1e355e, low: 0x1a2230, hatC: 0x1e355e, face: 1,  torso: 5,  hat: 6,  gear: 0 },
  { id: 'ninja',     icon: '🥷', name: 'Shadow Ninja',      skin: 0xf7c92a, top: 0x1f2327, low: 0x1a1e22, hatC: 0x1f2327, face: 8,  torso: 6,  hat: 7,  gear: 5 },
  { id: 'cyber',     icon: '🌆', name: 'Cyber Runner',      skin: 0xf3c8a0, top: 0x242833, low: 0x1a1d26, hatC: 0x7a3f98, face: 5,  torso: 7,  hat: 8,  gear: 6 },
  { id: 'pirate',    icon: '🏴‍☠️', name: 'Pirate Captain',    skin: 0xd89b6a, top: 0xa32620, low: 0x2c2420, hatC: 0x1f2327, face: 4,  torso: 8,  hat: 9,  gear: 3 },
  { id: 'chef',      icon: '👨‍🍳', name: 'Master Chef',       skin: 0xf7c92a, top: 0xf1eee6, low: 0x2d343b, hatC: 0xf1eee6, face: 6,  torso: 9,  hat: 10, gear: 0 },
  { id: 'racer',     icon: '🏎️', name: 'GP Racer',          skin: 0xf7c92a, top: 0xf1eee6, low: 0xd8402b, hatC: 0xd8402b, face: 1,  torso: 10, hat: 11, gear: 0 },
  { id: 'explorer',  icon: '🧭', name: 'Jungle Explorer',   skin: 0xf7c92a, top: 0xd9bd87, low: 0x6b472a, hatC: 0x5c3a1e, face: 10, torso: 11, hat: 0,  gear: 2 },
  { id: 'orbital',   icon: '🌌', name: 'Orbital Commander', skin: 0xf7c92a, top: 0xf1eee6, low: 0xf1eee6, hatC: 0xf1eee6, face: 9,  torso: 1,  hat: 2,  gear: 4 },
  { id: 'scientist', icon: '🔬', name: 'Brick Scientist',   skin: 0xf3c8a0, top: 0xf1eee6, low: 0x4d565d, hatC: 0x8a5631, face: 7,  torso: 9,  hat: 0,  gear: 2 },
  { id: 'diver',     icon: '🤿', name: 'Deep Sea Diver',    skin: 0xf7c92a, top: 0x149a9c, low: 0x1f2327, hatC: 0xf6b91c, face: 3,  torso: 11, hat: 2,  gear: 7 },
  { id: 'synth',     icon: '🤖', name: 'Mech Synth',        skin: 0xa4acb1, top: 0x4d565d, low: 0x2d3339, hatC: 0x149a9c, face: 11, torso: 7,  hat: 8,  gear: 4 },
];

const mfTexCache = new Map();
function makeRgbaTex(data) {
  const tex = new THREE.DataTexture(data, 64, 64, THREE.RGBAFormat);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.flipY = true; // Row 0 = TOP of head/torso (fixes upside-down face & torso prints!)
  tex.needsUpdate = true;
  return tex;
}

function pxSet(buf, x, y, r, g, b, a = 255) {
  x |= 0; y |= 0;
  if (x < 0 || x >= 64 || y < 0 || y >= 64) return;
  const o = (y * 64 + x) * 4;
  buf[o] = r; buf[o + 1] = g; buf[o + 2] = b; buf[o + 3] = a;
}
function pxFill(buf, x0, y0, x1, y1, hexCol) {
  const r = (hexCol >> 16) & 255, g = (hexCol >> 8) & 255, b = hexCol & 255;
  for (let y = Math.max(0, y0 | 0); y <= Math.min(63, y1 | 0); y++) {
    for (let x = Math.max(0, x0 | 0); x <= Math.min(63, x1 | 0); x++) pxSet(buf, x, y, r, g, b);
  }
}
function pxDisc(buf, cx, cy, rad, hexCol) {
  const r = (hexCol >> 16) & 255, g = (hexCol >> 8) & 255, b = hexCol & 255, r2 = rad * rad;
  for (let y = Math.floor(cy - rad); y <= Math.ceil(cy + rad); y++) {
    for (let x = Math.floor(cx - rad); x <= Math.ceil(cx + rad); x++) {
      if ((x - cx) * (x - cx) + (y - cy) * (y - cy) <= r2) pxSet(buf, x, y, r, g, b);
    }
  }
}
function pxArc(buf, cx, cy, rad, a0, a1, thick, hexCol) {
  const r = (hexCol >> 16) & 255, g = (hexCol >> 8) & 255, b = hexCol & 255;
  for (let t = 0; t <= 48; t++) {
    const ang = a0 + (a1 - a0) * (t / 48);
    const px = cx + Math.cos(ang) * rad, py = cy + Math.sin(ang) * rad;
    pxDisc(buf, px, py, thick, (r << 16) | (g << 8) | b);
  }
}

function getPrintedFaceTex(faceId, skinHex) {
  const key = `f:${faceId}:${skinHex}`;
  if (mfTexCache.has(key)) return mfTexCache.get(key);
  let rgba = null;
  // Blood WASM first whenever eb_mf_face_rgba is exported!
  if (wasmReady && typeof engine.eb_mf_face_rgba === 'function') {
    try {
      const slot = wasmBuf('mf_face_rgba', Uint8Array, 64 * 64 * 4);
      if (engine.eb_mf_face_rgba(faceId | 0, skinHex >>> 0, slot.ptr, 64 * 64 * 4)) {
        rgba = wasmBuf('mf_face_rgba', Uint8Array, 64 * 64 * 4).view.slice();
      }
    } catch {}
  }
  if (!rgba) {
    rgba = new Uint8Array(64 * 64 * 4);
    pxFill(rgba, 0, 0, 63, 63, skinHex);
    // Cylinder front (+Z) sits around u = 0.5 -> x = 32 (span x = 18..46)
    const ink = 0x16191e, white = 0xffffff;
    // Eyes
    if (faceId === 1) { // Cool aviator shades
      pxFill(rgba, 18, 22, 29, 31, 0x11151b); pxFill(rgba, 35, 22, 46, 31, 0x11151b);
      pxFill(rgba, 29, 24, 35, 26, 0x11151b);
      pxFill(rgba, 20, 24, 24, 26, 0x4de0ff); pxFill(rgba, 37, 24, 41, 26, 0x4de0ff);
      pxArc(rgba, 33, 39, 7, 0.25, 2.5, 1.3, ink);
    } else if (faceId === 3) { // Pilot goggles
      pxDisc(rgba, 24, 27, 6.2, 0x3b434d); pxDisc(rgba, 40, 27, 6.2, 0x3b434d);
      pxDisc(rgba, 24, 27, 4.3, 0x5fe9ff); pxDisc(rgba, 40, 27, 4.3, 0x5fe9ff);
      pxFill(rgba, 29, 25, 35, 28, 0x3b434d); pxFill(rgba, 10, 25, 18, 28, 0x2c3035); pxFill(rgba, 46, 25, 54, 28, 0x2c3035);
      pxArc(rgba, 32, 40, 7.5, 0.2, 2.94, 1.5, ink);
    } else if (faceId === 5) { // Cyberpunk neon visor
      pxFill(rgba, 16, 22, 48, 32, 0x121722);
      pxFill(rgba, 18, 24, 46, 30, 0x3ef2ff);
      pxFill(rgba, 20, 26, 44, 28, 0xff4f8a);
      pxArc(rgba, 32, 40, 6.5, 0.3, 2.8, 1.4, ink);
    } else if (faceId === 8) { // Ninja mask wrap
      pxFill(rgba, 0, 0, 63, 20, 0x1a1e24); pxFill(rgba, 0, 34, 63, 63, 0x1a1e24);
      pxDisc(rgba, 25, 27, 2.6, ink); pxDisc(rgba, 39, 27, 2.6, ink);
      pxDisc(rgba, 26, 26, 1.0, white); pxDisc(rgba, 40, 26, 1.0, white);
      pxFill(rgba, 21, 21, 29, 23, ink); pxFill(rgba, 35, 21, 43, 23, ink);
    } else if (faceId === 11) { // Neon Robot
      pxFill(rgba, 19, 22, 45, 32, 0x151a20);
      pxDisc(rgba, 26, 27, 3.2, 0x5fe9ff); pxDisc(rgba, 38, 27, 3.2, 0x5fe9ff);
      pxFill(rgba, 24, 39, 40, 45, 0x2b313a);
      for (let x = 26; x <= 38; x += 3) pxFill(rgba, x, 40, x + 1, 44, 0xa8ff4f);
    } else {
      // Iconic adult LEGO printed eyes + white specular catchlights + expressive eyebrows
      pxDisc(rgba, 25, 27, 2.8, ink); pxDisc(rgba, 39, 27, 2.8, ink);
      pxDisc(rgba, 26, 26, 1.1, white); pxDisc(rgba, 40, 26, 1.1, white);
      pxFill(rgba, 21, 20, 29, 22, 0x3b2718); pxFill(rgba, 35, 20, 43, 22, 0x3b2718);
      if (faceId === 4) { // Pirate eyepatch + scar + gold tooth
        pxDisc(rgba, 25, 27, 4.8, 0x14171c);
        for (let i = 0; i < 20; i++) pxDisc(rgba, 14 + i * 1.4, 15 + i * 0.65, 1.0, 0x14171c);
        pxArc(rgba, 32, 39, 7.5, 0.2, 2.9, 1.6, ink);
        pxFill(rgba, 34, 43, 37, 46, 0xf6c431);
      } else if (faceId === 2) { // Knight beard
        pxFill(rgba, 20, 38, 44, 54, 0x5a381e);
        pxArc(rgba, 32, 40, 6.5, 0.25, 2.9, 1.5, white);
      } else if (faceId === 6) { // Chef curled moustache
        pxFill(rgba, 21, 36, 43, 40, 0x452b18);
        pxDisc(rgba, 20, 37, 2.5, 0x452b18); pxDisc(rgba, 44, 37, 2.5, 0x452b18);
        pxArc(rgba, 32, 42, 6, 0.3, 2.8, 1.4, ink);
      } else if (faceId === 7) { // Professor glasses
        pxArc(rgba, 25, 27, 5.2, 0, Math.PI * 2, 1.0, 0x3b2a1e);
        pxArc(rgba, 39, 27, 5.2, 0, Math.PI * 2, 1.0, 0x3b2a1e);
        pxFill(rgba, 30, 26, 34, 27, 0x3b2a1e);
        pxArc(rgba, 32, 39, 7, 0.25, 2.9, 1.4, ink);
      } else if (faceId === 9) { // Space comms mic
        pxFill(rgba, 42, 31, 48, 39, 0x30363e); pxFill(rgba, 36, 38, 43, 40, 0x30363e);
        pxDisc(rgba, 36, 39, 1.8, 0x5fe9ff);
        pxArc(rgba, 32, 38, 7, 0.2, 2.9, 1.4, ink);
      } else if (faceId === 10) { // Action stubble
        for (let y = 41; y <= 50; y += 2) for (let x = 22; x <= 42; x += 3) pxSet(rgba, x, y, 120, 88, 56);
        pxArc(rgba, 32, 39, 7.2, 0.2, 2.85, 1.5, ink);
      } else { // Classic Adult Grin!
        pxArc(rgba, 32, 38, 8.0, 0.22, 2.92, 1.6, ink);
      }
    }
  }
  const tex = makeRgbaTex(rgba);
  mfTexCache.set(key, tex);
  return tex;
}

function getPrintedTorsoTex(torsoId, baseHex) {
  const key = `t:${torsoId}:${baseHex}`;
  if (mfTexCache.has(key)) return mfTexCache.get(key);
  let rgba = null;
  if (wasmReady && typeof engine.eb_mf_torso_rgba === 'function') {
    try {
      const slot = wasmBuf('mf_torso_rgba', Uint8Array, 64 * 64 * 4);
      if (engine.eb_mf_torso_rgba(torsoId | 0, baseHex >>> 0, slot.ptr, 64 * 64 * 4)) {
        rgba = wasmBuf('mf_torso_rgba', Uint8Array, 64 * 64 * 4).view.slice();
      }
    } catch {}
  }
  if (!rgba) {
    rgba = new Uint8Array(64 * 64 * 4);
    pxFill(rgba, 0, 0, 63, 63, baseHex);
    const dk = 0x16191e, gold = 0xf6c431, white = 0xf5f2eb, red = 0xd8402b, cyan = 0x5fe9ff;
    switch (torsoId) {
      case 0: // Master Builder Overalls
        pxFill(rgba, 12, 0, 20, 42, 0x173a7a); pxFill(rgba, 44, 0, 52, 42, 0x173a7a);
        pxFill(rgba, 12, 24, 52, 63, 0x173a7a);
        pxDisc(rgba, 16, 26, 2.6, gold); pxDisc(rgba, 48, 26, 2.6, gold);
        pxFill(rgba, 22, 32, 42, 46, 0x102854); // chest bib pocket
        pxFill(rgba, 6, 52, 58, 60, 0x5e3a1f); pxFill(rgba, 27, 52, 37, 60, gold);
        break;
      case 1: // Classic Space Logo (golden crescent planet + red orbiting ship!)
        pxDisc(rgba, 31, 30, 14, gold);
        pxDisc(rgba, 37, 26, 11, baseHex);
        pxFill(rgba, 16, 36, 48, 39, red);
        pxDisc(rgba, 44, 24, 4.5, red);
        pxFill(rgba, 10, 54, 54, 59, 0x2b313a);
        break;
      case 2: // Royal Knight Crest
        pxFill(rgba, 8, 8, 55, 55, 0x8f979e);
        pxFill(rgba, 18, 14, 46, 44, 0x1e4099);
        pxFill(rgba, 24, 20, 40, 38, gold);
        pxFill(rgba, 28, 24, 36, 32, red);
        pxFill(rgba, 6, 50, 58, 59, 0x5a361a); pxFill(rgba, 27, 50, 37, 59, gold);
        break;
      case 3: // Aviator Flight Jacket
        pxFill(rgba, 18, 0, 46, 12, 0xe8dcc2); // shearling collar
        pxFill(rgba, 30, 12, 34, 62, 0xc9cfd4); // silver zipper
        pxFill(rgba, 14, 22, 26, 28, gold); // aviator wings badge
        pxFill(rgba, 38, 36, 52, 48, 0x623b1e); // patch pocket
        break;
      case 4: // Firefighter High-Vis Stripes
        pxFill(rgba, 0, 28, 63, 35, 0xd8f02a); pxFill(rgba, 0, 30, 63, 33, 0xdce4e8);
        pxFill(rgba, 0, 48, 63, 55, 0xd8f02a); pxFill(rgba, 0, 50, 63, 53, 0xdce4e8);
        pxFill(rgba, 29, 0, 35, 63, 0x2c3035);
        pxFill(rgba, 12, 12, 22, 24, 0xd8402b); // chest radio
        break;
      case 5: // City Police Badge & Tie
        pxFill(rgba, 24, 0, 40, 14, white);
        pxFill(rgba, 29, 8, 35, 48, dk);
        pxDisc(rgba, 45, 22, 5.5, gold); pxDisc(rgba, 45, 22, 2.5, white);
        pxFill(rgba, 14, 20, 24, 30, 0x132442);
        pxFill(rgba, 0, 52, 63, 60, dk); pxFill(rgba, 27, 52, 37, 60, 0xbec7ce);
        break;
      case 6: // Shadow Ninja Gi
        for (let i = 0; i < 42; i++) {
          pxFill(rgba, 12 + i * 0.9, i, 18 + i * 0.9, i + 4, red);
          pxFill(rgba, 52 - i * 0.9, i, 46 - i * 0.9, i + 4, 0x3b424d);
        }
        pxFill(rgba, 0, 46, 63, 56, red);
        pxDisc(rgba, 32, 51, 5, gold);
        break;
      case 7: // Cyberpunk Neon Circuits
        pxFill(rgba, 8, 8, 12, 56, cyan); pxFill(rgba, 52, 8, 56, 56, 0xff4f8a);
        pxFill(rgba, 12, 20, 30, 23, cyan); pxFill(rgba, 34, 34, 52, 37, 0xff4f8a);
        pxDisc(rgba, 32, 28, 7, 0x10141c); pxDisc(rgba, 32, 28, 4.5, cyan);
        break;
      case 8: // Pirate Captain Coat
        pxFill(rgba, 22, 0, 42, 63, white);
        pxFill(rgba, 16, 12, 22, 56, gold); pxFill(rgba, 42, 12, 48, 56, gold);
        pxFill(rgba, 0, 46, 63, 56, dk); pxFill(rgba, 26, 46, 38, 56, gold);
        break;
      case 9: // Master Chef Coat
        pxFill(rgba, 18, 0, 46, 10, red); // neckerchief
        for (const y of [18, 30, 42, 54]) { pxDisc(rgba, 24, y, 2.4, dk); pxDisc(rgba, 40, y, 2.4, dk); }
        break;
      case 10: // Octan Racing Checkers
        pxFill(rgba, 0, 18, 63, 27, red); pxFill(rgba, 0, 27, 63, 36, 0x3f9d46);
        for (let r = 0; r < 2; r++) for (let c = 0; c < 8; c++) {
          pxFill(rgba, c * 8, 42 + r * 8, c * 8 + 7, 49 + r * 8, (r + c) % 2 ? dk : white);
        }
        break;
      default: // Jungle Explorer Vest
        pxFill(rgba, 22, 0, 42, 12, red); // scarf
        pxFill(rgba, 12, 18, 25, 32, 0xb89962); pxFill(rgba, 39, 18, 52, 32, 0xb89962);
        for (let i = 0; i < 52; i++) pxFill(rgba, 10 + i * 0.8, 4 + i, 15 + i * 0.8, 7 + i, 0x6b4122);
        pxFill(rgba, 0, 52, 63, 60, 0x5c371d); pxFill(rgba, 27, 52, 37, 60, gold);
        break;
    }
  }
  const tex = makeRgbaTex(rgba);
  mfTexCache.set(key, tex);
  return tex;
}

let playerFigCfg = (() => {
  try {
    const raw = JSON.parse(localStorage.getItem(MF_KEY));
    if (raw && typeof raw.face === 'number') return raw;
  } catch {}
  return { ...MINIFIG_PRESETS[0] };
})();

const ADULT_STUD = (() => {
  // Exact 1:1 LEGO 3626c hollow top stud: 4.800 mm (0.600 stud) OD x 1.700 mm (0.2125 stud) tall!
  const s = makeStudGeo(16);
  s.scale(1.0, 1.0, 1.0);
  return s;
})();
const rb = (w, h, d, r = 0.05) => new RoundedBoxGeometry(w, h, d, 2, r);
const cy = (a, b, h, s = 16) => new THREE.CylinderGeometry(a, b, h, s);
const T4 = (x, y, z) => new THREE.Matrix4().makeTranslation(x, y, z);

// TRUE 1:1 REAL LEGO 3820.dat FLAT-SIDED C-CLAW HAND (ExtrudeGeometry, ZERO skinny Torus donut!)
// Scale: 1 stud = 8.000 mm -> inner bar-grip r = 1.59 mm (0.199 st, 3.18 mm ID), outer r = 2.65 mm (0.331 st),
// front flat-clipped opening gap = 2.35 mm (0.294 st), extruded flat-sided width = 4.20 mm (0.525 st)!
const LEGO_HAND_CLAW_GEO = (() => {
  const rIn = 0.199, rOut = 0.331;
  const halfGap = 0.147; // 2.35 mm / 2 = 1.175 mm -> 0.147 studs
  const aIn = Math.asin(Math.min(0.95, halfGap / rIn));   // ~0.831 rad
  const aOut = Math.asin(Math.min(0.95, halfGap / rOut)); // ~0.460 rad
  const shape = new THREE.Shape();
  // Opening faces +X in 2D shape space (which rotates to +Z forward after rotateY(-PI/2)!)
  shape.moveTo(Math.cos(aOut) * rOut, Math.sin(aOut) * rOut);
  shape.absarc(0, 0, rOut, aOut, Math.PI * 2 - aOut, false);
  shape.lineTo(Math.cos(aIn) * rIn, -Math.sin(aIn) * rIn);
  shape.absarc(0, 0, rIn, Math.PI * 2 - aIn, aIn, true);
  shape.closePath();

  const width = 0.525 - 0.04; // 4.2 mm total width including 0.02 bevel on each side
  const g = new THREE.ExtrudeGeometry(shape, {
    depth: width,
    bevelEnabled: true,
    bevelThickness: 0.02,
    bevelSize: 0.02,
    bevelSegments: 2,
    curveSegments: 16,
  });
  // Center extrusion on Z, then rotate so flat sides face +/-X and C-claw opening faces +Z (forward!)
  g.translate(0, 0, -width * 0.5);
  g.rotateY(-Math.PI / 2);
  g.computeVertexNormals();
  return g;
})();

// Exact 1:1 Real LEGO Adult Minifigure (40.0 mm / 100 LDU = 5.000 studs tall x 1.975 studs wide x 0.975 studs deep):
// Legs (3816/3817): 0.000..1.775 (14.2mm) | Hips (3815): 1.775..2.350 (4.6mm) |
// Torso (973): 2.350..3.950 (12.8mm) | Head (3626c): 3.950..5.012 (8.5mm) + 0.2125 stud (1.7mm)!
function buildAdultMinifig(cfg) {
  const mkSolid = f => {
    const soup = new Soup();
    f(soup);
    const m = new THREE.Mesh(soup.geometry(), partMat);
    m.castShadow = m.receiveShadow = true;
    return m;
  };
  const sk = new THREE.Color(cfg.skin);
  const top = new THREE.Color(cfg.top);
  const low = new THREE.Color(cfg.low);
  const hatCol = new THREE.Color(cfg.hatC);
  const dk = new THREE.Color(0x16191e);

  const root = new THREE.Group();
  root.userData.isAdultMinifig = true;
  root.userData.heightStuds = 5.0;

  // 1. Hips (3815: 15.8x4.6x7.8 mm) + Tapered Adult Torso (973: 15.8->12.4 mm x 12.8 mm x 7.8 mm) + Neck (5.8 mm)
  const body = new THREE.Group();
  const torsoBase = mkSolid(s => {
    const tg = new RoundedBoxGeometry(1.975, 1.600, 0.975, 2, 0.065);
    const pos = tg.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const t = (pos.getY(i) + 0.800) / 1.600;
      pos.setX(i, pos.getX(i) * (1.0 - t * 0.2152)); // Exact 15.8 mm waist -> 12.4 mm shoulders!
    }
    tg.computeVertexNormals();
    s.add(tg, T4(0, 0.800, 0), top);
    // Hips block (3815: 1.975 x 0.575 x 0.975 studs below waist y=0) + 0.6 mm (0.075 st) leg divider tab!
    s.add(rb(1.975, 0.340, 0.975, 0.04), T4(0, -0.170, 0), low);
    s.add(rb(0.075, 0.440, 0.880, 0.015), T4(0, -0.455, 0), low);
    // Cylindrical 5.8 mm (0.725 st OD -> r = 0.3625) Neck Post
    s.add(cy(0.3625, 0.375, 0.220, 16), T4(0, 1.690, 0), sk);
  });
  body.add(torsoBase);

  // Glossy Printed 64x64 Torso Front-Only Tapered Plate (ZERO smearing on sides/back, flush inside bevel!)
  const torsoMat = new THREE.MeshPhysicalMaterial({
    map: getPrintedTorsoTex(cfg.torso, cfg.top),
    roughness: 0.20,
    metalness: 0.0,
    clearcoat: 0.86,
    clearcoatRoughness: 0.11,
    reflectivity: 0.70,
    envMapIntensity: 1.2,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const frontPlane = new THREE.PlaneGeometry(1.66, 1.38, 1, 1);
  {
    const fp = frontPlane.attributes.position;
    for (let i = 0; i < fp.count; i++) {
      const t = (fp.getY(i) + 0.69) / 1.38;
      fp.setX(i, fp.getX(i) * (1.0 - t * 0.22)); // Exact trapezoid matching 973 torso taper!
    }
    frontPlane.computeVertexNormals();
  }
  const frontDecal = new THREE.Mesh(frontPlane, torsoMat);
  frontDecal.position.set(0, 0.800, 0.491);
  body.add(frontDecal);

  // Back Gear Accessory (8 options)
  const backGear = mkSolid(s => {
    switch (cfg.gear) {
      case 1: // Classic Space Twin Air Tanks
        for (const sx of [-0.30, 0.30]) {
          s.add(cy(0.26, 0.26, 1.15, 14), T4(sx, 0.82, -0.72), top);
          s.add(new THREE.SphereGeometry(0.26, 12, 8), T4(sx, 1.38, -0.72), top);
          s.add(cy(0.14, 0.14, 0.18, 10), T4(sx, 1.58, -0.72), new THREE.Color(0x9aa3a9), 0, 0.7);
        }
        s.add(rb(0.94, 0.36, 0.24, 0.04), T4(0, 0.92, -0.56), top);
        break;
      case 2: // Explorer Studded Backpack
        s.add(rb(1.24, 1.18, 0.60, 0.08), T4(0, 0.78, -0.76), new THREE.Color(0x8a5631));
        s.add(rb(1.02, 0.44, 0.18, 0.05), T4(0, 0.50, -1.08), new THREE.Color(0xd9bd87));
        s.add(ADULT_STUD, T4(-0.34, 1.37, -0.76), new THREE.Color(0x8a5631));
        s.add(ADULT_STUD, T4(0.34, 1.37, -0.76), new THREE.Color(0x8a5631));
        break;
      case 3: // Royal / Hero Cape
        s.add(rb(1.74, 2.20, 0.08, 0.02), T4(0, 0.14, -0.62).multiply(new THREE.Matrix4().makeRotationX(0.16)), new THREE.Color(0xcf2e24));
        break;
      case 4: // Twin Rocket Jetpack
        for (const sx of [-0.36, 0.36]) {
          s.add(cy(0.24, 0.28, 1.04, 14), T4(sx, 0.86, -0.74), new THREE.Color(0x9aa3a9), 0, 0.7);
          s.add(cy(0.20, 0.32, 0.28, 12), T4(sx, 0.22, -0.74), new THREE.Color(0x3a4048), 0, 0.6);
          s.add(cy(0.18, 0.10, 0.16, 10), T4(sx, 0.06, -0.74), new THREE.Color(0xff7226), 2.4);
        }
        s.add(rb(1.02, 0.48, 0.26, 0.05), T4(0, 0.98, -0.58), hatCol);
        break;
      case 5: // Crossed Twin Ninja Katanas
        for (const sx of [-1, 1]) {
          const rot = T4(0, 0.96, -0.62).multiply(new THREE.Matrix4().makeRotationZ(sx * 0.58));
          s.add(rb(0.15, 2.60, 0.10, 0.02), rot, dk);
          s.add(rb(0.17, 0.56, 0.12, 0.02), rot.clone().multiply(T4(0, 1.42, 0)), new THREE.Color(0xf6c431), 0, 0.6);
        }
        break;
      case 6: // Cyber Neon Wing Pack
        for (const sx of [-1, 1]) {
          s.add(rb(1.36, 0.44, 0.10, 0.03), T4(sx * 1.02, 1.06, -0.62).multiply(new THREE.Matrix4().makeRotationZ(sx * 0.35)), new THREE.Color(0x1f2530));
          s.add(rb(1.20, 0.14, 0.12, 0.02), T4(sx * 1.02, 1.06, -0.64).multiply(new THREE.Matrix4().makeRotationZ(sx * 0.35)), new THREE.Color(0x3ef2ff), 2.0);
        }
        break;
      case 7: // Scuba Dive Tank
        s.add(cy(0.30, 0.30, 1.22, 16), T4(0, 0.80, -0.74), new THREE.Color(0xf6b91c));
        s.add(cy(0.12, 0.12, 0.24, 10), T4(0, 1.50, -0.74), dk, 0, 0.6);
        break;
      default:
        break;
    }
  });
  body.add(backGear);
  const slot = new THREE.Group();
  slot.position.set(0, 0.82, -0.66);
  body.add(slot);
  root.add(body);

  // 2. Exact 1:1 3626c LEGO Head (10.0 mm = 1.250 st OD x 8.5 mm = 1.0625 st tall + 4.8x1.7 mm top stud!)
  // Side cylinder rotated PI so u=0.5 faces FRONT (+Z), using 3-material array [faceSideMat, plainSkinMat, plainSkinMat]!
  const head = new THREE.Group();
  const headTex = getPrintedFaceTex(cfg.face, cfg.skin);
  const headMat = new THREE.MeshPhysicalMaterial({
    map: headTex,
    roughness: 0.18,
    metalness: 0.0,
    clearcoat: 0.90,
    clearcoatRoughness: 0.10,
    reflectivity: 0.75,
    envMapIntensity: 1.25,
  });
  const plainSkinMat = new THREE.MeshPhysicalMaterial({
    color: sk,
    roughness: 0.18,
    metalness: 0.0,
    clearcoat: 0.90,
    clearcoatRoughness: 0.10,
    reflectivity: 0.75,
    envMapIntensity: 1.25,
  });
  const headCylGeo = new THREE.CylinderGeometry(0.625, 0.625, 0.82, 24, 1, false);
  headCylGeo.rotateY(Math.PI);
  const headSide = new THREE.Mesh(headCylGeo, [headMat, plainSkinMat, plainSkinMat]);
  headSide.castShadow = headSide.receiveShadow = true;
  head.add(headSide);

  const headCapsAndHat = mkSolid(s => {
    // Smooth rounded 3626c top & bottom head bevel collars (total head height = 1.0625 studs = 8.5 mm!)
    s.add(cy(0.49, 0.625, 0.121, 20), T4(0, 0.4705, 0), sk);
    s.add(cy(0.625, 0.49, 0.121, 20), T4(0, -0.4705, 0), sk);
    // Exact 4.800 mm (0.600 st) OD x 1.700 mm (0.2125 st) hollow top stud!
    s.add(ADULT_STUD, T4(0, 0.531, 0), sk);

    switch (cfg.hat) {
      case 0: // Classic Swept Adult Hair
        s.add(new THREE.SphereGeometry(0.68, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.54), T4(0, 0.15, -0.04), hatCol);
        s.add(rb(1.24, 0.30, 0.66, 0.10), T4(0, 0.50, 0.18), hatCol);
        s.add(rb(1.28, 0.60, 0.36, 0.08), T4(0, 0.08, -0.50), hatCol);
        break;
      case 1: // Builder Hard Hat + Brim
        s.add(new THREE.SphereGeometry(0.69, 18, 10, 0, Math.PI * 2, 0, Math.PI * 0.52), T4(0, 0.20, 0), hatCol);
        s.add(cy(0.80, 0.82, 0.08, 20), T4(0, 0.24, 0.04), hatCol);
        s.add(rb(0.20, 0.18, 1.00, 0.04), T4(0, 0.82, 0), hatCol);
        break;
      case 2: // Classic Space Helmet + Chinstrap + Visor
        s.add(new THREE.SphereGeometry(0.73, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.66), T4(0, 0.06, -0.02), hatCol);
        s.add(rb(1.22, 0.20, 0.38, 0.05), T4(0, -0.46, 0.42), hatCol);
        s.add(rb(1.02, 0.38, 0.18, 0.05), T4(0, 0.10, 0.64), new THREE.Color(0x5fe9ff), 0.35, 0.25);
        break;
      case 3: // Aviator Pilot Helmet
        s.add(new THREE.SphereGeometry(0.71, 18, 10, 0, Math.PI * 2, 0, Math.PI * 0.62), T4(0, 0.08, -0.04), hatCol);
        s.add(rb(1.08, 0.24, 0.18, 0.05), T4(0, 0.46, 0.58), new THREE.Color(0xf6c431), 0.1, 0.6);
        break;
      case 4: // Medieval Knight Helm + Plume
        s.add(cy(0.71, 0.75, 1.04, 18), T4(0, 0.04, -0.02), hatCol, 0, 0.65);
        s.add(rb(1.02, 0.13, 0.22, 0.02), T4(0, 0.06, 0.66), dk);
        s.add(rb(0.18, 0.60, 0.96, 0.05), T4(0, 0.82, -0.08), new THREE.Color(0xd8402b));
        break;
      case 5: // Firefighter Brimmed Helmet
        s.add(new THREE.SphereGeometry(0.70, 18, 10, 0, Math.PI * 2, 0, Math.PI * 0.52), T4(0, 0.20, 0), hatCol);
        s.add(cy(0.84, 0.90, 0.10, 20), T4(0, 0.22, -0.08), hatCol);
        s.add(rb(0.36, 0.38, 0.14, 0.04), T4(0, 0.48, 0.64), new THREE.Color(0xf6c431), 0, 0.5);
        break;
      case 6: // Police Peaked Cap
        s.add(cy(0.71, 0.64, 0.34, 18), T4(0, 0.48, -0.02), hatCol);
        s.add(rb(0.94, 0.08, 0.50, 0.03), T4(0, 0.30, 0.52), dk);
        s.add(rb(0.24, 0.24, 0.08, 0.03), T4(0, 0.50, 0.64), new THREE.Color(0xf6c431), 0, 0.7);
        break;
      case 7: // Ninja Hood & Crimson Headband
        s.add(cy(0.70, 0.70, 1.04, 18), T4(0, 0.04, -0.04), hatCol);
        s.add(cy(0.72, 0.72, 0.15, 18), T4(0, 0.32, 0), new THREE.Color(0xd8402b));
        break;
      case 8: // Cyberpunk Neon Mohawk + AR Ear Comms
        s.add(rb(0.20, 0.52, 1.04, 0.04), T4(0, 0.78, 0), new THREE.Color(0xff4f8a), 1.4);
        for (const sx of [-1, 1]) s.add(cy(0.22, 0.22, 0.18, 12).rotateZ(Math.PI / 2), T4(sx * 0.68, 0.05, 0), new THREE.Color(0x3ef2ff), 1.2);
        break;
      case 9: // Pirate Tricorne
        s.add(cy(0.64, 0.68, 0.38, 16), T4(0, 0.50, 0), hatCol);
        s.add(rb(1.62, 0.36, 1.18, 0.06), T4(0, 0.46, 0.02), hatCol);
        s.add(rb(0.34, 0.26, 0.10, 0.03), T4(0, 0.50, 0.62), new THREE.Color(0xf1eee6));
        break;
      case 10: // Master Chef Toque
        s.add(cy(0.68, 0.64, 0.28, 18), T4(0, 0.46, 0), hatCol);
        s.add(new THREE.SphereGeometry(0.72, 16, 12), T4(0, 0.94, 0), hatCol);
        break;
      case 11: // Racing Crash Helmet
        s.add(new THREE.SphereGeometry(0.74, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.72), T4(0, 0.06, -0.02), hatCol);
        s.add(rb(1.06, 0.36, 0.18, 0.05), T4(0, 0.08, 0.65), dk, 0, 0.4);
        s.add(rb(0.18, 0.10, 1.20, 0.03), T4(0, 0.78, 0), new THREE.Color(0xf1eee6));
        break;
      default:
        break;
    }
  });
  head.add(headCapsAndHat);
  root.add(head);

  // 3. Exact 1:1 3818/3819 Bent-Elbow Arms (28 deg elbow!) + 3820 Flat-Sided C-Claw Hands!
  const makeArm = side => mkSolid(s => {
    const splayZ = side * 0.175; // ~10 deg outward shoulder splay
    const elbowX = -0.489;       // 28 deg forward elbow bend!
    const wristTiltX = -0.262;   // 15 deg forward wrist peg angle!
    // Rounded shoulder hemisphere cap (r = 2.6 mm = 0.325 studs)
    s.add(new THREE.SphereGeometry(0.325, 14, 10), T4(0, 0, 0), top);
    // Outward-splayed upper arm
    const upperM = T4(side * 0.06, -0.34, 0.02).multiply(new THREE.Matrix4().makeRotationZ(splayZ));
    s.add(cy(0.245, 0.265, 0.72, 14), upperM, top);
    // Rounded elbow joint
    const elbX = side * 0.125, elbY = -0.68, elbZ = 0.05;
    s.add(new THREE.SphereGeometry(0.265, 12, 10), T4(elbX, elbY, elbZ), top);
    // 28-degree forward-bent forearm + cylindrical wrist cuff socket
    const foreM = T4(elbX + side * 0.03, elbY - 0.31, elbZ + 0.18)
      .multiply(new THREE.Matrix4().makeRotationX(elbowX))
      .multiply(new THREE.Matrix4().makeRotationZ(splayZ * 0.4));
    s.add(cy(0.250, 0.220, 0.64, 14), foreM, top);
    const wristX = elbX + side * 0.05, wristY = elbY - 0.60, wristZ = elbZ + 0.35;
    s.add(cy(0.230, 0.225, 0.10, 14), T4(wristX, wristY, wristZ).multiply(new THREE.Matrix4().makeRotationX(elbowX)), top);
    // Tapered cylindrical wrist peg angled 15 deg forward
    s.add(
      cy(0.145, 0.175, 0.24, 12),
      T4(wristX, wristY - 0.11, wristZ + 0.09).multiply(new THREE.Matrix4().makeRotationX(elbowX + wristTiltX)),
      sk
    );
    // Authentic 1:1 3820.dat Flat-Sided C-Claw Hand (4.2mm flat width, 3.18mm bar ID, 2.35mm clipped front gap!)
    s.add(
      LEGO_HAND_CLAW_GEO,
      T4(wristX, wristY - 0.31, wristZ + 0.28).multiply(new THREE.Matrix4().makeRotationX(elbowX + wristTiltX + 0.22)),
      sk
    );
  });
  const lh = makeArm(1), rh = makeArm(-1);
  root.add(lh, rh);

  // 4. Exact 1:1 3816/3817 Dual Hinged Adult Legs (7.6mm = 0.950 st wide each, 14.2mm = 1.775 st tall, 3.2mm = 0.400 st foot toe!)
  const makeLeg = () => mkSolid(s => {
    s.add(cy(0.32, 0.32, 0.950, 14).rotateZ(Math.PI / 2), T4(0, 0, 0), low);
    s.add(rb(0.950, 1.375, 0.780, 0.045), T4(0, -0.820, -0.04), low);
    // Crisp 3.2 mm (0.400 studs = 1 LEGO plate!) flat-topped foot toe extending to 7.8 mm (0.975 st) depth!
    s.add(rb(0.950, 0.400, 0.975, 0.035), T4(0, -1.575, 0.058), low);
  });
  const lf = makeLeg(), rf = makeLeg();
  root.add(lf, rf);

  // Right C-Claw Hand Equipped Item Mount (displays dynamite, C4, railgun, hammer, brick, etc. in hand!)
  const handSlot = new THREE.Group();
  handSlot.position.set(-0.18, -1.62, 0.68);
  rh.add(handSlot);

  return { g: root, body, head, lh, rh, lf, rf, slot, handSlot, cfg, L: cfg, ph: 0, act: 0, t: 0, isAdult: true };
}

function updateAdultMinifigPose(m, dt, s) {
  if (!m?.isAdult) return;
  const spd = s.speed || 0;
  const move = Math.min(1, spd / 6.5);
  const a = m.ph || 0;
  const S = Math.sin(a), K = Math.cos(a);
  const bob = Math.abs(S) * 0.14 * move;
  const idle = Math.sin((m.t || 0) * 1.9) * 0.025;
  const air = s.air ? 1 : 0;
  const sit = s.sit ? 1 : 0;
  const sw = m.act > 0 ? Math.sin((1 - m.act) * Math.PI) : 0;

  // Exact 1:1 adult scale on foot (40.0 mm = 5.000 studs tall x 1.975 wide x 0.975 deep); snug cockpit fit when seated
  const sc = sit ? 0.64 : 1.0;
  m.g.scale.setScalar(sc);

  // Master Builder Parkour pose drivers (crouch squat, power-slide lean, 360 double-jump flip, wall-run bank, hero slam!)
  const pk = !sit ? s.parkour : null;
  const cAmt = pk?.crouchAmt || 0;
  const slide = pk?.slideT > 0 ? Math.min(1, pk.slideT * 4) : 0;
  const dropY = cAmt * 1.15 + slide * 0.45;
  const flipRad = pk?.flipT > 0 ? (1 - pk.flipT / 0.42) * Math.PI * 2 : 0;
  const wallTilt = pk?.wallTilt || 0;
  const poundLean = pk?.pound ? 0.52 : 0;
  m.g.rotation.x = flipRad + poundLean - slide * 0.62;
  m.g.rotation.z = wallTilt * 0.36;

  // Legs hinged cleanly at hip y = 1.775 studs (spaced +/- 0.5125 stud w/ 0.075 center divider -> exact 15.8 mm width!)
  m.lf.position.set(0.5125, Math.max(0.62, 1.775 + bob * 0.45 - dropY * 0.65), slide * 0.45);
  m.rf.position.set(-0.5125, Math.max(0.62, 1.775 + bob * 0.45 - dropY * 0.65), slide * 0.45);
  m.lf.rotation.set(sit ? -1.48 : slide > 0.1 ? -1.35 : (-S * 0.72 * move + air * 0.42 - cAmt * 0.68), 0, 0);
  m.rf.rotation.set(sit ? -1.48 : slide > 0.1 ? -1.18 : (S * 0.72 * move + air * 0.24 - cAmt * 0.68), 0, 0);

  // Hips (3815) + Tapered Torso (973: y = 2.350 .. 3.950)
  m.body.position.set(0, 2.350 + bob + idle - sit * 0.38 - dropY, 0);
  m.body.rotation.set(move * 0.12 + cAmt * 0.32 - slide * 0.38 + (s.climb ? -0.18 : 0), S * 0.08 * move, K * 0.03 * move);

  // Iconic Cylindrical 3626c Adult Head (center y = 4.481, top of head 5.012 + 0.2125 stud!)
  m.head.position.set(0, 4.481 + bob * 1.1 + idle * 1.3 - sit * 0.38 - dropY, move * 0.08 + cAmt * 0.22);
  m.head.rotation.set(
    (s.pitch || 0) * -0.5 + (s.talk ? Math.sin(m.t * 9) * 0.08 : 0),
    s.lookYaw || 0,
    s.talk ? Math.sin(m.t * 5) * 0.06 : -K * 0.03 * move
  );

  // Shoulder-Mounted 3818/3819 Bent-Elbow Arms + 3820 C-Claw Hands (shoulder center +/- 0.90 st, y = 3.70)
  m.lh.position.set(0.90, 3.70 + bob + idle - sit * 0.38 - dropY, cAmt * 0.18);
  m.rh.position.set(-0.90, 3.70 + bob + idle - sit * 0.38 - dropY, cAmt * 0.18);
  m.lh.rotation.set(
    s.climb ? -2.2 + S * 0.4 : (sit ? -1.05 : S * 0.62 * move - air * 0.45),
    0,
    0.13
  );
  m.rh.rotation.set(
    s.climb ? -2.2 - S * 0.4 : (sit ? -1.05 : (-S * 0.62 * move - sw * 1.55 - (s.aim ? 1.35 : 0) - air * 0.45)),
    0,
    -0.13
  );
}

// Upgrade ALL NPCs (townfolk + foes) to exact 5.0-stud Adult LEGO Minifigures so ZERO babies exist in the world!
function syncAllNpcAdultMinifigs(dt) {
  for (const list of [g.people, g.foes]) {
    for (const m of list) {
      if (!m?.man) continue;
      if (!m.man.isAdult) {
        const old = m.man;
        const seedIdx = Math.abs((m.seed || (m.foe ? 7 : 0)) | 0) % MINIFIG_PRESETS.length;
        const pre = MINIFIG_PRESETS[m.foe ? 6 : seedIdx]; // Raiders look like Shadow Ninjas / Knights!
        const cfg = {
          ...pre,
          skin: m.foe ? 0xf7c92a : (old.L?.skin || pre.skin),
          top: m.foe ? 0x8f221b : (old.L?.top || pre.top),
          low: m.foe ? 0x1b1e24 : (old.L?.low || pre.low),
          hatC: m.foe ? 0x1f2327 : (old.L?.hatC || pre.hatC),
        };
        const fig = buildAdultMinifig(cfg);
        fig.g.position.copy(old.g.position);
        fig.g.rotation.copy(old.g.rotation);
        g.view.scene.remove(old.g);
        g.view.scene.add(fig.g);
        m.man = fig;
      }
      const sp = Math.hypot(m.vel?.x || 0, m.vel?.z || 0);
      updateAdultMinifigPose(m.man, dt, { speed: sp, air: !m.ground, talk: m.st === 'talk', aim: !!m.foe });
    }
  }
}

function equipAdultMinifig(newCfg, announce = false) {
  playerFigCfg = { ...playerFigCfg, ...newCfg };
  try { localStorage.setItem(MF_KEY, JSON.stringify(playerFigCfg)); } catch {}
  const old = P.man;
  const oldChildren = old?.slot ? [...old.slot.children] : [];
  if (old?.g) g.view.scene.remove(old.g);
  const fig = buildAdultMinifig(playerFigCfg);
  for (const ch of oldChildren) fig.slot.add(ch);
  if (old) {
    fig.g.position.copy(old.g.position);
    fig.g.rotation.copy(old.g.rotation);
    fig.ph = old.ph || 0;
    fig.t = old.t || 0;
  }
  P.man = fig;
  // Zero-Stuck Master Builder collider bounds: slim radius 0.42 fits cleanly through 1-stud gaps & doorways!
  P.r = 0.42;
  P.standH = 4.55;
  P.crouchH = 2.15;
  P.h = P.parkour?.crouch ? 2.15 : 4.55;
  g.view.scene.add(fig.g);
  updateAdultMinifigPose(fig, 0.016, { speed: 0, sit: P.rig ? 1 : 0 });
  renderWardrobeUI();
  if (announce) {
    play('click');
    g.toast(`${playerFigCfg.icon || '🎭'} ${playerFigCfg.name || 'Custom Adult Minifig'}`, 'Real-scale 5-Stud Adult LEGO Minifigure equipped!');
  }
}

function renderWardrobeUI() {
  const pre = $('mf-presets');
  if (!pre) return;
  const lbl = $('mf-cur-label');
  if (lbl) lbl.textContent = `${playerFigCfg.icon || '🎭'} ${playerFigCfg.name || 'Custom Minifig'} · 5.0st Real Adult Scale`;
  const tag = $('mf-engine-tag');
  if (tag) tag.textContent = (wasmReady && typeof engine.eb_mf_face_rgba === 'function') ? 'Native Brick Core' : 'ABS Brick Pipeline';

  pre.innerHTML = MINIFIG_PRESETS.map(p =>
    `<button type="button" data-mf-pre="${p.id}" aria-pressed="${playerFigCfg.id === p.id}">${p.icon} ${esc(p.name)}</button>`
  ).join('');

  const fillSel = (id, list, cur) => {
    const el = $(id);
    if (!el) return;
    el.innerHTML = list.map((n, i) => `<option value="${i}" ${i === cur ? 'selected' : ''}>${esc(n)}</option>`).join('');
  };
  fillSel('mf-face', MF_FACES, playerFigCfg.face);
  fillSel('mf-torso', MF_TORSOS, playerFigCfg.torso);
  fillSel('mf-hat', MF_HATS, playerFigCfg.hat);
  fillSel('mf-gear', MF_GEARS, playerFigCfg.gear);

  const fillSw = (id, list, field) => {
    const el = $(id);
    if (!el) return;
    el.innerHTML = list.map(([n, h]) =>
      `<button type="button" data-mf-col="${field}" data-hex="${h}" aria-pressed="${playerFigCfg[field] === h}" title="${esc(n)}" style="background:#${h.toString(16).padStart(6, '0')}"></button>`
    ).join('');
  };
  fillSw('mf-skin', MF_SKINS, 'skin');
  fillSw('mf-topc', MF_COLORS, 'top');
  fillSw('mf-lowc', MF_COLORS, 'low');
}

// Equip authentic 4-brick Adult LEGO Minifigure immediately on boot (replaces tiny baby!)
equipAdultMinifig(playerFigCfg, false);

// ============================================================================
// Optional Hooks for Sibling XHigh 13 (`lego_world_fx.js`) & XHigh 15 (`gameplay_tools.js`)
// + Built-in LEGO-Movie Solid 3D Brick Water (Bounded ~20% Harbor Cove, ZERO flat ocean sheet!)
// + Varied 1x4 / 1x3 / 45° Slope Terrain, Mesas, Stunt Ramps, Collectible Studs & Sky Rings!
// ============================================================================
// ============================================================================
// Direct Blood-WASM Runtime Bridge (`eb_rt_*` from engine/src/game_runtime.blood)
// When `everbrick.wasm` exports `eb_rt_step` & `eb_rt_get_instances`, 100% of
// physics, solid LEGO water, 12-part Adult Minifig, vehicles, 7 tools,
// Optional runtime exports supplement the physics primitives in the current WASM.
// ============================================================================
const bloodRT = (() => {
  const hasRT = () => wasmReady && typeof engine.eb_rt_step === 'function' && typeof engine.eb_rt_get_instances === 'function';
  let inited = false; // The native runtime is optional.
  let instMesh = null;
  const MAX_INST = 16384;
  const STRIDE = 16; // [x,y,z, qx,qy,qz,qw, sx,sy,sz, colorHex, kind, flags, ...]
  const M4 = new THREE.Matrix4(), Q = new THREE.Quaternion(), P3 = new THREE.Vector3(), S3 = new THREE.Vector3(), C3 = new THREE.Color();

  function initIfReady() {
    if (inited || !hasRT()) return false;
    inited = true;
    try { engine.eb_rt_init?.(seed | 0); } catch {}
    const soup = new Soup();
    soup.add(new THREE.BoxGeometry(0.96, 0.96, 0.96), new THREE.Matrix4(), new THREE.Color(0xffffff));
    soup.add(makeStudGeo(10), new THREE.Matrix4().makeTranslation(0, 0.48, 0), new THREE.Color(0xffffff));
    instMesh = new THREE.InstancedMesh(soup.geometry(), partMat, MAX_INST);
    instMesh.castShadow = instMesh.receiveShadow = true;
    instMesh.frustumCulled = false;
    instMesh.count = 0;
    g.view.scene.add(instMesh);
    return true;
  }

  function step(dt) {
    if (!hasRT()) return false;
    if (!inited) initIfReady();
    try {
      if (typeof engine.eb_rt_set_input === 'function') {
        engine.eb_rt_set_input(I.x || 0, I.z || 0, I.jump ? 1 : 0, I.down ? 1 : 0, I.run ? 1 : 0, I.fire ? 1 : 0, I.alt ? 1 : 0, P.yaw || 0, P.pitch || 0);
      }
      engine.eb_rt_step(dt);
      const slot = wasmBuf('rt_inst', Float32Array, MAX_INST * STRIDE);
      const count = Math.min(MAX_INST, engine.eb_rt_get_instances(slot.ptr, MAX_INST * STRIDE) >>> 0);
      const buf = wasmBuf('rt_inst', Float32Array, MAX_INST * STRIDE).view;
      for (let i = 0; i < count; i++) {
        const o = i * STRIDE;
        P3.set(buf[o], buf[o + 1], buf[o + 2]);
        Q.set(buf[o + 3], buf[o + 4], buf[o + 5], buf[o + 6] || 1).normalize();
        S3.set(buf[o + 7] || 1, buf[o + 8] || 1, buf[o + 9] || 1);
        M4.compose(P3, Q, S3);
        instMesh.setMatrixAt(i, M4);
        instMesh.setColorAt(i, C3.setHex((buf[o + 10] >>> 0) || 0xd8402b));
      }
      instMesh.count = count;
      instMesh.instanceMatrix.needsUpdate = true;
      if (instMesh.instanceColor) instMesh.instanceColor.needsUpdate = true;
      if (typeof engine.eb_rt_get_audio_events === 'function') {
        const aSlot = wasmBuf('rt_aud', Int32Array, 64);
        const ac = engine.eb_rt_get_audio_events(aSlot.ptr, 64) >>> 0;
        const av = wasmBuf('rt_aud', Int32Array, 64).view;
        const SFX_MAP = ['click', 'snap', 'win', 'boom', 'jump', 'pick'];
        for (let i = 0; i < Math.min(ac, 8); i++) play(SFX_MAP[av[i] % SFX_MAP.length]);
      }
      return true;
    } catch {
      return false;
    }
  }

  return {
    get active() { return hasRT(); },
    step,
    selectTool: id => { if (hasRT()) try { engine.eb_rt_select_tool?.(id | 0); } catch {} },
    autoAddConnector: () => { if (hasRT()) try { return engine.eb_rt_auto_add_connector?.(); } catch {} return 0; },
    cycleWardrobe: d => { if (hasRT()) try { engine.eb_rt_cycle_wardrobe?.(d | 0); } catch {} },
    teleport: zId => { if (hasRT()) try { engine.eb_rt_teleport?.(zId | 0); } catch {} },
    launchScenario: sId => { if ((g.creative || sId === 0) && hasRT()) try { return engine.eb_rt_launch_scenario?.(sId | 0); } catch {} return 0; },
    setTimeScale: sc => { if (hasRT()) try { engine.eb_rt_set_time_scale?.(sc); } catch {} },
    scenarioCount: () => (hasRT() && typeof engine.eb_rt_scenario_count === 'function') ? (engine.eb_rt_scenario_count() >>> 0) : 100,
  };
})();
window.EB_BLOOD_RT = bloodRT;

// The installed engine exposes the simulation primitives without a scenario
// runner. Each numbered card sets up a live, playable experiment using them.
function arenaGroups() {
  const experiments = [
    ['meteor_cataclysm', 'Twin meteor'], ['tsunami', 'Mega-tsunami'], ['tornado', 'Tornado'],
    ['storm', 'Thunderstorm'], ['volcano', 'Eruption'], ['gravity_flip', 'Gravity flip'],
    ['gears_lab', 'Gear jam'], ['spawn_horde', 'Horde'], ['big_boom', 'Chain blast'], ['total_chaos', 'Chaos combo'],
  ];
  const vehicles = ['runabout', 'hauler', 'dunebug', 'brute', 'mole', 'dart', 'shuttle', 'puffin', 'whirl', 'starship'];
  const squads = ['raider', 'spider', 'drone', 'mech', 'golem', 'rex', 'spider+drone', 'mech+raider', 'rex+golem', 'drone+mech+rex'];
  const group = (name, values, label, play) => ({
    name, runs: values.map((value, i) => ({ label: label(value, i), play: () => play(value, i) })),
  });
  return [
    group('Chaos & mechanisms', experiments, a => a[1], a => runExperiment(a[0])),
    group('Material crush · 50 bricks', MATERIALS.slice(0, 10), m => m.name, m => crushStack(m.id)),
    group('Test drive', vehicles, id => KITS[id].n, id => {
      if (P.rig) g.leave();
      const p = disasterTarget(15), air = KITS[id].kind === 'air';
      p.y += air ? 24 : 3;
      const rig = g.addRig(makeKit(id, g.seed), p, P.yaw, 'folk');
      if (air) rig.body.v.set(Math.sin(P.yaw) * 28, 1, Math.cos(P.yaw) * 28);
      g.enter(rig);
    }),
    group('OMR runway & road', [...PLANE_EXP_IDS, ...CAR_EXP_IDS.slice(0, 2)],
      (id, i) => (i < 8 ? 'Plane ' : 'Car ') + id, (id, i) => {
        if (i < 8) planeCycleIdx = i;
        else carCycleIdx = i - 8;
        return runExperiment(i < 8 ? 'omr_plane' : 'omr_car');
      }),
    group('Monster squads', squads, s => s.replaceAll('+', ' + '), s => {
      const kinds = s.split('+');
      const p = disasterTarget(22);
      for (let i = 0; i < 6 && monsters.list.length < monsters.maxActive + 9; i++) {
        monsters.spawnOne(kinds[i % kinds.length], p.x + 8 * Math.cos(i * Math.PI / 3), p.z + 8 * Math.sin(i * Math.PI / 3));
      }
    }),
    group('Head-on collisions', [3, 5, 8, 10, 12, 16, 20, 24, 28, 32], speed => speed + ' studs/s', speed => {
      for (const sign of [-1, 1]) {
        const p = disasterTarget(24 + sign * 11);
        p.y += 2.5;
        const rig = g.addRig(makeKit('runabout', g.seed), p, P.yaw + (sign > 0 ? Math.PI : 0), 'folk');
        rig.body.v.set(-sign * speed * Math.sin(P.yaw), 0, -sign * speed * Math.cos(P.yaw));
      }
    }),
    group('Freefall · 16 bricks', [3, 6, 9, 12, 16, 20, 25, 30, 40, 50], h => h + ' stud drop', h => {
      const p = disasterTarget(15);
      for (let i = 0; i < 16; i++) {
        const at = p.clone().add(new THREE.Vector3(i % 4 - 1.5, h, Math.floor(i / 4) - 1.5));
        g.brickAt(at, colorOf(i % 2 ? ID.cobalt : ID.sunflower), [.96, H, .96], new THREE.Vector3(), 0);
      }
    }),
    group('Shock wave strength', [4, 6, 8, 10, 12, 14, 16, 20, 24, 28], speed => speed + ' stud/s surge',
      speed => startWave(disasterTarget(14), speed)),
    group('Blast range', ['dynamite', 'tnt', 'cluster', 'seismic', 'depth', 'thermite', 'vortex', 'cannon', 'rocketlauncher', 'railgun'],
      id => INV_MAP[id].name, id => explodeAt(disasterTarget(18), INV_MAP[id])),
    group('City & planet drills', [...Object.keys(CITY_STYLES), 'lunar', 'mars', 'harbor', 'airfield'],
      id => CITY_STYLES[id]?.name || OMR_ZONES[id].name, async id => {
        if (CITY_STYLES[id]) {
          applyCityStyle(id);
          startStorm(disasterTarget(26));
        } else {
          const requestMode = modeVersion;
          await teleportToZone(id);
          if (g.creative && modeVersion === requestMode) return runExperiment({ lunar: 'gravity_flip', mars: 'meteor_cataclysm', harbor: 'tsunami', airfield: 'tornado' }[id]);
        }
      }),
  ];
}

let arena;
function renderArena() {
  const group = Number($('arena-group').value);
  $('arena-runs').innerHTML = arena[group].runs.map(({ label }, i) => {
    const id = group * 10 + i + 1;
    return `<button type="button" data-scenario="${id}" data-chaos-only="1">${id} · ${esc(label)}</button>`;
  }).join('');
}
async function launchArenaScenario(id) {
  if (!g.creative || !Number.isInteger(id) || id < 1 || id > 100) return { ok: false };
  arena ||= arenaGroups();
  const test = arena[Math.floor((id - 1) / 10)].runs[(id - 1) % 10];
  closeLab();
  g.toast(`🧪 #${id} · ${test.label}`);
  const result = await test.play();
  return { ok: result?.ok !== false, id };
}

function openTestArena100() {
  if (!g.creative) return { ok: false, reason: 'survival' };
  if (!$('menu').hidden) menu();
  if (map) toggleMap();
  if (!arena) arena = arenaGroups();
  if (!$('arena-group').options.length) {
    $('arena-group').innerHTML = arena.map((group, i) => `<option value="${i}">${group.name}</option>`).join('');
  }
  renderArena();
  openLab();
  $('arena-panel').hidden = false;
  return { ok: true, count: arena.reduce((sum, group) => sum + group.runs.length, 0) };
}

// Kill the giant flat translucent ocean plane that drowned 70% of the old world!
if (g.view.sea) {
  g.view.sea.visible = false;
  for (const ch of g.view.sea.children || []) ch.visible = false;
}

// Bounded LEGO Harbor Hydrology Fix:
// Digging into dry ground NEVER reveals underground water, swimming, or blue water fog!
// Water exists strictly inside Crystal Harbor Cove (x in [-104,-44], z in [-10,60])
// or natural open-sky water basins whose terrain surface hm < SEA - 1 (above the seabed).
g.world.water = (x, y, z) => {
  if (y > SEA * H + 0.25) return false;
  if (x >= -104 && x <= -44 && z >= -10 && z <= 60) {
    return y >= (SEA - 7) * H;
  }
  const c = g.world.chunk(Math.floor(x) >> 4, Math.floor(z) >> 4);
  if (!c) return false;
  const idx = (Math.floor(z) & 15) * 16 + (Math.floor(x) & 15);
  const hm = c.hm[idx];
  if (hm >= SEA - 1) return false; // Dry land — digging down stays 100% DRY!
  return y <= SEA * H - 0.3 && y > (hm - 0.5) * H;
};

// Solid 3D LEGO Brick Water (LEGO Movie style — glossy solid 2x2 bricks with real studs, discrete wave steps!)
const legoWater = (() => {
  const grp = new THREE.Group();
  grp.name = 'SolidLegoBrickWater';
  const gx0 = -102, gx1 = -46, gz0 = -6, gz1 = 56, step = 2;
  const cells = [];
  for (let x = gx0; x <= gx1; x += step) {
    for (let z = gz0; z <= gz1; z += step) cells.push([x, z]);
  }
  // Solid glossy ABS 2x2 LEGO brick with 4 real chamfered studs!
  const soup = new Soup();
  const body = new THREE.BoxGeometry(1.94, 1.15, 1.94);
  soup.add(body, new THREE.Matrix4(), new THREE.Color(0xffffff));
  const st = makeStudGeo(10);
  for (const ox of [-0.5, 0.5]) for (const oz of [-0.5, 0.5]) {
    soup.add(st.clone(), new THREE.Matrix4().makeTranslation(ox, 0.57, oz), new THREE.Color(0xffffff));
  }
  const brickGeo = soup.geometry();
  const waterMat = new THREE.MeshPhysicalMaterial({
    roughness: 0.14,
    metalness: 0.0,
    clearcoat: 0.95,
    clearcoatRoughness: 0.06,
    reflectivity: 0.82,
    envMapIntensity: 1.35,
  });
  const mesh = new THREE.InstancedMesh(brickGeo, waterMat, cells.length);
  mesh.receiveShadow = true;
  mesh.castShadow = false;
  mesh.frustumCulled = false;
  const palette = [new THREE.Color(0x1367b5), new THREE.Color(0x1b82cf), new THREE.Color(0x219bd8), new THREE.Color(0x4fc3ec), new THREE.Color(0xf2f7fc)];
  const M4 = new THREE.Matrix4();
  const tmpCol = new THREE.Color();
  let tsunamiAmp = 0, tsunamiT = 0, tsunamiX = -68, tsunamiZ = 22;

  const update = (dt, time) => {
    if (!grp.visible) return;
    if (tsunamiAmp > 0.02) {
      tsunamiT += dt * 16;
      tsunamiAmp *= Math.exp(-dt * 0.45);
    } else {
      tsunamiAmp = 0;
    }
    const baseY = SEA * H - 0.55;
    for (let i = 0; i < cells.length; i++) {
      const [x, z] = cells[i];
      let w = Math.sin(x * 0.16 + time * 2.1) * 0.48 + Math.cos(z * 0.19 - time * 1.8) * 0.36;
      if (tsunamiAmp > 0.02) {
        const d = Math.hypot(x - tsunamiX, z - tsunamiZ);
        const ring = Math.exp(-Math.pow((d - tsunamiT) * 0.14, 2));
        w += ring * tsunamiAmp * 4.2;
      }
      // Quantize wave height to authentic LEGO plate steps (0.4 stud increments — LEGO Movie solid brick waves!)
      const qy = Math.round(w * 2.5) * 0.4;
      M4.makeTranslation(x, baseY + qy, z);
      mesh.setMatrixAt(i, M4);
      const ci = qy > 0.75 ? 4 : qy > 0.35 ? 3 : qy > 0.0 ? 2 : qy > -0.35 ? 1 : 0;
      mesh.setColorAt(i, tmpCol.copy(palette[ci]));
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  };

  grp.add(mesh);
  g.view.scene.add(grp);
  update(0, 0);
  return {
    group: grp,
    update,
    calm() { tsunamiAmp = tsunamiT = 0; },
    triggerTsunami(x = -68, z = 22, amp = 1.4) {
      tsunamiX = x; tsunamiZ = z; tsunamiAmp = Math.max(tsunamiAmp, amp); tsunamiT = 0;
    },
  };
})();

// ============================================================================
// Varied Large-Scale LEGO Terrain with Real 1x4 Slopes, 1x3 Slopes, 45° Slopes,
// Red-Rock Mesa Cliffs, Alpine Ridges, Stunt Jump Ramps, Studs & Sky Rings!
// ============================================================================
let variedTerrainBuilt = false;
const slopeMeshes = new THREE.Group();
slopeMeshes.name = 'VariedLegoSlopesAndRamps';
g.view.scene.add(slopeMeshes);

function makeLegoSlopeGeo(lenStuds, heightBricks, widthStuds) {
  const W = widthStuds, Hh = heightBricks * H, L = lenStuds;
  const s = new THREE.Shape([
    new THREE.Vector2(-L / 2, 0),
    new THREE.Vector2(L / 2, 0),
    new THREE.Vector2(L / 2, 0.22),
    new THREE.Vector2(-L / 2 + 0.85, Hh),
    new THREE.Vector2(-L / 2, Hh),
  ]);
  const geo = new THREE.ExtrudeGeometry(s, { depth: W, bevelEnabled: true, bevelThickness: 0.03, bevelSize: 0.03, bevelSegments: 1 });
  geo.translate(0, 0, -W / 2);
  geo.rotateY(-Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

const collectibles = { studs: [], rings: [], score: 0, combo: 0, comboT: 0, group: new THREE.Group() };
g.view.scene.add(collectibles.group);

function buildVariedLegoTerrain() {
  if (variedTerrainBuilt) return;
  variedTerrainBuilt = true;
  const W = g.world;
  const soup = new Soup();
  const addSlope = (x, yLayer, z, len, hBricks, width, yaw, hexCol) => {
    const geo = makeLegoSlopeGeo(len, hBricks, width);
    const m = new THREE.Matrix4().makeTranslation(x, yLayer * H, z).multiply(new THREE.Matrix4().makeRotationY(yaw));
    soup.add(geo, m, new THREE.Color(hexCol));
    geo.dispose();
  };

  // 1. Dry Sunlit Downtown Plaza & Stunt Boulevard right around spawn (x: 6..48, z: 10..42)
  clearAndFlattenPad(6, 10, 42, 32, 35, ID.pavement, 24);
  boxFill(16, 35, 10, 34, 35, 42, ID.road);
  for (let z = 12; z < 41; z += 4) W.set(25, 35, z, ID.roadPaint);

  // 2. Iconic Yellow/Red 1x4 & 1x3 Stunt Jump Ramps right on the Boulevard & Airfield Apron!
  const buildStuntRamp = (rx, rz, w, len, hMax, colId, hexCol) => {
    ensureRectChunks(rx - 2, rz - 2, rx + w + 2, rz + len + 2);
    for (let dz = 0; dz < len; dz++) {
      const h = Math.max(1, Math.round(((dz + 1) / len) * hMax));
      for (let dx = 0; dx < w; dx++) {
        for (let dy = 1; dy <= h; dy++) W.set(rx + dx, 35 + dy, rz + dz, dy === h ? colId : ID.slate);
      }
    }
    // Smooth 1x4 glossy LEGO slope overlay right on top of ramp for crisp angled brickwork!
    addSlope(rx + w / 2, 36, rz + len / 2, len, hMax, w, Math.PI, hexCol);
  };
  buildStuntRamp(22, 28, 6, 8, 3, ID.sunflower, 0xf6b91c);
  buildStuntRamp(58, 22, 8, 12, 4, ID.tomato, 0xd8402b);

  // 3. Destructible Bullseye LEGO Tower right off the plaza (hit it with cannon or stunt-car!)
  hollowTower(38, 36, 24, 8, 16, 8, ID.chalk, ID.window, ID.tomato, 2);
  boxFill(39, 52, 25, 44, 53, 30, ID.sunflower);
  W.set(41, 54, 27, ID.glowCrystal);

  // 4. Rolling Emerald 1x4 & 1x3 Slope Hills (East & South-East ridges — dramatic varied relief!)
  const stampSlopeHill = (cx, cz, rad, peakH, topId, rockId, slopeHex) => {
    ensureRectChunks(cx - rad - 4, cz - rad - 4, cx + rad + 4, cz + rad + 4);
    for (let dx = -rad; dx <= rad; dx++) {
      for (let dz = -rad; dz <= rad; dz++) {
        const d = Math.hypot(dx, dz);
        if (d > rad) continue;
        const t = Math.cos((d / rad) * Math.PI * 0.5);
        const h = Math.round(t * t * peakH);
        const wx = cx + dx, wz = cz + dz;
        for (let dy = 1; dy <= h; dy++) {
          W.set(wx, 35 + dy, wz, dy === h ? topId : dy > h - 3 ? rockId : ID.stone);
        }
      }
    }
    // Clad hill flanks with genuine 1x4 (14°) and 1x3 (18°) glossy LEGO terrain slopes!
    for (let k = 0; k < 12; k++) {
      const ang = (k / 12) * Math.PI * 2;
      const rMid = rad * 0.62;
      const sy = 36 + Math.round(peakH * 0.25);
      addSlope(cx + Math.cos(ang) * rMid, sy, cz + Math.sin(ang) * rMid, 4, 1, 4, -ang + Math.PI / 2, slopeHex);
      const rHi = rad * 0.34;
      addSlope(cx + Math.cos(ang + 0.25) * rHi, 36 + Math.round(peakH * 0.62), cz + Math.sin(ang + 0.25) * rHi, 3, 2, 3, -(ang + 0.25) + Math.PI / 2, slopeHex);
    }
  };
  stampSlopeHill(142, 34, 24, 24, ID.meadow, ID.earth, 0x5faf3f);
  stampSlopeHill(64, 118, 26, 28, ID.meadow, ID.stone, 0x4ca236);
  // 5. Red-Rock Mesa Cliffs (45° & 75° stepped slopes + flat plateau cap!)
  stampSlopeHill(-66, 108, 24, 34, ID.redRock, ID.dune, 0xc4633a);
  // 6. Alpine Snow-Capped Mountain Ridge behind Spaceport!
  stampSlopeHill(36, -134, 28, 42, ID.snow, ID.stone, 0xf3f6f7);

  const mesh = new THREE.Mesh(soup.geometry(), partMat);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  slopeMeshes.add(mesh);

  // 7. Spinning Golden Collectible LEGO Studs along Boulevard & Ramps + Glowing Sky Rings above Runway!
  const studGeo = makeStudGeo(14);
  studGeo.scale(1.6, 1.8, 1.6);
  const goldMat = new THREE.MeshPhysicalMaterial({ color: 0xffd23f, emissive: 0xff9f1c, emissiveIntensity: 0.45, roughness: 0.14, metalness: 0.85, clearcoat: 1.0 });
  const studSpots = [
    [25, 36.6, 26], [25, 37.8, 30], [25, 39.2, 34], [25, 40.5, 38],
    [25, 36.6, 48], [25, 36.6, 56], [25, 36.6, 64], [25, 36.6, 72],
    [62, 37.5, 25], [62, 39.5, 30], [62, 41.5, 35],
    [95, 36.8, 26], [95, 36.8, 42], [95, 36.8, 58],
  ];
  for (const [sx, sy, sz] of studSpots) {
    const m = new THREE.Mesh(studGeo, goldMat);
    m.position.set(sx, sy * H, sz);
    collectibles.group.add(m);
    collectibles.studs.push({ mesh: m, pos: m.position.clone(), taken: false, respawn: 0 });
  }

  const ringGeo = new THREE.TorusGeometry(6.5, 0.55, 10, 28);
  const ringMat = new THREE.MeshBasicMaterial({ color: 0x5fe9ff, transparent: true, opacity: 0.82 });
  const ringSpots = [[95, 58, 95], [95, 76, 145], [52, 86, 185], [-10, 78, 130]];
  for (const [rx, ry, rz] of ringSpots) {
    const m = new THREE.Mesh(ringGeo, ringMat.clone());
    m.position.set(rx, ry * H, rz);
    collectibles.group.add(m);
    collectibles.rings.push({ mesh: m, pos: m.position.clone(), cd: 0 });
  }
}

function updateCollectibles(dt) {
  const actorPos = P.rig ? P.rig.body.p : P.pos;
  if (collectibles.comboT > 0) {
    collectibles.comboT -= dt;
    if (collectibles.comboT <= 0) collectibles.combo = 0;
  }
  for (const st of collectibles.studs) {
    if (st.taken) {
      st.respawn -= dt;
      if (st.respawn <= 0) { st.taken = false; st.mesh.visible = true; }
      continue;
    }
    st.mesh.rotation.y += dt * 2.8;
    st.mesh.position.y = st.pos.y + Math.sin(g.time * 3.5 + st.pos.x) * 0.25;
    if (st.mesh.position.distanceTo(actorPos) < (P.rig ? P.rig.rad + 2.5 : 2.6)) {
      st.taken = true;
      st.respawn = 18;
      st.mesh.visible = false;
      collectibles.combo = Math.min(10, collectibles.combo + 1);
      collectibles.comboT = 4.5;
      const gain = 10 * collectibles.combo;
      collectibles.score += gain;
      g.inv.bricks += gain;
      g.fx.burst(st.mesh.position, 10, 0xffd23f, 7, 0.45, 1, 0.35, 6);
      play('pick');
      if (collectibles.combo >= 3) g.toast(`✨ ${collectibles.combo}× Stud Combo!`, `+${gain} bricks · Score ${collectibles.score}`);
    }
  }
  for (const rg of collectibles.rings) {
    rg.mesh.rotation.z += dt * 0.9;
    if (rg.cd > 0) { rg.cd -= dt; continue; }
    if (rg.pos.distanceTo(actorPos) < 8.5) {
      rg.cd = 8;
      g.inv.bricks += 100;
      collectibles.score += 100;
      g.fx.burst(rg.pos, 26, 0x5fe9ff, 12, 0.7, 1, 0.55, 2);
      play('win');
      g.toast('✈️ Sky-Ring Cleared!', '+100 bricks · Keep flying!');
    }
  }
}

function initOptionalSiblingModules() {
  // Zero 404 network probes: Blood WASM (`eb_rt_*`) activates directly from everbrick.wasm!
  if (bloodRT.active) bloodRT.step(0);
}

  // Wrap g.explode cleanly + hook 1:1 Individual LEGO Brick LOD-0 wall destruction!
{
  const origExplode = g.explode.bind(g);
  g.explode = (p, r, dmg, by) => {
    origExplode(p, r, dmg, by);
    const lodNear = g.spaceFlight?.brickLodNear;
    if (lodNear && p) {
      const blastR = Math.max(2.5, Number.isFinite(r) ? r : 4.5);
      const debris = lodNear.blastRadius(p, blastR);
      if (debris && debris.length > 0) {
        const maxFx = Math.min(debris.length, 36);
        for (let i = 0; i < maxFx; i++) {
          const d = debris[i];
          if (g.brickFx?.emitDetachedBrick) {
            g.brickFx.emitDetachedBrick(
              new THREE.Vector3(d.x, d.y, d.z),
              new THREE.Vector3(d.vx, d.vy, d.vz),
              d.rgb,
              Math.max(0.7, Math.min(1.5, Math.max(d.sx, d.sz) * 0.45))
            );
          }
        }
        if (typeof g.spawnLoose === 'function') {
          const maxLoose = Math.min(debris.length, 8);
          for (let i = 0; i < maxLoose; i++) {
            const d = debris[i];
            try {
              g.spawnLoose(
                new THREE.Vector3(d.x, d.y, d.z),
                new THREE.Vector3(d.vx * 0.5, d.vy * 0.6, d.vz * 0.5),
                d.rgb
              );
            } catch {}
          }
        }
      }
    }
  };
}

// ============================================================================
// 6 Live Architectural City Styles (Real LEGO Bricks Stamped Into World!)
// ============================================================================
export const CITY_STYLES = {
  modern:    { name: 'Modern Metropolis',   icon: '🏙️', day: 0.34, desc: 'Glass curtain-wall skyscrapers, rooftop helipad & avenue' },
  medieval:  { name: 'Medieval Citadel',    icon: '🏰', day: 0.42, desc: 'Crenellated stone keep, 4 watchtowers & arched gatehouse' },
  vitruvian: { name: 'Vitruvian Classical', icon: '🏛️', day: 0.36, desc: 'Pantheon Rotunda, classical colonnades & limestone dome' },
  cyberpunk: { name: 'Cyberpunk Megacity',  icon: '🌆', day: 0.03, desc: 'Obsidian neon towers, rose/mint light strips & skybridge' },
  pagoda:    { name: 'Japanese Pagoda',     icon: '⛩️', day: 0.38, desc: '5-tier upturned-eave pagoda, Torii gate & cherry blossoms' },
  spaceport: { name: 'Spaceport Colony',    icon: '🚀', day: 0.14, desc: 'Orbital launch gantry, pressurized glass dome & beacons' },
};

function ensureRectChunks(x0, z0, x1, z1) {
  const W = g.world;
  for (let cx = Math.floor(x0) >> 4; cx <= Math.floor(x1) >> 4; cx++) {
    for (let cz = Math.floor(z0) >> 4; cz <= Math.floor(z1) >> 4; cz++) {
      const c = W.ensure(cx, cz);
      if (!c.mesh) W.buildMesh(c);
    }
  }
}

function clearAndFlattenPad(ox, oz, w, d, baseY, floorId = ID.pavement, maxClear = 52) {
  const W = g.world;
  ensureRectChunks(ox - 2, oz - 2, ox + w + 2, oz + d + 2);
  for (let x = ox; x < ox + w; x++) {
    for (let z = oz; z < oz + d; z++) {
      for (let y = baseY - 6; y < baseY; y++) {
        if (!W.get(x, y, z)) W.set(x, y, z, ID.deepstone);
      }
      W.set(x, baseY, z, floorId);
      for (let y = baseY + 1; y <= Math.min(97, baseY + maxClear); y++) {
        if (W.get(x, y, z)) W.set(x, y, z, 0);
      }
    }
  }
}

function boxFill(x0, y0, z0, x1, y1, z1, id) {
  const W = g.world;
  for (let y = Math.max(1, y0); y <= Math.min(97, y1); y++) {
    for (let z = z0; z <= z1; z++) {
      for (let x = x0; x <= x1; x++) W.set(x, y, z, id);
    }
  }
}

function hollowTower(x0, y0, z0, w, h, d, wallId, winId, bandId, winEvery = 2) {
  const W = g.world;
  for (let dy = 0; dy < h; dy++) {
    const y = y0 + dy;
    if (y >= 97) break;
    const isBand = bandId && (dy === 0 || dy === h - 1 || dy % 5 === 0);
    for (let dz = 0; dz < d; dz++) {
      for (let dx = 0; dx < w; dx++) {
        const edge = dx === 0 || dx === w - 1 || dz === 0 || dz === d - 1;
        if (!edge) {
          if (dy === h - 1) W.set(x0 + dx, y, z0 + dz, bandId || wallId);
          continue;
        }
        const corner = (dx === 0 || dx === w - 1) && (dz === 0 || dz === d - 1);
        let id = wallId;
        if (isBand) id = bandId;
        else if (!corner && dy > 1 && (dy % 2 === 1) && ((dx + dz) % winEvery === 0)) id = winId;
        W.set(x0 + dx, y, z0 + dz, id);
      }
    }
  }
}

export function applyCityStyle(styleKey, anchorX = null, anchorZ = null) {
  if (!g.creative) return false;
  const meta = CITY_STYLES[styleKey] || CITY_STYLES.modern;
  currentCityStyle = styleKey;
  g.day = meta.day;

  const ox = Math.floor(anchorX ?? (P.pos.x + Math.sin(P.yaw) * 26 - 16));
  const oz = Math.floor(anchorZ ?? (P.pos.z + Math.cos(P.yaw) * 26 - 16));
  const W = g.world;
  ensureRectChunks(ox - 4, oz - 4, ox + 36, oz + 36);
  const baseY = Math.max(SEA + 2, Math.min(44, W.topAt(ox + 16, oz + 16)));

  if (styleKey === 'vitruvian') {
    g.destruction?.spawnVitruvianCitadel(ox, oz, 1, g.seed + 7);
    g.destruction?.spawnVitruvianCitadel(ox + 32, oz, 2, g.seed + 13, { quiet: true });
  } else if (styleKey === 'modern') {
    clearAndFlattenPad(ox, oz, 32, 32, baseY, ID.pavement, 58);
    // Crisp boulevard through middle + crosswalk
    boxFill(ox, baseY, oz + 13, ox + 31, baseY, oz + 18, ID.road);
    for (let x = ox + 1; x < ox + 31; x += 3) W.set(x, baseY, oz + 15, ID.roadPaint);
    // Twin glass-curtain skyscrapers + skybridge + rooftop helipad & spire
    hollowTower(ox + 2, baseY + 1, oz + 2, 11, 34, 9, ID.fog, ID.window, ID.slate, 1);
    hollowTower(ox + 4, baseY + 35, oz + 4, 7, 10, 5, ID.chalk, ID.window, ID.cobalt, 1);
    boxFill(ox + 7, baseY + 45, oz + 6, ox + 7, baseY + 52, oz + 6, ID.lamp);
    hollowTower(ox + 18, baseY + 1, oz + 2, 12, 28, 10, ID.chalk, ID.window, ID.lagoon, 1);
    // Rooftop Helipad H
    boxFill(ox + 20, baseY + 29, oz + 4, ox + 27, baseY + 29, oz + 9, ID.road);
    boxFill(ox + 22, baseY + 29, oz + 5, ox + 22, baseY + 29, oz + 8, ID.sunflower);
    boxFill(ox + 25, baseY + 29, oz + 5, ox + 25, baseY + 29, oz + 8, ID.sunflower);
    boxFill(ox + 23, baseY + 29, oz + 6, ox + 24, baseY + 29, oz + 6, ID.sunflower);
    // South civic tower + storefront awnings
    hollowTower(ox + 6, baseY + 1, oz + 20, 18, 22, 10, ID.dune, ID.window, ID.slate, 2);
    boxFill(ox + 8, baseY + 5, oz + 19, ox + 21, baseY + 5, oz + 19, ID.tomato);
    boxFill(ox + 12, baseY + 14, oz + 11, ox + 17, baseY + 16, oz + 20, ID.window);
  } else if (styleKey === 'medieval') {
    clearAndFlattenPad(ox, oz, 32, 32, baseY, ID.meadow, 50);
    // Cobblestone courtyard + curtain wall
    boxFill(ox + 2, baseY, oz + 2, ox + 29, baseY, oz + 29, ID.stone);
    hollowTower(ox + 2, baseY + 1, oz + 2, 28, 11, 28, ID.stone, ID.deepstone, ID.stone, 3);
    // Crenellations on curtain walls
    for (let x = ox + 2; x <= ox + 29; x += 2) {
      W.set(x, baseY + 12, oz + 2, ID.stone);
      W.set(x, baseY + 12, oz + 29, ID.stone);
    }
    for (let z = oz + 2; z <= oz + 29; z += 2) {
      W.set(ox + 2, baseY + 12, z, ID.stone);
      W.set(ox + 29, baseY + 12, z, ID.stone);
    }
    // Arched gatehouse opening on front wall
    boxFill(ox + 13, baseY + 1, oz + 28, ox + 18, baseY + 7, oz + 30, 0);
    W.set(ox + 12, baseY + 6, oz + 30, ID.lamp);
    W.set(ox + 19, baseY + 6, oz + 30, ID.lamp);
    // 4 Corner Watchtowers with pointed red roofs
    for (const [tx, tz] of [[ox + 1, oz + 1], [ox + 24, oz + 1], [ox + 1, oz + 24], [ox + 24, oz + 24]]) {
      hollowTower(tx, baseY + 1, tz, 7, 19, 7, ID.stone, ID.coal, ID.deepstone, 3);
      for (let r = 0; r < 4; r++) boxFill(tx + r, baseY + 20 + r, tz + r, tx + 6 - r, baseY + 20 + r, tz + 6 - r, ID.roof);
    }
    // Central Royal Keep + Banner
    hollowTower(ox + 10, baseY + 1, oz + 9, 12, 28, 12, ID.dune, ID.window, ID.stone, 2);
    for (let r = 0; r < 5; r++) boxFill(ox + 10 + r, baseY + 29 + r, oz + 9 + r, ox + 21 - r, baseY + 29 + r, oz + 20 - r, ID.cobalt);
    boxFill(ox + 15, baseY + 34, oz + 15, ox + 15, baseY + 39, oz + 15, ID.sunflower);
  } else if (styleKey === 'cyberpunk') {
    clearAndFlattenPad(ox, oz, 32, 32, baseY, ID.coal, 58);
    boxFill(ox, baseY, oz + 14, ox + 31, baseY, oz + 17, ID.road);
    for (let x = ox; x < ox + 32; x += 2) W.set(x, baseY, oz + 15, x % 4 === 0 ? ID.neonMint : ID.neonRose);
    // Dark obsidian megatowers with vertical neon light strips
    hollowTower(ox + 1, baseY + 1, oz + 1, 13, 42, 11, ID.coal, ID.slate, ID.deepstone, 2);
    hollowTower(ox + 17, baseY + 1, oz + 2, 14, 36, 10, ID.deepstone, ID.coal, ID.slate, 2);
    hollowTower(ox + 5, baseY + 1, oz + 19, 22, 26, 11, ID.coal, ID.window, ID.deepstone, 2);
    for (let y = baseY + 2; y <= baseY + 42; y++) {
      W.set(ox + 1, y, oz + 11, ID.neonRose);
      W.set(ox + 13, y, oz + 11, ID.neonMint);
      if (y <= baseY + 36) {
        W.set(ox + 17, y, oz + 11, ID.glowCrystal);
        W.set(ox + 30, y, oz + 11, ID.neonRose);
      }
    }
    // Glowing Neon Holo-Sign & Elevated Skybridge
    boxFill(ox + 11, baseY + 18, oz + 11, ox + 20, baseY + 20, oz + 19, ID.glowCrystal);
    boxFill(ox + 12, baseY + 19, oz + 12, ox + 19, baseY + 19, oz + 18, 0);
    boxFill(ox + 7, baseY + 43, oz + 5, ox + 7, baseY + 52, oz + 5, ID.neonMint);
    boxFill(ox + 24, baseY + 37, oz + 6, ox + 24, baseY + 46, oz + 6, ID.neonRose);
  } else if (styleKey === 'pagoda') {
    clearAndFlattenPad(ox, oz, 32, 32, baseY, ID.meadow, 54);
    // Zen stone garden courtyard
    boxFill(ox + 4, baseY, oz + 4, ox + 27, baseY, oz + 27, ID.sand);
    boxFill(ox + 13, baseY, oz + 22, ox + 18, baseY, oz + 31, ID.stone);
    // Iconic Vermilion Torii Gate at entrance
    boxFill(ox + 12, baseY + 1, oz + 28, ox + 12, baseY + 11, oz + 28, ID.tomato);
    boxFill(ox + 19, baseY + 1, oz + 28, ox + 19, baseY + 11, oz + 28, ID.tomato);
    boxFill(ox + 11, baseY + 9, oz + 28, ox + 20, baseY + 9, oz + 28, ID.tomato);
    boxFill(ox + 10, baseY + 11, oz + 28, ox + 21, baseY + 12, oz + 28, ID.coal);
    // 5-Tier Traditional Pagoda with wide sweeping eaves
    let cy = baseY + 1;
    for (let tier = 0; tier < 5; tier++) {
      const half = 7 - tier;
      const th = tier === 0 ? 7 : 6;
      const x0 = ox + 16 - half, z0 = oz + 14 - half;
      const size = half * 2;
      hollowTower(x0, cy, z0, size, th, size, tier === 0 ? ID.chalk : ID.tomato, ID.timber, ID.timber, 2);
      // Overhanging sweeping roof eaves
      boxFill(x0 - 2, cy + th, z0 - 2, x0 + size + 1, cy + th, z0 + size + 1, ID.slate);
      boxFill(x0 - 1, cy + th + 1, z0 - 1, x0 + size, cy + th + 1, z0 + size, ID.coal);
      // Upturned golden corner tips
      for (const [cx, cz] of [[x0 - 2, z0 - 2], [x0 + size + 1, z0 - 2], [x0 - 2, z0 + size + 1], [x0 + size + 1, z0 + size + 1]]) {
        W.set(cx, cy + th + 1, cz, ID.sunflower);
      }
      cy += th + 2;
    }
    // Golden Sorin spire
    boxFill(ox + 15, cy, oz + 13, ox + 16, cy + 7, oz + 14, ID.sunflower);
    // Cherry blossom trees + lanterns
    for (const [bx, bz] of [[ox + 6, oz + 24], [ox + 25, oz + 24], [ox + 6, oz + 6], [ox + 25, oz + 6]]) {
      boxFill(bx, baseY + 1, bz, bx, baseY + 6, bz, ID.timber);
      boxFill(bx - 2, baseY + 6, bz - 2, bx + 2, baseY + 8, bz + 2, ID.bubblegum);
      W.set(bx, baseY + 9, bz, ID.bubblegum);
    }
    for (const [lx, lz] of [[ox + 11, oz + 24], [ox + 20, oz + 24]]) {
      W.set(lx, baseY + 1, lz, ID.stone);
      W.set(lx, baseY + 2, lz, ID.lamp);
    }
  } else if (styleKey === 'spaceport') {
    clearAndFlattenPad(ox, oz, 32, 32, baseY, ID.moonDust, 58);
    // Illuminated Landing Pad + Cobalt Rim
    boxFill(ox + 3, baseY, oz + 3, ox + 28, baseY, oz + 28, ID.road);
    boxFill(ox + 9, baseY, oz + 9, ox + 22, baseY, oz + 22, ID.slate);
    for (const [lx, lz] of [[ox + 4, oz + 4], [ox + 27, oz + 4], [ox + 4, oz + 27], [ox + 27, oz + 27]]) {
      W.set(lx, baseY + 1, lz, ID.glowCrystal);
    }
    // Orbital Launch Gantry + White/Orange Saturn-Style Rocket!
    boxFill(ox + 19, baseY + 1, oz + 11, ox + 22, baseY + 42, oz + 12, ID.tomato);
    boxFill(ox + 15, baseY + 16, oz + 11, ox + 19, baseY + 17, oz + 12, ID.fog);
    boxFill(ox + 15, baseY + 30, oz + 11, ox + 19, baseY + 31, oz + 12, ID.fog);
    // Rocket core on pad
    boxFill(ox + 13, baseY + 1, oz + 14, ox + 16, baseY + 4, oz + 17, ID.coal);
    boxFill(ox + 13, baseY + 5, oz + 14, ox + 16, baseY + 26, oz + 17, ID.chalk);
    boxFill(ox + 13, baseY + 14, oz + 14, ox + 16, baseY + 16, oz + 17, ID.cobalt);
    boxFill(ox + 14, baseY + 27, oz + 15, ox + 15, baseY + 36, oz + 16, ID.chalk);
    boxFill(ox + 14, baseY + 37, oz + 15, ox + 15, baseY + 40, oz + 16, ID.tomato);
    W.set(ox + 14, baseY + 41, oz + 15, ID.glowCrystal);
    // Pressurized Glass Colony Bio-Dome
    for (let dy = 0; dy <= 7; dy++) {
      for (let dx = -7; dx <= 7; dx++) {
        for (let dz = -7; dz <= 7; dz++) {
          const r = Math.hypot(dx, dy * 1.15, dz);
          if (r >= 6.1 && r <= 7.2) {
            W.set(ox + 9 + dx, baseY + 1 + dy, oz + 24 + dz, dy === 0 ? ID.chalk : ID.window);
          }
        }
      }
    }
    boxFill(ox + 8, baseY + 1, oz + 23, ox + 10, baseY + 2, oz + 25, ID.meadow);
    W.set(ox + 9, baseY + 3, oz + 24, ID.lamp);
  }

  // Update active button state in UI
  for (const btn of document.querySelectorAll('#citygrid [data-city]')) {
    btn.setAttribute('aria-pressed', String(btn.dataset.city === styleKey));
  }

  const center = new THREE.Vector3(ox + 16, (baseY + 8) * H, oz + 16);
  g.fx.burst(center, 26, 0xffc83d, 10, 0.85, 1, 0.7, 4);
  play('win');
  g.toast(`${meta.icon} ${meta.name}`, meta.desc);
  if ($('expstatus')) $('expstatus').textContent = `Active City: ${meta.icon} ${meta.name} · 40 OMR Sets Live`;
  return { style: styleKey, originX: ox, originY: baseY, originZ: oz };
}

// ============================================================================
// ALL 40 Official Real 3D LDraw OMR Sets Live Across 5 Explorable World Zones!
// ============================================================================
export const OMR_ZONES = {
  airfield: {
    name: 'Airfield Runway',
    icon: '✈️',
    spawn: [86, 36 * H + 1.5, 2],
    yaw: 0,
    ids: ['10226-1', '10124-1', '6741-1', '7808-1', '5935-1', '1775-1', '4778-1', '613-1'],
  },
  downtown: {
    name: 'Downtown Boulevard',
    icon: '🏎️',
    spawn: [22, 36 * H + 1.5, 42],
    yaw: 0,
    ids: ['7236-1', '9395-1', '9397-1', '6509-1', '6521-1', '106-1', '6526-1', '6527-1', '889-1'],
  },
  harbor: {
    name: 'Crystal LEGO Harbor',
    icon: '⛵',
    spawn: [-42, (SEA + 2) * H + 1.5, 24],
    yaw: -Math.PI / 2,
    ids: ['6195-1', '310-3', '311-1', '312-3', '314-1'],
  },
  spaceport: {
    name: 'Spaceport & Helipad',
    icon: '🚀',
    spawn: [26, 36 * H + 1.5, -36],
    yaw: Math.PI,
    ids: ['7140-1', '9396-1', '4017-1', '4037-1', '30054-1', '4489-1', '6516-1', '5983-1', '6878-1', '885-1', '891-1', '30051-1', '6966-1', '4494-1'],
  },
  oldtown: {
    name: 'Old Town Plaza',
    icon: '🏰',
    spawn: [-22, 36 * H + 1.5, -18],
    yaw: Math.PI * 0.75,
    ids: ['5891-1', '6040-1', '148-1', '30023-1'],
  },
  lunar: {
    name: 'Moon Crater Fields (0.16g)',
    icon: '🌕',
    spawn: [-156, 36 * H + 2.0, 124],
    yaw: 0,
    ids: [],
    planet: 'moon',
  },
  mars: {
    name: 'Mars Red-Rock Canyon (0.38g)',
    icon: '🔴',
    spawn: [158, 36 * H + 2.0, -124],
    yaw: Math.PI,
    ids: [],
    planet: 'mars',
  },
};

// Boardable Multi-Stage Saturn-Class Orbital Rocket & 6-Wheel Low-G Planetary Rover blueprints!
function buildOrbitalRocketParts(name = 'Saturn-V Orbital Rocket') {
  return {
    name,
    kind: 'air',
    isOpenSet: true,
    allowSeatless: false,
    parts: [
      { id: 'plate',  x: -2, y: 0,  z: -2, s: [4, 1, 4], c: 9,  f: 0 },
      { id: 'nozzle', x: -2, y: 1,  z: -2, s: [2, 4, 2], c: 10, f: 5 },
      { id: 'nozzle', x: 0,  y: 1,  z: -2, s: [2, 4, 2], c: 10, f: 5 },
      { id: 'nozzle', x: -2, y: 1,  z: 0,  s: [2, 4, 2], c: 10, f: 5 },
      { id: 'nozzle', x: 0,  y: 1,  z: 0,  s: [2, 4, 2], c: 10, f: 5 },
      { id: 'wing',   x: 2,  y: 1,  z: -1, s: [3, 1, 2], c: 0,  f: 0 },
      { id: 'wing',   x: -5, y: 1,  z: -1, s: [3, 1, 2], c: 0,  f: 0, flip: 1 },
      { id: 'tank',   x: -2, y: 5,  z: -2, s: [4, 6, 4], c: 8,  f: 0 },
      { id: 'brick',  x: -2, y: 11, z: -2, s: [4, 3, 4], c: 9,  f: 0 },
      { id: 'tank',   x: -2, y: 14, z: -2, s: [4, 6, 4], c: 8,  f: 0 },
      { id: 'orb',    x: -1, y: 20, z: -1, s: [2, 3, 2], c: 14, f: 0 },
      { id: 'seat',   x: -1, y: 23, z: -1, s: [2, 4, 2], c: 11, f: 0 },
      { id: 'glass',  x: -1, y: 27, z: -1, s: [2, 4, 2], c: 14, f: 0 },
      { id: 'dish',   x: -1, y: 20, z: 1,  s: [2, 2, 1], c: 14, f: 0 },
      { id: 'cone',   x: -1, y: 31, z: -1, s: [2, 5, 2], c: 0,  f: 0 },
    ],
  };
}

function buildPlanetaryRoverParts(name = 'Lunar Crater Rover', bodyCol = 8) {
  return {
    name,
    kind: 'land',
    isOpenSet: true,
    allowSeatless: false,
    parts: [
      { id: 'plate',  x: -2, y: 3, z: 0,  s: [4, 1, 10], c: bodyCol, f: 0 },
      { id: 'wheel',  x: 2,  y: 0, z: 1,  s: [1, 5, 2],  c: 9, f: 0 },
      { id: 'wheel',  x: -3, y: 0, z: 1,  s: [1, 5, 2],  c: 9, f: 0 },
      { id: 'wheel',  x: 2,  y: 0, z: 4,  s: [1, 5, 2],  c: 9, f: 0 },
      { id: 'wheel',  x: -3, y: 0, z: 4,  s: [1, 5, 2],  c: 9, f: 0 },
      { id: 'wheel',  x: 2,  y: 0, z: 7,  s: [1, 5, 2],  c: 9, f: 0 },
      { id: 'wheel',  x: -3, y: 0, z: 7,  s: [1, 5, 2],  c: 9, f: 0 },
      { id: 'seat',   x: -1, y: 4, z: 4,  s: [2, 4, 2],  c: 11, f: 0 },
      { id: 'glass',  x: -1, y: 4, z: 7,  s: [2, 3, 2],  c: 14, f: 0 },
      { id: 'nozzle', x: -1, y: 4, z: -2, s: [2, 3, 2],  c: 10, f: 2 },
      { id: 'dish',   x: -1, y: 4, z: 1,  s: [2, 2, 2],  c: 2,  f: 4 },
      { id: 'lamp',   x: 1,  y: 4, z: 9,  s: [1, 2, 1],  c: 17, f: 0 },
      { id: 'lamp',   x: -2, y: 4, z: 9,  s: [1, 2, 1],  c: 17, f: 0 },
    ],
  };
}

const spawnedZones = new Set();
const spawnedOmrRigs = new Map();
let openSetsPromise = null;
const getOpenSets = () => (openSetsPromise ||= loadOpenSets());

function prepareZoneTerrain(zoneKey) {
  const W = g.world;
  if (zoneKey === 'airfield') {
    // Dead-flat 36 x 96 Airport Runway & Apron with painted centerline + runway lights!
    clearAndFlattenPad(76, -10, 38, 96, 35, ID.road, 32);
    for (let z = -6; z < 84; z += 4) {
      W.set(95, 35, z, ID.roadPaint);
      W.set(95, 35, z + 1, ID.roadPaint);
    }
    for (let z = -6; z < 84; z += 8) {
      W.set(78, 36, z, ID.lamp);
      W.set(112, 36, z, ID.lamp);
    }
  } else if (zoneKey === 'downtown') {
    clearAndFlattenPad(8, 38, 36, 68, 35, ID.road, 24);
    for (let z = 40; z < 104; z += 4) W.set(25, 35, z, ID.roadPaint);
    boxFill(8, 35, 38, 12, 35, 105, ID.pavement);
    boxFill(39, 35, 38, 43, 35, 105, ID.pavement);
  } else if (zoneKey === 'harbor') {
    // Crystal-Clear Dredged Harbor Basin + Wooden Quay Pier!
    ensureRectChunks(-104, -12, -32, 62);
    for (let x = -100; x <= -46; x++) {
      for (let z = -6; z <= 56; z++) {
        for (let y = SEA - 6; y <= 72; y++) {
          if (W.get(x, y, z)) W.set(x, y, z, 0);
        }
        W.set(x, SEA - 7, z, ID.sand);
      }
    }
    // Quay Promenade & Timber Pier with Harbor Lanterns
    clearAndFlattenPad(-45, -6, 12, 62, SEA + 1, ID.plank, 24);
    for (let z = 0; z <= 52; z += 10) W.set(-45, SEA + 2, z, ID.lamp);
  } else if (zoneKey === 'spaceport') {
    clearAndFlattenPad(-8, -96, 78, 62, 35, ID.slate, 30);
    // Landing pad rings & helipad markings
    for (let x = -4; x <= 66; x += 14) {
      W.set(x, 36, -38, ID.glowCrystal);
      W.set(x, 36, -92, ID.glowCrystal);
    }
  } else if (zoneKey === 'oldtown') {
    clearAndFlattenPad(-68, -68, 56, 52, 35, ID.pavement, 36);
    for (let x = -64; x <= -16; x += 12) W.set(x, 36, -20, ID.lamp);
  } else if (zoneKey === 'lunar') {
    // Driveable Moon Crater Fields: smooth 1x4-sloped craters, moon dust surface & lunar launch pad!
    clearAndFlattenPad(-204, 88, 92, 92, 35, ID.moonDust, 28);
    const craters = [[-176, 146, 14, 4], [-134, 152, 11, 3], [-180, 108, 12, 3], [-140, 104, 9, 2]];
    for (const [cx, cz, rad, depth] of craters) {
      for (let dx = -rad - 4; dx <= rad + 4; dx++) {
        for (let dz = -rad - 4; dz <= rad + 4; dz++) {
          const d = Math.hypot(dx, dz);
          let h = 35;
          if (d < rad - 2) h = 35 - Math.round(depth * Math.cos((d / (rad - 2)) * Math.PI * 0.5));
          else if (d < rad + 3) h = 35 + Math.round(2.5 * Math.sin(((d - (rad - 2)) / 5) * Math.PI));
          if (h > 35) {
            for (let y = 36; y <= h; y++) W.set(cx + dx, y, cz + dz, ID.moonDust);
          } else if (h < 35) {
            for (let y = h + 1; y <= 36; y++) W.set(cx + dx, y, cz + dz, 0);
            W.set(cx + dx, h, cz + dz, ID.stone);
          }
        }
      }
    }
    // Lunar Launch Pad & Beacon Lights
    clearAndFlattenPad(-164, 118, 18, 18, 35, ID.slate, 24);
    for (const lx of [-163, -147]) for (const lz of [119, 135]) W.set(lx, 36, lz, ID.glowCrystal);
  } else if (zoneKey === 'mars') {
    // Driveable Mars Red-Rock Canyon: smooth 1x4-sloped red-rock mesas & rover test dunes!
    clearAndFlattenPad(118, -172, 92, 92, 35, ID.redRock, 28);
    const mesas = [[134, -152, 16, 6], [184, -148, 14, 5], [182, -104, 12, 4]];
    for (const [mx, mz, rad, peak] of mesas) {
      for (let dx = -rad; dx <= rad; dx++) {
        for (let dz = -rad; dz <= rad; dz++) {
          const d = Math.hypot(dx, dz);
          if (d > rad) continue;
          const h = 35 + Math.min(peak, Math.round((rad - d) * 0.45));
          for (let y = 36; y <= h; y++) W.set(mx + dx, y, mz + dz, y === h ? ID.dune : ID.redRock);
        }
      }
    }
    clearAndFlattenPad(150, -132, 18, 18, 35, ID.slate, 24);
    for (const lx of [151, 167]) for (const lz of [-131, -115]) W.set(lx, 36, lz, ID.lamp);
  }
}

async function spawnZoneOmrSets(zoneKey) {
  if (spawnedZones.has(zoneKey)) return spawnedOmrRigs.size;
  spawnedZones.add(zoneKey);
  const zone = OMR_ZONES[zoneKey];
  if (!zone) return spawnedOmrRigs.size;

  prepareZoneTerrain(zoneKey);
  const ds = await getOpenSets();

  zone.ids.forEach((id, idx) => {
    if (spawnedOmrRigs.has(id)) return;
    const omr = ds.omrById.get(id);
    const meta = ds.getById(id);
    if (!omr?.parts?.length) return;
    const parts = omr.parts.map(p => ({ ...p, s: [...p.s], ...(p.cat ? { cat: { ...p.cat } } : {}) }));
    const label = `${meta?.name || omr.name} (#${id})`;

    let x = 0, y = 36 * H + 1.8, z = 0, yaw = 0;
    if (zoneKey === 'airfield') {
      if (idx === 0) { x = 95; z = 14; yaw = 0; }
      else if (idx === 1) { x = 95; z = 44; yaw = 0; }
      else {
        const col = (idx - 2) % 2;
        const row = Math.floor((idx - 2) / 2);
        x = col === 0 ? 83 : 107;
        z = 8 + row * 24;
        yaw = 0;
      }
      y = safeSurfaceY(x, z, 2.2);
    } else if (zoneKey === 'downtown') {
      const col = idx % 2;
      const row = Math.floor(idx / 2);
      x = col === 0 ? 18 : 33;
      z = 46 + row * 12;
      yaw = col === 0 ? 0 : Math.PI;
      y = safeSurfaceY(x, z, 2.0);
    } else if (zoneKey === 'harbor') {
      const col = idx % 2;
      const row = Math.floor(idx / 2);
      x = col === 0 ? -56 : -78;
      z = 4 + row * 22;
      yaw = -Math.PI / 2;
      y = Math.max(SEA * H + 1.0, (g.world.topAt(x, z) + 1) * H + 0.8);
    } else if (zoneKey === 'spaceport') {
      const col = idx % 4;
      const row = Math.floor(idx / 4);
      x = 2 + col * 19;
      z = -44 - row * 15;
      yaw = 0;
      y = safeSurfaceY(x, z, 2.4);
    } else if (zoneKey === 'oldtown') {
      const col = idx % 2;
      const row = Math.floor(idx / 2);
      x = -56 + col * 26;
      z = -56 + row * 24;
      yaw = 0;
      y = safeSurfaceY(x, z, 2.6);
    }

    const kind = zoneKey === 'airfield' || zoneKey === 'spaceport' ? 'air' : zoneKey === 'harbor' ? 'sea' : 'land';
    // Lazy idle-yielded spawning (1 set every 250ms, max 6 hero sets per zone unless player browses all 40!)
    if (idx >= 6 && zoneKey !== 'airfield' && zoneKey !== 'harbor' && zoneKey !== 'oldtown') return;
    setTimeout(() => {
      if (spawnedOmrRigs.has(id)) return;
      try {
        const rig = g.addRig({ name: label, kind, parts, allowSeatless: true, isOpenSet: true }, new THREE.Vector3(x, y, z), yaw, 'folk');
        rig.mine = true;
        rig.omrId = id;
        rig.omrZone = zoneKey;
        spawnedOmrRigs.set(id, rig);
        if ($('expstatus')) {
          $('expstatus').textContent = `${spawnedOmrRigs.size} live OMR sets in visited zones · 40 real OMR + 2,869 sets in Workbench`;
        }
      } catch (err) {
        recordCrashOrLag('crash', `OMR spawn ${id}: ${err?.message || err}`, { why: 'SPAWN_STORM' });
      }
    }, idx * 250);
  });

  // Spawn Boardable Multi-Stage Rockets, Low-G Planetary Rovers & Stealable Patrol Plane above safe ground!
  if (zoneKey === 'spaceport' && !spawnedOmrRigs.has('eb-saturn-rocket')) {
    const rk = g.addRig(buildOrbitalRocketParts('Saturn-V Orbital Rocket'), new THREE.Vector3(56, safeSurfaceY(56, -56, 4.4), -56), 0, 'folk');
    rk.mine = true; rk.omrId = 'eb-saturn-rocket'; rk.omrZone = 'spaceport';
    spawnedOmrRigs.set('eb-saturn-rocket', rk);
  }
  if (zoneKey === 'airfield' && !spawnedOmrRigs.has('eb-patrol-plane')) {
    const omr = ds.omrById.get('6741-1');
    if (omr?.parts?.length) {
      const patrol = g.addRig({ name: 'City Patrol Jet (Stealable!)', kind: 'air', parts: omr.parts.map(p => ({ ...p, s: [...p.s] })), allowSeatless: true, isOpenSet: true }, new THREE.Vector3(95, safeSurfaceY(95, 70, 2.8), 70), Math.PI, 'raider');
      patrol.mine = false;
      patrol.omrId = 'eb-patrol-plane'; patrol.omrZone = 'airfield';
      spawnedOmrRigs.set('eb-patrol-plane', patrol);
    }
  }
  if (zoneKey === 'lunar') {
    if (!spawnedOmrRigs.has('eb-lunar-rocket')) {
      const rk = g.addRig(buildOrbitalRocketParts('Apollo Lunar Lander Rocket'), new THREE.Vector3(-155, safeSurfaceY(-155, 127, 4.4), 127), 0, 'folk');
      rk.mine = true; rk.omrId = 'eb-lunar-rocket'; rk.omrZone = 'lunar';
      spawnedOmrRigs.set('eb-lunar-rocket', rk);
    }
    if (!spawnedOmrRigs.has('eb-lunar-rover')) {
      const rv = g.addRig(buildPlanetaryRoverParts('6x6 Lunar Crater Buggy', 8), new THREE.Vector3(-148, safeSurfaceY(-148, 120, 2.2), 120), 0.3, 'folk');
      rv.mine = true; rv.omrId = 'eb-lunar-rover'; rv.omrZone = 'lunar';
      spawnedOmrRigs.set('eb-lunar-rover', rv);
    }
  }
  if (zoneKey === 'mars') {
    if (!spawnedOmrRigs.has('eb-mars-rocket')) {
      const rk = g.addRig(buildOrbitalRocketParts('Mars Starship Hopper'), new THREE.Vector3(159, safeSurfaceY(159, -123, 4.4), -123), Math.PI, 'folk');
      rk.mine = true; rk.omrId = 'eb-mars-rocket'; rk.omrZone = 'mars';
      spawnedOmrRigs.set('eb-mars-rocket', rk);
    }
    if (!spawnedOmrRigs.has('eb-mars-rover')) {
      const rv = g.addRig(buildPlanetaryRoverParts('Mars Canyon Explorer 6x6', 1), new THREE.Vector3(152, safeSurfaceY(152, -118, 2.2), -118), Math.PI, 'folk');
      rv.mine = true; rv.omrId = 'eb-mars-rover'; rv.omrZone = 'mars';
      spawnedOmrRigs.set('eb-mars-rover', rv);
    }
  }

  return spawnedOmrRigs.size;
}

// STOP 40-SET STARTUP STUTTER STORM:
// Only spawn the active zone's hero OMR sets lazily (1 set per 250ms); spawn other zones ONLY when visited/teleported!
let omrStaggerStarted = false;
function startProgressiveOmrPopulation() {
  if (omrStaggerStarted) return;
  omrStaggerStarted = true;
  setTimeout(() => { spawnZoneOmrSets('downtown').catch(() => {}); }, 350);
}

export async function teleportToZone(zoneKey) {
  const zone = OMR_ZONES[zoneKey];
  if (!zone) return null;
  if (P.rig) g.leave();
  closeLab();
  const [tx, , tz] = zone.spawn;
  ensureRectChunks(tx - 32, tz - 32, tx + 32, tz + 32);
  await spawnZoneOmrSets(zoneKey);
  const sy = safeSurfaceY(tx, tz, 0.9);
  P.pos.set(tx, sy, tz);
  P.vel.set(0, 0, 0);
  P.yaw = zone.yaw;
  P.pitch = -0.08;
  P.air = 100;
  antiBurialTicks = 40;
  g.fc = null;
  play('win');
  g.toast(`${zone.icon} ${zone.name}`, zone.planet ? 'Low-G terrain ready — hop in the Rover or Orbital Rocket with E!' : `${zone.ids.length} real 3D LEGO OMR sets ready — walk up & press E to drive/fly!`);
  focusGame();
  return zone;
}

// ============================================================================
// ============================================================================
// Live Real-Time Playable Twin-Meteor, Stepped LEGO Crater & Mega-Tsunami Engine
// ============================================================================
const liveMeteors = [];
let _meteorGeo = null, _meteorMatHot = null, _meteorMatIron = null;

function carveSteppedLegoCrater(cx, cz, radius = 8) {
  const r2 = radius * radius;
  const rx = Math.round(cx), rz = Math.round(cz);
  ensureRectChunks(rx - radius - 2, rz - radius - 2, rx + radius + 2, rz + radius + 2);
  let excavated = 0;
  for (let dx = -radius; dx <= radius; dx++) {
    for (let dz = -radius; dz <= radius; dz++) {
      const d2 = dx * dx + dz * dz;
      if (d2 > r2) continue;
      const dist = Math.sqrt(d2);
      const frac = 1 - dist / radius;
      const wx = rx + dx, wz = rz + dz;
      const top = g.world.topAt(wx, wz);
      if (top <= 4) continue;
      const depth = Math.max(1, Math.round(frac * frac * 5 + 1));
      for (let k = 0; k < depth; k++) {
        const y = top - k;
        if (y <= 3) break;
        if (g.world.set(wx, y, wz, 0)) excavated++;
      }
      // Scorched charcoal crater floor
      const floorY = Math.max(3, top - depth);
      g.world.set(wx, floorY, wz, ID.stone || 2);
      // Uplifted brick rim around crater edge
      if (dist >= radius - 1.6 && ((wx + wz) & 1) === 0) {
        g.world.set(wx, top + 1, wz, ID.stone || 2);
      }
    }
  }
  return excavated;
}

function spawnLiveMeteorCataclysm(tx, tz) {
  // Retarget an existing pair instead of queuing unbounded impacts.
  for (const m of liveMeteors) g.view.scene.remove(m.mesh);
  liveMeteors.length = 0;
  if (!_meteorGeo) {
    _meteorGeo = new THREE.DodecahedronGeometry(1.0, 1);
    _meteorMatHot = new THREE.MeshStandardMaterial({ color: 0xff6a1a, emissive: 0xff4500, emissiveIntensity: 2.2, roughness: 0.45 });
    _meteorMatIron = new THREE.MeshStandardMaterial({ color: 0x3b3532, emissive: 0xff8c24, emissiveIntensity: 1.4, roughness: 0.35, metalness: 0.6 });
  }
  const groundY = Math.max(SEA * H, (g.world.topAt(tx, tz) + 1) * H);
  const bolides = [
    { x: tx - 44, y: groundY + 96, z: tz - 36, tx, ty: groundY, tz, radius: 4.8, speed: 62, iron: false, delay: 0 },
    { x: tx - 68, y: groundY + 135, z: tz - 52, tx: tx + 10, ty: groundY, tz: tz + 8, radius: 8.2, speed: 74, iron: true, delay: 1.15 }
  ];
  for (const b of bolides) {
    const mesh = new THREE.Mesh(_meteorGeo, b.iron ? _meteorMatIron : _meteorMatHot);
    mesh.scale.setScalar(b.radius);
    mesh.position.set(b.x, b.y, b.z);
    mesh.visible = b.delay <= 0;
    g.view.scene.add(mesh);
    const dir = new THREE.Vector3(b.tx - b.x, b.ty - b.y, b.tz - b.z).normalize();
    liveMeteors.push({
      mesh, pos: mesh.position, vel: dir.multiplyScalar(b.speed),
      radius: b.radius, iron: b.iron, delay: b.delay, t: 0, airburstDone: false
    });
  }
  play('boom');
}

function stepLiveMeteors(dt) {
  for (let i = liveMeteors.length - 1; i >= 0; i--) {
    const m = liveMeteors[i];
    if (m.delay > 0) {
      m.delay -= dt;
      if (m.delay <= 0) m.mesh.visible = true;
      continue;
    }
    m.t += dt;
    m.pos.addScaledVector(m.vel, dt);
    m.mesh.rotation.x += dt * 2.4;
    m.mesh.rotation.z += dt * 1.8;
    // Continuous volumetric LEGO plasma/smoke trail every frame
    if (g.brickFx) {
      g.brickFx.emitDetachedBrick(m.pos, new THREE.Vector3((Math.random() - 0.5) * 10, 4 + Math.random() * 6, (Math.random() - 0.5) * 10), m.iron ? 0xff7b1c : 0xffb347, 1.3);
      if ((Math.floor(m.t * 30) & 1) === 0) g.brickFx.emitCrashSparks(m.pos, 6, 0.9);
    }
    // Mid-air Chondrite airburst fracture into flaming sub-chunks!
    const groundY = Math.max(SEA * H, (g.world.topAt(m.pos.x, m.pos.z) + 1) * H);
    if (!m.iron && !m.airburstDone && m.pos.y - groundY < 26) {
      m.airburstDone = true;
      g.brickFx?.emitLegoExplosion(m.pos, 8.5, 1.35);
      for (let k = 0; k < 6; k++) {
        const ang = (k / 6) * Math.PI * 2;
        g.brickAt(m.pos.clone(), new THREE.Color(0xff5a1f), [1.4, H * 1.4, 1.4], new THREE.Vector3(Math.cos(ang) * 18, -14, Math.sin(ang) * 18), 1, 'bricks');
      }
    }
    if (m.pos.y <= groundY + m.radius * 0.45 || m.t > 8) {
      const impactPt = new THREE.Vector3(m.pos.x, groundY, m.pos.z);
      const craterR = m.iron ? 10 : 7;
      carveSteppedLegoCrater(impactPt.x, impactPt.z, craterR);
      g.explode(impactPt, m.iron ? 13 : 9, m.iron ? 140 : 90, {});
      g.destruction?.blastAt(impactPt, m.iron ? 64 : 42, m.iron ? 260 : 170);
      g.mechanisms?.impulseAt(impactPt, m.iron ? 48 : 30, m.iron ? 180 : 110);
      monsters.blast(impactPt, m.iron ? 36 : 24, m.iron ? 200 : 130);
      // Friedlander shockwave push on all nearby vehicles & loose bricks (solved zero-clip!)
      const blastR = m.iron ? 58 : 38;
      for (const r of g.rigs) {
        if (!r?.body) continue;
        const dx = r.body.p.x - impactPt.x, dz = r.body.p.z - impactPt.z;
        const d = Math.hypot(dx, dz);
        if (d > 0.1 && d < blastR) {
          const push = (1 - d / blastR) * (m.iron ? 28 : 18);
          r.body.asleep = false;
          r.body.v.x += (dx / d) * push;
          r.body.v.y += push * 0.45;
          r.body.v.z += (dz / d) * push;
        }
      }
      // Real-time Mega-Tsunami wave across Crystal Harbor & nearby water!
      startWave(impactPt, m.iron ? 23 : 16);
      for (let s = 0; s < 8; s++) {
        const ang = (s / 8) * Math.PI * 2;
        g.fx.burst(new THREE.Vector3(impactPt.x + Math.cos(ang) * craterR, groundY + 2.5, impactPt.z + Math.sin(ang) * craterR), 16, 0x5fe9ff, 14, 1.1, 0, 0.7, 14);
      }
      g.shake = Math.max(g.shake || 0, m.iron ? 0.95 : 0.65);
      g.view.scene.remove(m.mesh);
      liveMeteors.splice(i, 1);
    }
  }
}

// One active instance per disaster keeps repeat taps bounded. All clocks run
// on physics time, so pausing or switching modes cannot leave delayed blasts.
const chaos = {
  vortex: null, storm: null, eruption: null, flip: null, wave: null,
  bombs: [], fires: [], blasts: [], flash: 0, thunder: 0,
};
const weatherMeshes = {};
const weatherMatrix = new THREE.Matrix4();

function weatherBricks(id, count, color) {
  if (!weatherMeshes[id]) {
    const material = new THREE.MeshBasicMaterial({ color, toneMapped: false });
    const batch = new THREE.InstancedMesh(g.looseBrickGeo, material, count);
    batch.frustumCulled = false;
    batch.count = 0;
    weatherMeshes[id] = batch;
    g.view.scene.add(batch);
  }
  return weatherMeshes[id];
}

function disasterTarget(distance) {
  const base = P.rig?.body.p || P.pos;
  const x = Math.floor(base.x + Math.sin(P.yaw) * distance) + .5;
  const z = Math.floor(base.z + Math.cos(P.yaw) * distance) + .5;
  g.world.ensure(Math.floor(x) >> 4, Math.floor(z) >> 4);
  return new THREE.Vector3(x, (g.world.topAt(x, z) + 1) * H, z);
}

function startWave(pos, strength = 22) {
  chaos.wave = { kind: 'wave', pos, age: 0, radius: 48, strength, released: new WeakSet() };
  legoWater.triggerTsunami(-68, 22, strength / 9);
  g.shake = Math.max(g.shake, .5);
  play('boom');
}

function stepWave(w, dt) {
  w.age += dt;
  const front = weatherBricks('surf', 192, 0x7de9ff);
  front.count = 0;
  if (w.age * 16 >= w.radius) { chaos.wave = null; return; }
  g.applyDisasterField(w, dt);
  // A local, travelling wall of water is visible even far from Crystal Harbor.
  const radius = w.age * 16;
  const height = (1 - radius / w.radius) * w.strength * .43;
  const samples = Math.min(g.view.isMobile ? 48 : 96, Math.ceil(radius * 5));
  for (let i = 0; i < samples; i++) {
    const a = i * Math.PI * 2 / samples;
    const x = w.pos.x + Math.sin(a) * radius, z = w.pos.z + Math.cos(a) * radius;
    const y = (g.world.topAt(x, z) + 1) * H;
    const crest = Math.min(w.pos.y + height + Math.sin(a * 7 + w.age * 8), y + height);
    if (crest < y) continue;
    const width = Math.max(1, radius * 6.3 / samples);
    front.setMatrixAt(front.count++, weatherMatrix.makeScale(width, crest - y + .5, width).setPosition(x, (y + crest) / 2, z));
    front.setMatrixAt(front.count++, weatherMatrix.makeScale(1, .55, 1).setPosition(x, crest + .55, z));
  }
  front.instanceMatrix.needsUpdate = true;
}

function startTornado(pos) {
  chaos.vortex = { kind: 'wind', pos, startX: pos.x, age: 0, life: 18, radius: 14, released: new WeakSet() };
  g.brickFx?.triggerTornado?.(pos, 18, 14);
  // Seed the funnel even on an empty test pad.
  for (let i = 0; i < 12; i++) {
    const p = pos.clone();
    p.x += Math.cos(i * 2.4) * 7;
    p.z += Math.sin(i * 2.4) * 7;
    p.y = (g.world.topAt(p.x, p.z) + 2) * H;
    g.brickAt(p, colorOf(i % 2 ? ID.slate : ID.fog), [.96, H, .96], new THREE.Vector3(), 0);
  }
}

function stepVortex(t, dt) {
  t.age += dt;
  t.life -= dt;
  if (t.life <= 0) {
    chaos.vortex = null;
    if (weatherMeshes.wind) weatherMeshes.wind.count = 0;
    return;
  }
  // Follow the FX engine's moving eye when present, otherwise draw a stud
  // funnel with one instanced draw. No dependency on a particular FX build.
  const wind = g.brickFx?.wind;
  if (wind?.left > 0) {
    t.pos.set(wind.x, wind.y, wind.z);
    if (weatherMeshes.wind) weatherMeshes.wind.count = 0;
  } else {
    t.pos.x = t.startX + t.age * 2;
    const batch = weatherBricks('wind', 96, 0xabbccc);
    batch.count = 96;
    for (let i = 0; i < batch.count; i++) {
      const u = i / batch.count, angle = t.age * 6 + i * 2.4, r = 1 + 8 * u * u;
      batch.setMatrixAt(i, weatherMatrix.makeTranslation(t.pos.x + Math.cos(angle) * r, t.pos.y + u * 20, t.pos.z + Math.sin(angle) * r));
    }
    batch.instanceMatrix.needsUpdate = true;
  }
  g.applyDisasterField(t, dt);
}

function startStorm(pos) {
  chaos.storm = { pos, life: 22, next: .65 };
  g.brickFx?.triggerThunderstorm?.(pos, 22);
}

function lightning(at) {
  // Native FX builds report their own strike, so use that exact contact.
  // Older builds get a stepped, instanced 1x1 bolt over the same blast point.
  const p = at ? at.clone() : chaos.storm.pos.clone();
  if (!at) {
    p.x += Math.round(Math.random() * 24 - 12);
    p.z += Math.round(Math.random() * 20 - 10);
  }
  // The storm can outlive a streamed chunk after the player drives away.
  g.world.ensure(Math.floor(p.x) >> 4, Math.floor(p.z) >> 4);
  p.y = (g.world.topAt(p.x, p.z) + 1) * H;
  if (!at) {
    const bolt = weatherBricks('bolt', 48, 0xfff799);
    let x = p.x, z = p.z;
    bolt.count = 0;
    for (let i = 0; i < 30; i++) {
      const y = p.y + (i + .5) * H;
      if (i && i % 2 === 0) {
        bolt.setMatrixAt(bolt.count++, weatherMatrix.makeScale(1, H, 1).setPosition(x, y, z));
        if (i % 4) x += Math.random() < .5 ? 1 : -1;
        else z += Math.random() < .5 ? 1 : -1;
      }
      bolt.setMatrixAt(bolt.count++, weatherMatrix.makeScale(1, H, 1).setPosition(x, y, z));
    }
    bolt.instanceMatrix.needsUpdate = true;
  }
  chaos.flash = .16;
  chaos.thunder = .18 + Math.min(.55, p.distanceTo(P.pos) / 180);
  g.explode(p, 4.5, 48, null);
  monsters.blast(p, 8, 56);
  // Spread from the strike along a short line of adjacent roofs or ground.
  const angle = Math.random() * Math.PI * 2;
  for (let i = 0; i < 4; i++) {
    const fire = p.clone();
    fire.x += Math.round(Math.cos(angle) * i * 3);
    fire.z += Math.round(Math.sin(angle) * i * 3);
    chaos.fires.push({ pos: fire, age: -i * .28, next: 0 });
  }
}

function stepStorm(storm, dt) {
  storm.life -= dt;
  storm.next -= dt;
  if (storm.life <= 0) { chaos.storm = null; return; }
  if (g.weatherStrike?.isVector3 || storm.next <= 0) {
    lightning(g.weatherStrike?.isVector3 ? g.weatherStrike : null);
    storm.next = g.weatherStrike?.isVector3 ? 2.98 : 2 + Math.random();
  }
  // View.light has just set the current time-of-day colors for this substep.
  const v = g.view, sky = v.sky.material.uniforms;
  const shade = Math.min(1, 22 - storm.life, storm.life);
  const flash = Math.max(0, chaos.flash) * 5;
  sky.a.value.multiplyScalar(1 - shade * .8 + flash);
  sky.b.value.multiplyScalar(1 - shade * .6 + flash);
  v.clouds.material.color.multiplyScalar(1 - shade * .74);
  v.scene.fog.color.multiplyScalar(1 - shade * .58 + flash);
  v.sun.intensity *= 1 - shade * .7;
  v.hemi.intensity = v.hemi.intensity * (1 - shade * .4) + flash;
}

function stepFires(dt) {
  for (let i = chaos.fires.length - 1; i >= 0; i--) {
    const f = chaos.fires[i], p = f.pos;
    f.age += dt;
    if (f.age > 1.65) { chaos.fires.splice(i, 1); continue; }
    if (f.age < f.next) continue;
    if (!f.next) {
      p.y = (g.world.topAt(p.x, p.z) + 1) * H;
      if (g.world.water(p.x, p.y, p.z)) { chaos.fires.splice(i, 1); continue; }
      g.explode(p, 1.65, 24, null);
      for (const br of explosiveBarrels) if (br.pos.distanceTo(p) < 7) br.ignited = true;
    }
    f.next += .09;
    g.brickFx?.emitDamageTrail?.(p, new THREE.Vector3(), 1);
    g.fx.burst(p, 3, 0xff7426, 3, .45, 1, .52, -5);
  }
}

function startVolcano(pos) {
  const x = Math.floor(pos.x), z = Math.floor(pos.z);
  ensureRectChunks(x - 8, z - 8, x + 8, z + 8);
  const base = Math.min(WH - 9, g.world.topAt(x, z));
  for (let dx = -7; dx <= 7; dx++) for (let dz = -7; dz <= 7; dz++) {
    const d = Math.floor(Math.hypot(dx, dz));
    if (d > 7) continue;
    const top = base + (d < 2 ? 5 : 9 - d);
    const floor = g.world.topAt(x + dx, z + dz);
    // Support the cone down to the local terrain, even at a roof edge.
    for (let y = floor + 1; y <= top; y++) {
      const lava = y === top && (d < 2 || (dz === 0 && dx > 0) || (dx === -1 && dz < 0));
      g.world.set(x + dx, y, z + dz, lava ? ID.lava : y === top ? ID.ash : ID.deepstone);
    }
  }
  pos.y = (base + 8) * H;
  chaos.eruption = { pos, next: 0, remaining: g.view.isMobile ? 10 : 16 };
  g.brickFx?.triggerVolcano?.(pos);
  play('boom');
}

function stepEruption(dt) {
  const e = chaos.eruption;
  if (e && (e.next -= dt) <= 0) {
    const a = e.remaining * 2.4, speed = 7 + Math.random() * 11;
    const vel = new THREE.Vector3(Math.cos(a) * speed, 19 + Math.random() * 12, Math.sin(a) * speed);
    if (chaos.bombs.length < 16) chaos.bombs.push({ p: e.pos.clone(), vel, age: 0 });
    e.next = .29;
    if (--e.remaining === 0) chaos.eruption = null;
  }
  const batch = weatherBricks('lava', 16, 0xff6214);
  batch.count = 0;
  for (let i = chaos.bombs.length - 1; i >= 0; i--) {
    const b = chaos.bombs[i];
    b.age += dt;
    b.vel.y -= 24 * dt;
    // Sweep each flight segment. Even one-brick roofs arrest a fast projectile.
    const dir = b.vel.clone().normalize(), travel = b.vel.length() * dt;
    const hit = g.world.ray(b.p, dir, travel);
    b.p.addScaledVector(dir, hit ? hit.t : travel);
    if (hit || g.world.solidAt(b.p.x, b.p.y, b.p.z) || b.age > 6) {
      if (b.age <= 6) explodeAt(b.p, { r: 3.2, dmg: 38, lava: true });
      chaos.bombs.splice(i, 1);
      continue;
    }
    batch.setMatrixAt(batch.count++, weatherMatrix.makeRotationZ(b.age * 6).setPosition(b.p));
    g.brickFx?.emitDamageTrail?.(b.p, b.vel, 1);
  }
  batch.instanceMatrix.needsUpdate = true;
}

function clearDisasters() {
  chaos.vortex = chaos.storm = chaos.eruption = chaos.flip = chaos.wave = null;
  chaos.bombs.length = chaos.fires.length = chaos.blasts.length = 0;
  chaos.flash = chaos.thunder = 0;
  for (const mesh of Object.values(weatherMeshes)) mesh.count = 0;
  for (const m of liveMeteors) g.view.scene.remove(m.mesh);
  liveMeteors.length = 0;
  for (const effect of [g.brickFx?.wind, g.brickFx?.storm, g.brickFx?.volcano]) {
    if (effect?.left > 0) effect.left = 0;
  }
  for (const br of explosiveBarrels) {
    br.ignited = false;
    br.fuse = 0;
  }
  legoWater.calm();
  bloodRT.launchScenario(0);
}

function stepDisasters(dt) {
  if (chaos.flash > 0 && (chaos.flash -= dt) <= 0 && weatherMeshes.bolt) weatherMeshes.bolt.count = 0;
  if (chaos.thunder > 0 && (chaos.thunder -= dt) <= 0) play('big');
  if (chaos.vortex) stepVortex(chaos.vortex, dt);
  if (chaos.storm) stepStorm(chaos.storm, dt);
  if (chaos.fires.length) stepFires(dt);
  if (chaos.eruption || chaos.bombs.length) stepEruption(dt);
  if (chaos.wave) stepWave(chaos.wave, dt);
  if (chaos.flip) {
    g.applyDisasterField(chaos.flip, dt);
    if ((chaos.flip.life -= dt) <= 0) chaos.flip = null;
  }
  if (chaos.blasts.length && (chaos.blasts[0].delay -= dt) <= 0) {
    explodeAt(chaos.blasts.shift().pos, { r: 7.5, dmg: 70 });
  }
  if (liveMeteors.length) stepLiveMeteors(dt);
}

function summonHorde(count = 9) {
  const capacity = monsters.maxActive + 9 - monsters.list.length;
  if (capacity > 0) monsters.spawnHorde(P.rig?.body.p || P.pos, Math.min(capacity, count), true);
  else g.toast('Horde at full strength', 'Defeat some monsters before calling more.');
}

// 1-Click Physics & Open-Set Experiments
// ============================================================================
let planeCycleIdx = 0;
let carCycleIdx = 0;
const PLANE_EXP_IDS = ['10226-1', '5935-1', '6741-1', '10124-1', '1775-1', '4778-1', '613-1', '7808-1'];
const CAR_EXP_IDS = ['7236-1', '9395-1', '6509-1', '9397-1', '6521-1'];

function crushStack(materialId) {
  closeLab();
  if (P.rig) g.leave();
  const material = MATERIALS.find(m => m.id === materialId);
  const parts = Array.from({ length: 50 }, (_, i) => ({
    id: 'brick', x: -1, y: i * 3, z: -1, s: [2, 3, 2], c: 0, f: 0, flip: 0, mat: materialId,
  }));
  const stress = analyzeStructuralStress(parts, materialId);
  const p = disasterTarget(20);
  // Rig positions are centers of mass, so start the base above the ground.
  p.y += 25 * H + .5;
  const name = `50-${material.name} Crush Stack`;
  const rig = g.addRig({ name, kind: 'land', parts, materialId, allowSeatless: true }, p, P.yaw, 'folk');
  rig.mine = true;
  play('click');
  g.toast(`${material.icon} ${name}`, `Bottom load is ${Math.round(stress.crushPct)}% of the crush limit.`);
  return { ok: true, expId: materialId, stress };
}

// New experiments stay locked in Survival unless they are regular player tools.
const survivalTools = new Set(['inventory', 'zoom_out', 'zoom_in', 'wardrobe', 'build_ship', 'explore', 'browse_opensets', 'workbench', 'toggle_touch']);
export async function runExperiment(expId) {
  const requestMode = modeVersion;
  const cancelled = () => !g.creative || modeVersion !== requestMode || !!P.rig;
  if (!g.creative && !survivalTools.has(expId)) return { ok: false, expId, reason: 'survival' };
  if (expId === 'explore') { toggleLab(); return { ok: true, expId }; }
  if (expId === 'workbench') { openBench(); return { ok: true, expId }; }
  if (expId === 'arena100') {
    return await openTestArena100();
  }
  if (expId === 'inventory') {
    closeLab();
    openInventory();
    return { ok: true, expId };
  }
  if (expId === 'tornado' || expId === 'storm' || expId === 'volcano' ||
      expId === 'gravity_flip' || expId === 'tsunami' || expId === 'total_chaos') {
    closeLab();
    const combo = expId === 'total_chaos';
    if (expId === 'tornado' || combo) startTornado(disasterTarget(12));
    if (expId === 'storm' || combo) startStorm(disasterTarget(22));
    if (expId === 'volcano') startVolcano(disasterTarget(24));
    if (expId === 'tsunami' || combo) startWave(disasterTarget(18));
    if (expId === 'gravity_flip') {
      chaos.flip = { kind: 'flip', pos: disasterTarget(10), radius: 34, life: 1.8 };
    }
    if (combo) {
      const p = disasterTarget(34);
      spawnLiveMeteorCataclysm(p.x, p.z);
      summonHorde();
    }
    g.toast({
      tornado: '🌪️ Tornado incoming!',
      storm: '⛈️ Thunderstorm overhead!',
      volcano: '🌋 Lava eruption!',
      gravity_flip: '🪐 Gravity reversed for 1.8 seconds!',
      tsunami: '🌊 Mega-Tsunami!',
      total_chaos: '🌍 Chaos Combo!',
    }[expId]);
    return { ok: true, expId };
  }
  if (expId === 'big_boom') {
    closeLab();
    chaos.blasts.length = 0;
    for (let k = 0; k < 5; k++) {
      const pos = disasterTarget(14 + k * 7);
      pos.y += 1;
      chaos.blasts.push({ pos, delay: k ? .14 : 0 });
    }
    g.toast('💥 Five-stage chain explosion!');
    return { ok: true, expId };
  }
  if (expId === 'spawn_horde') {
    closeLab();
    summonHorde();
    return { ok: true, expId, active: monsters.list.length };
  }
  if (expId === 'build_ship') {
    closeLab();
    const tplKeys = ['starfighter', 'rocket', 'cruiser'];
    const key = tplKeys[(window._shipTplIdx = ((window._shipTplIdx || 0) + 1) % tplKeys.length)];
    const tpl = SHIP_TEMPLATES[key];
    openBench();
    if (bench && tpl) {
      bench.load?.({ name: tpl.name, kind: tpl.kind, parts: tpl.parts.map(p => ({ ...p, s: [...p.s] })) });
      if ($('bname')) $('bname').value = tpl.name;
      g.toast(`${tpl.icon} ${tpl.name} Ready!`, 'Customize engines, wings & cannons, then click Launch to fly straight to Space!');
    }
    return { ok: true, expId, ship: tpl?.name };
  }
  if (expId === 'zoom_out') {
    P.camZoom = clamp((P.camZoom || 0) + 4.5, -4, 22);
    return { ok: true, camZoom: P.camZoom };
  }
  if (expId === 'zoom_in') {
    P.camZoom = clamp((P.camZoom || 0) - 4.5, -4, 22);
    return { ok: true, camZoom: P.camZoom };
  }
  if (expId === 'wardrobe') {
    closeLab();
    openWardrobe();
    return { ok: true, expId };
  }
  if (expId === 'browse_opensets') {
    closeLab();
    openBench('opensets');
    return { ok: true, expId };
  }
  if (expId === 'toggle_touch') {
    toggleTouchUI();
    g.toast('iPad / Touch Controls', touch ? 'Enabled — thumbstick, pinch zoom & explore bar active' : 'Switched to Desktop HUD');
    return { ok: true, expId, touch };
  }
  if (expId === 'meteor_cataclysm' || expId === 'asteroid') {
    closeLab();
    const { x: tx, z: tz } = disasterTarget(34);
    spawnLiveMeteorCataclysm(tx, tz);
    g.toast('☄️ LIVE TWIN METEOR & MEGA-TSUNAMI!', 'Real-time stepped crater, zero-clip building collapse, volumetric smoke & tsunami incoming!');
    return { ok: true, expId, target: [tx, tz] };
  }
  if (expId === 'gears_lab') {
    closeLab();
    if (P.rig) g.leave();
    const gx = 24, gz = 28;
    ensureRectChunks(gx - 8, gz - 8, gx + 8, gz + 8);
    const gy = (g.world.topAt(gx, gz) + 1) * H;
    if (!g.mechanisms?.bricks?.length) g.mechanisms?.spawnPlazaShowcase(gx, Math.max(gy, 35 * H), gz);
    const pinion = g.mechanisms?.bricks.find(b => b.label === 'gear-8T-pinion')?.body.p;
    const spur = g.mechanisms?.bricks.find(b => b.label === 'gear-24T-spur')?.body.p;
    if (!pinion || !spur) return { ok: false, expId };
    // Pitch radii are 0.5 and 1.5 studs. Target the actual contact point.
    const nip = pinion.clone().lerp(spur, .25);
    const nearGears = Math.hypot(P.pos.x - nip.x, P.pos.z - (nip.z + 8)) < 3;
    if (nearGears) {
      nip.y += 3;
      g.brickAt(nip, new THREE.Color(0xd8402b), [.96, H * .9, .96], new THREE.Vector3(0, -3.5, 0), 0);
      g.toast('⚙️ Brick dropped between the gears', 'Watch for a jam and clutch slip.');
    } else {
      P.pos.set(nip.x, safeSurfaceY(nip.x, nip.z + 8, 1), nip.z + 8);
      P.vel.set(0, 0, 0);
      P.yaw = Math.PI;
      P.pitch = -.14;
      g.fc = null;
      g.toast('⚙️ Technic gear train', 'Tap Gears again to drop a brick between the 8T and 24T gears.');
    }
    play('click');
    return { ok: true, expId };
  }
  if (expId === 'tomato') return crushStack('tomato');
  if (expId === 'omr_plane') {
    closeLab();
    if (P.rig) g.leave();
    const id = PLANE_EXP_IDS[planeCycleIdx++ % PLANE_EXP_IDS.length];
    await spawnZoneOmrSets('airfield');
    const ds = await getOpenSets();
    if (cancelled()) return { ok: false, expId };
    const omr = ds.omrById.get(id);
    const meta = ds.getById(id);
    const parts = omr.parts.map(p => ({ ...p, s: [...p.s], ...(p.cat ? { cat: { ...p.cat } } : {}) }));
    const rig = g.addRig(
      { name: `${meta?.name || omr.name} (#${id})`, kind: 'air', parts, allowSeatless: true, isOpenSet: true },
      new THREE.Vector3(95, 36 * H + 2.5, 4),
      0,
      'folk'
    );
    rig.mine = true;
    rig.omrId = id;
    g.enter(rig);
    P.yaw = 0; P.pitch = -0.05; g.fc = null;
    g.toast(`✈️ ${rig.name}`, 'On Airfield Runway! Hold W to roll, Space to rotate & fly, A/D to bank!');
    return { ok: true, expId, id, mode: rig.vehicleMode };
  }
  if (expId === 'omr_car') {
    closeLab();
    if (P.rig) g.leave();
    const id = CAR_EXP_IDS[carCycleIdx++ % CAR_EXP_IDS.length];
    const ds = await getOpenSets();
    if (cancelled()) return { ok: false, expId };
    const omr = ds.omrById.get(id);
    const meta = ds.getById(id);
    const parts = omr.parts.map(p => ({ ...p, s: [...p.s], ...(p.cat ? { cat: { ...p.cat } } : {}) }));
    const cx = Math.round(P.pos.x + Math.sin(P.yaw) * 10);
    const cz = Math.round(P.pos.z + Math.cos(P.yaw) * 10);
    ensureRectChunks(cx - 8, cz - 8, cx + 8, cz + 8);
    const cy = (g.world.topAt(cx, cz) + 1) * H + 2.2;
    const rig = g.addRig(
      { name: `${meta?.name || omr.name} (#${id})`, kind: 'land', parts, allowSeatless: true, isOpenSet: true },
      new THREE.Vector3(cx, cy, cz),
      P.yaw,
      'folk'
    );
    rig.mine = true;
    rig.omrId = id;
    g.enter(rig);
    g.toast(`🚔 ${rig.name}`, 'W/S Drive · A/D Steer · Shift Boost · E Exit');
    return { ok: true, expId, id, mode: rig.vehicleMode };
  }
  if (expId === 'omr_xwing') {
    closeLab();
    if (P.rig) g.leave();
    const ds = await getOpenSets();
    if (cancelled()) return { ok: false, expId };
    const id = '7140-1';
    const omr = ds.omrById.get(id);
    const meta = ds.getById(id);
    const parts = omr.parts.map(p => ({ ...p, s: [...p.s], ...(p.cat ? { cat: { ...p.cat } } : {}) }));
    const sx = Math.round(P.pos.x + Math.sin(P.yaw) * 14);
    const sz = Math.round(P.pos.z + Math.cos(P.yaw) * 14);
    ensureRectChunks(sx - 10, sz - 10, sx + 10, sz + 10);
    const sy = Math.max((g.world.topAt(sx, sz) + 6) * H, P.pos.y + 4);
    const rig = g.addRig(
      { name: `${meta?.name || 'X-Wing Fighter'} (#${id})`, kind: 'air', parts, allowSeatless: true, isOpenSet: true },
      new THREE.Vector3(sx, sy, sz),
      P.yaw,
      'folk'
    );
    rig.mine = true;
    rig.omrId = id;
    g.enter(rig);
    g.toast(`🚀 ${rig.name}`, 'W/S Ion Thrust · Space/C 6-DOF Lift · Shift Boost/Warp · Click Fire!');
    return { ok: true, expId, id, mode: rig.vehicleMode };
  }
  if (expId === 'rocket') {
    closeLab();
    if (P.rig) g.leave();
    const rx = Math.round(P.pos.x + Math.sin(P.yaw) * 14);
    const rz = Math.round(P.pos.z + Math.cos(P.yaw) * 14);
    ensureRectChunks(rx - 10, rz - 10, rx + 10, rz + 10);
    const ry = (g.world.topAt(rx, rz) + 1) * H + 4.8;
    const rk = g.addRig(buildOrbitalRocketParts('Saturn-V Orbital Rocket'), new THREE.Vector3(rx, ry, rz), P.yaw, 'folk');
    rk.mine = true;
    g.enter(rk);
    g.toast('🚀 Saturn-V Orbital Rocket Ready!', 'Hold Space + Shift to blast off into orbit or fly to the Moon & Mars!');
    return { ok: true, expId, mode: rk.vehicleMode };
  }
  return { ok: false, expId };
}

// ============================================================================
// Cosmos Planet Travel & 10 Crazy Features (Lazy-Loaded Sandbox Integration)
// ============================================================================
export const COSMOS_PLANETS = {
  overview: { id: 'overview', name: 'Orbit Overview', icon: '🛰️', gravityG: 0.08, zone: null,    fallbackPos: [-950, 2250, 2550] },
  earth:    { id: 'earth',    name: 'Flat Earth',     icon: '🌍', gravityG: 1.00, zone: null,    fallbackPos: [24.5, 44, 20.5] },
  moon:     { id: 'moon',     name: 'Sphere Moon',    icon: '🌕', gravityG: 0.16, zone: 'lunar', fallbackPos: [160, 348, 120] },
  mars:     { id: 'mars',     name: 'Mars',           icon: '🔴', gravityG: 0.38, zone: 'mars',  fallbackPos: [-240, 464, -180] },
  saturn:   { id: 'saturn',   name: 'Ringed Giant',   icon: '🪐', gravityG: 1.06, zone: null,    fallbackPos: [420, 560, -320] },
  europa:   { id: 'europa',   name: 'Ice Europa',     icon: '❄️', gravityG: 0.13, zone: null,    fallbackPos: [-420, 510, 340] },
  io:       { id: 'io',       name: 'Lava Io',        icon: '🌋', gravityG: 0.18, zone: null,    fallbackPos: [310, 480, 380] },
};

export function teleportToMegaCity(cityKey) {
  const dest = getMegaCityTeleport(cityKey);
  if (!dest) return { ok: false, cityKey };
  closeLab();
  const [tx, ty, tz] = dest.pos;
  ensureRectChunks(tx - 24, tz - 24, tx + 24, tz + 24);
  const sy = Math.max(safeSurfaceY(tx, tz, 1.0), ty);
  if (P.rig && P.rig.alive) {
    P.rig.body.p.set(tx, sy + 5.5, tz);
    P.rig.body.v.set(0, 0, 0);
    if (P.rig.fs) {
      P.rig.fs.p.x = tx; P.rig.fs.p.y = sy + 5.5; P.rig.fs.p.z = tz;
      P.rig.fs.v.x = 0; P.rig.fs.v.y = 0; P.rig.fs.v.z = 0;
    }
  } else {
    P.pos.set(tx, sy, tz);
    P.vel.set(0, 0, 0);
  }
  P.air = 100;
  antiBurialTicks = 40;
  g.fc = null;
  g.spaceFlight?.update?.(0.016);
  play('win');
  g.toast(`${dest.icon} ${dest.name}`, dest.desc);
  if ($('expstatus')) $('expstatus').textContent = `${dest.icon} ${dest.name} · 6 Mega-Cities Live (2048×2048)`;
  focusGame();
  return { ok: true, cityKey: dest.id, name: dest.name, pos: [tx, sy, tz] };
}

export const CRAZY_FEATURES = {
  magnet_beam:    { icon: '🧲', name: 'Magnet Beam',            sysId: 'magnet_beam',  method: 'magnetBeam' },
  jetpack:        { icon: '🚀', name: 'Jetpack',                sysId: 'jetpack',      method: 'jetpack' },
  alien_ufo:      { icon: '🛸', name: 'Alien UFO',              sysId: 'ufo_abduct',   method: 'alienUfo' },
  ufo_abduct:     { icon: '🛸', name: 'Alien UFO',              sysId: 'ufo_abduct',   method: 'alienUfo' },
  black_hole:     { icon: '🕳️', name: 'Black Hole',             sysId: 'black_hole',   method: 'blackHole' },
  stunt_loop:     { icon: '🏎️', name: 'Stunt Loop',             sysId: 'stunt_loop',   method: 'stuntLoop' },
  slow_mo:        { icon: '⏱️', name: 'Slow-Mo',                sysId: 'slow_mo',      method: 'slowMo' },
  freeze_ray:     { icon: '❄️', name: 'Freeze Ray',             sysId: 'freeze_ray',   method: 'freezeRay' },
  parachute:      { icon: '🪂', name: 'Parachute',              sysId: 'parachute',    method: 'parachute' },
  friendly_mech:  { icon: '🤖', name: 'Friendly Mech',          sysId: 'friendly_mech', method: 'friendlyMech' },
  fireworks_drop: { icon: '🎆', name: 'Fireworks/Supply Drop',  sysId: 'orbital_drop', method: 'fireworksDrop' },
  orbital_drop:   { icon: '🎆', name: 'Fireworks/Supply Drop',  sysId: 'orbital_drop', method: 'fireworksDrop' },
};

let _crazyLoader = null;
let _crazyFallback = { slowMo: false, jetpackT: 0, parachute: false, freezeT: 0, activePlanet: null };

async function getCrazyFeaturesSystem() {
  if (g.crazyFeatures) return g.crazyFeatures;
  if (!_crazyLoader) {
    _crazyLoader = (async () => {
      try {
        const mod = await import('./crazy_features.js');
        if (typeof mod.CrazyFeaturesSystem === 'function') {
          g.crazyFeatures = new mod.CrazyFeaturesSystem(g);
        } else if (typeof mod.createCrazyFeaturesSystem === 'function') {
          g.crazyFeatures = mod.createCrazyFeaturesSystem(g);
        } else if (typeof mod.default === 'function') {
          g.crazyFeatures = new mod.default(g);
        } else if (mod.default && typeof mod.default === 'object') {
          g.crazyFeatures = mod.default;
        }
        return g.crazyFeatures || null;
      } catch {
        return null;
      }
    })();
  }
  return _crazyLoader;
}

export async function travelToPlanet(planetId) {
  const meta = COSMOS_PLANETS[planetId];
  if (!meta) return { ok: false, planetId };
  closeLab();
  const sf = g.spaceFlight;

  // 1. Delegate directly if sibling space_flight.js exposes planet travel
  const directFn = sf?.travelToPlanet || sf?.teleportToPlanet || sf?.flyToPlanet || sf?.warpToPlanet || sf?.warpToBody;
  if (typeof directFn === 'function' && planetId !== 'earth') {
    try {
      const res = await directFn.call(sf, planetId);
      _crazyFallback.activePlanet = meta;
      play('win');
      g.toast(`${meta.icon} ${meta.name} (${meta.gravityG}G)`, planetId === 'overview' ? 'Square Flat Earth 6-city continent & Moon visible!' : 'Arrived via orbital warp!');
      focusGame();
      return { ok: true, planetId, delegated: true, res };
    } catch {}
  }

  // 2. Flat Earth return
  if (planetId === 'earth') {
    _crazyFallback.activePlanet = null;
    if (P.rig) g.leave();
    ensureRectChunks(8, 4, 40, 36);
    const sy = safeSurfaceY(24.5, 20.5, 1.0);
    P.pos.set(24.5, sy, 20.5);
    P.vel.set(0, 0, 0);
    antiBurialTicks = 40;
    g.fc = null;
    play('win');
    g.toast('🌍 Flat Earth (1.00G)', 'Welcome back to home ground!');
    focusGame();
    return { ok: true, planetId };
  }

  // 3. Check live orbital planets / bodies from space_flight.js
  const bodyList = [...(sf?.planets || []), ...(sf?.bodies || [])];
  const match = bodyList.find(b => {
    const k = String(b?.id || b?.key || b?.name || '').toLowerCase();
    return k === planetId || k.includes(planetId) || (planetId === 'saturn' && k.includes('ring'));
  });
  if (match && match.pos) {
    const targetY = match.padY ?? (match.pos.y + (match.radius || 32) + 3.5);
    if (P.rig && P.rig.alive) {
      P.rig.body.p.set(match.pos.x, targetY + 4, match.pos.z);
      P.rig.body.v.set(0, 0, 0);
    } else {
      P.pos.set(match.pos.x, targetY + 1.2, match.pos.z);
      P.vel.set(0, 0, 0);
    }
    _crazyFallback.activePlanet = meta;
    g.fc = null;
    play('win');
    g.toast(`${meta.icon} ${match.name || meta.name} (${meta.gravityG}G)`, 'Touchdown on orbital body!');
    focusGame();
    return { ok: true, planetId, orbital: true };
  }

  // 4. Ground planetary zones (Moon / Mars)
  if (meta.zone && OMR_ZONES[meta.zone]) {
    _crazyFallback.activePlanet = meta;
    await teleportToZone(meta.zone);
    return { ok: true, planetId, zone: meta.zone };
  }

  // 5. High-orbit spacecraft approach fallback for outer worlds
  const [fx, fy, fz] = meta.fallbackPos;
  if (!P.rig) {
    const tpl = SHIP_TEMPLATES.starfighter;
    const ship = g.addRig(
      { name: `${meta.name} Explorer`, kind: 'air', parts: tpl.parts.map(p => ({ ...p, s: [...p.s] })), allowSeatless: true, isOpenSet: true },
      new THREE.Vector3(fx, fy, fz),
      0,
      'folk'
    );
    if (ship) { ship.mine = true; g.enter(ship); }
  } else {
    P.rig.body.p.set(fx, fy, fz);
    P.rig.body.v.set(0, 0, 0);
  }
  _crazyFallback.activePlanet = meta;
  g.fc = null;
  play('win');
  g.toast(`${meta.icon} ${meta.name} (${meta.gravityG}G)`, 'Entered planetary approach orbit!');
  focusGame();
  return { ok: true, planetId, orbitApproach: true };
}

export async function runCrazyFeature(featureId) {
  if (!g.creative) return { ok: false, featureId, reason: 'survival' };
  const spec = CRAZY_FEATURES[featureId];
  if (!spec) return { ok: false, featureId, reason: 'unknown' };
  closeLab();

  const sys = await getCrazyFeaturesSystem();
  if (sys) {
    try {
      const targetId = spec.sysId || featureId;
      const fn = sys.trigger || sys.run || sys.activate || sys.toggle || sys[spec.method] || sys[targetId];
      if (typeof fn === 'function') {
        const res = await (fn === sys[spec.method] || fn === sys[targetId]
          ? fn.call(sys)
          : fn.call(sys, targetId));
        play('win');
        if (typeof res === 'string') g.toast(`${spec.icon} ${spec.name}`, res);
        else if (!res || res.ok !== false) g.toast(`${spec.icon} ${spec.name}`, 'Activated!');
        focusGame();
        return { ok: true, featureId, sysId: targetId, system: true, res };
      }
    } catch (err) {
      recordCrashOrLag('crash', `crazyFeatures.${featureId}: ${err?.message || err}`);
    }
  }

  // Graceful built-in sandbox fallback when crazy_features.js is not yet loaded
  const origin = P.rig ? P.rig.body.p.clone() : P.pos.clone();
  const fwd = new THREE.Vector3(Math.sin(P.yaw), 0, Math.cos(P.yaw));
  if (featureId === 'slow_mo') {
    _crazyFallback.slowMo = !_crazyFallback.slowMo;
    g.toast('⏱️ Slow-Mo', _crazyFallback.slowMo ? 'Bullet-time 0.30× active!' : 'Returned to 1.0× normal speed');
  } else if (featureId === 'jetpack') {
    _crazyFallback.jetpackT = 8;
    if (!P.rig) P.vel.y = Math.max(P.vel.y, 24);
    g.fx?.burst?.(origin, 22, 0xff8c24, 10, 0.7, 1, 0.45, 2);
    g.toast('🚀 Jetpack Engaged!', 'Vertical thrusters active for 8s!');
  } else if (featureId === 'parachute') {
    _crazyFallback.parachute = !_crazyFallback.parachute;
    g.toast('🪂 Parachute', _crazyFallback.parachute ? 'Canopy deployed — soft landing active!' : 'Parachute stowed');
  } else if (featureId === 'magnet_beam') {
    const tgt = origin.clone().addScaledVector(fwd, 12);
    for (const r of g.rigs) {
      if (r !== P.rig && r.alive && r.body.p.distanceTo(tgt) < 42) {
        r.body.v.addScaledVector(tgt.clone().sub(r.body.p).normalize(), 18);
      }
    }
    g.fx?.burst?.(tgt, 24, 0x5fe9ff, 12, 0.7, 1, 0.5, 2);
    g.toast('🧲 Magnet Beam!', 'Pulled nearby brick assemblies toward beam focus!');
  } else if (featureId === 'black_hole') {
    const tgt = origin.clone().addScaledVector(fwd, 22);
    tgt.y += 6;
    for (const r of g.rigs) {
      if (r !== P.rig && r.alive && r.body.p.distanceTo(tgt) < 65) {
        r.body.v.addScaledVector(tgt.clone().sub(r.body.p).normalize(), 28);
      }
    }
    g.fx?.burst?.(tgt, 34, 0x7a3f98, 16, 1.0, 1, 0.7, 2);
    g.toast('🕳️ Black Hole Singularity!', 'Gravitational vortex pulled nearby bricks inward!');
  } else if (featureId === 'freeze_ray') {
    _crazyFallback.freezeT = 6;
    for (const m of monsters.list) { if (m.vel) m.vel.set(0, 0, 0); }
    g.fx?.burst?.(origin.clone().addScaledVector(fwd, 10), 26, 0x9ef4ff, 12, 0.8, 1, 0.5, 2);
    g.toast('❄️ Freeze Ray!', 'Cryo pulse chilled nearby targets!');
  } else if (featureId === 'fireworks_drop') {
    const drop = origin.clone().addScaledVector(fwd, 10);
    drop.y += 14;
    g.fx?.burst?.(drop, 40, 0xffd84d, 18, 1.1, 1, 0.6, 2);
    g.fx?.burst?.(drop.clone().add(new THREE.Vector3(3, 2, -2)), 32, 0x5fe9ff, 16, 1.0, 1, 0.6, 2);
    g.inv.bricks += 250;
    g.toast('🎆 Fireworks & Supply Drop!', '+250 bricks dropped with celebratory burst!');
  } else if (featureId === 'friendly_mech') {
    const sp = origin.clone().addScaledVector(fwd, 10);
    sp.y = safeSurfaceY(sp.x, sp.z, 2.2);
    const mech = g.addRig(makeKit('hauler', (Math.random() * 1e6) | 0), sp, P.yaw, 'folk');
    if (mech) { mech.name = '🤖 Friendly Mech Companion'; mech.mine = true; }
    g.toast('🤖 Friendly Mech Deployed!', 'Press E to pilot your ally!');
  } else {
    g.fx?.burst?.(origin.clone().addScaledVector(fwd, 14), 28, 0xa8ff4f, 14, 0.9, 1, 0.55, 2);
    g.toast(`${spec.icon} ${spec.name}`, 'Sandbox feature triggered!');
  }
  play('win');
  focusGame();
  return { ok: true, featureId, fallback: true };
}

window.EB_LAB = {
  CITY_STYLES,
  MEGA_CITIES,
  OMR_ZONES,
  COSMOS_PLANETS,
  CRAZY_FEATURES,
  get brickLodNear() { return g.spaceFlight?.brickLodNear || null; },
  get1to1Stats: () => {
    const lod = g.spaceFlight?.brickLodNear;
    const mw = g.spaceFlight?.megaWorld;
    const dc = g.spaceFlight?.getDrawCallStats?.() || {};
    return {
      ...(lod ? lod.getStats() : { activeBricks: 0, activeStuds: 0, promotedBuildings: 0, drawCalls: 0 }),
      macroHiddenBuildings: mw?._hiddenBuildings?.size || 0,
      macroHiddenLandmarks: mw?._hiddenLandmarks?.size || 0,
      megaWorldSource: mw?.source || 'none',
      megaWorldBuildings: mw?.buildings?.length || 0,
      cosmosDrawCalls: dc.totalDrawCalls ?? 0,
      combinedDrawCalls: dc.combinedDrawCalls ?? ((dc.totalDrawCalls ?? 0) + (lod ? lod.getStats().drawCalls : 0)),
    };
  },
  applyCityStyle,
  teleportToMegaCity,
  teleportToZone,
  travelToPlanet,
  runExperiment,
  runCrazyFeature,
  applyGameMode,
  spawnAllOmrZones: async () => {
    for (const zk of Object.keys(OMR_ZONES)) await spawnZoneOmrSets(zk);
    return spawnedOmrRigs.size;
  },
  getSpawnedOmrCount: () => spawnedOmrRigs.size,
  toggleTouchUI,
  MINIFIG_PRESETS,
  equipAdultMinifig,
  openWardrobe: () => openWardrobe(),
  openTestArena100,
  launchArenaScenario,
};

// ============================================================================
// Co-op Room UI
// ============================================================================
setupRooms(session);
if (room) {
  $('room').hidden = true;
  $('local').textContent = 'Back to solo';
  $('online').textContent = (session.localOnly ? 'Local room ' : 'Network room ') + room + ' · Temporary world';
  document.querySelector('[data-m="new"]').hidden = true;
}

const BL = ['chalk', 'tomato', 'tangerine', 'sunflower', 'meadow', 'lagoon', 'cobalt', 'plum', 'bubblegum', 'mint', 'fog', 'slate', 'coal', 'timber', 'plank', 'dune', 'stone', 'window', 'lamp', 'neonRose', 'neonMint', 'glowCrystal'].map(n => ID[n]);

// P0 CE Browser (WKWebView) Focus Fix: NEVER require pointer lock!
// Keep canvas & window focused after ANY HUD click and support smooth drag-look + direct clicks!
const focusGame = () => {
  try {
    const ae = document.activeElement;
    if (ae && ae !== $('c') && !['INPUT', 'SELECT', 'TEXTAREA'].includes(ae.tagName)) ae.blur();
    window.focus();
    $('c').focus({ preventScroll: true });
  } catch {}
};
const lock = () => {
  focusGame();
  if (touchDevice || touch) return;
  // Always enable freeLook fallback so WKWebView / CE Browser NEVER blocks input if pointerLock isn't granted
  g.freeLook = false;
  try {
    if (typeof $('c').requestPointerLock === 'function') {
      const p = $('c').requestPointerLock();
      if (p && typeof p.catch === 'function') p.catch(() => { g.freeLook = true; });
    }
  } catch {
    g.freeLook = true;
  }
};
const unlock = () => { try { document.exitPointerLock?.(); } catch {} };

// Blur HUD buttons cleanly after click so Space/WASD NEVER stay trapped on a button!
$('hud')?.addEventListener('click', e => {
  if (started && !bench.open && !labOpen && !wardrobeOpen && !map && $('menu').hidden && e.target.closest('button')) {
    setTimeout(focusGame, 0);
  }
});

const thumbs = t => touch && t
  ? t.replace('the workbench with B,', 'the workbench with the Build button,')
      .replace('anyone with E', 'anyone: walk up and tap the yellow button')
      .replace('3 selects the cannon', 'The third button at the bottom fires the cannon')
  : t;

const toastEl = $('toasts');
g.on('toast', (a, b) => {
  b = thumbs(b);
  const d = document.createElement('div');
  d.innerHTML = `<b>${esc(a)}</b>${b ? `<span>${esc(b)}</span>` : ''}`;
  toastEl.append(d);
  while (toastEl.children.length > 3) toastEl.firstChild.remove();
  setTimeout(() => d.remove(), 5200);
});
g.on('fall', w => { $('fall').hidden = false; $('fallw').textContent = w; });
g.on('revive', () => {
  $('fall').hidden = true;
  P.pos.y = Math.max(P.pos.y, safeSurfaceY(P.pos.x, P.pos.z, 0.8));
  antiBurialTicks = 40;
});
g.on('rig', r => {
  letGo();
  hot();
  help();
  if (!r) return;
  const meta = VEHICLE_MODE_META[r.vehicleMode] || VEHICLE_MODE_META.ground;
  if (touch) {
    g.toast(`${meta.icon} ${r.name}`, r.vehicleMode === 'plane'
      ? 'Left thumb rolls & banks · Hold Jump to rotate off runway & climb!'
      : r.vehicleMode === 'helicopter' || r.vehicleMode === 'starship'
        ? 'Left thumb steers · Jump & Down climb/dive · Boost to Warp'
        : r.vehicleMode === 'submarine'
          ? 'Left thumb steers · Down dives underwater · Jump surfaces'
          : 'Left thumb drives · Hold Boost to speed up · Tap Get out to leave');
  } else {
    g.toast(`${meta.icon} ${r.name} (${meta.label})`, meta.controls);
  }
});
g.on('bench', () => { lock(); hot(); });

// ============================================================================
// INFINITE INVENTORY (I / Tab) & 9-SLOT HOTBAR (1–9) + LIVE BOMBS, GUNS & TOOLS
// Thin shell ready for Blood WASM `eb_rt_inv_*` exports with full live action!
// ============================================================================
const INV_CATS = [
  { id: 'guns',       name: '🔫 Pistols & Guns (16)' },
  { id: 'explosives', name: '🧨 Explosives' },
  { id: 'tools',      name: '🔧 Tools (4)' },
  { id: 'bricks',     name: '🧱 Bricks & Parts' },
  { id: 'opensets',   name: '✈️ Open Sets (2.8k)' },
  { id: 'collected',  name: '📦 Collected' },
];
const INV_ITEMS = [
  // 8 Explosives & Bombs
  { id: 'dynamite',       cat: 'explosives', icon: '🧨', name: 'Dynamite Stick',      desc: 'Throwable sparking-fuse blast stick',        col: 0xd8402b, mode: 'bomb', r: 4.5, dmg: 38, fuse: 1.4 },
  { id: 'c4',             cat: 'explosives', icon: '💣', name: 'Remote C4 Charge',    desc: 'Sticks to any wall/rig — [G] detonates!',    col: 0x2c333b, mode: 'c4',   r: 6.4, dmg: 58 },
  { id: 'tnt',            cat: 'explosives', icon: '📦', name: 'TNT Crate',           desc: 'Heavy explosive LEGO TNT crate (chain!)',    col: 0xc92c22, mode: 'bomb', r: 6.2, dmg: 52, fuse: 2.0 },
  { id: 'cluster',        cat: 'explosives', icon: '💥', name: 'Cluster Brick Bomb',  desc: 'Splits mid-air into 6 bouncing sub-bombs',   col: 0xf0801f, mode: 'bomb', r: 3.8, dmg: 30, fuse: 1.1, cluster: 6 },
  { id: 'seismic',        cat: 'explosives', icon: '🌋', name: 'Seismic Crater Bomb', desc: 'Massive deep shockwave LEGO crater!',        col: 0x6e3fa8, mode: 'bomb', r: 9.2, dmg: 85, fuse: 1.7 },
  { id: 'depth',          cat: 'explosives', icon: '🌊', name: 'Tsunami Depth Charge',desc: 'Blasts water & triggers LEGO harbor waves',  col: 0x149a9c, mode: 'bomb', r: 6.8, dmg: 50, fuse: 1.3, tsunami: true },
  { id: 'thermite',       cat: 'explosives', icon: '🔥', name: 'Lava/Thermite Bomb',  desc: 'Melts bricks into glowing molten lava!',     col: 0xff5a1a, mode: 'bomb', r: 5.5, dmg: 60, fuse: 1.2, lava: true },
  { id: 'vortex',         cat: 'explosives', icon: '🌀', name: 'Vortex Implosion',    desc: 'Pulls loose bricks & monsters inward!',      col: 0x5fe9ff, mode: 'bomb', r: 7.4, dmg: 68, fuse: 1.6, vortex: true },
  // 16 Pistols, Rifles, Heavy Guns & Melee Weapons!
  { id: 'pistol_dual',    cat: 'guns',       icon: '🔫', name: 'Dual LEGO Pistols',   desc: 'Fast snappy akimbo brick pistols!',          col: 0x262b33, mode: 'gun',  cd: 0.13, spd: 96,  dmg: 22,  r: 0,   beamCol: 0xffe066, pistol: true },
  { id: 'revolver',       cat: 'guns',       icon: '🤠', name: 'Six-Shooter Revolver',desc: 'Heavy cowboy pistol with big knockback!',    col: 0x8f979e, mode: 'gun',  cd: 0.28, spd: 112, dmg: 46,  r: 1.4, beamCol: 0xffb833, pistol: true },
  { id: 'plasma_pistol',  cat: 'guns',       icon: '🔋', name: 'Plasma Pistol',       desc: 'Rapid glowing cyan sci-fi sidearm!',         col: 0x1a5da8, mode: 'gun',  cd: 0.15, spd: 105, dmg: 28,  r: 1.6, beamCol: 0x5fe9ff, pistol: true },
  { id: 'shotgun',        cat: 'guns',       icon: '💥', name: '8-Stud Shotgun',      desc: 'Devastating 8-pellet brick blast cone!',     col: 0x3b2c24, mode: 'gun',  cd: 0.46, spd: 86,  dmg: 16,  r: 0,   beamCol: 0xff9a3d, spread: 8, scatter: 0.11 },
  { id: 'minigun',        cat: 'guns',       icon: '🔥', name: '6-Barrel Minigun',    desc: '20 rounds/sec blistering stud storm!',       col: 0x2c333b, mode: 'gun',  cd: 0.05, spd: 100, dmg: 14,  r: 0,   beamCol: 0xffd84d, scatter: 0.045 },
  { id: 'sniper',         cat: 'guns',       icon: '🎯', name: 'Rail Sniper Rifle',   desc: 'Instant piercing 120-dmg monster beam!',     col: 0x1f3a44, mode: 'ray',  cd: 0.55, dmg: 120, r: 2.2, beamCol: 0x9bff4f },
  { id: 'flamethrower',   cat: 'guns',       icon: '🌋', name: 'Brick Flamethrower',  desc: 'Roaring 3D LEGO fire & volumetric smoke!',   col: 0xd8402b, mode: 'flame',cd: 0.06, spd: 42,  dmg: 15,  r: 2.6, beamCol: 0xff5a14 },
  { id: 'plasma_blade',   cat: 'guns',       icon: '⚔️', name: 'Master Plasma Blade', desc: 'Wide shockwave sword slashing hordes!',      col: 0x5fe9ff, mode: 'melee',cd: 0.24, dmg: 65,  r: 6.5, beamCol: 0x5fe9ff },
  { id: 'studshooter',    cat: 'guns',       icon: '🟡', name: 'Rapid Stud-Shooter',  desc: 'Fast 10/s glowing ABS stud bolts',           col: 0x3b424d, mode: 'gun',  cd: 0.10, spd: 88,  dmg: 16,  r: 0,   beamCol: 0xffe066 },
  { id: 'cannon',         cat: 'guns',       icon: '💣', name: 'Heavy Brick Cannon',  desc: 'High-impulse explosive brick shells',        col: 0x262b31, mode: 'gun',  cd: 0.42, spd: 72,  dmg: 44,  r: 3.6, beamCol: 0xff8a3d },
  { id: 'rocketlauncher', cat: 'guns',       icon: '🚀', name: 'Rocket Launcher',     desc: 'Smoking missile that carves craters',        col: 0x2d6a3e, mode: 'gun',  cd: 0.56, spd: 66,  dmg: 62,  r: 5.4, beamCol: 0xff5a1a },
  { id: 'railgun',        cat: 'guns',       icon: '⚡', name: '500 m/s Railgun',     desc: 'Instant hyper-velocity plasma rail beam!',   col: 0x1e5aa8, mode: 'ray',  cd: 0.45, dmg: 78,  r: 4.0, beamCol: 0x5fe9ff },
  { id: 'laser',          cat: 'guns',       icon: '🔴', name: 'Thermal Laser',       desc: 'Continuous red beam slicing LEGO bricks',    col: 0xa82020, mode: 'ray',  cd: 0.11, dmg: 26,  r: 2.0, beamCol: 0xff3344 },
  { id: 'cryo',           cat: 'guns',       icon: '❄️', name: 'Cryo Freeze-Ray',     desc: 'Freezes terrain & monsters into ice!',       col: 0x7fd8f5, mode: 'ray',  cd: 0.18, dmg: 20,  r: 2.4, beamCol: 0xa9dcf0, freeze: true },
  { id: 'watercannon',    cat: 'guns',       icon: '💦', name: 'Obsidian Water-Gun',  desc: 'High-pressure aqua jet blasting targets',    col: 0x1a7fc4, mode: 'gun',  cd: 0.14, spd: 58,  dmg: 16,  r: 1.8, beamCol: 0x45d2ff },
  { id: 'microblaster',   cat: 'guns',       icon: '✨', name: '3.1x Micro Blaster',  desc: 'Triple-spread supercharged wonder bolts!',   col: 0xf6b91c, mode: 'gun',  cd: 0.20, spd: 94,  dmg: 28,  r: 2.2, beamCol: 0xff62c8, spread: 3 },
  // 4 Tools
  { id: 'hammer',         cat: 'tools',      icon: '🔨', name: 'Dismantler',          desc: 'Pops bricks straight into your inventory!',  col: 0x8f979c, mode: 'native', native: 'hammer' },
  { id: 'brick',          cat: 'tools',      icon: '🧱', name: 'Quick Brick',       desc: 'Snap solid ABS bricks into place',    col: 0xd8402b, mode: 'native', native: 'brick' },
  { id: 'ultrahand',      cat: 'tools',      icon: '🧲', name: 'Ultrahand Grab',      desc: 'Click to lift rigs/bricks, click to fling!', col: 0x35d07f, mode: 'ultrahand' },
  { id: 'paintwand',      cat: 'tools',      icon: '🎨', name: 'Material Paint Wand', desc: 'Repaint bricks & cycle 16 real materials!',  col: 0x9b5de5, mode: 'paint' },
  // Bricks, Food & Doors
  { id: 'brick_red',      cat: 'bricks',     icon: '🧱', name: 'Tomato 2x4 Brick',    desc: 'Classic red ABS LEGO brick',             col: 0xcf3f2c, mode: 'block', blockId: ID.tomato },
  { id: 'brick_gold',     cat: 'bricks',     icon: '🟡', name: 'Sunflower Brick',     desc: 'Bright yellow ABS brick',                col: 0xf2b72a, mode: 'block', blockId: ID.sunflower },
  { id: 'brick_glass',    cat: 'bricks',     icon: '🪟', name: 'Window / Glass Wall', desc: 'Translucent LEGO window block',          col: 0x7cc7dd, mode: 'block', blockId: ID.window },
  { id: 'brick_door',     cat: 'bricks',     icon: '🚪', name: 'Oak Door / Timber',   desc: 'Wooden doorway & frame timber',          col: 0x7b4c2a, mode: 'block', blockId: ID.timber },
  { id: 'brick_apple',    cat: 'bricks',     icon: '🍎', name: 'LEGO Apple / Food',   desc: 'Collectible red food brick (heals +15 HP!)', col: 0xe63422, mode: 'food' },
  { id: 'brick_glow',     cat: 'bricks',     icon: '💎', name: 'Glow Crystal Brick',  desc: 'Luminous cyan power brick',              col: 0x59e6ff, mode: 'block', blockId: ID.glowCrystal },
  { id: 'brick_25k',      cat: 'bricks',     icon: '📚', name: 'All 25,235 Bricks',   desc: 'Open full 25,235 brick library in Workbench',col: 0x149a9c, mode: 'open_tab', tab: 'library' },
  // Open Sets Quick Spawn
  { id: 'set_plane',      cat: 'opensets',   icon: '✈️', name: 'Spawn OMR Plane',     desc: 'Instant real 3D LDraw plane on runway!',     col: 0x2358b8, mode: 'exp', exp: 'omr_plane' },
  { id: 'set_car',        cat: 'opensets',   icon: '🚔', name: 'Spawn OMR Car',       desc: 'Instant real 3D Police / Tow Truck!',        col: 0x1e355e, mode: 'exp', exp: 'omr_car' },
  { id: 'set_xwing',      cat: 'opensets',   icon: '🛸', name: 'Spawn OMR X-Wing',    desc: 'Instant real 3D Starfighter (#7140-1)!',     col: 0xd8402b, mode: 'exp', exp: 'omr_xwing' },
  { id: 'set_rocket',     cat: 'opensets',   icon: '🚀', name: 'Spawn Orbital Rocket',desc: 'Boardable Multi-Stage Saturn-V Rocket!',     col: 0xf1eee6, mode: 'exp', exp: 'rocket' },
  { id: 'set_browse',     cat: 'opensets',   icon: '📦', name: 'Browse 2,869 Sets',   desc: 'Open complete 2,869 Rebrickable + 40 OMR',   col: 0xf0801f, mode: 'open_tab', tab: 'opensets' },
];
const INV_MAP = Object.fromEntries(INV_ITEMS.map(x => [x.id, x]));

const hotbarSlots = ['pistol_dual', 'shotgun', 'minigun', 'rocketlauncher', 'flamethrower', 'dynamite', 'c4', 'hammer', 'brick'];
let activeSlot = 0;
let activeInvTab = 'guns';
const invCollected = { bricks: 0, metal: 0, pellets: 0, crystal: 0, apples: 0, doors: 0, targets: 0 };
let lastInvSnap = { bricks: g.inv.bricks, metal: g.inv.metal, pellets: g.inv.pellets, crystal: g.inv.crystal };
const liveBombs = [];
const plantedC4 = [];
const explosiveBarrels = [];
let barrelsSpawned = false;
let invFireCd = 0;
let ultraGrabRig = null;

function getActiveInvItem() { return INV_MAP[hotbarSlots[activeSlot]] || INV_MAP.hammer; }

function updateHeldHandVisual() {
  const hs = P.man?.handSlot;
  if (!hs) return;
  while (hs.children.length) {
    const ch = hs.children.pop();
    ch.geometry?.dispose?.();
  }
  const it = getActiveInvItem();
  if (!it) return;
  const mat = new THREE.MeshStandardMaterial({ color: it.col || 0x444c54, roughness: 0.25, metalness: 0.15 });
  let mesh;
  if (it.mode === 'bomb' || it.mode === 'c4') {
    mesh = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.85, 10), mat);
    mesh.rotation.x = Math.PI * 0.35;
  } else if (it.pistol) {
    // Crisp L-shaped LEGO Pistol (grip + barrel + muzzle tip!)
    const grp = new THREE.Group();
    const grip = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.44, 0.22), mat);
    const barrel = new THREE.Mesh(new THREE.BoxGeometry(0.20, 0.22, 0.78), mat);
    barrel.position.set(0, 0.18, 0.28);
    const tip = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.16, 8).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: it.beamCol || 0xffe066 }));
    tip.position.set(0, 0.18, 0.68);
    grp.add(grip, barrel, tip);
    mesh = grp;
  } else if (it.mode === 'melee') {
    const grp = new THREE.Group();
    const hilt = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.45, 8), mat);
    const blade = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.09, 2.2, 8), new THREE.MeshBasicMaterial({ color: it.beamCol || 0x5fe9ff }));
    blade.position.y = 1.25;
    grp.add(hilt, blade);
    grp.rotation.x = 0.65;
    mesh = grp;
  } else if (it.mode === 'gun' || it.mode === 'ray' || it.mode === 'flame') {
    mesh = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.32, 1.35), mat);
    mesh.position.z = 0.42;
  } else {
    mesh = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.32, 0.55), mat);
  }
  hs.add(mesh);
}

function selectHotbarSlot(idx) {
  activeSlot = clamp(idx | 0, 0, hotbarSlots.length - 1);
  const it = getActiveInvItem();
  if (it.mode === 'native') {
    g.tool = it.native;
  } else if (it.mode === 'block') {
    g.block = it.blockId;
    g.tool = 'brick';
  } else {
    g.tool = 'inv_custom';
  }
  if (wasmReady && typeof engine.eb_rt_inv_select === 'function') {
    try { engine.eb_rt_inv_select(activeSlot | 0); } catch {}
  }
  updateHeldHandVisual();
  hot();
}

function syncCollectedCounters() {
  for (const k of ['bricks', 'metal', 'pellets', 'crystal']) {
    const cur = g.inv[k] || 0;
    if (cur > lastInvSnap[k]) {
      const diff = cur - lastInvSnap[k];
      invCollected[k] += diff;
      if (wasmReady && typeof engine.eb_rt_inv_add === 'function') {
        try { engine.eb_rt_inv_add(k === 'bricks' ? 0 : 1, diff | 0); } catch {}
      }
    }
    lastInvSnap[k] = g.inv[k];
  }
}

function explodeAt(pos, item) {
  const r = item.r || 4.8;
  g.explode(pos.clone(), r, item.dmg || 42, null);
  monsters.blast(pos, r * 1.45, (item.dmg || 42) * 1.35);
  g.fx.boom(pos, r * 0.85);
  play('boom');
  g.shake = Math.max(g.shake || 0, Math.min(0.85, r * 0.08));
  if (item.tsunami && g.creative) startWave(pos, 15);
  if (item.lava) {
    const bx = Math.round(pos.x), bz = Math.round(pos.z);
    for (let dx = -2; dx <= 2; dx++) for (let dz = -2; dz <= 2; dz++) {
      if (dx * dx + dz * dz <= 5) {
        const ty = g.world.topAt(bx + dx, bz + dz);
        g.world.set(bx + dx, ty, bz + dz, ID.lava);
      }
    }
  }
  if (item.vortex) {
    for (const rig of g.rigs) {
      if (!rig.alive || rig.vehicleMode === 'structure') continue;
      const d = pos.clone().sub(rig.body.p);
      if (d.length() < 26 && d.length() > 1) rig.body.v.add(d.normalize().multiplyScalar(18));
    }
  }
  if (item.cluster) {
    for (let i = 0; i < item.cluster; i++) {
      const a = (i / item.cluster) * Math.PI * 2;
      spawnThrownBomb({ ...item, cluster: 0, r: 3.0, dmg: 24, fuse: 0.75 }, pos.clone().add(new THREE.Vector3(0, 1.2, 0)), new THREE.Vector3(Math.cos(a) * 11, 9 + Math.random() * 4, Math.sin(a) * 11));
    }
  }
}

function spawnThrownBomb(item, startPos, vel) {
  const m = new THREE.Mesh(
    item.mode === 'c4' ? new THREE.BoxGeometry(0.65, 0.28, 0.50) : new THREE.CylinderGeometry(0.24, 0.24, 0.95, 10),
    new THREE.MeshPhysicalMaterial({ color: item.col, roughness: 0.22, clearcoat: 0.8, emissive: item.mode === 'c4' ? 0x220000 : 0x331100 })
  );
  m.position.copy(startPos);
  g.view.scene.add(m);
  if (item.mode === 'c4') {
    const rec = { item, mesh: m, pos: startPos.clone(), vel: vel.clone(), stuck: false, t: 0 };
    plantedC4.push(rec);
    updateC4Badge();
  } else {
    liveBombs.push({ item, mesh: m, pos: startPos.clone(), vel: vel.clone(), fuse: item.fuse || 1.5 });
  }
  play('click');
}

function updateC4Badge() {
  const el = $('c4det');
  if (!el) return;
  el.hidden = plantedC4.length === 0;
  if (plantedC4.length) el.textContent = `💣 [G] Detonate C4 (${plantedC4.length})`;
}

function detonateAllC4() {
  if (!plantedC4.length) return;
  const list = plantedC4.splice(0);
  updateC4Badge();
  list.forEach((c4, idx) => {
    setTimeout(() => {
      g.view.scene.remove(c4.mesh);
      c4.mesh.geometry?.dispose?.();
      explodeAt(c4.pos, c4.item);
    }, idx * 90);
  });
}
$('c4det')?.addEventListener('click', e => { e.currentTarget.blur(); detonateAllC4(); focusGame(); });

function useActiveInventoryItem() {
  if (P.rig || invFireCd > 0) return;
  const it = getActiveInvItem();
  if (!it || it.mode === 'native' || it.mode === 'block') return;
  const dir = new THREE.Vector3(Math.sin(P.yaw) * Math.cos(P.pitch), Math.sin(P.pitch), Math.cos(P.yaw) * Math.cos(P.pitch)).normalize();
  const eye = P.pos.clone().add(new THREE.Vector3(0, 3.8, 0));

  if (it.mode === 'food') {
    P.hp = Math.min(100, P.hp + 15);
    invCollected.apples++;
    play('win');
    g.toast('🍎 Crunch!', '+15 HP restored · Infinite Apple Bag');
    invFireCd = 0.45;
    return;
  }
  if (it.mode === 'ultrahand') {
    if (ultraGrabRig && ultraGrabRig.alive) {
      ultraGrabRig.body.v.copy(dir).multiplyScalar(28).add(new THREE.Vector3(0, 8, 0));
      g.toast('🧲 Flung!', `${ultraGrabRig.name} launched!`);
      ultraGrabRig = null;
      play('snap');
    } else {
      const target = findBoardableRig(22);
      if (target) {
        ultraGrabRig = target;
        g.toast('🧲 Ultrahand Grabbed!', `Holding ${target.name} — click again to fling!`);
        play('click');
      } else {
        g.toast('🧲 Ultrahand', 'Look near a vehicle or build (<=22 studs) and click to lift!');
      }
    }
    invFireCd = 0.35;
    return;
  }
  if (it.mode === 'paint') {
    const hit = g.world.ray(eye, dir, 40);
    if (hit) {
      const nextCol = BL[(BL.indexOf(g.block) + 1) % BL.length];
      g.block = nextCol;
      for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) {
        if (g.world.get(hit.x + dx, hit.y, hit.z + dz)) g.world.set(hit.x + dx, hit.y, hit.z + dz, nextCol);
      }
      g.fx.burst(new THREE.Vector3(hit.x + 0.5, hit.y * H + 0.5, hit.z + 0.5), 10, colorOf(nextCol).getHex(), 6, 0.4, 0, 0.4, 8);
      play('click');
    }
    invFireCd = 0.18;
    return;
  }
  if (it.mode === 'bomb' || it.mode === 'c4') {
    spawnThrownBomb(it, eye.clone().addScaledVector(dir, 1.8), dir.clone().multiplyScalar(26).add(new THREE.Vector3(0, 5.5, 0)));
    invFireCd = 0.34;
    return;
  }
  if (it.mode === 'melee') {
    P.man.act = 1;
    const hitCenter = eye.clone().addScaledVector(dir, 3.2);
    const hits = monsters.blast(hitCenter, it.r || 6.5, it.dmg || 65);
    for (const m of [...g.foes]) if (m.pos.distanceTo(hitCenter) < 6.5) g.knock(m, it.dmg || 65, dir, P);
    g.fx.burst(hitCenter, 16, it.beamCol || 0x5fe9ff, 12, 0.32, 1, 0.42, 4);
    play(hits ? 'snap' : 'click');
    invFireCd = it.cd || 0.24;
    return;
  }
  if (it.mode === 'flame') {
    P.aimT = 0.45;
    const muzzle = eye.clone().addScaledVector(dir, 1.6);
    g.brickFx?.emitRocketPlume(muzzle, dir.clone().negate(), P.vel, 20, 0.85, false);
    const hitPt = eye.clone().addScaledVector(dir, 9.5);
    monsters.blast(hitPt, 5.2, it.dmg || 15);
    for (const m of [...g.foes]) if (m.pos.distanceTo(hitPt) < 5.5) g.knock(m, it.dmg || 15, dir, P);
    invFireCd = it.cd || 0.06;
    return;
  }
  if (it.mode === 'ray') {
    P.aimT = 0.55;
    const wHit = g.world.ray(eye, dir, 160);
    const mHit = monsters.hitRay(eye, dir, wHit ? wHit.t : 160, it.dmg || 68);
    const end = mHit ? mHit.point : (wHit ? eye.clone().addScaledVector(dir, wHit.t) : eye.clone().addScaledVector(dir, 110));
    for (let s = 2; s < eye.distanceTo(end); s += 2.4) {
      g.fx.add(1, eye.clone().addScaledVector(dir, s), new THREE.Vector3(0, 0, 0), 0.14, 0.42, new THREE.Color(it.beamCol).multiplyScalar(2.4), 0, 0);
    }
    if (mHit) {
      g.brickFx?.emitCrashSparks(end, 16, 0.65);
      invCollected.targets++;
    } else if (wHit) {
      if (it.freeze) {
        for (let dx = -2; dx <= 2; dx++) for (let dy = -1; dy <= 1; dy++) for (let dz = -2; dz <= 2; dz++) {
          if (dx * dx + dz * dz <= 5 && g.world.get(wHit.x + dx, wHit.y + dy, wHit.z + dz)) g.world.set(wHit.x + dx, wHit.y + dy, wHit.z + dz, ID.ice);
        }
        play('click');
      } else {
        explodeAt(end, { r: it.r, dmg: it.dmg });
      }
      invCollected.targets++;
    }
    play('click');
    invFireCd = it.cd || 0.25;
    return;
  }
  if (it.mode === 'gun') {
    P.aimT = 0.55;
    P.man.act = 0.5;
    const shots = it.spread || 1;
    const sc = it.scatter || (shots > 1 ? 0.06 : 0.012);
    const muzzle = eye.clone().addScaledVector(dir, 1.5);
    g.fx.add(1, muzzle, dir.clone().multiplyScalar(5), 0.09, it.pistol ? 0.42 : 0.58, new THREE.Color(it.beamCol || 0xffe066).multiplyScalar(2.8), -0.5, 0);
    for (let k = 0; k < shots; k++) {
      const sd = dir.clone();
      sd.x += (Math.random() - 0.5) * sc * 2;
      sd.y += (Math.random() - 0.5) * sc * 1.4;
      sd.z += (Math.random() - 0.5) * sc * 2;
      sd.normalize();
      liveBombs.push({
        item: { ...it, fuse: 2.0 },
        isBolt: true,
        pos: muzzle.clone(),
        vel: sd.multiplyScalar(it.spd || 85),
        fuse: 2.0,
        mesh: (() => {
          const b = new THREE.Mesh(new THREE.SphereGeometry(it.r > 3 ? 0.34 : 0.22, 8, 8), new THREE.MeshBasicMaterial({ color: it.beamCol || 0xffe066 }));
          b.position.copy(muzzle);
          g.view.scene.add(b);
          return b;
        })(),
      });
    }
    play('click');
    invFireCd = it.cd || 0.16;
  }
}

function updateInventoryProjectiles(dt) {
  if (invFireCd > 0) invFireCd -= dt;
  if (I.fire && !P.rig && started && !paused && !bench.open && !invOpen && !labOpen && !wardrobeOpen) {
    const it = getActiveInvItem();
    if (it && it.mode !== 'native' && it.mode !== 'block') useActiveInventoryItem();
  }
  if (ultraGrabRig && ultraGrabRig.alive && !P.rig) {
    const dir = new THREE.Vector3(Math.sin(P.yaw) * Math.cos(P.pitch), Math.sin(P.pitch), Math.cos(P.yaw) * Math.cos(P.pitch)).normalize();
    const holdPt = P.pos.clone().add(new THREE.Vector3(0, 4.5, 0)).addScaledVector(dir, 11);
    ultraGrabRig.body.p.lerp(holdPt, Math.min(1, dt * 8));
    ultraGrabRig.body.v.set(0, 0, 0);
  }
  for (let i = liveBombs.length - 1; i >= 0; i--) {
    const b = liveBombs[i];
    b.fuse -= dt;
    if (!b.isBolt) b.vel.y -= 24 * dt;
    b.pos.addScaledVector(b.vel, dt);
    b.mesh.position.copy(b.pos);
    b.mesh.rotation.x += dt * 7;
    if (!b.isBolt && Math.random() < 0.6) g.fx.add(1, b.pos.clone(), new THREE.Vector3(0, 3, 0), 0.16, 0.35, new THREE.Color(0xffb833).multiplyScalar(2), 0, 0);
    const hitSolid = g.world.solid(Math.floor(b.pos.x), Math.floor(b.pos.y / H), Math.floor(b.pos.z));
    // Direct hit check against ALL LEGO Monsters, Raiders & Hostile Rigs!
    let hitTarget = null;
    if (b.isBolt) {
      const bDir = b.vel.clone().normalize();
      hitTarget = monsters.hitPoint(b.pos, b.item.r > 2 ? 1.1 : 0.65, b.item.dmg || 20, bDir);
      if (!hitTarget) {
        for (const f of [...g.foes]) {
          if (f.pos.distanceTo(b.pos) < 2.2) { g.knock(f, b.item.dmg || 20, bDir, P); hitTarget = f; break; }
        }
      }
      if (!hitTarget) {
        for (const r of [...g.rigs]) {
          if (r !== P.rig && r.alive && r.body.p.distanceTo(b.pos) < r.rad + 0.8) { r.hurt(b.pos, b.item.dmg || 20, 2.0, P); hitTarget = r; break; }
        }
      }
      if (hitTarget) invCollected.targets++;
    }
    if (hitSolid && !b.isBolt) {
      b.pos.y += 0.4;
      b.vel.multiplyScalar(-0.35);
      b.vel.y = Math.abs(b.vel.y) * 0.6;
    }
    if (b.fuse <= 0 || (b.isBolt && (hitSolid || hitTarget))) {
      g.view.scene.remove(b.mesh);
      b.mesh.geometry?.dispose?.();
      liveBombs.splice(i, 1);
      if (b.item.r > 0) explodeAt(b.pos, b.item);
      else g.fx.burst(b.pos, 8, b.item.beamCol || 0xffe066, 7, 0.4, 1, 0.4, 6);
    }
  }
  for (const c4 of plantedC4) {
    c4.t += dt;
    if (!c4.stuck) {
      c4.vel.y -= 24 * dt;
      c4.pos.addScaledVector(c4.vel, dt);
      if (g.world.solid(Math.floor(c4.pos.x), Math.floor(c4.pos.y / H), Math.floor(c4.pos.z))) {
        c4.stuck = true;
        c4.vel.set(0, 0, 0);
        play('click');
      }
      c4.mesh.position.copy(c4.pos);
    }
  }
}

function renderInventoryUI() {
  const tabs = $('invtabs'), grid = $('invgrid');
  if (!tabs || !grid) return;
  tabs.innerHTML = INV_CATS.map(c => `<button type="button" data-invtab="${c.id}" aria-pressed="${activeInvTab === c.id}">${c.name}</button>`).join('');
  if (activeInvTab === 'collected') {
    grid.innerHTML = [
      ['🧱 Bricks Dismantled / Collected', `${g.creative ? "∞" : g.inv.bricks} (+${invCollected.bricks} collected)`],
      ['⚙️ Metal Ore Collected', `${invCollected.metal}`],
      ['🔮 Pellets Collected', `${invCollected.pellets}`],
      ['💎 Glow Crystals Collected', `${invCollected.crystal}`],
      ['🍎 Apples / Food Consumed', `${invCollected.apples}`],
      ['🎯 Targets Blasted', `${invCollected.targets}`],
    ].map(([k, v]) => `<div class="inv-card"><b>${k}</b><span class="inv-qty">${v}</span></div>`).join('');
  } else {
    const items = INV_ITEMS.filter(x => x.cat === activeInvTab && (g.creative || (x.mode !== 'exp' && !x.tsunami)));
    const curId = hotbarSlots[activeSlot];
    grid.innerHTML = items.map(it => {
      const slotIdx = hotbarSlots.indexOf(it.id);
      const badge = [slotIdx >= 0 ? 'Slot ' + (slotIdx + 1) : '', g.creative ? '∞ Unlimited' : it.mode === 'block' || it.id === 'brick' ? g.inv.bricks + ' bricks' : ''].filter(Boolean).join(' · ');
      return `<button type="button" class="inv-card" data-invitem="${it.id}" aria-pressed="${curId === it.id}"><b>${it.icon} ${esc(it.name)}</b><small>${esc(it.desc)}</small><span class="inv-qty">${badge}</span></button>`;
    }).join('');
  }
  if ($('invslot-info')) $('invslot-info').textContent = `Active Hotbar Slot ${activeSlot + 1} (${getActiveInvItem()?.name}) · Click any item to equip · [G] detonates C4`;
  if ($('invcollected')) $('invcollected').textContent = `${g.creative ? "∞" : g.inv.bricks} bricks · +${invCollected.bricks} picked up`;
}

function openInventory() {
  closeLab(); closeWardrobe();
  invOpen = true;
  letGo(); unlock();
  renderInventoryUI();
  if ($('invpanel')) $('invpanel').hidden = false;
}
function closeInventory() {
  invOpen = false;
  if ($('invpanel')) $('invpanel').hidden = true;
}
function toggleInventory() {
  if (invOpen) { closeInventory(); lock(); focusGame(); }
  else openInventory();
}
$('invbtn')?.addEventListener('click', e => { e.currentTarget.blur(); if (started) toggleInventory(); });
$('invclose')?.addEventListener('click', e => { e.currentTarget.blur(); closeInventory(); lock(); focusGame(); });
$('invpanel')?.addEventListener('click', e => {
  const tab = e.target.closest('[data-invtab]');
  if (tab) { tab.blur(); activeInvTab = tab.dataset.invtab; renderInventoryUI(); return; }
  const btn = e.target.closest('[data-invitem]');
  if (!btn) return;
  btn.blur();
  const it = INV_MAP[btn.dataset.invitem];
  if (!it) return;
  if (it.mode === 'open_tab') { closeInventory(); openBench(it.tab); return; }
  if (it.mode === 'exp') { closeInventory(); runExperiment(it.exp); focusGame(); return; }
  hotbarSlots[activeSlot] = it.id;
  selectHotbarSlot(activeSlot);
  closeInventory();
  focusGame();
  g.toast(`${it.icon} Equipped in Slot ${activeSlot + 1}`, it.desc);
});

// ---------- Lab & Adult Minifig Wardrobe Drawer Controls ----------
function openLab() {
  closeWardrobe(); closeInventory();
  labOpen = true;
  letGo();
  unlock();
  if ($('expdrawer')) $('expdrawer').hidden = false;
  $('arena-panel').hidden = true;
  $('expdrawer').scrollTop = 0;
}
function closeLab() {
  labOpen = false;
  if ($('expdrawer')) $('expdrawer').hidden = true;
}
function toggleLab() {
  if (labOpen) { closeLab(); lock(); }
  else openLab();
}
function openWardrobe() {
  closeLab(); closeInventory();
  wardrobeOpen = true;
  letGo();
  unlock();
  renderWardrobeUI();
  if ($('wardrobe')) $('wardrobe').hidden = false;
}
function closeWardrobe() {
  wardrobeOpen = false;
  if ($('wardrobe')) $('wardrobe').hidden = true;
}
function toggleWardrobe() {
  if (wardrobeOpen) { closeWardrobe(); lock(); }
  else openWardrobe();
}

$('wardbtn')?.addEventListener('click', () => { if (started) toggleWardrobe(); });
$('wardclose')?.addEventListener('click', () => { closeWardrobe(); lock(); });
$('wardrobe')?.addEventListener('click', e => {
  const preBtn = e.target.closest('[data-mf-pre]');
  if (preBtn) {
    const p = MINIFIG_PRESETS.find(x => x.id === preBtn.dataset.mfPre);
    if (p) equipAdultMinifig({ ...p }, true);
    return;
  }
  const swBtn = e.target.closest('[data-mf-col]');
  if (swBtn) {
    const field = swBtn.dataset.mfCol, val = Number(swBtn.dataset.hex);
    equipAdultMinifig({ id: 'custom', name: 'Custom Adult Minifig', [field]: val }, false);
    play('click');
  }
});
$('wardrobe')?.addEventListener('change', e => {
  const id = e.target.id, val = Number(e.target.value) | 0;
  if (id === 'mf-face') equipAdultMinifig({ id: 'custom', name: 'Custom Adult Minifig', face: val }, false);
  if (id === 'mf-torso') equipAdultMinifig({ id: 'custom', name: 'Custom Adult Minifig', torso: val }, false);
  if (id === 'mf-hat') equipAdultMinifig({ id: 'custom', name: 'Custom Adult Minifig', hat: val }, false);
  if (id === 'mf-gear') equipAdultMinifig({ id: 'custom', name: 'Custom Adult Minifig', gear: val }, false);
  play('click');
});

$('expbtn')?.addEventListener('click', () => { if (started) toggleLab(); });
$('cityhud')?.addEventListener('click', () => { if (started) toggleLab(); });
$('expclose')?.addEventListener('click', () => { closeLab(); lock(); });
$('arena-group').addEventListener('change', renderArena);
$('expdrawer')?.addEventListener('click', e => {
  const scenario = e.target.closest('[data-scenario]');
  if (scenario) { launchArenaScenario(Number(scenario.dataset.scenario)); return; }
  const mcBtn = e.target.closest('[data-megacity]');
  if (mcBtn) { play('click'); teleportToMegaCity(mcBtn.dataset.megacity); return; }
  const pBtn = e.target.closest('[data-planet]');
  if (pBtn) { play('click'); travelToPlanet(pBtn.dataset.planet); return; }
  const crBtn = e.target.closest('[data-crazy]');
  if (crBtn) { play('click'); runCrazyFeature(crBtn.dataset.crazy); return; }
  const zBtn = e.target.closest('[data-zone]');
  if (zBtn) { play('click'); teleportToZone(zBtn.dataset.zone); return; }
  const cBtn = e.target.closest('[data-city]');
  if (cBtn) { play('click'); applyCityStyle(cBtn.dataset.city); return; }
  const eBtn = e.target.closest('[data-exp]');
  if (eBtn) { play('click'); runExperiment(eBtn.dataset.exp); return; }
});
$('zonebar')?.addEventListener('click', e => {
  if (paused) return;
  const mcBtn = e.target.closest('[data-megacity]');
  if (mcBtn) { play('click'); teleportToMegaCity(mcBtn.dataset.megacity); return; }
  const pBtn = e.target.closest('[data-planet]');
  if (pBtn) { play('click'); travelToPlanet(pBtn.dataset.planet); return; }
  const zBtn = e.target.closest('[data-zone]');
  if (zBtn) { play('click'); teleportToZone(zBtn.dataset.zone); return; }
  const eBtn = e.target.closest('[data-exp]');
  if (eBtn) { play('click'); runExperiment(eBtn.dataset.exp); return; }
});

// ---------- input ----------
const down = new Set();
const axes = () => {
  I.x = (down.has('KeyD') || down.has('ArrowRight') ? 1 : 0) - (down.has('KeyA') || down.has('ArrowLeft') ? 1 : 0);
  I.z = (down.has('KeyW') || down.has('ArrowUp') ? 1 : 0) - (down.has('KeyS') || down.has('ArrowDown') ? 1 : 0);
  I.jump = down.has('Space');
  I.run = down.has('ShiftLeft') || down.has('ShiftRight');
  I.down = down.has('KeyC') || down.has('ControlLeft');
  I.dash = down.has('KeyV');
  I.grapple = down.has('KeyF');
};
addEventListener('keydown', e => {
  if (!started) return;
  if (bench.open) { bench.key(e); return; }
  if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT') return;
  if (['Space', 'Tab', 'ArrowUp', 'ArrowDown'].includes(e.code)) e.preventDefault();
  if (e.repeat) return;
  down.add(e.code);
  axes();
  act(e.code);
});
addEventListener('keyup', e => { down.delete(e.code); axes(); });
addEventListener('blur', () => { down.clear(); axes(); I.fire = I.alt = 0; });

function act(k) {
  if (k === 'Escape' && (map || g.talking || labOpen || wardrobeOpen || invOpen || !$('menu').hidden)) { closeAll(); return; }
  if ((P.dead && k !== 'KeyH') || (paused && k !== 'KeyH' && k !== 'KeyK')) return;
  switch (k) {
    case 'KeyE': use(); break;
    case 'KeyI': case 'Tab': toggleInventory(); break;
    case 'KeyG': detonateAllC4(); break;
    case 'KeyB': openBench(); break;
    case 'OpenSets': openBench('opensets'); break;
    case 'KeyN': toggleWardrobe(); break;
    case 'KeyL': toggleLab(); break;
    case 'F8': openTestArena100(); break;
    case 'KeyM': toggleMap(); break;
    case 'KeyH': menu(); break;
    case 'KeyU': {
      const on = g.mechanisms?.toggleDebug();
      g.toast('Collision Hulls & Ports', on ? 'Showing compound brick sub-boxes & stud joints' : 'Hidden');
      break;
    }
    case 'KeyK': {
      const modes = Object.keys(MODES);
      applyGameMode(modes[(modes.indexOf(g.gameMode) + 1) % modes.length]);
      break;
    }
    case 'Digit1': selectHotbarSlot(0); break;
    case 'Digit2': selectHotbarSlot(1); break;
    case 'Digit3': selectHotbarSlot(2); break;
    case 'Digit4': selectHotbarSlot(3); break;
    case 'Digit5': selectHotbarSlot(4); break;
    case 'Digit6': selectHotbarSlot(5); break;
    case 'Digit7': selectHotbarSlot(6); break;
    case 'Digit8': selectHotbarSlot(7); break;
    case 'Digit9': selectHotbarSlot(8); break;
    case 'KeyQ': cycle(-1); break;
    case 'KeyR': cycle(1); break;
    case 'KeyX': recycle(); break;
    case 'KeyT': pin(); break;
  }
  hot();
}

const cycle = d => { if (g.tool !== 'brick') g.tool = 'brick'; else g.block = BL[(BL.indexOf(g.block) + d + BL.length) % BL.length]; };
const openBench = (tab = null) => { closeAll(); unlock(); letGo(); $('pal').hidden = true; bench.show(tab); };
// Board or HIJACK ANY drivable/flyable Rig (parked OMR sets, rockets, lunar rovers, OR NPC-piloted planes/cars!)
function findBoardableRig(maxReach = 14) {
  let best = null, bestD = Infinity;
  for (const r of g.rigs) {
    if (!r || !r.alive || r === P.rig) continue;
    if (r.vehicleMode === 'structure' && !r.s?.seats) continue;
    const reach = Math.max(maxReach, (r.rad || 4) + 8.5);
    const d = r.body.p.distanceTo(P.pos);
    if (d <= reach && d < bestD) { best = r; bestD = d; }
  }
  return best;
}

function boardOrHijackRig(rig) {
  if (!rig || !rig.alive) return false;
  const wasNpcOrEnemy = (rig.driver && rig.driver !== P) || rig.team !== 'folk' || !rig.mine;
  if (rig.driver && rig.driver !== P) {
    const prev = rig.driver;
    rig.driver = null;
    if (prev.rig === rig) prev.rig = null;
    if (prev.pos) prev.pos.set(rig.body.p.x + 3.5, rig.body.p.y + 1.5, rig.body.p.z);
  }
  rig.team = 'folk';
  rig.mine = true;
  rig.angry = 0;
  g.enter(rig);
  if (wasNpcOrEnemy) {
    const icon = (rig.vehicleMode === 'plane' || rig.vehicleMode === 'helicopter') ? '✈️' : rig.vehicleMode === 'starship' ? '🚀' : '🏎️';
    g.toast(`${icon} Hijacked ${rig.name}!`, 'You took over the controls — fly or drive anywhere!');
  }
  return true;
}

function use() {
  if (g.talking) { closeTalk(); return; }
  if (P.rig) { g.leave(); return; }
  const stealRig = findBoardableRig(14);
  const n = g.nearest();
  if (stealRig && (!n?.man || stealRig.body.p.distanceTo(P.pos) <= (n.man.pos.distanceTo(P.pos) + 3))) {
    boardOrHijackRig(stealRig);
    return;
  }
  if (!n) return;
  if (n.rig) boardOrHijackRig(n.rig);
  else talk(n.man);
}
function recycle() {
  const r = P.rig || g.nearest()?.rig;
  if (!r || !r.mine) { g.toast('Nothing of yours to take apart'); return; }
  if (P.rig) g.leave();
  const v = Math.round(r.cost * .9);
  g.inv.bricks += v;
  g.fx.burst(r.body.p, 40, 0xf6b91c, 10, .8);
  play('snap');
  if (r.omrId) spawnedOmrRigs.delete(r.omrId);
  g.removeRig(r);
  g.toast('Taken apart', `+${v} bricks`);
}
function pin() {
  const l = g.story.threads.filter(t => t.taken), i = l.findIndex(t => t.id === g.pin);
  g.pin = i + 1 < l.length ? l[i + 1].id : null;
}

// P0 CE Browser (WKWebView) Mouse & Drag-Look Input — Works 100% WITH OR WITHOUT Pointer Lock!
let dragLook = null;
let dragLookFireTimer = 0;

document.addEventListener('mousemove', e => {
  if (!started || paused || bench.open || map || labOpen || wardrobeOpen || g.talking || !$('menu').hidden) return;
  if (document.pointerLockElement) {
    const s = .0023;
    P.yaw -= clamp(e.movementX, -160, 160) * s;
    P.pitch = clamp(P.pitch - clamp(e.movementY, -160, 160) * s, -1.45, 1.4);
    return;
  }
  // When NOT pointer-locked (e.g. CE Browser WKWebView): Right-Drag OR Left-Drag (> 4px) smoothly orbits camera!
  if (dragLook) {
    const dx = e.clientX - dragLook.x, dy = e.clientY - dragLook.y;
    dragLook.moved += Math.hypot(dx, dy);
    dragLook.x = e.clientX;
    dragLook.y = e.clientY;
    if (dragLook.btn === 2 || dragLook.moved > 4) {
      dragLook.isOrbit = true;
      if (dragLook.btn === 0) I.fire = 0; // dragging camera cancels accidental smash
      P.yaw -= clamp(dx, -160, 160) * .0048;
      P.pitch = clamp(P.pitch - clamp(dy, -160, 160) * .0042, -1.45, 1.4);
    }
  }
});

$('c').addEventListener('pointerdown', e => {
  if (!started || bench.open || labOpen || wardrobeOpen || touchDevice || e.pointerType === 'touch') return;
  focusGame();
  if (document.pointerLockElement) {
    if (e.button === 0) I.fire = 1;
    if (e.button === 2) I.alt = 1;
    return;
  }
  // Never swallow clicks waiting for pointerLock! Support immediate drag-orbit + hold-to-fire/smash + quick clicks!
  dragLook = { x: e.clientX, y: e.clientY, btn: e.button, moved: 0, isOrbit: e.button === 2 };
  if (e.button === 0) {
    I.fire = 1;
  }
});

addEventListener('pointerup', e => {
  if (e.pointerType === 'touch') return;
  if (e.button === 0) I.fire = 0;
  if (e.button === 2) I.alt = 0;
  if (dragLook && dragLook.btn === e.button) dragLook = null;
});
addEventListener('blur', () => { dragLook = null; });
$('c').addEventListener('wheel', e => {
  if (!bench.open && started && Math.abs(e.deltaY) > 2) {
    if (g.tool === 'brick' && !e.ctrlKey && !e.metaKey) {
      cycle(e.deltaY > 0 ? 1 : -1);
      hot();
    } else {
      // Scroll down zooms camera OUT smoothly; scroll up zooms camera IN
      P.camZoom = clamp((P.camZoom || 0) + Math.sign(e.deltaY) * 1.6, -4, 22);
    }
  }
}, { passive: true });
// Prevent iOS/iPadOS Safari from hijacking 2-finger pinch to zoom the HTML page!
addEventListener('gesturestart', e => { if (started && !bench.open) e.preventDefault(); }, { passive: false });
addEventListener('gesturechange', e => { if (started && !bench.open) e.preventDefault(); }, { passive: false });
document.addEventListener('pointerlockchange', () => { if (!document.pointerLockElement) { I.fire = I.alt = 0; } });

// ---------- touch: left thumb moves/steers, right thumb orbits, ANY two-finger pinch smoothly zooms camera ----------
const T = new Map(), st = $('stick'), held = new Map();
const busy = () => !started || paused || bench.open || map || labOpen || wardrobeOpen || invOpen || !!g.talking || !$('menu').hidden || P.dead;
let pinchDist0 = 0;

function letGo() {
  bench.drop?.();
  T.clear();
  held.clear();
  pinchDist0 = 0;
  for (const b of document.querySelectorAll('#touch .on')) b.classList.remove('on');
  st.classList.remove('live');
  st.style.cssText = '';
  st.firstElementChild.style.transform = '';
  down.clear();
  axes();
  I.fire = I.alt = 0;
  I.jump = I.run = I.down = I.dash = I.grapple = false;
}

{
  const look = (q, t) => {
    const dx = t.clientX - q.x, dy = t.clientY - q.y;
    q.x = t.clientX;
    q.y = t.clientY;
    P.yaw -= dx * .0065;
    P.pitch = clamp(P.pitch - dy * .0055, -1.4, 1.4);
  };
  const c = $('c');
  c.addEventListener('touchstart', e => {
    touchOn();
    if (busy()) return;
    e.preventDefault();
    for (const t of e.changedTouches) {
      const L = t.clientX < innerWidth * .42 && ![...T.values()].some(q => q.L) && T.size === 0;
      T.set(t.identifier, { x: t.clientX, y: t.clientY, L, moved: false });
      if (L) {
        st.classList.add('live');
        const stripBottom = $('zonebar')?.getBoundingClientRect?.().bottom || 0;
        st.style.cssText = `left:${clamp(t.clientX, 62, innerWidth) - 60}px;top:${clamp(t.clientY, stripBottom + 64, innerHeight - 62) - 60}px;bottom:auto`;
      }
    }
    const allFingers = [...T.values()];
    const rightFingers = allFingers.filter(q => !q.L);
    // Support 2-finger pinch ANYWHERE on screen (unless left thumb is already actively walking!)
    const stickBusy = allFingers.some(q => q.L && q.moved);
    if (rightFingers.length >= 2) {
      pinchDist0 = Math.hypot(rightFingers[0].x - rightFingers[1].x, rightFingers[0].y - rightFingers[1].y);
    } else if (allFingers.length === 2 && !stickBusy) {
      pinchDist0 = Math.hypot(allFingers[0].x - allFingers[1].x, allFingers[0].y - allFingers[1].y);
    }
  }, { passive: false });

  const steer = (q, t) => {
    const dx = t.clientX - q.x, dy = t.clientY - q.y, l = Math.hypot(dx, dy);
    if (l > 12) q.moved = true;
    const k = l < 8 ? 0 : Math.min(1, l / 46) / l;
    I.x = dx * k;
    I.z = -dy * k;
    if (!P.rig) I.run = l > 66;
    st.classList.add('live');
    st.firstElementChild.style.transform = `translate(${I.x * 38}px,${-I.z * 38}px)`;
  };
  c.addEventListener('touchmove', e => {
    if (busy()) return;
    e.preventDefault();
    const allFingers = [...T.values()];
    const rightFingers = allFingers.filter(q => !q.L);
    const stickBusy = allFingers.some(q => q.L && q.moved);
    const pinchMode = rightFingers.length >= 2 || (allFingers.length === 2 && !stickBusy);
    if (pinchMode) {
      for (const t of e.changedTouches) {
        const q = T.get(t.identifier);
        if (q?.L && rightFingers.length >= 2) steer(q, t);
        else if (q) { q.x = t.clientX; q.y = t.clientY; }
      }
      const pair = rightFingers.length >= 2 ? rightFingers : allFingers;
      const d = Math.hypot(pair[0].x - pair[1].x, pair[0].y - pair[1].y);
      if (pinchDist0 > 0 && d > 0) {
        // Pinch fingers TOGETHER (d < pinchDist0) -> zoom OUT (+camZoom); spread APART (d > pinchDist0) -> zoom IN (-camZoom)
        P.camZoom = clamp((P.camZoom || 0) + (pinchDist0 - d) * 0.055, -4, 22);
      }
      pinchDist0 = d;
      if (rightFingers.length < 2) {
        I.x = I.z = 0;
        if (!P.rig) I.run = false;
        st.classList.remove('live');
      }
      return;
    }
    for (const t of e.changedTouches) {
      const q = T.get(t.identifier);
      if (!q) continue;
      if (!q.L) {
        look(q, t);
        continue;
      }
      steer(q, t);
    }
  }, { passive: false });

  const end = e => {
    for (const t of e.changedTouches) {
      const q = T.get(t.identifier);
      T.delete(t.identifier);
      if (q?.L) {
        I.x = I.z = 0;
        if (!P.rig) I.run = false;
        st.classList.remove('live');
        st.style.cssText = '';
        st.firstElementChild.style.transform = '';
      }
    }
    // A replacement pinch pair starts from its own distance.
    const remaining = [...T.values()];
    const right = remaining.filter(q => !q.L);
    const pair = right.length >= 2 ? right : remaining;
    pinchDist0 = pair.length < 2 ? 0 : Math.hypot(pair[0].x-pair[1].x, pair[0].y-pair[1].y);
  };
  c.addEventListener('touchend', end);
  c.addEventListener('touchcancel', end);

  const release = e => {
    const q = held.get(e.pointerId);
    if (!q) return;
    held.delete(e.pointerId);
    if (![...held.values()].some(other => other.k === q.k)) {
      I[q.k] = 0;
      q.button.classList.remove('on');
    }
  };
  addEventListener('pointermove', e => {
    const q = held.get(e.pointerId);
    if (q && !busy() && (q.k === 'fire' || q.k === 'alt')) look(q, e);
  }, true);
  for (const name of ['pointerup', 'pointercancel']) addEventListener(name, release, true);
  for (const button of document.querySelectorAll('#touch button, #tbar button, #use')) {
    const k = button.dataset.k;
    button.addEventListener('pointerdown', e => {
      e.preventDefault();
      touchOn();
      if (!(k in I) || busy()) return;
      try { button.setPointerCapture(e.pointerId); } catch {}
      held.set(e.pointerId, { k, button, x: e.clientX, y: e.clientY });
      I[k] = 1;
      button.classList.add('on');
    });
    button.addEventListener('lostpointercapture', release);
    if (!(k in I)) button.addEventListener('click', () => { if (started) act(k); });
  }
  addEventListener('pagehide', letGo);
  addEventListener('blur', letGo);
  addEventListener('orientationchange', letGo);
  addEventListener('visibilitychange', letGo);
  for (const n of ['gesturestart', 'gesturechange', 'contextmenu']) {
    document.addEventListener(n, e => { if (touch || n !== 'contextmenu') e.preventDefault(); }, { passive: false });
  }
  g.on('fall', letGo);
  $('out').addEventListener('click', () => act('KeyE'));
  $('apart').addEventListener('click', () => act('KeyX'));
  const pal = $('pal');
  pal.innerHTML = BL.map(b => {
    const c = colorOf(b);
    return `<button data-b="${b}" aria-label="${esc(M[b][0])}" style="background:rgb(${[c.r, c.g, c.b].map(v => Math.pow(v, 1 / 2.2) * 255 | 0)})"></button>`;
  }).join('');
  pal.addEventListener('click', e => {
    const b = e.target.closest('[data-b]');
    if (!b) return;
    g.block = +b.dataset.b;
    g.tool = 'brick';
    pal.hidden = true;
    hot();
  });
  document.querySelectorAll('[data-x]').forEach(b => b.addEventListener('click', () => { closeAll(); }));
}

function touchHud() {
  if (!touch) return;
  const R = P.rig, s = R?.s;
  const set = (k, on, n) => {
    const b = document.querySelector(`#touch [data-k=${k}]`);
    if (b.hidden === !!on) {
      b.hidden = !on;
      if (!on && I[k]) {
        I[k] = 0;
        b.classList.remove('on');
        for (const [i, q] of held) if (q.k === k) held.delete(i);
      }
    }
    if (n && b.textContent !== n) b.textContent = n;
  };
  const mode = R?.vehicleMode;
  const airOrSub = mode === 'plane' || mode === 'helicopter' || mode === 'starship' || mode === 'submarine' || (s && (s.flies || s.liftR > .1 || s.wingR > .1));
  const br = g.tool === 'brick';
  set('fire', !R || s.guns.length, R ? 'Fire' : br ? 'Place' : g.tool === 'gear' ? 'Fire' : 'Smash');
  set('alt', !R && br, 'Take');
  set('jump', !R || airOrSub || s.drill || s.boat, R ? (mode === 'plane' ? 'Climb' : mode === 'submarine' ? 'Rise' : 'Up') : 'Jump');
  set('down', R ? airOrSub || s.drill || s.boat : true, R ? (mode === 'plane' || mode === 'submarine' ? 'Dive' : 'Down') : 'Crouch');
  set('dash', !R, 'Dash');
  set('grapple', !R, 'Grapple');
  set('run', !!R, mode === 'starship' ? 'Warp' : 'Boost');
  const o = $('out');
  o.hidden = !R;
  $('apart').hidden = !(R?.mine);
  if (br && !R) return;
  $('pal').hidden = true;
}

// ---------- talking ----------
function talk(m) {
  letGo();
  g.talking = m;
  g.count.talk++;
  unlock();
  const o = g.story.talk(m.r);
  m.said = o;
  $('talk').hidden = false;
  $('tname').textContent = o.who;
  $('tsub').textContent = o.sub;
  const t = o.thread;
  $('ttext').innerHTML = o.lines.map(l => `<p>${esc(l)}</p>`).join('');
  const b = [];
  if (t && !t.taken) b.push(`<button class="go" data-t="take">I will do it <small>${t.pay.bricks} bricks, ${t.pay.pellets} pellets${t.pay.metal ? `, ${t.pay.metal} metal` : ''}</small></button>`);
  b.push(`<button data-t="bye">${t && !t.taken ? 'Not today' : 'Goodbye'}</button>`);
  $('tbtn').innerHTML = b.join('');
  for (let i = 0; i < 6; i++) setTimeout(() => play('talk'), i * 95);
}
$('tbtn').addEventListener('click', e => {
  const b = e.target.closest('button');
  if (!b) return;
  const t = g.talking?.said.thread;
  if (b.dataset.t === 'take' && t) {
    t.taken = true;
    if (!g.story.threads.includes(t)) g.story.threads.push(t);
    g.pin = t.id;
    g.toast(t.title, touch ? 'Follow the light. The map shows it too' : 'Follow the light. M shows it on the map');
    play('win');
  }
  closeTalk();
});
function closeTalk() { g.talking = null; $('talk').hidden = true; lock(); }
function closeAll() {
  if (g.talking) closeTalk();
  closeLab();
  closeWardrobe();
  closeInventory();
  map = false;
  $('map').hidden = true;
  $('menu').hidden = true;
  $('hud').inert = false;
  paused = false;
  pauseAudio(false);
  lock();
  focusGame();
}

// ---------- map ----------
function toggleMap() { letGo(); closeLab(); map = !map; $('map').hidden = !map; if (map) { unlock(); drawMap(); } else lock(); }
function drawMap() {
  const c = $('mapc'), x = c.getContext('2d'), N = 300, S = 7.4, im = x.createImageData(N, N), hs = new Float32Array(N * N), p = P.pos, bx = p.x, bz = p.z;
  const toS = v => Math.pow(v, 1 / 2.2) * 255;
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const wx = bx - (i - N / 2) * S, wz = bz - (j - N / 2) * S, R = regionAt(wx, wz), h = heightAt(wx, wz, R), T = THEMES[R.a.t];
    hs[j * N + i] = h;
    let q = colorOf(h <= SEA && T.k !== 'orbit' && T.k !== 'ember' ? ID.cobalt : h > 60 && (T.k === 'keep' || T.k === 'frost') ? ID.snow : T.top);
    let s = .92 + clamp((h - (i ? hs[j * N + i - 1] : h)) * .06, -.3, .3);
    if (T.k === 'city') { const rx = ((wx % 32) + 32) % 32 < 8 || ((wz % 32) + 32) % 32 < 8; q = colorOf(rx ? ID.fog : ID.tangerine); }
    if (R.w < .56) s *= .7;
    const k = (j * N + i) * 4;
    im.data[k] = toS(q.r) * s; im.data[k + 1] = toS(q.g) * s; im.data[k + 2] = toS(q.b) * s; im.data[k + 3] = 255;
  }
  x.putImageData(im, 0, 0);
  const pt = (wx, wz) => [clamp(N / 2 - (wx - bx) / S, 6, N - 6), clamp(N / 2 - (wz - bz) / S, 6, N - 6)];
  const dot = (wx, wz, col, r = 4) => {
    const [a, b] = pt(wx, wz);
    x.fillStyle = '#14242a'; x.beginPath(); x.arc(a, b, r + 1.5, 0, 7); x.fill();
    x.fillStyle = col; x.beginPath(); x.arc(a, b, r, 0, 7); x.fill();
  };
  const names = [];
  for (let i = -4; i <= 4; i++) for (let j = -4; j <= 4; j++) {
    const R = region(Math.round(bx / 460) + i, Math.round(bz / 460) + j), v = vaultOf(R);
    const a = N / 2 - (R.x - bx) / S, b = N / 2 - (R.z - bz) / S;
    if (a > 10 && a < N - 10 && b > 10 && b < N - 10) {
      names.push(`<span style="left:${a / N * 100}%;top:${b / N * 100}%">${THEMES[R.t].n}</span>`);
      dot(v.sx, v.z, g.story.moulds.includes(R.id) ? '#7bc52e' : '#ffc83d', 3);
    }
  }
  for (const t of g.story.threads) dot(t.x, t.z, t.taken ? '#5fe9ff' : '#ffffff', t.id === g.pin ? 5 : 3);
  for (const r of g.rigs) if (r.mine) dot(r.body.p.x, r.body.p.z, r.omrId ? '#5fe9ff' : '#ec7fae', 3);
  dot(bx, bz, '#d8402b', 5);
  $('mapn').innerHTML = names.join('');
  $('mapl').innerHTML = `<h3>Going on now</h3>` + (g.story.threads.map(t => `<button data-id="${t.id}" aria-pressed="${t.id === g.pin}">${esc(t.title)}<small>${esc(t.taken ? t.text : 'Ask ' + t.giver.name + ' about it')}</small></button>`).join('') || '<p>All quiet.</p>') + `<h3>Heard around</h3>${g.story.log.slice(0, 6).map(l => `<p>${esc(l.text[0].toUpperCase() + l.text.slice(1))}.</p>`).join('') || '<p>Nothing yet.</p>'}`;
}
$('mapl').addEventListener('click', e => { const b = e.target.closest('[data-id]'); if (b) { g.pin = g.pin === +b.dataset.id ? null : +b.dataset.id; drawMap(); } });

// ---------- menu ----------
function menu() {
  letGo();
  closeLab();
  closeInventory();
  closeWardrobe();
  const o = $('menu').hidden;
  $('menu').hidden = !o;
  $('hud').inert = o;
  paused = o;
  pauseAudio(o);
  if (o) unlock(); else lock();
  $('mgfx').textContent = ['Fast', 'Balanced', 'Best'][g.view.quality];
  $('msnd').textContent = muted ? 'Off' : 'On';
  if ($('mhull')) $('mhull').textContent = g.mechanisms?.showDebug ? 'On' : 'Off';
  if ($('mtouch')) $('mtouch').textContent = touch ? 'On' : 'Off';
  updateEngineBadge();
}

function updateEngineBadge() {
  const el = $('eb-engine');
  if (!el) return;
  const genAvg = engineStats.chunksGen ? (engineStats.genMsTotal / engineStats.chunksGen).toFixed(2) : '0.00';
  const meshAvg = engineStats.chunksMeshed ? (engineStats.meshMsTotal / engineStats.chunksMeshed).toFixed(2) : '0.00';
  const lodTxt = g.destruction?.virtualBricksFormatted ? ` · ${g.destruction.virtualBricksFormatted} LOD` : '';
  const currentLabel = MODES[g.gameMode].label;
  el.textContent = wasmReady
    ? 'Native Brick Engine'
    : 'Native Brick Engine · Compatibility mode';
  el.title = `${currentLabel} · gen ${genAvg}ms · mesh ${meshAvg}ms${lodTxt}`;
}

// Entering or leaving the solo test world needs a fresh physics scene, workers
// and seed. Carry the Play action over once without adding a browser history entry.
function switchWorldIfNeeded() {
  if (room || (g.gameMode === 'test_world') === (bootMode === 'test_world')) return false;
  if (started && !save()) {
    applyGameMode(bootMode);
    g.toast('World could not be saved', 'Free some storage before switching worlds.');
    return true;
  }
  history.replaceState({ ...history.state, everbrickResume: g.gameMode }, '');
  location.reload();
  return true;
}

export function applyGameMode(mode) {
  mode = validMode(mode);
  const changed = g.gameMode !== mode;
  if (changed) modeVersion++;
  g.gameMode = mode;
  g.creative = mode !== 'survival';
  bench.creativeMode = g.creative;
  if (!g.creative) {
    clearDisasters();
    _crazyFallback.slowMo = false;
    _crazyFallback.jetpackT = 0;
    _crazyFallback.parachute = false;
    _crazyFallback.freezeT = 0;
    try { g.crazyFeatures?.clear?.(); g.crazyFeatures?.reset?.(); } catch {}
    for (let i = 0; i < hotbarSlots.length; i++) {
      if (INV_MAP[hotbarSlots[i]]?.tsunami) hotbarSlots[i] = 'dynamite';
    }
    hot();
  }
  const { label, hint } = MODES[mode];
  document.body.dataset.gameMode = mode;
  for (const el of document.querySelectorAll('[data-chaos-only="1"]')) el.hidden = !g.creative;
  if (!g.creative) $('arena-panel').hidden = true;
  for (const btn of document.querySelectorAll('.mode-picker [data-mode]')) {
    btn.setAttribute('aria-pressed', String(btn.dataset.mode === mode));
  }
  for (const el of document.querySelectorAll('.mode-hint')) {
    el.textContent = room && mode === 'test_world' ? 'Test in this shared room. Changes affect everyone here.' : hint;
  }
  $('mode-pill').textContent = label;
  $('mode-pill').setAttribute('aria-label', label + ' · Open game menu');
  $('bag-title').textContent = g.creative ? '🎒 Infinite Brick Bag' : '🎒 Brick Bag';
  $('zonebar').scrollLeft = 0;
  $('expdrawer').scrollTop = 0;
  $('start').textContent = !room && mode === 'test_world' ? 'Enter Test World' : saved && bootMode !== 'test_world' ? 'Continue' : 'Play';
  if (!room) {
    const reset = document.querySelector('[data-m="new"]');
    delete reset.dataset.sure;
    reset.textContent = mode === 'test_world' ? 'New test world' : 'Start a new world';
  }
  if (invOpen) renderInventoryUI();
  updateEngineBadge();
  help();
  try { localStorage.setItem(MODE_KEY, mode); } catch {}
  if (started && changed && !switchWorldIfNeeded()) g.toast(label);
  return mode;
}

for (const btn of document.querySelectorAll('.mode-picker [data-mode]')) {
  btn.addEventListener('click', () => applyGameMode(btn.dataset.mode));
}
$('mode-pill').addEventListener('click', menu);

const gfx = q => {
  const v = g.view;
  const mob = !!v.isMobile;
  v.quality = q;
  v.fastDirect = mob || q < 2; // Direct 1-pass hardware swapchain on iPad & Fast/Balanced desktop (4x-6x faster!)
  v.scale = mob ? [.78, .92, 1.0][q] : [.8, .95, 1.0][q];
  v.dof = mob ? 0 : [0, 0, .45][q];
  g.updateRadius();
  g.world.studDistSq = mob ? [6, 9, 12][q] : [16, 24, 34][q];
  const sm = mob ? [512, 768, 1024][q] : [1024, 1536, 2048][q];
  v.sun.shadow.mapSize.setScalar(sm);
  v.sun.shadow.map?.dispose();
  v.sun.shadow.map = null;
  v.resize();
  try { localStorage.setItem('clutch.gfx', q); } catch {}
};

$('menu').addEventListener('click', e => {
  const a = e.target.closest('[data-m]')?.dataset.m;
  if (a === 'gfx') { gfx((g.view.quality + 1) % 3); g.auto = false; $('mgfx').textContent = ['Fast', 'Balanced', 'Best'][g.view.quality]; }
  if (a === 'snd') { setMuted(!muted); $('msnd').textContent = muted ? 'Off' : 'On'; }
  if (a === 'touch') { toggleTouchUI(); }
  if (a === 'arena100') { menu(); openTestArena100(); }
  if (a === 'hull') { const on = g.mechanisms?.toggleDebug(); $('mhull').textContent = on ? 'On' : 'Off'; }
  if (a === 'go') menu();
  if (!room && a === 'new') {
    const b = e.target.closest('button');
    if (!b.dataset.sure) { b.dataset.sure = 1; b.textContent = 'Press again to erase this world'; }
    else { wipe = true; try { localStorage.removeItem(KEY); } catch {} location.reload(); }
  }
});

// ---------- hud ----------
const help = () => {
  $('keys').innerHTML = (P.rig
    ? [['E', 'Get out'], ['L', 'Cities/Zones'], ['N', 'Minifig'], ...(g.creative ? [['F8', 'Arena (100)']] : []), ['X', 'Take apart'], ['Shift', P.rig.vehicleMode === 'starship' ? 'Warp' : 'Boost'], ['M', 'Map']]
    : [['C', 'Crouch/Slide/Slam'], ['Space×2', 'Flip'], ['V', 'Dash'], ['F', 'Grapple'], ['I', 'Bag'], ['B', 'Workbench'], ['E', 'Use/Steal']]
  ).map(([k, n]) => `<span><kbd>${k}</kbd>${n}</span>`).join('');
};

function hot() {
  const c = colorOf(g.block), css = `rgb(${[c.r, c.g, c.b].map(v => Math.pow(v, 1 / 2.2) * 255 | 0)})`;
  $('hot').hidden = !!P.rig;
  $('hot').innerHTML = hotbarSlots.map((id, i) => {
    const it = INV_MAP[id] || INV_MAP.hammer;
    const isBrick = it.id === 'brick';
    const label = isBrick ? M[g.block][0] : it.name.split(' ')[0];
    return `<button data-slot="${i}" aria-pressed="${activeSlot === i}" title="${esc(it.name)} — ${esc(it.desc)}"><kbd>${i + 1}</kbd>${isBrick ? `<i style="background:${css}"></i>` : `${it.icon} `}${esc(label)}</button>`;
  }).join('');
}
$('hot').addEventListener('click', e => {
  const b = e.target.closest('[data-slot]');
  if (!b) return;
  b.blur();
  const idx = Number(b.dataset.slot) | 0;
  if (hotbarSlots[idx] === 'brick' && activeSlot === idx && touch) { $('pal').hidden = !$('pal').hidden; return; }
  selectHotbarSlot(idx);
  focusGame();
});

let lastR = '';
function hud() {
  touchHud();
  const p = P.pos, R = P.rig;
  const bar = (id, v, on) => { const e = $(id); e.hidden = !on; e.firstElementChild.style.setProperty('--v', clamp(v, 0, 100) + '%'); };
  const s = R?.s;
  const hull = R ? R.parts.reduce((a, q) => a + Math.max(0, q.hp), 0) / Math.max(1, R.parts.reduce((a, q) => a + q.max, 0)) * 100 : 0;
  bar('bhp', R ? hull : P.hp, true);
  $('bhp').lastElementChild.textContent = R ? 'Hull' : 'You';
  bar('bair', P.air, g.noair || P.air < 99);
  bar('bshd', R ? R.shield / (s.shield || 1) * 100 : (P.gsh || 0) / (P.gs?.shield || 1) * 100, (s?.shield || P.gs?.shield) > 0);
  bar('bfuel', R ? R.fuel : P.fuel, R ? s.fuel > 0 : P.gs?.lift > 0);

  // Live Vehicle Flight & Emergent Physics Telemetry Pill (`#vflight`)
  const vf = $('vflight');
  if (vf) {
    if (R && R.telemetry) {
      const tel = R.telemetry;
      const meta = VEHICLE_MODE_META[R.vehicleMode] || VEHICLE_MODE_META.ground;
      const altM = Math.max(0, Math.round((R.body.p.y - SEA * H) * 0.8));
      const em = R._emergentHud && R._emergentPartCount === R.parts.length
        ? R._emergentHud
        : (R._emergentPartCount = R.parts.length, R._emergentHud = analyzeBenchEmergentPhysics(R.parts, R.s, R.imagination));
      const spT = g.spaceFlight?.telemetry;
      const inSpace = !!(spT && (spT.spaceBlend > 0.12 || spT.altStuds > 40 || spT.dominantPlanet));
      const spdTxt = R.vehicleMode === 'plane'
        ? `Air ${tel.vAir.toFixed(1)} / Vₜₒ ${tel.vTakeoff.toFixed(0)} st/s`
        : `Spd ${tel.speed.toFixed(1)} st/s`;
      const attTxt = (R.vehicleMode === 'plane' || R.vehicleMode === 'helicopter' || R.vehicleMode === 'starship')
        ? `<span class="vf-stat">Pitch ${Math.round(tel.pitch * 57.3)}° · Bank ${Math.round(tel.roll * 57.3)}°</span>`
        : '';
      const wheelsHtml = em.wheels ? `<span class="vf-emg">🛞 ${em.wheels}</span>` : '';
      const steerHtml = (em.wheels || R.vehicleMode === 'ground')
        ? `<span class="vf-emg${em.steering ? '' : ' warn'}">🎛️ ${em.steering ? 'Steer' : 'No 3829'}</span>`
        : '';
      const liftHtml = (em.wingArea > 0 || em.rotors > 0 || R.vehicleMode === 'plane' || R.vehicleMode === 'helicopter')
        ? `<span class="vf-emg">✈️ L/W ${em.liftWeightRatio.toFixed(2)}×</span>`
        : '';
      const buoyHtml = (em.hulls > 0 || R.vehicleMode === 'boat' || R.vehicleMode === 'submarine' || R.body.p.y < SEA * H + 4)
        ? `<span class="vf-emg">⛵ Buoy ${em.buoyancyPct}%</span>`
        : '';
      const stallHtml = tel.stalling ? `<span class="vf-stall">⚠️ STALL</span>` : '';
      const warpHtml = tel.warpActive
        ? `<span class="vf-warp">🌌 WARP ACTIVE</span>`
        : (R.vehicleMode === 'starship' && tel.warpCooldown <= 0 ? `<span class="vf-warp">🌌 Warp Ready</span>` : '');
      const domBody = spT?.dominantPlanet || spT?.nearestBody || _crazyFallback.activePlanet;
      const domName = domBody ? `${domBody.icon || '🪐'} ${domBody.name || 'Space'}` : '🪐 Deep Space';
      const domGrav = spT?.gravityG ?? domBody?.gravityG ?? 0.08;
      const spaceHtml = inSpace
        ? `<span class="vf-planet">${esc(domName)} · Alt ${spT.altKm}km · ${domGrav}G</span><span class="vf-stat">Atmo ${spT.atmoPct}%</span>${spT.reentryHeat > 0.15 ? `<span class="vf-stall">🔥 REENTRY ${Math.round(spT.reentryHeat * 1650)}°C</span>` : ''}`
        : `${wheelsHtml}${steerHtml}${liftHtml}${buoyHtml}`;
      vf.hidden = false;
      vf.innerHTML = `<span class="vf-mode" style="background:${meta.color}">${meta.icon} ${meta.label}</span><span class="vf-stat">${spdTxt}</span>${inSpace ? '' : `<span class="vf-stat">Alt ${altM}m</span>`}${spaceHtml}${attTxt}${stallHtml}${warpHtml}<span class="vf-ctl">${esc(meta.controls)}</span>`;
    } else if (!R && P.parkour?.label) {
      const flowPct = Math.round((P.parkour.flow || 0) * 100);
      vf.hidden = false;
      vf.innerHTML = `<span class="vf-mode" style="background:#d8681f">🤸 ${esc(P.parkour.label)}</span>${flowPct > 5 ? `<span class="vf-stat">Flow ${flowPct}%</span>` : ''}<span class="vf-ctl">C Crouch/Slide/Slam · Space×2 Flip · V Dash · F Grapple</span>`;
    } else {
      vf.hidden = true;
    }
  }

  $('inv').innerHTML = [
    ['bricks', '#f0801f', g.creative ? '∞' : g.inv.bricks],
    ['monsters', '#d8402b', `${monsters.list.length} 👾`],
    ['ko', '#4be39a', `${monsters.kills} 💀`],
    ...(g.inv.metal ? [['metal', '#d9a441', g.inv.metal]] : []),
    ...(g.inv.crystal ? [['crystal', '#59e6ff', g.inv.crystal]] : []),
  ].map(([k, c, v]) => `<span style="--c:${c}"><b>${v}</b>${k}</span>`).join('');

  const t = g.tracked(), d = t.x !== undefined ? Math.hypot(t.x - p.x, t.z - p.z) : 0;
  $('quest').innerHTML = `<b>${esc(t.t)}</b><p>${esc(t.th && !t.th.taken ? 'Talk to ' + t.th.giver.name : thumbs(t.d))}</p>${d ? `<small>${Math.round(d)} studs away</small>` : ''}`;

  const th = g.th;
  if (th && th.n !== lastR && started) {
    lastR = th.n;
    const e = $('region');
    e.innerHTML = `<b>${esc(th.n)}</b><span>${esc(th.d)}</span>`;
    e.classList.remove('on');
    void e.offsetWidth;
    e.classList.add('on');
    if (g.time > 4) g.story.note(`a stranger was seen in ${th.n}`, p.x, p.z);
  }

  // Live Mega-City, 1:1 Brick LOD-0 & Orbital Body Indicator Pill (`#cityhud`)
  const ch = $('cityhud');
  if (ch && started) {
    const spT = g.spaceFlight?.telemetry;
    const activePos = R?.body?.p || p;
    if (spT?.inSphereGravity || (spT && spT.spaceBlend > 0.65)) {
      const bIcon = spT.dominantBody?.icon || '🛰️';
      const bName = spT.body || 'Deep Space';
      ch.innerHTML = `${bIcon} ${esc(bName)} <small>· Alt ${spT.altKm}km · ${spT.gravityG}G</small>`;
    } else {
      const near = spT?.activeCity || findNearestMegaCity(activePos.x, activePos.z);
      const city = near?.city;
      const lodSt = spT?.brickLodStats || g.spaceFlight?.brickLodNear?.getStats?.();
      const nearBricks = lodSt?.activeBricks || 0;
      const brickPill = nearBricks > 0
        ? ` <span class="city-lod-pill">· 1:1 Bricks: ${nearBricks.toLocaleString()}</span>`
        : '';
      if (city) {
        const label = city.shortName || city.name;
        const sub = near.inside
          ? (city.buildingCount ? `${city.buildingCount} bldgs` : 'Inside')
          : `${near.distance} st`;
        ch.innerHTML = `${city.icon || '🏙️'} ${esc(label)} <small>· ${esc(sub)}</small>${brickPill}`;
      }
    }
  }

  const W = $('comp').clientWidth;
  const mk = (a, c, n) => { const q = -angDiff(P.yaw, a); return Math.abs(q) > 1.25 ? '' : `<i class="${c}" style="left:${W / 2 + q / 1.25 * W / 2}px">${n}</i>`; };
  let h = mk(0, '', 'N') + mk(-Math.PI / 2, '', 'E') + mk(Math.PI, '', 'S') + mk(Math.PI / 2, '', 'W');
  const to = (x, z) => Math.atan2(x - p.x, z - p.z);
  if (t.x !== undefined) h += mk(to(t.x, t.z), 'q', '');
  const sens = R ? s.sensor : P.gs?.sensor || 0;
  for (const r of g.rigs) if (r.team !== 'folk' && r.alive && r.body.p.distanceTo(p) < 120 + sens * 60) h += mk(to(r.body.p.x, r.body.p.z), 'e', '');
  for (const r of g.rigs) if (r.mine && r !== R) h += mk(to(r.body.p.x, r.body.p.z), 'm', '');
  $('comp').innerHTML = h;

  const nearRig = !R && !g.talking && !P.dead ? findBoardableRig(14) : null;
  const n = !R && !g.talking && !P.dead ? (nearRig ? { rig: nearRig } : g.nearest()) : null;
  $('use').hidden = !n;
  if (n) {
    let modeLabel = 'Talk to ';
    if (n.rig) {
      const hijack = (n.rig.driver && n.rig.driver !== P) || n.rig.team !== 'folk' || !n.rig.mine;
      modeLabel = hijack
        ? 'Steal '
        : ({ plane: 'Fly ', helicopter: 'Fly ', starship: 'Launch ', boat: 'Sail ', submarine: 'Dive ' }[n.rig.vehicleMode] || 'Drive ');
    }
    $('use').innerHTML = `<kbd>E</kbd>${modeLabel}${esc(n.rig ? n.rig.name : n.man.name)}`;
  }
  $('cross').className = g.onFoe ? 'foe' : '';
  const bo = g.boss?.alive ? g.boss : null;
  $('boss').hidden = !bo;
  if (bo) {
    $('boss').firstElementChild.textContent = bo.name;
    $('boss').lastElementChild.style.setProperty('--v', bo.parts.reduce((a, q) => a + Math.max(0, q.hp), 0) / (bo.tot ||= bo.parts.reduce((a, q) => a + q.max, 0)) * 100 + '%');
  }
}

// ---------- loop ----------
let last = performance.now(), hudT = 0, slow = 0, sv = 0;
g.auto = true;
{
  let q = null;
  try { q = localStorage.getItem('clutch.gfx'); } catch {}
  if (q !== null) { gfx(+q); g.auto = false; }
  else if (touchDevice) { gfx(1); try { localStorage.removeItem('clutch.gfx'); } catch {} }
}

function save() {
  if (room || !started || wipe) return;
  try {
    localStorage.setItem(KEY, JSON.stringify(g.save()));
    return true;
  } catch { return false; }
}
addEventListener('pagehide', save);
addEventListener('visibilitychange', () => { if (document.hidden) save(); });

export function tick(dt) {
  const tPhys0 = performance.now();
  const sysScaledDt = (g.creative && typeof g.crazyFeatures?.scaledDt === 'function')
    ? g.crazyFeatures.scaledDt(dt)
    : ((_crazyFallback.slowMo && g.creative) ? dt * 0.30 : dt);
  if (!paused) {
    try {
      const n = Math.min(3, Math.ceil(sysScaledDt / .034));
      for (let i = 0; i < n; i++) {
        const step = Math.min(.034, sysScaledDt / n);
        g.step(step);
        if (started && g.creative) {
          stepDisasters(step);
          if (_crazyFallback.jetpackT > 0) {
            _crazyFallback.jetpackT = Math.max(0, _crazyFallback.jetpackT - step);
            if (!P.rig && I.jump) P.vel.y = Math.min(26, P.vel.y + 42 * step);
          }
          if (_crazyFallback.parachute && !P.rig && !P.ground && P.vel.y < -5.5) {
            P.vel.y = -5.5;
          }
        }
      }
      if (started && g.creative && g.crazyFeatures) {
        if (typeof g.crazyFeatures.step === 'function') g.crazyFeatures.step(dt);
        else if (typeof g.crazyFeatures.update === 'function') g.crazyFeatures.update(dt);
      }
    } catch (err) {
      recordCrashOrLag('crash', `g.step: ${err?.message || err}`);
    }
  }
  perfStats.physicsMs = performance.now() - tPhys0;
  // Auto-spawn ready-to-drive LEGO Cars & Explosive Chain-Reaction Fuel Barrels right near player spawn!
  function spawnStarterCarsAndBarrels() {
    if (barrelsSpawned || !started) return;
    barrelsSpawned = true;
    const carSpecs = [
      { id: 'runabout', name: 'Turbo Street Supercar', ox: 12, oz: 10 },
      { id: 'dunebug',  name: 'Rally Drift Buggy',     ox: -12, oz: 12 },
      { id: 'hauler',   name: 'Heavy Monster Truck',   ox: 16, oz: -10 },
    ];
    for (const cs of carSpecs) {
      const cx = Math.round(P.pos.x + cs.ox), cz = Math.round(P.pos.z + cs.oz);
      const cy = (g.world.topAt(cx, cz) + 1) * H + 2.2;
      const car = g.addRig(makeKit(cs.id, (Math.random() * 1e9) | 0), new THREE.Vector3(cx, cy, cz), Math.random() * 6.28, 'folk');
      if (car) { car.name = cs.name; car.mine = true; }
    }
    const bGeo = new THREE.CylinderGeometry(0.65, 0.65, 1.8, 10);
    const bMat = new THREE.MeshStandardMaterial({ color: 0xd8281c, roughness: 0.25, emissive: 0x330600 });
    const capMat = new THREE.MeshStandardMaterial({ color: 0xf2cd37, roughness: 0.25 });
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * 6.283 + Math.random() * 0.2;
      const d = 14 + (i % 4) * 11 + Math.random() * 5;
      const bx = P.pos.x + Math.cos(a) * d, bz = P.pos.z + Math.sin(a) * d;
      const by = (g.world.topAt(bx, bz) + 1) * H + 0.9;
      const grp = new THREE.Group();
      grp.add(new THREE.Mesh(bGeo, bMat));
      const stripe = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.68, 0.35, 10), capMat);
      grp.add(stripe);
      grp.position.set(bx, by, bz);
      g.view.scene.add(grp);
      explosiveBarrels.push({ mesh: grp, pos: grp.position, alive: true });
    }
  }
  function checkExplosiveBarrels() {
    for (let i = explosiveBarrels.length - 1; i >= 0; i--) {
      const br = explosiveBarrels[i];
      if (!br.alive) { explosiveBarrels.splice(i, 1); continue; }
      let detonate = br.ignited || (br.fuse > 0 && (br.fuse -= dt) <= 0);
      if (P.rig && P.rig.alive && P.rig.body.p.distanceTo(br.pos) < P.rig.rad + 1.8) detonate = true;
      if (!detonate) {
        for (const b of liveBombs) {
          if (b.pos.distanceTo(br.pos) < 2.2) { detonate = true; break; }
        }
      }
      if (detonate) {
        br.alive = false;
        g.view.scene.remove(br.mesh);
        explosiveBarrels.splice(i, 1);
        const p = br.pos.clone();
        explodeAt(p, { r: 6.8, dmg: 65 });
        for (const other of explosiveBarrels) {
          if (other.alive && other.pos.distanceTo(p) < 14) {
            other.fuse ||= .14 + Math.random() * .16;
          }
        }
      }
    }
  }
  if (started && !paused) {
    if (!barrelsSpawned && g.world.chunk(Math.floor(P.pos.x) >> 4, Math.floor(P.pos.z) >> 4)?.mesh) spawnStarterCarsAndBarrels();
    checkExplosiveBarrels();
    checkAntiBurial();
    syncCollectedCounters();
    updateInventoryProjectiles(dt);
    monsters.step(dt);
  }
  // Drive authentic 5.0-stud Adult LEGO Minifigure articulated poses for Player + ALL NPCs!
  if (P.man?.isAdult) {
    const sp = P.rig ? 0 : Math.hypot(P.vel.x, P.vel.z);
    const acting = (P.aimT || 0) > 0 || I.fire;
    updateAdultMinifigPose(P.man, dt, {
      speed: sp,
      air: !P.rig && !P.ground && !P.climb && !P.swim,
      climb: !!P.climb,
      aim: (P.aimT || 0) > 0,
      pitch: P.rig ? P.pitch : (acting ? P.pitch : 0),
      lookYaw: P.rig ? clamp(angDiff(P.rig.yaw(), P.yaw), -1, 1) : 0,
      sit: P.rig ? 1 : 0,
      talk: !!g.talking,
      parkour: P.parkour || null,
    });
  }
  syncAllNpcAdultMinifigs(dt);
  // Adaptive real raised 3D LEGO studs up close (fast 9-chunk radius on iPad -> 60-120 FPS; procedural studs seamlessly beyond!)
  if (started && g.world?.chunks) {
    const pcx = Math.floor(P.pos.x / 16), pcz = Math.floor(P.pos.z / 16);
    const maxSq = g.world.studDistSq || (g.view.isMobile ? 9 : 24);
    for (const c of g.world.chunks.values()) {
      const d2 = (c.cx - pcx) ** 2 + (c.cz - pcz) ** 2;
      if (c.mesh && !c.studs && c.st && d2 <= maxSq) g.world.makeStuds(c);
      else if (c.studs && d2 > maxSq + 8) g.world.dropStuds(c);
    }
  }
  // Lift third-person camera cleanly for 5.0-stud Adult Minifig (lowering smoothly during crouch/slide!)
  // Note: P.camZoom is now applied INSIDE g.camera(dt) BEFORE wall raycast so zooming out NEVER snaps inward!
  if (!paused && !bench.open && started && !P.rig) {
    g.view.cam.position.y += 1.35 - (P.parkour?.crouchAmt || 0) * 1.05;
  }
  if (bench.open) bench.frame();
  else if (g.view.cam.view?.enabled) g.view.cam.clearViewOffset();
  if (!paused) legoWater.update(dt, g.time);
  if (started && !paused) updateCollectibles(dt);
  if (bloodRT.active && started && !paused) bloodRT.step(dt);
  if ((hudT -= dt) < 0) { hudT = .1; hud(); }
  if (started && (sv += dt) > 12) { sv = 0; save(); }
}

function frame(now) {
  requestAnimationFrame(frame);
  const f0 = performance.now();
  const dt = Math.min(.1, (now - last) / 1000);
  last = now;
  try {
    tick(dt);
    multiplayer?.(dt);
    const r0 = performance.now();
    g.draw();
    perfStats.renderMs = performance.now() - r0;
  } catch (err) {
    recordCrashOrLag('crash', `frame: ${err?.message || err}`);
  }
  const fMs = performance.now() - f0;
  perfStats.frameMs = perfStats.frameMs * 0.85 + fMs * 0.15;
  perfStats.fps = perfStats.fps * 0.88 + (1000 / Math.max(1, dt * 1000)) * 0.12;
  perfStats.drawCalls = g.view?.r?.info?.render?.calls ?? 0;
  perfStats.triangles = g.view?.r?.info?.render?.triangles ?? 0;
  if (started && fMs > 50 && now - perfStats.lastSpikeT > 2000) {
    perfStats.lastSpikeT = now;
    recordCrashOrLag('lag', `Frame spike ${fMs.toFixed(1)}ms (phys ${perfStats.physicsMs.toFixed(1)}ms, render ${perfStats.renderMs.toFixed(1)}ms)`, { frameMs: fMs });
  }
  if ($('perftxt') && ((now | 0) % 12 === 0)) {
    const warn = perfStats.crashes > 0 || perfStats.fps < 35;
    $('perftxt').className = warn ? 'pf-warn' : '';
    $('perftxt').textContent = `${Math.round(perfStats.fps)} FPS · ${perfStats.frameMs.toFixed(0)}ms · ${perfStats.drawCalls}dc${perfStats.crashes ? ` · ${perfStats.crashes}err` : ''}`;
  }
  if (started && g.auto && !document.hidden) {
    if (dt > .034) slow++; else slow = Math.max(0, slow - 1);
    if (slow > 150 && g.view.quality > 0) { slow = 0; gfx(g.view.quality - 1); }
  }
}

function placePerfBar() {
  const host = touch || innerWidth < 1050 ? $('menu') : $('hud');
  if ($('perfbar').parentNode !== host) host.append($('perfbar'));
}
const resizeGame = () => { letGo(); g.updateRadius(); placePerfBar(); g.view.resize(); };
addEventListener('resize', resizeGame);
window.visualViewport?.addEventListener('resize', resizeGame);
if (touchDevice) touchOn();
hot();
help();
if (touch) { $('how').hidden = true; $('howt').hidden = false; }

if (!saved) { P.pos.set(24.5, 42 * H, 20.5); P.yaw = 0; P.pitch = -.08; }
placePerfBar();
applyGameMode(bootMode);
let need = 0, bootTicks = 0;
const boot = setInterval(() => {
  bootTicks++;
  need = Math.max(need, g.loading || 0);
  const c = [...g.world.chunks.values()].filter(c => c.mesh).length;
  // If Web Workers stall (e.g., strict sandboxed WebView/headless), fall back cleanly to synchronous meshing
  if (c === 0 && bootTicks >= 16 && g.world.workers) {
    g.world.startWorkers(seed, 0);
  }
  const k = Math.min(1, c / 9);
  $('load').style.setProperty('--v', k * 100 + '%');
  updateEngineBadge();
  if (k >= 1 && !P.placed) {
    P.placed = 1;
    buildVariedLegoTerrain();
    if (!saved) {
      P.pos.set(24.5, safeSurfaceY(24.5, 20.5, 0.8), 20.5);
    } else {
      P.pos.y = Math.max(P.pos.y, safeSurfaceY(P.pos.x, P.pos.z, 0.8));
    }
    antiBurialTicks = 40;
    updateHeldHandVisual();
    for (const r of g.saved || []) {
      const rp = P.pos.clone().fromArray(r.p);
      rp.y = Math.max(rp.y, safeSurfaceY(rp.x, rp.z, 1.5));
      const q = g.addRig({ name: r.n, kind: r.k, parts: r.parts, allowSeatless: true }, rp, r.y, 'folk');
      q.mine = true;
    }
    $('start').disabled = false;
    $('load').hidden = true;
    updateEngineBadge();
    initOptionalSiblingModules();
    clearInterval(boot);
    if (resumeMode) startGame();
  }
}, 120);

g.loadHold = () => !P.placed;
const st0 = g.step.bind(g);
g.step = dt => {
  if (!P.placed) {
    g.th = THEMES[0];
    g.world.update(P.pos.x, P.pos.z, g.rad, 9);
    g.time += dt;
    g.night = g.view.light(g.day, g.world.themeAt(P.pos.x, P.pos.z), P.pos, 0, dt);
    g.view.updateFar(P.pos.x, P.pos.z, (g.rad - 1.2) * 16);
    g.camera(dt);
    return;
  }
  if (!started) { P.yaw += dt * .06; P.pitch = -.12; }
  st0(dt);
};

$('start').addEventListener('click', startGame);
function startGame() {
  if (started || switchWorldIfNeeded()) return;
  initAudio();
  if (resumeMode) {
    // A cross-world restart can resume outside the original activation gesture.
    const resumeAudio = () => {
      initAudio();
      removeEventListener('keydown', resumeAudio, true);
      removeEventListener('pointerup', resumeAudio, true);
    };
    addEventListener('keydown', resumeAudio, true);
    addEventListener('pointerup', resumeAudio, true);
  }
  started = true;
  if (room) { multiplayer = startCoop(g, session); document.body.append($('online')); }
  $('title').hidden = true;
  $('hud').hidden = false;
  document.body.classList.add('play');
  if (g.gameMode !== 'test_world') lock();
  play('win');
  startProgressiveOmrPopulation();
  if (g.gameMode === 'test_world') openTestArena100();
  else if (!saved) g.toast('Explore 40 brick sets', touch
    ? 'Swipe the shortcuts for vehicles, spaceports and more.'
    : 'L opens the explorer · B opens the workbench · H opens the menu');
}

requestAnimationFrame(frame);
