// Everbrick Master-Builder Gameplay Director, 7-Tool Hotbar, Collectible Studs,
// Live World Activities (Sky-Rings, Stunt Ramps, Bullseye Target Towers),
// 1-Tap Fast-Travel & Procedural WebAudio LEGO Juice.
//
// Self-contained ES module: accepts `THREE` via `createGameplayDirector(THREE, ctx)` so it runs
// cleanly in both Browser (Mac + iPad Touch) and pure headless Node verification with zero crashes.

export const H = 1.2;    // Height of 1 LEGO brick (3 plates)
export const PL = 0.4;   // Height of 1 LEGO plate
export const SEA = 30;   // Sea level in world voxel cells (world Y = SEA * H = 36.0)

// ============================================================================
// 1. Authoritative Tool, Brick, OMR Blueprint, TNT, Paint, Material & Zone Data
// ============================================================================
export const TOOLS = Object.freeze([
  { slot: 1, id: 'snap',      name: 'Quick Brick Snap', short: 'Snap',    icon: '🧱', accent: '#f6b91c', hint: 'Click: Snap brick · R: Rotate 90° · Q/E: Brick · Right-Click: Pop' },
  { slot: 2, id: 'ultrahand', name: 'Ultrahand',        short: 'Grab',    icon: '🖐️', accent: '#ffc83d', hint: 'Click: Grab / Weld · R: Rotate · Q/E: Distance · Right-Click: Fling!' },
  { slot: 3, id: 'blaster',   name: 'Stud-Blaster',     short: 'Blaster', icon: '💥', accent: '#36c9ff', hint: 'Click: Fire kinetic brick · Right-Click: Pop & collect brick' },
  { slot: 4, id: 'stamper',   name: 'OMR Stamper',      short: 'Sets',    icon: '📦', accent: '#7bc52e', hint: 'Click: Rapid LEGO assembly · R: Rotate · Q/E: Next official set' },
  { slot: 5, id: 'tnt',       name: 'TNT & Plunger',    short: 'TNT',     icon: '🧨', accent: '#ef5a2f', hint: 'Click: Plant LEGO TNT · Right-Click: Push Plunger to Detonate!' },
  { slot: 6, id: 'vehicle',   name: 'Vehicle Pilot',    short: 'Ride',    icon: '🏎️', accent: '#14b4b6', hint: 'Click: Hop in or Spawn Car/Plane/Boat · Right-Click: Exit / Cycle' },
  { slot: 7, id: 'paint',     name: 'Paint & Material', short: 'Paint',   icon: '🎨', accent: '#ec7fae', hint: 'Click: Repaint / Swap Material · R: Mode · Q/E: Cycle · Right-Click: Sample' },
]);

export const HERO_BRICKS = Object.freeze([
  { id: 'brick_2x4', name: '2×4 Brick',    icon: '🧱', shape: 'brick',    size: [2, 3, 4], colorHex: 0xd8402b, mat: 'abs',       worldId: 23 },
  { id: 'brick_2x2', name: '2×2 Brick',    icon: '🟨', shape: 'brick',    size: [2, 3, 2], colorHex: 0xf6b91c, mat: 'abs',       worldId: 24 },
  { id: 'slope_45',  name: '45° Slope',    icon: '📐', shape: 'slope',    size: [2, 3, 2], colorHex: 0x2358b8, mat: 'abs',       worldId: 25 },
  { id: 'wheel',     name: 'Wheel',        icon: '🛞', shape: 'wheel',    size: [1, 3, 2], colorHex: 0x24282d, mat: 'abs',       worldId: 32 },
  { id: 'wing',      name: 'Wing',         icon: '🪽', shape: 'wing',     size: [4, 1, 3], colorHex: 0xf1eee6, mat: 'abs',       worldId: 22 },
  { id: 'thruster',  name: 'Thruster',     icon: '🔥', shape: 'thruster', size: [2, 3, 2], colorHex: 0xff6a2a, mat: 'steel',     worldId: 27 },
  { id: 'seat',      name: 'Cockpit Seat', icon: '💺', shape: 'seat',     size: [2, 4, 2], colorHex: 0x149a9c, mat: 'abs',       worldId: 26 },
  { id: 'cannon',    name: 'Cannon',       icon: '🔫', shape: 'cannon',   size: [1, 3, 3], colorHex: 0x4d565d, mat: 'steel',     worldId: 28 },
  { id: 'door',      name: 'Door Frame',   icon: '🚪', shape: 'door',     size: [3, 6, 1], colorHex: 0x8a5631, mat: 'wood',      worldId: 19 },
  { id: 'apple',     name: 'Apple',        icon: '🍎', shape: 'apple',    size: [1, 2, 1], colorHex: 0xd8402b, mat: 'abs',       worldId: 23 },
  { id: 'tomato',    name: 'Tomato',       icon: '🍅', shape: 'tomato',   size: [2, 2, 2], colorHex: 0xe63422, mat: 'tomato',    worldId: 23 },
  { id: 'tnt_core',  name: 'TNT Core',     icon: '🧨', shape: 'tnt',      size: [2, 3, 2], colorHex: 0xd8402b, mat: 'explosive', worldId: 23, explosive: true },
]);

export const OMR_BLUEPRINTS = Object.freeze([
  { id: '10226-1', name: 'Sopwith Camel',     icon: '✈️', kind: 'air',       footprint: [10, 5, 10], accentHex: 0x3f9d46 },
  { id: '7236-1',  name: 'Police Car',        icon: '🚔', kind: 'land',      footprint: [6, 4, 10],  accentHex: 0x2358b8 },
  { id: '9395-1',  name: 'Pick-Up Tow Truck', icon: '🛻', kind: 'land',      footprint: [7, 5, 13],  accentHex: 0xd8402b },
  { id: '7140-1',  name: 'X-Wing Fighter',    icon: '🚀', kind: 'air',       footprint: [12, 4, 12], accentHex: 0xf1eee6 },
  { id: '9396-1',  name: 'Rescue Helicopter', icon: '🚁', kind: 'air',       footprint: [8, 6, 14],  accentHex: 0xf6b91c },
  { id: '5891-1',  name: 'Apple Tree House',  icon: '🏡', kind: 'structure', footprint: [14, 9, 14], accentHex: 0x3f9d46 },
]);

export const TNT_MODES = Object.freeze([
  { id: 'tnt_brick', name: 'TNT Brick',      icon: '🧨', radius: 5.8, power: 28, size: [2, 3, 2], fuse: 0,   desc: 'Snap onto anything & trigger with Plunger (Right-Click)' },
  { id: 'tnt_crate', name: 'Mega TNT Crate', icon: '📦', radius: 8.8, power: 48, size: [3, 4, 3], fuse: 0,   desc: 'Heavy structural demolition charge with chain reaction' },
  { id: 'timed_tnt', name: '3s Timed Bomb',  icon: '⏱️', radius: 6.8, power: 36, size: [2, 3, 2], fuse: 3.0, desc: 'Auto-blasts after 3s — throw & clear out!' },
]);

export const VEHICLE_SPAWN_PRESETS = Object.freeze([
  { id: 'auto',    name: 'Auto Context', icon: '✨', kind: 'auto' },
  { id: '7236-1',  name: 'Police Car',   icon: '🚔', kind: 'land' },
  { id: '10226-1', name: 'Sopwith Camel',icon: '✈️', kind: 'air' },
  { id: '314-1',   name: 'Harbor Boat',  icon: '⛵', kind: 'sea' },
  { id: '7140-1',  name: 'X-Wing',       icon: '🚀', kind: 'air' },
  { id: '9396-1',  name: 'Rescue Heli',  icon: '🚁', kind: 'air' },
]);

export const PAINT_COLORS = Object.freeze([
  { id: 'tomato',    name: 'Tomato Red',   hex: 0xd8402b, css: '#d8402b', worldId: 23, partCol: 0 },
  { id: 'sunflower', name: 'LEGO Yellow',  hex: 0xf6b91c, css: '#f6b91c', worldId: 24, partCol: 2 },
  { id: 'cobalt',    name: 'Cobalt Blue',  hex: 0x2358b8, css: '#2358b8', worldId: 25, partCol: 5 },
  { id: 'meadow',    name: 'Meadow Green', hex: 0x3f9d46, css: '#3f9d46', worldId: 1,  partCol: 3 },
  { id: 'tangerine', name: 'Tangerine',    hex: 0xf0801f, css: '#f0801f', worldId: 27, partCol: 1 },
  { id: 'chalk',     name: 'Chalk White',  hex: 0xf1eee6, css: '#f1eee6', worldId: 22, partCol: 8 },
  { id: 'coal',      name: 'Coal Black',   hex: 0x1f2327, css: '#1f2327', worldId: 32, partCol: 11 },
  { id: 'lagoon',    name: 'Lagoon Teal',  hex: 0x149a9c, css: '#149a9c', worldId: 26, partCol: 4 },
  { id: 'plum',      name: 'Royal Plum',   hex: 0x7a3f98, css: '#7a3f98', worldId: 30, partCol: 6 },
  { id: 'bubblegum', name: 'Bubblegum',    hex: 0xec7fae, css: '#ec7fae', worldId: 31, partCol: 7 },
  { id: 'cyan',      name: 'Glow Cyan',    hex: 0x5fe9ff, css: '#5fe9ff', worldId: 16, partCol: 14 },
  { id: 'gold',      name: 'Metallic Gold',hex: 0xffc83d, css: '#ffc83d', worldId: 24, partCol: 2 },
]);

export const PAINT_MATERIALS = Object.freeze([
  { id: 'abs',       name: 'ABS',       icon: '🧱', hpMult: 1.0,  roughness: 0.22, metalness: 0.0,  opacity: 1.0,  transparent: false, emissive: 0x000000 },
  { id: 'steel',     name: 'Steel',     icon: '🔩', hpMult: 3.2,  roughness: 0.26, metalness: 0.86, opacity: 1.0,  transparent: false, emissive: 0x0a0d12 },
  { id: 'glass',     name: 'Glass',     icon: '🪟', hpMult: 0.65, roughness: 0.06, metalness: 0.05, opacity: 0.44, transparent: true,  emissive: 0x0c2430 },
  { id: 'wood',      name: 'Wood',      icon: '🪵', hpMult: 0.85, roughness: 0.68, metalness: 0.0,  opacity: 1.0,  transparent: false, emissive: 0x000000 },
  { id: 'tomato',    name: 'Tomato',    icon: '🍅', hpMult: 0.14, roughness: 0.34, metalness: 0.0,  opacity: 1.0,  transparent: false, emissive: 0x1a0400, colorOverride: 0xe63422, squishy: true },
  { id: 'explosive', name: 'Explosive', icon: '🧨', hpMult: 0.40, roughness: 0.28, metalness: 0.10, opacity: 1.0,  transparent: false, emissive: 0x5c1100, explosive: true },
  { id: 'cnt',       name: 'CNT',       icon: '🌌', hpMult: 12.0, roughness: 0.14, metalness: 0.72, opacity: 1.0,  transparent: false, emissive: 0x08394d },
]);

export const PAINT_MATERIAL_MAP = Object.freeze(Object.fromEntries(PAINT_MATERIALS.map(m => [m.id, m])));

export const STUD_TIERS = Object.freeze({
  silver: { id: 'silver', name: 'Silver Stud', value: 10,    hex: 0xd9e3ed, emissive: 0x1c2530, radius: 0.42, baseHz: 587.33 },
  gold:   { id: 'gold',   name: 'Gold Stud',   value: 100,   hex: 0xffd23f, emissive: 0x4a2f00, radius: 0.48, baseHz: 659.25 },
  blue:   { id: 'blue',   name: 'Blue Stud',   value: 1000,  hex: 0x2f9bff, emissive: 0x0b3a7a, radius: 0.54, baseHz: 783.99 },
  purple: { id: 'purple', name: 'Purple Stud', value: 10000, hex: 0xc24dff, emissive: 0x521285, radius: 0.62, baseHz: 987.77 },
});

export const FAST_TRAVEL_ZONES = Object.freeze([
  { id: 'downtown',    name: 'Downtown',    icon: '🏙️', pos: [22, 36 * H + 1.5, 42],        yaw: 0,              cityStyle: 'modern',    desc: 'Skyscrapers, city cars & boulevards' },
  { id: 'airfield',    name: 'Airfield',    icon: '✈️', pos: [86, 36 * H + 1.5, 2],         yaw: 0,              cityStyle: null,        desc: 'Runway planes & Golden Sky-Rings' },
  { id: 'stunt_alley', name: 'Stunt Alley', icon: '🔥', pos: [25, 36 * H + 1.5, 16],        yaw: 0,              cityStyle: 'modern',    desc: 'Stunt ramps, arches & bullseye towers' },
  { id: 'harbor',      name: 'LEGO Harbor', icon: '⛵', pos: [-42, (SEA + 2) * H + 1.5, 24], yaw: -Math.PI / 2,  cityStyle: null,        desc: 'Solid-brick harbor pier & speedboats' },
  { id: 'spaceport',   name: 'Spaceport',   icon: '🚀', pos: [26, 36 * H + 1.5, -36],       yaw: Math.PI,        cityStyle: 'spaceport', desc: 'X-Wing pads & orbital launch gantry' },
  { id: 'oldtown',     name: 'Old Town',    icon: '🏰', pos: [-22, 36 * H + 1.5, -18],      yaw: Math.PI * 0.75, cityStyle: 'medieval',  desc: 'Cottages, plaza & classic brick keep' },
]);

const ZONE_ALIASES = Object.freeze({
  downtown: 'downtown',
  city: 'downtown',
  airfield: 'airfield',
  runway: 'airfield',
  stunt_alley: 'stunt_alley',
  'stunt-alley': 'stunt_alley',
  stunt: 'stunt_alley',
  stunts: 'stunt_alley',
  harbor: 'harbor',
  lego_harbor: 'harbor',
  'lego-harbor': 'harbor',
  spaceport: 'spaceport',
  oldtown: 'oldtown',
  old_town: 'oldtown',
  'old-town': 'oldtown',
});

// ============================================================================
// 2. Procedural WebAudio LEGO Game Juice Synthesizer (Zero-Asset, Headless-Safe)
// ============================================================================
let _sharedAudioCtx = null;
let _sharedNoiseBuf = null;
let _audioMuted = false;

function getAudioContext(overrideCtx = null) {
  if (_audioMuted) return null;
  if (overrideCtx) return overrideCtx;
  if (_sharedAudioCtx) {
    if (_sharedAudioCtx.state === 'suspended') {
      try { _sharedAudioCtx.resume?.().catch?.(() => {}); } catch {}
    }
    return _sharedAudioCtx;
  }
  const g = typeof globalThis !== 'undefined' ? globalThis : null;
  const AC = g?.AudioContext || g?.webkitAudioContext;
  if (!AC) return null;
  try {
    _sharedAudioCtx = new AC();
    if (_sharedAudioCtx.state === 'suspended') {
      _sharedAudioCtx.resume?.().catch?.(() => {});
    }
    return _sharedAudioCtx;
  } catch {
    return null;
  }
}

function getNoiseBuffer(ac) {
  if (!ac) return null;
  if (_sharedNoiseBuf && _sharedNoiseBuf._ac === ac) return _sharedNoiseBuf;
  try {
    const sr = ac.sampleRate || 44100;
    const buf = ac.createBuffer(1, Math.floor(sr * 1.2), sr);
    const data = buf.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    buf._ac = ac;
    _sharedNoiseBuf = buf;
    return buf;
  } catch {
    return null;
  }
}

export function setGameplayAudioMuted(flag) {
  _audioMuted = !!flag;
}

export function unlockGameplayAudio(overrideCtx = null) {
  return !!getAudioContext(overrideCtx);
}

/** Crisp tactile injection-molded ABS LEGO brick *CLICK-SNAP!* */
export function playLegoClick(pitchScale = 1.0, audioCtx = null) {
  const ac = getAudioContext(audioCtx);
  if (!ac) return false;
  try {
    const now = ac.currentTime || 0;
    const p = Math.max(0.55, Math.min(1.85, Number(pitchScale) || 1.0));
    const master = ac.createGain();
    master.gain.setValueAtTime(0.28, now);
    master.gain.exponentialRampToValueAtTime(0.0001, now + 0.085);
    master.connect(ac.destination);

    // High-frequency ABS transient snap burst
    const nb = getNoiseBuffer(ac);
    if (nb) {
      const src = ac.createBufferSource();
      src.buffer = nb;
      const bp = ac.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(3600 * p, now);
      bp.Q.setValueAtTime(2.2, now);
      const ng = ac.createGain();
      ng.gain.setValueAtTime(0.55, now);
      ng.gain.exponentialRampToValueAtTime(0.0001, now + 0.032);
      src.connect(bp);
      bp.connect(ng);
      ng.connect(master);
      src.start(now);
      src.stop(now + 0.035);
    }

    // Hollow ABS shell resonance (two-stage clutch click!)
    for (const [delay, freq, gainVal, dur] of [
      [0.0,   1240 * p, 0.34, 0.042],
      [0.011, 2680 * p, 0.22, 0.034],
      [0.014, 240 * p,  0.26, 0.055],
    ]) {
      const osc = ac.createOscillator();
      const g = ac.createGain();
      osc.type = delay > 0.012 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(freq, now + delay);
      osc.frequency.exponentialRampToValueAtTime(Math.max(80, freq * 0.72), now + delay + dur);
      g.gain.setValueAtTime(0.0001, now + delay);
      g.gain.linearRampToValueAtTime(gainVal, now + delay + 0.002);
      g.gain.exponentialRampToValueAtTime(0.0001, now + delay + dur);
      osc.connect(g);
      g.connect(master);
      osc.start(now + delay);
      osc.stop(now + delay + dur + 0.005);
    }
    return true;
  } catch {
    return false;
  }
}

/** Iconic ascending metallic LEGO stud *ding-ding-ding!* chime with combo pitch climb */
export function playStudChime(comboStep = 0, tier = 'silver', audioCtx = null) {
  const ac = getAudioContext(audioCtx);
  if (!ac) return false;
  try {
    const now = ac.currentTime || 0;
    const spec = STUD_TIERS[tier] || STUD_TIERS.silver;
    // Pentatonic-bright upward ladder capped cleanly at +14 semitones
    const semis = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24];
    const step = Math.max(0, Math.min(semis.length - 1, comboStep | 0));
    const rootHz = spec.baseHz * Math.pow(2, semis[step] / 12);
    const notes = tier === 'purple' ? [rootHz, rootHz * 1.25, rootHz * 1.5, rootHz * 2.0]
      : tier === 'blue' ? [rootHz, rootHz * 1.5]
      : [rootHz];

    notes.forEach((hz, idx) => {
      const t0 = now + idx * 0.038;
      const dur = tier === 'purple' ? 0.34 : 0.22;
      const env = ac.createGain();
      env.gain.setValueAtTime(0.0001, t0);
      env.gain.linearRampToValueAtTime(0.22 / (1 + idx * 0.25), t0 + 0.004);
      env.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      env.connect(ac.destination);

      const o1 = ac.createOscillator();
      o1.type = 'sine';
      o1.frequency.setValueAtTime(hz, t0);
      o1.connect(env);
      o1.start(t0);
      o1.stop(t0 + dur + 0.01);

      // Metallic bell harmonic overtone
      const o2 = ac.createOscillator();
      const g2 = ac.createGain();
      o2.type = 'triangle';
      o2.frequency.setValueAtTime(hz * 2.0, t0);
      g2.gain.setValueAtTime(0.28, t0);
      g2.gain.exponentialRampToValueAtTime(0.0001, t0 + dur * 0.55);
      o2.connect(g2);
      g2.connect(env);
      o2.start(t0);
      o2.stop(t0 + dur * 0.6);
    });
    return true;
  } catch {
    return false;
  }
}

/** Cascading ABS plastic brick scatter clatter on collapse or bounce */
export function playPlasticClatter(intensity = 1.0, count = 5, audioCtx = null) {
  const ac = getAudioContext(audioCtx);
  if (!ac) return false;
  try {
    const now = ac.currentTime || 0;
    const n = Math.max(2, Math.min(8, count | 0));
    const amp = Math.max(0.15, Math.min(1.5, Number(intensity) || 1.0));
    for (let i = 0; i < n; i++) {
      const t0 = now + i * (0.022 + Math.random() * 0.028);
      const hz = (880 + Math.random() * 980);
      const env = ac.createGain();
      env.gain.setValueAtTime(0.0001, t0);
      env.gain.linearRampToValueAtTime(0.16 * amp / (1 + i * 0.22), t0 + 0.002);
      env.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.055);
      env.connect(ac.destination);

      const osc = ac.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(hz, t0);
      osc.frequency.exponentialRampToValueAtTime(hz * 0.62, t0 + 0.05);
      osc.connect(env);
      osc.start(t0);
      osc.stop(t0 + 0.06);
    }
    return true;
  } catch {
    return false;
  }
}

/** Punchy LEGO blast + tumbling ABS scatter tail */
export function playBrickBoom(scale = 1.0, audioCtx = null) {
  const ac = getAudioContext(audioCtx);
  if (!ac) return false;
  try {
    const now = ac.currentTime || 0;
    const s = Math.max(0.35, Math.min(2.0, Number(scale) || 1.0));
    // Sub punch drop
    const sub = ac.createOscillator();
    const sg = ac.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(140 * Math.min(1.2, s), now);
    sub.frequency.exponentialRampToValueAtTime(34, now + 0.34 * s);
    sg.gain.setValueAtTime(0.38 * Math.min(1.25, s), now);
    sg.gain.exponentialRampToValueAtTime(0.0001, now + 0.38 * s);
    sub.connect(sg);
    sg.connect(ac.destination);
    sub.start(now);
    sub.stop(now + 0.4 * s);

    // Filtered noise crack
    const nb = getNoiseBuffer(ac);
    if (nb) {
      const src = ac.createBufferSource();
      src.buffer = nb;
      const lp = ac.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(1800, now);
      lp.frequency.exponentialRampToValueAtTime(260, now + 0.32 * s);
      const ng = ac.createGain();
      ng.gain.setValueAtTime(0.36 * Math.min(1.2, s), now);
      ng.gain.exponentialRampToValueAtTime(0.0001, now + 0.36 * s);
      src.connect(lp);
      lp.connect(ng);
      ng.connect(ac.destination);
      src.start(now);
      src.stop(now + 0.38 * s);
    }

    // Plastic brick debris scatter tail
    playPlasticClatter(0.85 * Math.min(1.3, s), Math.min(7, Math.round(4 + s * 2)), ac);
    return true;
  } catch {
    return false;
  }
}

/** Iconic *The LEGO Movie* rapid brick-by-brick *takatakataka* snap assembly audio */
export function playRapidBuild(stepIndex = 0, totalSteps = 12, audioCtx = null) {
  const ac = getAudioContext(audioCtx);
  if (!ac) return false;
  try {
    const t = Math.max(0, Math.min(1, stepIndex / Math.max(1, totalSteps - 1)));
    playLegoClick(0.82 + t * 0.65, ac);
    if (stepIndex >= totalSteps - 1) {
      // Celebratory LEGO master-build completion triad!
      playStudChime(4, 'gold', ac);
      playStudChime(7, 'blue', ac);
    }
    return true;
  } catch {
    return false;
  }
}

// ============================================================================
// 3. Fallback Multi-Brick OMR Assembly Recipes (Authentic LEGO Proportions)
// ============================================================================
function buildFallbackOmrParts(setId) {
  const B = (id, x, y, z, s, c, f = 0) => ({ id, x, y, z, s, c, f });
  switch (setId) {
    case '10226-1': // Sopwith Camel biplane (green/tan/brown)
      return [
        B('wheel', -2, 0, 2, [1, 3, 2], 11), B('wheel', 1, 0, 2, [1, 3, 2], 11),
        B('brick', -1, 1, -4, [2, 3, 8], 3), B('seat', -1, 4, -1, [2, 4, 2], 12),
        B('wing', -5, 2, 0, [10, 1, 3], 13), B('wing', -5, 7, 0, [10, 1, 3], 3),
        B('brick', -4, 3, 1, [1, 4, 1], 12), B('brick', 3, 3, 1, [1, 4, 1], 12),
        B('wing', -2, 4, -5, [4, 1, 2], 3), B('nozzle', -1, 2, 4, [2, 3, 1], 10),
        B('rotor', -2, 2, 5, [4, 1, 4], 12), B('slope', -1, 4, 2, [2, 2, 2], 3),
      ];
    case '7236-1': // Police Car (white/black/blue with red-blue roof beacon)
      return [
        B('wheel', -2, 0, 2, [1, 3, 2], 11), B('wheel', 2, 0, 2, [1, 3, 2], 11),
        B('wheel', -2, 0, -3, [1, 3, 2], 11), B('wheel', 2, 0, -3, [1, 3, 2], 11),
        B('plate', -2, 1, -4, [5, 1, 9], 11), B('brick', -2, 2, -4, [5, 2, 3], 8),
        B('brick', -2, 2, 2, [5, 2, 3], 8), B('seat', -1, 2, -1, [2, 3, 2], 5),
        B('glass', -2, 4, 0, [5, 2, 2], 14), B('plate', -2, 6, -2, [5, 1, 4], 8),
        B('lamp', -1, 7, -1, [1, 1, 1], 0), B('lamp', 1, 7, -1, [1, 1, 1], 14),
        B('nozzle', -1, 2, -5, [2, 2, 1], 10),
      ];
    case '9395-1': // Pick-Up Tow Truck (red/grey heavy chassis + rear tow boom)
      return [
        B('wheel', -3, 0, 3, [1, 3, 2], 11), B('wheel', 3, 0, 3, [1, 3, 2], 11),
        B('wheel', -3, 0, -4, [1, 3, 2], 11), B('wheel', 3, 0, -4, [1, 3, 2], 11),
        B('plate', -3, 1, -6, [7, 1, 12], 10), B('brick', -3, 2, 1, [7, 3, 5], 0),
        B('seat', -1, 2, 2, [2, 3, 2], 11), B('glass', -2, 5, 2, [5, 2, 2], 14),
        B('plate', -2, 7, 1, [5, 1, 3], 0), B('brick', -2, 2, -5, [5, 2, 5], 9),
        B('slope', -1, 4, -5, [2, 4, 4], 2), B('lamp', 0, 8, 2, [1, 1, 1], 15),
      ];
    case '7140-1': // X-Wing Starfighter (white/red S-foils + glowing ion engines)
      return [
        B('brick', -1, 1, -4, [2, 3, 10], 8), B('slope', -1, 1, 6, [2, 2, 3], 8),
        B('seat', -1, 4, -1, [2, 3, 2], 10), B('glass', -1, 4, 1, [2, 3, 3], 14),
        B('wing', -6, 3, -3, [5, 1, 3], 8), B('wing', 1, 3, -3, [5, 1, 3], 8),
        B('wing', -6, 1, -3, [5, 1, 3], 0), B('wing', 1, 1, -3, [5, 1, 3], 0),
        B('tube', -6, 3, -1, [1, 1, 4], 9), B('tube', 5, 3, -1, [1, 1, 4], 9),
        B('nozzle', -2, 2, -5, [1, 2, 2], 15), B('nozzle', 1, 2, -5, [1, 2, 2], 15),
      ];
    case '9396-1': // Rescue Helicopter (yellow/red fuselage + twin rotors)
      return [
        B('plate', -2, 0, -4, [5, 1, 10], 11), B('brick', -2, 1, -2, [5, 4, 7], 2),
        B('brick', -1, 2, -7, [2, 2, 5], 0), B('seat', -1, 2, 1, [2, 3, 2], 10),
        B('glass', -2, 4, 2, [5, 3, 3], 14), B('brick', -1, 5, -1, [2, 2, 4], 0),
        B('rotor', -4, 7, -1, [8, 1, 8], 11), B('rotor', -1, 4, -8, [3, 1, 3], 2),
        B('lamp', 0, 5, 5, [1, 1, 1], 17),
      ];
    case '314-1': // Harbor Police Launch Boat (hull + cabin + beacon)
      return [
        B('plate', -2, 0, -5, [5, 1, 10], 5), B('brick', -2, 1, -5, [5, 2, 9], 8),
        B('slope', -2, 1, 4, [5, 2, 2], 5), B('seat', -1, 3, 0, [2, 3, 2], 10),
        B('glass', -2, 3, 1, [5, 3, 2], 14), B('plate', -2, 6, -1, [5, 1, 3], 8),
        B('lamp', 0, 7, 0, [1, 1, 1], 14), B('nozzle', -1, 1, -6, [2, 2, 1], 10),
      ];
    case '5891-1': // Apple Tree House (white cottage + blue roof + apple tree!)
    default:
      return [
        B('plate', -6, 0, -6, [12, 1, 12], 3),
        B('brick', -5, 1, -4, [8, 5, 7], 8),
        B('brick', -2, 1, 3, [2, 4, 1], 12),
        B('glass', -4, 2, 3, [2, 2, 1], 14),
        B('glass', 1, 2, 3, [2, 2, 1], 14),
        B('slope', -6, 6, -5, [10, 3, 9], 5),
        B('slope', -5, 9, -4, [8, 2, 7], 5),
        B('brick', 4, 1, 2, [2, 5, 2], 12), // Apple tree trunk
        B('brick', 3, 6, 1, [4, 3, 4], 3),  // Foliage
        B('round', 3, 6, 4, [1, 1, 1], 0), // Red apple
        B('round', 5, 7, 1, [1, 1, 1], 0), // Red apple
        B('lamp', -3, 5, 4, [1, 1, 1], 17),
      ];
  }
}

const PART_COLOR_HEX = [
  0xd8402b, 0xf0801f, 0xf6b91c, 0x3f9d46, 0x149a9c, 0x2358b8,
  0x7a3f98, 0xec7fae, 0xf1eee6, 0x9aa3a9, 0x4d565d, 0x1f2327,
  0x8a5631, 0xd9bd87, 0x5fe9ff, 0xff6a2a, 0xa8ff4f, 0xfff3cf,
];

// ============================================================================
// 4. Main Gameplay Director Factory
// ============================================================================
export function createGameplayDirector(THREE, ctx = {}) {
  const scene = ctx.scene || null;
  const camera = ctx.camera || null;
  const player = ctx.player || null;
  const world = ctx.world || null;

  const getRigs = () => (Array.isArray(ctx.rigs) ? ctx.rigs : Array.isArray(ctx.game?.rigs) ? ctx.game.rigs : []);

  const rootGroup = new THREE.Group();
  rootGroup.name = 'EverbrickGameplayDirector';
  const placedGroup = new THREE.Group();
  const rubbleGroup = new THREE.Group();
  const projectileGroup = new THREE.Group();
  const studGroup = new THREE.Group();
  const assemblyGroup = new THREE.Group();
  const activitiesGroup = new THREE.Group();
  const previewGroup = new THREE.Group();
  const beamGroup = new THREE.Group();
  const tntGroup = new THREE.Group();

  rootGroup.add(
    placedGroup,
    rubbleGroup,
    projectileGroup,
    studGroup,
    assemblyGroup,
    activitiesGroup,
    previewGroup,
    beamGroup,
    tntGroup,
  );
  scene?.add?.(rootGroup);

  // Reusable math scratch
  const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
  const tmpA = V3();
  const tmpB = V3();
  const tmpC = V3();
  const UP = V3(0, 1, 0);

  // Track created geometries/materials for leak-free dispose()
  const ownedDisposables = [];
  const track = (obj) => { if (obj && typeof obj.dispose === 'function') ownedDisposables.push(obj); return obj; };

  // Shared LEGO stud geometry (authentic chamfered stud profile)
  const studGeo = track(new THREE.CylinderGeometry(0.28, 0.30, 0.21, 10));
  const unitBoxGeo = track(new THREE.BoxGeometry(1, 1, 1));
  const rubbleGeo = track(new THREE.BoxGeometry(0.86, H * 0.72, 0.86));
  const projectileGeo = track(new THREE.BoxGeometry(0.62, 0.56, 1.05));
  const collectibleStudGeo = track(new THREE.CylinderGeometry(0.42, 0.45, 0.26, 14));
  const collectibleCapGeo = track(new THREE.CylinderGeometry(0.26, 0.27, 0.16, 12));

  function makeAbsMaterial(hex, matId = 'abs', extra = {}) {
    const m = PAINT_MATERIAL_MAP[matId] || PAINT_MATERIAL_MAP.abs;
    const color = m.colorOverride ?? hex;
    const opts = {
      color,
      roughness: m.roughness,
      metalness: m.metalness,
      emissive: m.emissive || 0x000000,
      emissiveIntensity: m.emissive ? 0.55 : 0,
      transparent: !!m.transparent,
      opacity: m.opacity ?? 1,
      ...extra,
    };
    const MatCtor = THREE.MeshPhysicalMaterial || THREE.MeshStandardMaterial || THREE.MeshBasicMaterial;
    if (MatCtor === THREE.MeshPhysicalMaterial) {
      opts.clearcoat = m.id === 'wood' ? 0.1 : 0.82;
      opts.clearcoatRoughness = 0.14;
    }
    return new MatCtor(opts);
  }

  // Build crisp 3D LEGO hero brick mesh with real top studs & shape geometry
  function buildHeroBrickGroup(spec, colorHex, matId = 'abs', isGhost = false) {
    const group = new THREE.Group();
    const [sw, shPlates, sl] = spec.size || [2, 3, 2];
    const w = sw;
    const h = shPlates * PL;
    const l = sl;
    const mat = isGhost
      ? new (THREE.MeshStandardMaterial || THREE.MeshBasicMaterial)({
          color: colorHex,
          emissive: 0x38d8ff,
          emissiveIntensity: 0.45,
          transparent: true,
          opacity: 0.48,
          roughness: 0.2,
          depthWrite: false,
        })
      : makeAbsMaterial(colorHex, matId);

    const addPart = (geo, px, py, pz, customMat = mat, rx = 0, ry = 0, rz = 0) => {
      const m = new THREE.Mesh(geo, customMat);
      m.position.set(px, py, pz);
      if (rx || ry || rz) m.rotation.set(rx, ry, rz);
      if (!isGhost) { m.castShadow = true; m.receiveShadow = true; }
      group.add(m);
      return m;
    };

    const addTopStuds = (nx, nz, topY, studMat = mat) => {
      for (let ix = 0; ix < nx; ix++) {
        for (let iz = 0; iz < nz; iz++) {
          const sx = -nx / 2 + ix + 0.5;
          const sz = -nz / 2 + iz + 0.5;
          const sMesh = new THREE.Mesh(studGeo, studMat);
          sMesh.position.set(sx, topY + 0.105, sz);
          group.add(sMesh);
        }
      }
    };

    const shape = spec.shape || 'brick';
    if (shape === 'slope') {
      // Base flange + angled slope deck + rear studs
      addPart(new THREE.BoxGeometry(w - 0.04, h * 0.28, l - 0.04), 0, h * 0.14, 0);
      addPart(new THREE.BoxGeometry(w - 0.04, h * 0.72, l * 0.42), 0, h * 0.64, -l * 0.28);
      addPart(new THREE.BoxGeometry(w - 0.05, h * 0.24, Math.hypot(h * 0.72, l * 0.64)), 0, h * 0.52, l * 0.12, mat, Math.atan2(h * 0.72, l * 0.64), 0, 0);
      addTopStuds(Math.max(1, Math.round(w)), 1, h);
    } else if (shape === 'wheel') {
      const tireMat = isGhost ? mat : makeAbsMaterial(0x1b1e23, 'abs', { roughness: 0.78 });
      const rimMat = isGhost ? mat : makeAbsMaterial(0xd8e0e6, 'steel');
      addPart(new THREE.CylinderGeometry(h * 0.48, h * 0.48, w * 0.88, 16), 0, h * 0.5, 0, tireMat, 0, 0, Math.PI / 2);
      addPart(new THREE.CylinderGeometry(h * 0.28, h * 0.28, w * 0.94, 12), 0, h * 0.5, 0, rimMat, 0, 0, Math.PI / 2);
    } else if (shape === 'wing') {
      addPart(new THREE.BoxGeometry(w - 0.04, h, l * 0.78), 0, h * 0.5, -l * 0.08);
      addPart(new THREE.BoxGeometry(w * 0.68, h * 0.86, l * 0.34), -w * 0.12, h * 0.5, l * 0.32);
      addTopStuds(Math.min(4, Math.max(1, Math.round(w))), 2, h);
    } else if (shape === 'thruster') {
      const darkMat = isGhost ? mat : makeAbsMaterial(0x3a424a, 'steel');
      const glowMat = isGhost ? mat : makeAbsMaterial(0xff7828, 'abs', { emissive: 0xff5a1a, emissiveIntensity: 1.4 });
      addPart(new THREE.CylinderGeometry(w * 0.34, w * 0.48, h * 0.75, 14), 0, h * 0.45, 0, darkMat, Math.PI / 2, 0, 0);
      addPart(new THREE.CylinderGeometry(w * 0.28, w * 0.28, 0.18, 12), 0, h * 0.45, -h * 0.34, glowMat, Math.PI / 2, 0, 0);
      addPart(new THREE.BoxGeometry(w * 0.75, h * 0.25, l * 0.7), 0, h * 0.88, 0, mat);
      addTopStuds(1, 1, h);
    } else if (shape === 'seat') {
      addPart(new THREE.BoxGeometry(w - 0.08, h * 0.28, l - 0.08), 0, h * 0.14, 0);
      addPart(new THREE.BoxGeometry(w - 0.12, h * 0.75, l * 0.24), 0, h * 0.62, -l * 0.36);
      const armMat = isGhost ? mat : makeAbsMaterial(0x2a3238, 'abs');
      addPart(new THREE.BoxGeometry(0.24, h * 0.42, l * 0.65), -w * 0.42, h * 0.44, 0, armMat);
      addPart(new THREE.BoxGeometry(0.24, h * 0.42, l * 0.65),  w * 0.42, h * 0.44, 0, armMat);
    } else if (shape === 'cannon') {
      const barrelMat = isGhost ? mat : makeAbsMaterial(0x3f474f, 'steel');
      const tipMat = isGhost ? mat : makeAbsMaterial(0x5fe9ff, 'abs', { emissive: 0x36c9ff, emissiveIntensity: 1.2 });
      addPart(new THREE.BoxGeometry(w * 0.92, h * 0.32, l * 0.45), 0, h * 0.16, -l * 0.12, mat);
      addPart(new THREE.CylinderGeometry(0.26, 0.32, l * 0.92, 12), 0, h * 0.56, l * 0.08, barrelMat, Math.PI / 2, 0, 0);
      addPart(new THREE.CylinderGeometry(0.20, 0.20, 0.16, 10), 0, h * 0.56, l * 0.54, tipMat, Math.PI / 2, 0, 0);
    } else if (shape === 'door') {
      // Open doorway frame (left post, right post, top lintel with studs)
      const postW = 0.48;
      addPart(new THREE.BoxGeometry(postW, h, l - 0.04), -w / 2 + postW / 2, h * 0.5, 0);
      addPart(new THREE.BoxGeometry(postW, h, l - 0.04),  w / 2 - postW / 2, h * 0.5, 0);
      addPart(new THREE.BoxGeometry(w - 0.04, PL * 1.4, l - 0.04), 0, h - PL * 0.7, 0);
      addTopStuds(Math.max(1, Math.round(w)), Math.max(1, Math.round(l)), h);
    } else if (shape === 'apple' || shape === 'tomato') {
      const rad = Math.min(w, l) * 0.44;
      const bodyGeo = new THREE.SphereGeometry(rad, 12, 10);
      const bodyMesh = addPart(bodyGeo, 0, rad * 0.92, 0);
      bodyMesh.scale.set(1.06, shape === 'tomato' ? 0.82 : 0.96, 1.06);
      const stemMat = isGhost ? mat : makeAbsMaterial(0x6e4322, 'wood');
      const leafMat = isGhost ? mat : makeAbsMaterial(0x3f9d46, 'abs');
      addPart(new THREE.CylinderGeometry(0.08, 0.10, 0.26, 6), 0, rad * 1.85, 0, stemMat);
      addPart(new THREE.BoxGeometry(0.32, 0.08, 0.18), 0.16, rad * 1.88, 0, leafMat, 0, 0.3, 0.25);
    } else if (shape === 'tnt') {
      const redMat = isGhost ? mat : makeAbsMaterial(0xd83220, 'explosive');
      const bandMat = isGhost ? mat : makeAbsMaterial(0xf7f2e4, 'abs');
      const darkMat = isGhost ? mat : makeAbsMaterial(0x1b1e23, 'abs');
      const ledMat = isGhost ? mat : makeAbsMaterial(0xff3824, 'abs', { emissive: 0xff2200, emissiveIntensity: 1.8 });
      addPart(new THREE.BoxGeometry(w - 0.04, h - 0.02, l - 0.04), 0, h * 0.5, 0, redMat);
      addPart(new THREE.BoxGeometry(w + 0.01, h * 0.32, l + 0.01), 0, h * 0.5, 0, bandMat);
      addPart(new THREE.BoxGeometry(w + 0.02, h * 0.08, l + 0.02), 0, h * 0.68, 0, darkMat);
      addPart(new THREE.BoxGeometry(w + 0.02, h * 0.08, l + 0.02), 0, h * 0.32, 0, darkMat);
      addTopStuds(Math.max(1, Math.round(w)), Math.max(1, Math.round(l)), h, redMat);
      // Blinking detonator LED cap on center top
      const led = addPart(new THREE.CylinderGeometry(0.24, 0.26, 0.28, 10), 0, h + 0.14, 0, ledMat);
      group.userData.ledMesh = led;
    } else {
      // Classic beveled LEGO brick + full grid of chamfered top studs
      addPart(new THREE.BoxGeometry(w - 0.04, h - 0.02, l - 0.04), 0, h * 0.5, 0);
      addTopStuds(Math.max(1, Math.round(w)), Math.max(1, Math.round(l)), h);
    }

    // Crisp holographic wireframe edge outline on ghosts
    if (isGhost && THREE.EdgesGeometry && THREE.LineSegments && THREE.LineBasicMaterial) {
      const boxEdge = new THREE.EdgesGeometry(new THREE.BoxGeometry(w + 0.04, Math.max(PL, h) + 0.04, l + 0.04));
      const wire = new THREE.LineSegments(boxEdge, new THREE.LineBasicMaterial({ color: 0xffe066, transparent: true, opacity: 0.92 }));
      wire.position.set(0, Math.max(PL, h) * 0.5, 0);
      group.add(wire);
    }

    group.userData.primaryMat = mat;
    group.userData.size = [w, h, l];
    return group;
  }

  function disposeGroupTree(grp) {
    if (!grp) return;
    grp.traverse?.((node) => {
      if (node.geometry && node.geometry !== studGeo && node.geometry !== unitBoxGeo && node.geometry !== rubbleGeo && node.geometry !== projectileGeo && node.geometry !== collectibleStudGeo && node.geometry !== collectibleCapGeo) {
        node.geometry.dispose?.();
      }
      if (node.material) {
        if (Array.isArray(node.material)) node.material.forEach(m => m?.dispose?.());
        else node.material.dispose?.();
      }
    });
  }

  // ============================================================================
  // 5. Internal State
  // ============================================================================
  let activeSlot = 1;
  let rotationQuarter = 0;       // 0..3 -> 0, 90, 180, 270 deg
  let heroBrickIdx = 0;          // Tool 1 index (0..11)
  let omrBlueprintIdx = 0;       // Tool 4 index (0..5)
  let tntModeIdx = 0;            // Tool 5 index (0..2)
  let vehiclePresetIdx = 0;      // Tool 6 index (0..5)
  let paintColorIdx = 0;         // Tool 7 color index (0..11)
  let paintMaterialIdx = 0;      // Tool 7 material index (0..6)
  let paintMode = 'both';        // 'both' | 'color' | 'material'
  let currentZoneId = 'downtown';

  // Gameplay counters & dopamine state
  let studScore = 0;
  let studsCollected = 0;
  let comboCount = 0;
  let comboTimer = 0;
  const COMBO_WINDOW = 4.5;
  const MASTER_BUILDER_GOAL = 25000;
  let masterBuilderRank = 0;
  let bricksPlaced = 0;
  let bricksWelded = 0;
  let bricksShattered = 0;
  let setsStamped = 0;
  let tntDetonations = 0;
  let stuntJumps = 0;
  let targetsDestroyed = 0;
  let hitStopTimer = 0;
  let recoilPitch = 0;
  let camShake = 0;
  let elapsedTime = 0;
  let disposed = false;

  // Telemetry for audio verification (works in headless Node!)
  const audioLog = { click: 0, stud: 0, clatter: 0, boom: 0, rapidBuild: 0 };

  function emitSfx(kind, ...args) {
    if (kind === 'click') { audioLog.click++; playLegoClick(args[0]); ctx.audio?.play?.('click', 0.45); }
    else if (kind === 'stud') { audioLog.stud++; playStudChime(args[0], args[1]); }
    else if (kind === 'clatter') { audioLog.clatter++; playPlasticClatter(args[0], args[1]); }
    else if (kind === 'boom') { audioLog.boom++; playBrickBoom(args[0]); ctx.audio?.play?.('boom', 0.6); }
    else if (kind === 'rapidBuild') { audioLog.rapidBuild++; playRapidBuild(args[0], args[1]); }
  }

  // Dynamic entity registries
  let nextEntityId = 1;
  const placedBricks = [];       // Physical placed bricks & planted TNT
  const rubbleChunks = [];       // Flying tumbling LEGO chunks
  const projectiles = [];        // Stud-Blaster kinetic projectiles
  const flungBodies = [];        // Ultrahand-launched physical projectiles
  const collectibleStuds = [];   // Spinning bouncing magnetized LEGO studs
  const activeAssemblies = [];   // Rapid brick-by-brick OMR animations
  const waveSlices = [];         // Solid-block LEGO wave animations (API/tsunami)
  const skyRings = [];           // 10 Golden Sky-Rings course
  const stuntRamps = [];         // Brick stunt ramps
  const targetTowers = [];       // Destructible red-bullseye towers & stunt arches

  // Ultrahand state
  const ultrahand = {
    held: null,                  // { kind: 'brick'|'rubble'|'rig'|'towerBrick', ref, mesh, dist, offsetY }
    beamMesh: null,
    rings: [],
    weldTarget: null,
  };

  // Ghost & footprint preview state
  let ghostMesh = null;
  let ghostSpecId = null;
  let ghostTargetPos = V3(0, 36 * H, 0);
  let ghostValid = false;
  let footprintPreview = null;
  let tntReticle = null;

  // Contextual prompt & banner state
  let activePrompt = null;       // { id, key, label, icon, action }
  let bannerText = '';
  let bannerSub = '';
  let bannerTimer = 0;

  // Previous player position for swept ring/ramp detection
  let prevActorPos = null;
  let rampCooldown = 0;

  // ============================================================================
  // 6. Helper Math: Ground, Rays, Snapping, Multiplier
  // ============================================================================
  function getActorPos(out = V3()) {
    if (player?.rig?.body?.p) return out.copy(player.rig.body.p);
    if (player?.pos) return out.copy(player.pos);
    if (camera?.position) return out.copy(camera.position);
    return out.set(22, 36 * H + 1.5, 42);
  }

  function getActorVel(out = V3()) {
    if (player?.rig?.body?.v) return out.copy(player.rig.body.v);
    if (player?.vel) return out.copy(player.vel);
    return out.set(0, 0, 0);
  }

  function getGroundY(x, z) {
    if (world && typeof world.topAt === 'function') {
      const topCell = world.topAt(x, z);
      if (Number.isFinite(topCell)) return (topCell + 1) * H;
    }
    return 36 * H;
  }

  function normalizeRay(rayInput) {
    if (rayInput?.ray?.origin && rayInput?.ray?.direction) {
      return {
        origin: V3(rayInput.ray.origin.x, rayInput.ray.origin.y, rayInput.ray.origin.z),
        direction: V3(rayInput.ray.direction.x, rayInput.ray.direction.y, rayInput.ray.direction.z).normalize(),
      };
    }
    if (rayInput?.origin && rayInput?.direction) {
      return {
        origin: V3(rayInput.origin.x, rayInput.origin.y, rayInput.origin.z),
        direction: V3(rayInput.direction.x, rayInput.direction.y, rayInput.direction.z).normalize(),
      };
    }
    if (camera?.position && camera?.quaternion) {
      const dir = V3(0, 0, -1).applyQuaternion(camera.quaternion).normalize();
      return { origin: V3(camera.position.x, camera.position.y, camera.position.z), direction: dir };
    }
    const p = getActorPos();
    const yaw = player?.yaw || 0;
    const pitch = player?.pitch || -0.1;
    const dir = V3(
      Math.sin(yaw) * Math.cos(pitch),
      Math.sin(pitch),
      Math.cos(yaw) * Math.cos(pitch),
    ).normalize();
    return { origin: V3(p.x, p.y + 2.2, p.z), direction: dir };
  }

  function rayAABB(origin, dir, minX, minY, minZ, maxX, maxY, maxZ, maxDist = 120) {
    let tmin = 0;
    let tmax = maxDist;
    let nx = 0, ny = 1, nz = 0;

    const axes = [
      [origin.x, dir.x, minX, maxX, 0],
      [origin.y, dir.y, minY, maxY, 1],
      [origin.z, dir.z, minZ, maxZ, 2],
    ];
    for (const [o, d, lo, hi, axis] of axes) {
      if (Math.abs(d) < 1e-8) {
        if (o < lo || o > hi) return null;
        continue;
      }
      let t1 = (lo - o) / d;
      let t2 = (hi - o) / d;
      let sign = -1;
      if (t1 > t2) { const s = t1; t1 = t2; t2 = s; sign = 1; }
      if (t1 > tmin) {
        tmin = t1;
        nx = axis === 0 ? sign : 0;
        ny = axis === 1 ? sign : 0;
        nz = axis === 2 ? sign : 0;
      }
      tmax = Math.min(tmax, t2);
      if (tmin > tmax) return null;
    }
    if (tmax < 0 || tmin > maxDist) return null;
    return {
      t: tmin,
      point: V3(origin.x + dir.x * tmin, origin.y + dir.y * tmin, origin.z + dir.z * tmin),
      normal: [nx, ny, nz],
    };
  }

  function getBrickDimensions(brick) {
    const [w, h, l] = brick.sizeWorld;
    return (brick.rotQ & 1) ? [l, h, w] : [w, h, l];
  }

  function raycastAll(ray, maxDist = 64, opts = {}) {
    const { skipBrick = null, includeRigs = true, includeRubble = true, includeTowers = true } = opts;
    let best = null;

    // 1. Placed bricks
    for (const b of placedBricks) {
      if (!b.alive || b === skipBrick) continue;
      const [dw, dh, dl] = getBrickDimensions(b);
      const hit = rayAABB(
        ray.origin, ray.direction,
        b.pos.x - dw / 2, b.pos.y, b.pos.z - dl / 2,
        b.pos.x + dw / 2, b.pos.y + dh, b.pos.z + dl / 2,
        best ? best.t : maxDist,
      );
      if (hit) best = { kind: 'brick', ref: b, t: hit.t, point: hit.point, normal: hit.normal };
    }

    // 2. Destructible target tower & stunt arch bricks
    if (includeTowers) {
      for (const tower of targetTowers) {
        if (!tower.alive) continue;
        for (const tb of tower.bricks) {
          if (!tb.alive) continue;
          const hit = rayAABB(
            ray.origin, ray.direction,
            tb.pos.x - tb.size[0] / 2, tb.pos.y, tb.pos.z - tb.size[2] / 2,
            tb.pos.x + tb.size[0] / 2, tb.pos.y + tb.size[1], tb.pos.z + tb.size[2] / 2,
            best ? best.t : maxDist,
          );
          if (hit) best = { kind: 'towerBrick', ref: tb, tower, t: hit.t, point: hit.point, normal: hit.normal };
        }
      }
    }

    // 3. Loose tumbling rubble chunks
    if (includeRubble) {
      for (const r of rubbleChunks) {
        if (!r.alive) continue;
        const hr = r.radius || 0.6;
        const hit = rayAABB(
          ray.origin, ray.direction,
          r.pos.x - hr, r.pos.y - hr, r.pos.z - hr,
          r.pos.x + hr, r.pos.y + hr, r.pos.z + hr,
          best ? best.t : maxDist,
        );
        if (hit) best = { kind: 'rubble', ref: r, t: hit.t, point: hit.point, normal: hit.normal };
      }
    }

    // 4. World rigs / vehicles
    if (includeRigs) {
      for (const rig of getRigs()) {
        if (!rig || rig.alive === false || !rig.body?.p || rig === player?.rig) continue;
        const p = rig.body.p;
        const rad = Math.max(2.2, rig.rad || 3.5);
        const hit = rayAABB(
          ray.origin, ray.direction,
          p.x - rad, p.y - rad * 0.7, p.z - rad,
          p.x + rad, p.y + rad * 0.9, p.z + rad,
          best ? best.t : maxDist,
        );
        if (hit) best = { kind: 'rig', ref: rig, t: hit.t, point: hit.point, normal: hit.normal };
      }
    }

    // 5. Voxel world ray
    if (world && typeof world.ray === 'function') {
      const wh = world.ray(ray.origin, ray.direction, best ? best.t : maxDist);
      if (wh && wh.t < (best ? best.t : maxDist)) {
        best = {
          kind: 'world',
          cell: { x: wh.x, y: wh.y, z: wh.z, id: wh.id },
          t: wh.t,
          point: V3(ray.origin.x + ray.direction.x * wh.t, ray.origin.y + ray.direction.y * wh.t, ray.origin.z + ray.direction.z * wh.t),
          normal: wh.n || [0, 1, 0],
        };
      }
    }

    // 6. Ground plane fallback if aiming downward and nothing closer
    if (!best && ray.direction.y < -0.02) {
      const estDist = Math.min(maxDist, 18);
      const estX = ray.origin.x + ray.direction.x * estDist;
      const estZ = ray.origin.z + ray.direction.z * estDist;
      const gy = getGroundY(estX, estZ);
      const tPlane = (gy - ray.origin.y) / ray.direction.y;
      if (tPlane > 0.5 && tPlane <= maxDist) {
        const px = ray.origin.x + ray.direction.x * tPlane;
        const pz = ray.origin.z + ray.direction.z * tPlane;
        const exactGy = getGroundY(px, pz);
        best = {
          kind: 'ground',
          t: tPlane,
          point: V3(px, exactGy, pz),
          normal: [0, 1, 0],
        };
      }
    }

    return best;
  }

  function snapToStudGrid(point, normal, spec, rotQ) {
    const [sw, shPlates, sl] = spec.size || [2, 3, 2];
    const w = (rotQ & 1) ? sl : sw;
    const l = (rotQ & 1) ? sw : sl;
    const h = shPlates * PL;
    const nx = normal?.[0] || 0;
    const ny = normal?.[1] || 0;
    const nz = normal?.[2] || 0;

    // Offset cleanly along surface normal so brick never intersects what it snaps onto
    const rawX = point.x + nx * (w * 0.5);
    const rawY = ny >= 0 ? point.y + (ny > 0 ? 0.001 : 0) : point.y - h;
    const rawZ = point.z + nz * (l * 0.5);

    const gx = Math.round(rawX * 2) / 2;
    const gy = Math.round(rawY / PL) * PL;
    const gz = Math.round(rawZ * 2) / 2;
    return V3(gx, Math.max(0, gy), gz);
  }

  function getComboMultiplier(chain = comboCount) {
    if (chain >= 25) return 8;
    if (chain >= 12) return 4;
    if (chain >= 5) return 2;
    return 1;
  }

  function showBanner(title, subtitle = '', duration = 2.0) {
    bannerText = title;
    bannerSub = subtitle;
    bannerTimer = duration;
    refreshDomBanner();
  }

  // ============================================================================
  // 7. Collectible Spinning LEGO Studs, Magnet & Combo Multiplier
  // ============================================================================
  function createStudMesh(tierSpec) {
    const g = new THREE.Group();
    const mat = new (THREE.MeshPhysicalMaterial || THREE.MeshStandardMaterial || THREE.MeshBasicMaterial)({
      color: tierSpec.hex,
      emissive: tierSpec.emissive,
      emissiveIntensity: tierSpec.id === 'purple' ? 0.85 : tierSpec.id === 'blue' ? 0.55 : 0.25,
      metalness: 0.86,
      roughness: 0.14,
      ...(THREE.MeshPhysicalMaterial ? { clearcoat: 1.0, clearcoatRoughness: 0.08 } : {}),
    });
    const scale = tierSpec.radius / 0.42;
    const base = new THREE.Mesh(collectibleStudGeo, mat);
    base.scale.set(scale, scale, scale);
    const cap = new THREE.Mesh(collectibleCapGeo, mat);
    cap.position.y = 0.20 * scale;
    cap.scale.set(scale, scale, scale);
    g.add(base, cap);
    g.userData.mat = mat;
    return g;
  }

  function spawnStudBurst(pos, count = 6, tierList = ['silver', 'gold'], spread = 7.5) {
    const maxPool = 180;
    for (let i = 0; i < count; i++) {
      if (collectibleStuds.length >= maxPool) {
        const oldest = collectibleStuds.shift();
        if (oldest) {
          studGroup.remove(oldest.mesh);
          oldest.mesh.userData.mat?.dispose?.();
        }
      }
      const tierKey = Array.isArray(tierList) ? tierList[i % tierList.length] : tierList;
      const tier = STUD_TIERS[tierKey] || STUD_TIERS.silver;
      const mesh = createStudMesh(tier);
      const angle = (i / Math.max(1, count)) * Math.PI * 2 + Math.random() * 0.6;
      const radial = (0.35 + Math.random() * 0.75) * spread;
      const p = V3(pos.x, pos.y + 0.55, pos.z);
      const v = V3(Math.cos(angle) * radial, 6.5 + Math.random() * 6.5, Math.sin(angle) * radial);
      mesh.position.copy(p);
      studGroup.add(mesh);
      collectibleStuds.push({
        id: nextEntityId++,
        tier,
        mesh,
        pos: p,
        vel: v,
        age: 0,
        life: 24,
        spin: 4.5 + Math.random() * 3.5,
        magnetized: false,
      });
    }
  }

  function collectStud(stud) {
    comboCount++;
    comboTimer = COMBO_WINDOW;
    const mult = getComboMultiplier(comboCount);
    const pts = stud.tier.value * mult;
    studScore += pts;
    studsCollected++;
    emitSfx('stud', Math.min(10, comboCount - 1), stud.tier.id);

    const newRank = Math.floor(studScore / MASTER_BUILDER_GOAL);
    if (newRank > masterBuilderRank) {
      masterBuilderRank = newRank;
      showBanner('🏆 TRUE MASTER BUILDER!', `Rank ${masterBuilderRank} · ${studScore.toLocaleString()} LEGO Studs!`, 3.2);
      ctx.fx?.burst?.(getActorPos(), 28, 0xffd23f, 11, 0.9, 1, 0.55, 8);
    }

    studGroup.remove(stud.mesh);
    stud.mesh.userData.mat?.dispose?.();
  }

  function updateStuds(dt, time) {
    const actor = getActorPos(tmpA);
    const inVehicle = !!player?.rig;
    const magnetRad = inVehicle ? 16.5 : 8.2;
    const collectRad = inVehicle ? 3.2 : 1.7;

    if (comboTimer > 0) {
      comboTimer = Math.max(0, comboTimer - dt);
      if (comboTimer <= 0) comboCount = 0;
    }

    for (let i = collectibleStuds.length - 1; i >= 0; i--) {
      const s = collectibleStuds[i];
      s.age += dt;
      if (s.age > s.life) {
        studGroup.remove(s.mesh);
        s.mesh.userData.mat?.dispose?.();
        collectibleStuds.splice(i, 1);
        continue;
      }

      const dx = actor.x - s.pos.x;
      const dy = (actor.y + 1.1) - s.pos.y;
      const dz = actor.z - s.pos.z;
      const dist = Math.hypot(dx, dy, dz);

      if (s.age > 0.22 && dist < magnetRad) s.magnetized = true;

      if (s.magnetized) {
        const pull = 1 - Math.exp(-dt * 14);
        s.pos.x += dx * pull;
        s.pos.y += dy * pull;
        s.pos.z += dz * pull;
        if (dist < collectRad) {
          collectibleStuds.splice(i, 1);
          collectStud(s);
          continue;
        }
      } else {
        s.vel.y -= 24 * dt;
        s.pos.addScaledVector(s.vel, dt);
        const gy = getGroundY(s.pos.x, s.pos.z) + 0.35;
        if (s.pos.y < gy) {
          s.pos.y = gy;
          if (Math.abs(s.vel.y) > 2.2) {
            s.vel.y = -s.vel.y * 0.52;
            s.vel.x *= 0.78;
            s.vel.z *= 0.78;
          } else {
            s.vel.set(s.vel.x * 0.75, 0, s.vel.z * 0.75);
          }
        }
      }

      const bob = s.magnetized ? 0 : Math.sin(time * 5.2 + s.id) * 0.14;
      s.mesh.position.set(s.pos.x, s.pos.y + bob, s.pos.z);
      s.mesh.rotation.y += dt * s.spin;
      s.mesh.rotation.x = Math.sin(time * 3 + s.id) * 0.35;
    }
  }

  // ============================================================================
  // 8. Rubble Chunks, Solid-Block LEGO Water Splash & Brick Shattering
  // ============================================================================
  function spawnRubbleChunk(pos, vel, colorHex, scale = 1.0, isWaterBlock = false) {
    const maxRubble = 150;
    if (rubbleChunks.length >= maxRubble) {
      const old = rubbleChunks.shift();
      if (old) {
        old.alive = false;
        rubbleGroup.remove(old.mesh);
        old.mesh.material?.dispose?.();
      }
    }
    const mat = makeAbsMaterial(
      colorHex,
      isWaterBlock ? 'glass' : 'abs',
      isWaterBlock ? { opacity: 0.76, transparent: true, emissive: 0x0a3a5c, emissiveIntensity: 0.3 } : {},
    );
    const mesh = new THREE.Mesh(rubbleGeo, mat);
    mesh.scale.setScalar(scale);
    mesh.position.copy(pos);
    mesh.castShadow = !isWaterBlock;
    mesh.receiveShadow = true;
    rubbleGroup.add(mesh);

    const chunk = {
      id: nextEntityId++,
      alive: true,
      mesh,
      pos: pos.clone(),
      vel: vel.clone(),
      rotVel: V3((Math.random() - 0.5) * 11, (Math.random() - 0.5) * 11, (Math.random() - 0.5) * 11),
      colorHex,
      radius: 0.52 * scale,
      age: 0,
      life: isWaterBlock ? 2.4 : 16,
      bounces: 0,
      isWaterBlock,
    };
    rubbleChunks.push(chunk);
    return chunk;
  }

  // Solid-block LEGO water splash (actual 1x1 blue & white glossy LEGO bricks!)
  function spawnLegoWaterSplash(pos, count = 10) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 3 + Math.random() * 6;
      const col = i % 3 === 0 ? 0xf1f7ff : i % 2 === 0 ? 0x2299e6 : 0x5fe9ff;
      spawnRubbleChunk(
        V3(pos.x + (Math.random() - 0.5) * 1.4, Math.max(pos.y, SEA * H + 0.3), pos.z + (Math.random() - 0.5) * 1.4),
        V3(Math.cos(a) * spd, 6 + Math.random() * 7, Math.sin(a) * spd),
        col,
        0.55 + Math.random() * 0.35,
        true,
      );
    }
  }

  function shatterBrickEntity(brick, impulseOrigin, force = 12) {
    if (!brick.alive) return;
    brick.alive = false;
    placedGroup.remove(brick.mesh);
    tntGroup.remove(brick.mesh);
    disposeGroupTree(brick.mesh);
    bricksShattered++;

    const [w, h, l] = brick.sizeWorld;
    const pieces = Math.min(8, Math.max(3, Math.round((w * l) * 0.8)));
    for (let i = 0; i < pieces; i++) {
      const dir = tmpB.copy(brick.pos).sub(impulseOrigin);
      if (dir.lengthSq() < 0.01) dir.set(Math.random() - 0.5, 1, Math.random() - 0.5);
      dir.normalize();
      const v = V3(
        dir.x * force + (Math.random() - 0.5) * 8,
        Math.abs(dir.y) * force * 0.6 + 5 + Math.random() * 7,
        dir.z * force + (Math.random() - 0.5) * 8,
      );
      spawnRubbleChunk(
        V3(brick.pos.x + (Math.random() - 0.5) * w * 0.7, brick.pos.y + Math.random() * h, brick.pos.z + (Math.random() - 0.5) * l * 0.7),
        v,
        brick.colorHex,
        0.85,
      );
    }

    const tiers = brick.matId === 'cnt' ? ['blue', 'purple']
      : brick.matId === 'explosive' ? ['gold', 'gold', 'blue']
      : ['silver', 'silver', 'gold'];
    spawnStudBurst(brick.pos, brick.matId === 'explosive' ? 6 : 4, tiers, 6.5);
    ctx.fx?.burst?.(brick.pos, 10, brick.colorHex, 8, 0.55, 0, 0.4, 14);
  }

  function blastAt(center, radius = 4.2, power = 24, depth = 0) {
    emitSfx('boom', Math.min(1.8, radius / 4.5));
    hitStopTimer = Math.max(hitStopTimer, radius >= 5 ? 0.042 : 0.024);
    camShake = Math.max(camShake, Math.min(1.0, radius * 0.11));
    ctx.fx?.boom?.(center, radius * 0.85);
    ctx.fx?.triggerLegoExplosion?.(center, radius);

    // Solid-block LEGO splash if blast hits harbor / water level
    if (center.y <= (SEA + 1.5) * H) {
      spawnLegoWaterSplash(center, Math.min(16, Math.round(radius * 2.2)));
    }

    let shatteredHere = 0;
    const chainExplosives = [];

    // 1. Placed bricks (with TNT / Explosive chain reactions!)
    for (const b of [...placedBricks]) {
      if (!b.alive) continue;
      const dist = b.pos.distanceTo(center);
      if (dist <= radius + 1.2) {
        const dmg = power * (1 - dist / (radius + 2.5));
        b.hp -= dmg;
        if (b.hp <= 0 || b.explosive || b.matId === 'explosive') {
          const isExp = b.explosive || b.matId === 'explosive';
          const bPos = b.pos.clone();
          const bRad = b.blastRadius || 6.5;
          shatterBrickEntity(b, center, 14 + radius);
          shatteredHere++;
          if (isExp && depth < 3) chainExplosives.push({ pos: bPos, radius: bRad });
        }
      }
    }

    // 2. Destructible Target Towers & Stunt Arches
    for (const tower of targetTowers) {
      if (!tower.alive) continue;
      let hitAny = false;
      for (const tb of tower.bricks) {
        if (!tb.alive) continue;
        if (tb.pos.distanceTo(center) <= radius + 1.6) {
          tb.alive = false;
          hitAny = true;
          shatteredHere++;
          bricksShattered++;
          tower.group.remove(tb.mesh);
          tb.mesh.material?.dispose?.();
          const dir = tb.pos.clone().sub(center).normalize();
          spawnRubbleChunk(tb.pos, dir.multiplyScalar(12 + Math.random() * 8).add(V3(0, 7 + Math.random() * 6, 0)), tb.colorHex, 0.95);
        }
      }
      if (hitAny) {
        // Topple any unsupported upper bricks of this tower!
        const remaining = tower.bricks.filter(tb => tb.alive);
        if (remaining.length <= Math.ceil(tower.bricks.length * 0.45)) {
          for (const tb of remaining) {
            tb.alive = false;
            bricksShattered++;
            tower.group.remove(tb.mesh);
            tb.mesh.material?.dispose?.();
            spawnRubbleChunk(tb.pos, V3((Math.random() - 0.5) * 10, 6 + Math.random() * 8, (Math.random() - 0.5) * 10), tb.colorHex, 0.95);
          }
          tower.alive = false;
          tower.respawnTimer = 35;
          targetsDestroyed++;
          spawnStudBurst(tower.origin.clone().add(V3(0, 3, 0)), 10, ['gold', 'gold', 'blue'], 9);
          showBanner(`🎯 ${tower.name.toUpperCase()} SMASHED!`, `+Bonus Gold & Blue LEGO Studs! (${targetsDestroyed} Smashed)`, 2.2);
        } else {
          spawnStudBurst(center, 4, ['silver', 'gold'], 6);
        }
      }
    }

    // 3. Push loose rubble chunks outward
    for (const r of rubbleChunks) {
      if (!r.alive) continue;
      const d = r.pos.distanceTo(center);
      if (d < radius * 2.2) {
        const push = r.pos.clone().sub(center).normalize().multiplyScalar((radius * 2.2 - d) * 3.8);
        push.y += 5;
        r.vel.add(push);
      }
    }

    // 4. Carve non-bedrock world cells gently
    if (world && typeof world.get === 'function' && typeof world.set === 'function') {
      const rInt = Math.min(4, Math.ceil(radius * 0.55));
      const cx = Math.floor(center.x);
      const cy = Math.floor(center.y / H);
      const cz = Math.floor(center.z);
      let carved = 0;
      for (let dx = -rInt; dx <= rInt; dx++) {
        for (let dz = -rInt; dz <= rInt; dz++) {
          for (let dy = -rInt; dy <= rInt; dy++) {
            const wy = cy + dy;
            if (wy <= 2) continue;
            if (Math.hypot(dx, dy * H, dz) > radius * 0.58) continue;
            const id = world.get(cx + dx, wy, cz + dz);
            if (id && id !== 5 && id !== 17) { // never carve bedrock(5) or lava(17)
              world.set(cx + dx, wy, cz + dz, 0);
              carved++;
              if (carved <= 8) {
                spawnRubbleChunk(V3(cx + dx + 0.5, (wy + 0.5) * H, cz + dz + 0.5), V3(dx * 4, 6 + Math.random() * 5, dz * 4), 0xcf6a3c, 0.78);
              }
            }
          }
        }
      }
      if (carved > 0) {
        shatteredHere += carved;
        bricksShattered += carved;
        spawnStudBurst(center, Math.min(8, Math.ceil(carved / 2)), ['silver', 'gold'], 7);
      }
    }

    // 5. Chain-react any TNT cores caught in blast!
    for (const c of chainExplosives) {
      tntDetonations++;
      blastAt(c.pos, c.radius, 46, depth + 1);
    }

    return shatteredHere;
  }

  function updateRubble(dt) {
    for (let i = rubbleChunks.length - 1; i >= 0; i--) {
      const r = rubbleChunks[i];
      if (!r.alive) { rubbleChunks.splice(i, 1); continue; }
      if (ultrahand.held?.ref === r) continue; // currently levitated by Ultrahand
      r.age += dt;
      if (r.age > r.life) {
        r.alive = false;
        rubbleGroup.remove(r.mesh);
        r.mesh.material?.dispose?.();
        rubbleChunks.splice(i, 1);
        continue;
      }
      r.vel.y -= 24 * dt;
      r.pos.addScaledVector(r.vel, dt);
      r.mesh.rotation.x += r.rotVel.x * dt;
      r.mesh.rotation.y += r.rotVel.y * dt;
      r.mesh.rotation.z += r.rotVel.z * dt;

      const gy = getGroundY(r.pos.x, r.pos.z) + r.radius * 0.65;
      if (r.pos.y < gy) {
        r.pos.y = gy;
        if (Math.abs(r.vel.y) > 3.2) {
          r.vel.y = -r.vel.y * 0.44;
          r.vel.x *= 0.72;
          r.vel.z *= 0.72;
          r.rotVel.multiplyScalar(0.65);
          if (r.bounces === 0 && !r.isWaterBlock) emitSfx('clatter', Math.min(1, Math.abs(r.vel.y) / 10), 3);
          r.bounces++;
        } else {
          r.vel.set(r.vel.x * 0.65, 0, r.vel.z * 0.65);
          r.rotVel.multiplyScalar(0.5);
        }
      }
      r.mesh.position.copy(r.pos);
    }
  }

  // ============================================================================
  // 9. Tool [1]: Quick Brick Snap + Live Holographic Ghost + Spring Pop-In
  // ============================================================================
  function rebuildGhostMesh() {
    if (ghostMesh) {
      previewGroup.remove(ghostMesh);
      disposeGroupTree(ghostMesh);
      ghostMesh = null;
    }
    const spec = HERO_BRICKS[heroBrickIdx];
    ghostSpecId = spec.id;
    ghostMesh = buildHeroBrickGroup(spec, spec.colorHex, spec.mat, true);
    ghostMesh.visible = false;
    previewGroup.add(ghostMesh);
  }

  function placeHeroBrickAt(pos, spec, rotQ, matOverride = null, colorOverride = null, extra = {}) {
    const colorHex = colorOverride ?? spec.colorHex;
    const matId = matOverride ?? spec.mat ?? 'abs';
    const matMeta = PAINT_MATERIAL_MAP[matId] || PAINT_MATERIAL_MAP.abs;
    const mesh = buildHeroBrickGroup(spec, colorHex, matId, false);
    const yaw = rotQ * (Math.PI / 2);
    mesh.position.copy(pos);
    mesh.rotation.y = yaw;
    mesh.scale.setScalar(0.18); // Starts compressed for tactile pop-scale spring!

    const isTnt = !!(spec.explosive || matId === 'explosive' || extra.isTnt);
    (isTnt ? tntGroup : placedGroup).add(mesh);

    const [sw, shPlates, sl] = spec.size || [2, 3, 2];
    const brick = {
      id: nextEntityId++,
      alive: true,
      spec,
      shape: spec.shape,
      name: extra.name || spec.name,
      pos: pos.clone(),
      sizeWorld: [sw, shPlates * PL, sl],
      rotQ: rotQ & 3,
      colorHex,
      matId,
      hp: 18 * matMeta.hpMult,
      maxHp: 18 * matMeta.hpMult,
      explosive: isTnt,
      blastRadius: extra.blastRadius || 6.5,
      fuseTimer: extra.fuse || 0,
      welded: false,
      springScale: 0.18,
      springVel: 14.5, // Overshoots cleanly ~1.18 then settles at 1.0!
      mesh,
    };
    placedBricks.push(brick);
    bricksPlaced++;
    emitSfx('click', isTnt ? 0.88 : 1.05);
    ctx.fx?.burst?.(pos.clone().add(V3(0, shPlates * PL * 0.6, 0)), 7, colorHex, 5, 0.35, 0, 0.28, 10);
    return brick;
  }

  function updatePlacedBricks(dt, time) {
    for (let i = placedBricks.length - 1; i >= 0; i--) {
      const b = placedBricks[i];
      if (!b.alive) { placedBricks.splice(i, 1); continue; }

      // Damped harmonic pop-scale spring (0.18 -> ~1.18 -> 1.00)
      if (Math.abs(1 - b.springScale) > 0.002 || Math.abs(b.springVel) > 0.005) {
        const k = 240;
        const damp = 18;
        const acc = (1 - b.springScale) * k - b.springVel * damp;
        b.springVel += acc * dt;
        b.springScale = Math.max(0.1, b.springScale + b.springVel * dt);
        b.mesh.scale.setScalar(b.springScale);
      } else if (b.springScale !== 1) {
        b.springScale = 1;
        b.mesh.scale.setScalar(1);
      }

      // Blinking LED & optional countdown fuse on TNT bricks
      if (b.explosive && b.mesh.userData?.ledMesh?.material) {
        const rate = b.fuseTimer > 0 ? Math.max(4, 22 - b.fuseTimer * 5) : 6;
        const pulse = 0.5 + 0.5 * Math.sin(time * rate + b.id);
        b.mesh.userData.ledMesh.material.emissiveIntensity = 0.4 + pulse * 2.2;
      }
      if (b.fuseTimer > 0) {
        b.fuseTimer -= dt;
        if (b.fuseTimer <= 0) {
          tntDetonations++;
          const p = b.pos.clone();
          const r = b.blastRadius || 6.8;
          shatterBrickEntity(b, p, 16);
          blastAt(p, r, 42, 0);
        }
      }
    }
  }

  // ============================================================================
  // 10. Tool [2]: Ultrahand Grab, Levitate, Rotate, Weld & Physical Fling!
  // ============================================================================
  function initUltrahandVisuals() {
    const beamMat = track(new (THREE.MeshBasicMaterial || THREE.MeshStandardMaterial)({
      color: 0xffd23f,
      transparent: true,
      opacity: 0.72,
    }));
    const beamGeo = track(new THREE.CylinderGeometry(0.11, 0.18, 1, 10));
    const beam = new THREE.Mesh(beamGeo, beamMat);
    beam.visible = false;
    beamGroup.add(beam);
    ultrahand.beamMesh = beam;

    const ringGeo = track(new THREE.TorusGeometry(0.55, 0.065, 8, 18));
    for (let i = 0; i < 3; i++) {
      const rMat = track(new (THREE.MeshBasicMaterial || THREE.MeshStandardMaterial)({
        color: i === 1 ? 0x62ff9e : 0xffd23f,
        transparent: true,
        opacity: 0.85,
      }));
      const ring = new THREE.Mesh(ringGeo, rMat);
      ring.visible = false;
      beamGroup.add(ring);
      ultrahand.rings.push(ring);
    }
  }
  initUltrahandVisuals();

  function hideUltrahandBeam() {
    if (ultrahand.beamMesh) ultrahand.beamMesh.visible = false;
    for (const r of ultrahand.rings) r.visible = false;
  }

  function grabWithUltrahand(ray) {
    const hit = raycastAll(ray, 34, { includeRigs: true, includeRubble: true, includeTowers: true });
    if (!hit || (hit.kind !== 'brick' && hit.kind !== 'rubble' && hit.kind !== 'rig' && hit.kind !== 'towerBrick')) {
      showBanner('🖐️ Aim at any brick, rubble or car!', 'Click to lift with golden Master-Builder beam', 1.4);
      return { ok: false, action: 'ultrahand_miss' };
    }
    const dist = Math.max(4.5, Math.min(22, hit.t));
    if (hit.kind === 'towerBrick') {
      // Detach brick cleanly from tower as a live placed brick to levitate & fling!
      const tb = hit.ref;
      tb.alive = false;
      hit.tower.group.remove(tb.mesh);
      tb.mesh.material?.dispose?.();
      const b = placeHeroBrickAt(tb.pos, HERO_BRICKS[1], 0, 'abs', tb.colorHex, { name: 'Tower Brick' });
      ultrahand.held = { kind: 'brick', ref: b, mesh: b.mesh, dist, name: b.name };
    } else if (hit.kind === 'brick') {
      ultrahand.held = { kind: 'brick', ref: hit.ref, mesh: hit.ref.mesh, dist, name: hit.ref.name };
    } else if (hit.kind === 'rubble') {
      ultrahand.held = { kind: 'rubble', ref: hit.ref, mesh: hit.ref.mesh, dist, name: 'LEGO Chunk' };
    } else if (hit.kind === 'rig') {
      ultrahand.held = { kind: 'rig', ref: hit.ref, mesh: hit.ref.mesh, dist: Math.max(7, dist), name: hit.ref.name || 'Vehicle' };
    }
    emitSfx('click', 1.25);
    showBanner(`🖐️ Grabbed ${ultrahand.held.name}`, 'R: Rotate · Click near brick to WELD · Right-Click: FLING!', 1.8);
    return { ok: true, action: 'ultrahand_grab', held: ultrahand.held.name };
  }

  function releaseOrWeldUltrahand() {
    const h = ultrahand.held;
    if (!h) return { ok: false, action: 'ultrahand_none' };
    let welded = false;
    if (h.kind === 'brick' && h.ref?.alive) {
      // Check for nearby placed brick to WELD cleanly!
      let partner = null;
      let bestD = 3.2;
      for (const other of placedBricks) {
        if (!other.alive || other === h.ref) continue;
        const d = other.pos.distanceTo(h.ref.pos);
        if (d < bestD) { bestD = d; partner = other; }
      }
      if (partner) {
        const [, ph] = partner.sizeWorld;
        h.ref.pos.set(
          Math.round(h.ref.pos.x * 2) / 2,
          Math.round((partner.pos.y + ph) / PL) * PL,
          Math.round(h.ref.pos.z * 2) / 2,
        );
        h.ref.mesh.position.copy(h.ref.pos);
        h.ref.welded = true;
        h.ref.springScale = 0.82;
        h.ref.springVel = 10;
        welded = true;
        bricksWelded++;
        emitSfx('click', 0.9);
        spawnStudBurst(h.ref.pos, 3, ['gold'], 4.5);
        showBanner('✨ WELDED!', `${h.name} snapped onto ${partner.name} (+Gold Studs!)`, 1.6);
      } else {
        // Settle onto snapped grid
        const gy = getGroundY(h.ref.pos.x, h.ref.pos.z);
        if (h.ref.pos.y < gy) h.ref.pos.y = gy;
        h.ref.mesh.position.copy(h.ref.pos);
        emitSfx('click', 1.0);
      }
    } else if (h.kind === 'rubble' && h.ref?.alive) {
      h.ref.vel.set(0, 0, 0);
      emitSfx('clatter', 0.6, 2);
    } else if (h.kind === 'rig' && h.ref?.body) {
      h.ref.body.asleep = false;
      h.ref.body.v?.set?.(0, -1, 0);
      emitSfx('click', 0.8);
    }
    ultrahand.held = null;
    hideUltrahandBeam();
    return { ok: true, action: welded ? 'ultrahand_weld' : 'ultrahand_drop', welded };
  }

  function flingUltrahand(ray) {
    const h = ultrahand.held;
    if (!h) return { ok: false, action: 'ultrahand_no_held' };
    const launchSpeed = 44;
    const launchVel = ray.direction.clone().multiplyScalar(launchSpeed);
    launchVel.y += 7.5;

    if (h.kind === 'rig' && h.ref?.body?.v) {
      h.ref.body.asleep = false;
      h.ref.body.v.copy(launchVel.multiplyScalar(0.65));
      emitSfx('boom', 0.7);
    } else if (h.kind === 'rubble' && h.ref?.alive) {
      h.ref.vel.copy(launchVel);
      flungBodies.push({ kind: 'rubble', ref: h.ref, pos: h.ref.pos, vel: h.ref.vel, age: 0 });
      emitSfx('boom', 0.55);
    } else if (h.kind === 'brick' && h.ref?.alive) {
      flungBodies.push({
        kind: 'brick',
        ref: h.ref,
        pos: h.ref.pos,
        vel: launchVel,
        rotVel: V3(6, 9, 5),
        age: 0,
      });
      emitSfx('boom', 0.65);
    }
    showBanner(`🚀 FLUNG ${h.name}!`, 'Direct impact shatters brick structures!', 1.5);
    ultrahand.held = null;
    hideUltrahandBeam();
    return { ok: true, action: 'ultrahand_fling', speed: launchSpeed };
  }

  function updateUltrahand(dt, time, ray) {
    const h = ultrahand.held;
    if (!h) { hideUltrahandBeam(); return; }
    if ((h.kind === 'brick' || h.kind === 'rubble') && !h.ref?.alive) {
      ultrahand.held = null;
      hideUltrahandBeam();
      return;
    }

    const target = ray.origin.clone().addScaledVector(ray.direction, h.dist);
    const minY = getGroundY(target.x, target.z) + 0.65;
    if (target.y < minY) target.y = minY;
    target.y += Math.sin(time * 4.5) * 0.14;

    const lerpT = 1 - Math.exp(-dt * 16);
    if (h.kind === 'brick') {
      h.ref.pos.lerp(target, lerpT);
      h.ref.mesh.position.copy(h.ref.pos);
    } else if (h.kind === 'rubble') {
      h.ref.pos.lerp(target, lerpT);
      h.ref.vel.set(0, 0, 0);
      h.ref.mesh.position.copy(h.ref.pos);
    } else if (h.kind === 'rig' && h.ref?.body?.p) {
      h.ref.body.asleep = false;
      h.ref.body.p.lerp(target, lerpT);
      h.ref.body.v?.set?.(0, 0, 0);
      h.ref.mesh?.position?.copy?.(h.ref.body.p);
    }

    // Update golden Master-Builder energy beam from player to held object
    const start = getActorPos(tmpA).add(V3(0, 1.8, 0));
    const end = h.kind === 'rig' ? h.ref.body.p : h.ref.pos;
    const delta = tmpB.copy(end).sub(start);
    const len = Math.max(0.2, delta.length());
    if (ultrahand.beamMesh) {
      ultrahand.beamMesh.visible = true;
      ultrahand.beamMesh.position.copy(start).addScaledVector(delta, 0.5);
      ultrahand.beamMesh.scale.set(1 + Math.sin(time * 18) * 0.18, len, 1 + Math.sin(time * 18) * 0.18);
      if (ultrahand.beamMesh.quaternion?.setFromUnitVectors) {
        ultrahand.beamMesh.quaternion.setFromUnitVectors(UP, delta.clone().normalize());
      }
    }
    ultrahand.rings.forEach((ring, idx) => {
      const f = ((time * 1.4 + idx / 3) % 1);
      ring.visible = true;
      ring.position.copy(start).addScaledVector(delta, f);
      ring.rotation.x = time * 4 + idx;
      ring.rotation.y = time * 5 + idx * 1.7;
      ring.scale.setScalar(0.75 + Math.sin(f * Math.PI) * 0.55);
    });
  }

  function updateFlungBodies(dt) {
    for (let i = flungBodies.length - 1; i >= 0; i--) {
      const fb = flungBodies[i];
      fb.age += dt;
      if (!fb.ref?.alive || fb.age > 5.0) {
        flungBodies.splice(i, 1);
        continue;
      }
      if (fb.kind === 'brick') {
        fb.vel.y -= 24 * dt;
        fb.pos.addScaledVector(fb.vel, dt);
        fb.ref.mesh.position.copy(fb.pos);
        fb.ref.mesh.rotation.x += fb.rotVel.x * dt;
        fb.ref.mesh.rotation.z += fb.rotVel.z * dt;
      }
      // Check impact against ground, towers, or other bricks
      const gy = getGroundY(fb.pos.x, fb.pos.z) + 0.5;
      let hitTarget = fb.pos.y <= gy;
      if (!hitTarget) {
        for (const tower of targetTowers) {
          if (!tower.alive) continue;
          if (tower.bricks.some(tb => tb.alive && tb.pos.distanceTo(fb.pos) < 2.2)) {
            hitTarget = true;
            break;
          }
        }
      }
      if (!hitTarget) {
        for (const other of placedBricks) {
          if (!other.alive || other === fb.ref) continue;
          if (other.pos.distanceTo(fb.pos) < 2.0) {
            hitTarget = true;
            break;
          }
        }
      }
      if (hitTarget) {
        const blastRad = fb.ref?.explosive ? 7.2 : 4.2;
        if (fb.kind === 'brick' && fb.ref?.alive) {
          shatterBrickEntity(fb.ref, fb.pos, 15);
        }
        blastAt(fb.pos.clone(), blastRad, fb.ref?.explosive ? 45 : 26, 0);
        flungBodies.splice(i, 1);
      }
    }
  }

  // ============================================================================
  // 11. Tool [3]: Stud-Blaster & Demolition Hammer
  // ============================================================================
  function fireStudBlaster(ray) {
    const start = ray.origin.clone().addScaledVector(ray.direction, 1.4);
    const speed = 56;
    const vel = ray.direction.clone().multiplyScalar(speed);
    const mat = new (THREE.MeshStandardMaterial || THREE.MeshBasicMaterial)({
      color: 0x5fe9ff,
      emissive: 0x26b7ff,
      emissiveIntensity: 1.8,
      roughness: 0.12,
    });
    const mesh = new THREE.Mesh(projectileGeo, mat);
    mesh.position.copy(start);
    projectileGroup.add(mesh);

    projectiles.push({
      id: nextEntityId++,
      mesh,
      pos: start,
      vel,
      age: 0,
      maxAge: 3.2,
      radius: 3.6,
      power: 28,
    });

    // Camera recoil kick + muzzle burst
    recoilPitch = Math.min(0.14, recoilPitch + 0.042);
    camShake = Math.max(camShake, 0.22);
    emitSfx('boom', 0.48);
    ctx.fx?.burst?.(start, 8, 0x5fe9ff, 9, 0.26, 1, 0.32, 0);
    return { ok: true, action: 'blaster_fire', projectileCount: projectiles.length };
  }

  function popAimedBrick(ray) {
    const hit = raycastAll(ray, 18, { includeRigs: false, includeRubble: false, includeTowers: true });
    if (!hit) return { ok: false, action: 'pop_miss' };

    if (hit.kind === 'brick' && hit.ref?.alive) {
      const p = hit.ref.pos.clone();
      shatterBrickEntity(hit.ref, ray.origin, 6);
      emitSfx('click', 1.35);
      return { ok: true, action: 'pop_brick', target: 'placed' };
    }
    if (hit.kind === 'towerBrick' && hit.ref?.alive) {
      const tb = hit.ref;
      tb.alive = false;
      bricksShattered++;
      hit.tower.group.remove(tb.mesh);
      tb.mesh.material?.dispose?.();
      spawnStudBurst(tb.pos, 3, ['silver', 'gold'], 5);
      emitSfx('click', 1.3);
      return { ok: true, action: 'pop_brick', target: 'tower' };
    }
    if (hit.kind === 'world' && hit.cell && world?.set && hit.cell.id !== 5 && hit.cell.y > 1) {
      world.set(hit.cell.x, hit.cell.y, hit.cell.z, 0);
      bricksShattered++;
      spawnStudBurst(hit.point, 2, ['silver'], 4.5);
      emitSfx('click', 1.25);
      return { ok: true, action: 'pop_brick', target: 'world' };
    }
    return { ok: false, action: 'pop_miss' };
  }

  function updateProjectiles(dt) {
    for (let i = projectiles.length - 1; i >= 0; i--) {
      const pr = projectiles[i];
      pr.age += dt;
      if (pr.age >= pr.maxAge) {
        projectileGroup.remove(pr.mesh);
        pr.mesh.material?.dispose?.();
        projectiles.splice(i, 1);
        continue;
      }

      pr.vel.y -= 18 * dt;
      const stepLen = pr.vel.length() * dt;
      const stepDir = pr.vel.clone().normalize();
      const hit = raycastAll({ origin: pr.pos, direction: stepDir }, stepLen + 0.55, { includeRigs: true, includeRubble: false, includeTowers: true });

      if (hit) {
        const impactPos = hit.point.clone();
        if (hit.kind === 'rig' && typeof hit.ref?.hurt === 'function') {
          hit.ref.hurt(impactPos, pr.power * 0.65, pr.radius, player);
        }
        blastAt(impactPos, pr.radius, pr.power, 0);
        projectileGroup.remove(pr.mesh);
        pr.mesh.material?.dispose?.();
        projectiles.splice(i, 1);
        continue;
      }

      pr.pos.addScaledVector(pr.vel, dt);
      pr.mesh.position.copy(pr.pos);
      pr.mesh.rotation.x += dt * 10;
      pr.mesh.rotation.y += dt * 12;
    }
  }

  // ============================================================================
  // 12. Tool [4]: Instant OMR Blueprint Stamper (Rapid Brick-by-Brick Assembly!)
  // ============================================================================
  function buildFootprintPreview() {
    if (footprintPreview) {
      previewGroup.remove(footprintPreview);
      disposeGroupTree(footprintPreview);
    }
    const bp = OMR_BLUEPRINTS[omrBlueprintIdx];
    const [fw, fh, fl] = bp.footprint;
    const g = new THREE.Group();
    const padMat = new (THREE.MeshBasicMaterial || THREE.MeshStandardMaterial)({
      color: bp.accentHex,
      transparent: true,
      opacity: 0.24,
      depthWrite: false,
    });
    const pad = new THREE.Mesh(new THREE.BoxGeometry(fw, 0.16, fl), padMat);
    pad.position.y = 0.08;
    g.add(pad);

    if (THREE.EdgesGeometry && THREE.LineSegments && THREE.LineBasicMaterial) {
      const boxE = new THREE.EdgesGeometry(new THREE.BoxGeometry(fw, fh * H, fl));
      const wire = new THREE.LineSegments(boxE, new THREE.LineBasicMaterial({ color: 0xffe066, transparent: true, opacity: 0.85 }));
      wire.position.y = fh * H * 0.5;
      g.add(wire);
    }
    g.visible = false;
    previewGroup.add(g);
    footprintPreview = g;
  }

  function resolveOmrParts(setId) {
    const os = ctx.openSets;
    const omr = os?.omrById?.get?.(setId)
      || (typeof os?.get === 'function' ? os.get(setId) : null)
      || (Array.isArray(os?.models) ? os.models.find(m => m.id === setId) : null);
    if (omr?.parts?.length) {
      return omr.parts.map(p => ({ ...p, s: [...(p.s || [2, 3, 2])] }));
    }
    return buildFallbackOmrParts(setId);
  }

  function startOmrAssembly(bp, pos, yaw) {
    const parts = resolveOmrParts(bp.id);
    // Sort bottom-to-top for authentic LEGO rapid build sequence!
    const sorted = [...parts].sort((a, b) => (a.y - b.y) || (a.z - b.z) || (a.x - b.x));
    const group = new THREE.Group();
    group.position.copy(pos);
    group.rotation.y = yaw;
    assemblyGroup.add(group);

    // Cap animated visual blocks smoothly at 48 visual steps (preserving all original parts for onSpawnSet!)
    const stride = Math.max(1, Math.ceil(sorted.length / 48));
    const visualParts = [];
    for (let i = 0; i < sorted.length; i += stride) visualParts.push(sorted[i]);

    const assembly = {
      id: nextEntityId++,
      bp,
      pos: pos.clone(),
      yaw,
      allParts: sorted,
      visualParts,
      group,
      builtMeshes: [],
      nextIdx: 0,
      stepTimer: 0,
      stepInterval: Math.max(0.018, 1.05 / Math.max(1, visualParts.length)),
      complete: false,
    };
    activeAssemblies.push(assembly);
    setsStamped++;
    emitSfx('rapidBuild', 0, visualParts.length);
    showBanner(`📦 Building ${bp.name}...`, `${sorted.length} LEGO bricks snapping together!`, 1.8);
    return assembly;
  }

  function updateAssemblies(dt) {
    for (let i = activeAssemblies.length - 1; i >= 0; i--) {
      const a = activeAssemblies[i];

      // Pop-scale animate recently spawned bricks in this assembly
      for (const bm of a.builtMeshes) {
        if (bm.progress < 1) {
          bm.progress = Math.min(1, bm.progress + dt * 7.5);
          const overshoot = bm.progress < 0.7
            ? (bm.progress / 0.7) * 1.22
            : 1.22 - ((bm.progress - 0.7) / 0.3) * 0.22;
          bm.mesh.scale.setScalar(Math.max(0.12, overshoot));
          bm.mesh.position.y = bm.targetY + (1 - bm.progress) * 1.6;
        }
      }

      if (a.complete) continue;
      a.stepTimer += dt;
      while (a.stepTimer >= a.stepInterval && a.nextIdx < a.visualParts.length) {
        a.stepTimer -= a.stepInterval;
        const p = a.visualParts[a.nextIdx];
        const colHex = PART_COLOR_HEX[(p.c | 0) % PART_COLOR_HEX.length] ?? a.bp.accentHex;
        const [sw, sh, sl] = p.s || [2, 3, 2];
        const bw = Math.max(0.6, sw);
        const bh = Math.max(PL, sh * PL);
        const bl = Math.max(0.6, sl);
        const mesh = new THREE.Mesh(new THREE.BoxGeometry(bw - 0.04, bh - 0.02, bl - 0.04), makeAbsMaterial(colHex, 'abs'));
        const ty = p.y * PL + bh * 0.5;
        mesh.position.set(p.x + bw * 0.5, ty + 1.6, p.z + bl * 0.5);
        mesh.scale.setScalar(0.12);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        a.group.add(mesh);
        a.builtMeshes.push({ mesh, targetY: ty, progress: 0 });
        emitSfx('rapidBuild', a.nextIdx, a.visualParts.length);
        a.nextIdx++;
      }

      if (a.nextIdx >= a.visualParts.length && a.builtMeshes.every(m => m.progress >= 1)) {
        a.complete = true;
        let handedOff = false;
        if (typeof ctx.onSpawnSet === 'function') {
          try {
            const spawned = ctx.onSpawnSet({
              id: a.bp.id,
              name: a.bp.name,
              kind: a.bp.kind,
              parts: a.allParts,
              position: a.pos.clone(),
              yaw: a.yaw,
            });
            if (spawned !== false) handedOff = true;
          } catch {}
        }
        if (handedOff) {
          assemblyGroup.remove(a.group);
          disposeGroupTree(a.group);
          activeAssemblies.splice(i, 1);
        }
        spawnStudBurst(a.pos.clone().add(V3(0, 2.5, 0)), 8, ['gold', 'gold', 'blue'], 8.5);
        showBanner(`✨ ${a.bp.name} Complete!`, `${a.allParts.length} bricks assembled — press [6] or [E] to ride!`, 2.4);
      }
    }
  }

  // ============================================================================
  // 13. Tool [5]: LEGO TNT & Dynamite Plunger (+ Optional API Disaster Hooks)
  // ============================================================================
  function plantTntAt(pos, rotQ) {
    const mode = TNT_MODES[tntModeIdx];
    const spec = {
      id: mode.id,
      name: mode.name,
      shape: 'tnt',
      size: mode.size,
      colorHex: 0xd83220,
      mat: 'explosive',
      explosive: true,
    };
    const brick = placeHeroBrickAt(pos, spec, rotQ, 'explosive', 0xd83220, {
      isTnt: true,
      name: mode.name,
      blastRadius: mode.radius,
      fuse: mode.fuse,
    });
    const armedCount = placedBricks.filter(b => b.alive && b.explosive).length;
    showBanner(`🧨 ${mode.name} Armed!`, mode.fuse > 0 ? `Detonating in ${mode.fuse}s!` : `${armedCount} TNT armed · Right-Click / Plunger to DETONATE!`, 1.8);
    return { ok: true, action: 'tnt_plant', brickId: brick.id, armedCount, mode: mode.id };
  }

  function pushTntPlunger() {
    const armed = placedBricks.filter(b => b.alive && b.explosive);
    if (!armed.length) {
      showBanner('🧨 No TNT Armed', 'Left-Click to plant LEGO TNT bricks first!', 1.5);
      return { ok: false, action: 'tnt_none', detonated: 0 };
    }
    let count = 0;
    for (const b of armed) {
      if (!b.alive) continue;
      count++;
      tntDetonations++;
      const p = b.pos.clone();
      const r = b.blastRadius || 6.5;
      shatterBrickEntity(b, p, 18);
      blastAt(p, r, 46, 0);
    }
    showBanner(`💥 PLUNGER BLAST! (${count} TNT)`, 'Master demolition + stud shower!', 2.2);
    return { ok: true, action: 'tnt_detonate', detonated: count };
  }

  // Programmatic API hook for optional solid-block LEGO tsunami / asteroid / tomato callbacks
  function triggerSolidBlockWave(origin, dir = V3(1, 0, 0), width = 18) {
    const slice = {
      id: nextEntityId++,
      pos: origin.clone(),
      dir: dir.clone().normalize(),
      width,
      age: 0,
      life: 2.6,
      group: new THREE.Group(),
    };
    const cols = Math.max(6, Math.round(width / 2));
    for (let i = 0; i < cols; i++) {
      const off = (i - cols / 2) * 2.0;
      const h = 3 + Math.round(Math.sin((i / cols) * Math.PI) * 4);
      const col = i % 3 === 0 ? 0xf1f7ff : 0x1b8ed6;
      const b = new THREE.Mesh(new THREE.BoxGeometry(1.9, h * H, 1.9), makeAbsMaterial(col, 'glass', { opacity: 0.8 }));
      b.position.set(off, h * H * 0.5, 0);
      slice.group.add(b);
    }
    slice.group.position.copy(origin);
    activitiesGroup.add(slice.group);
    waveSlices.push(slice);
    spawnLegoWaterSplash(origin, 14);
    emitSfx('boom', 1.2);
    return slice;
  }

  function updateWaves(dt) {
    for (let i = waveSlices.length - 1; i >= 0; i--) {
      const w = waveSlices[i];
      w.age += dt;
      if (w.age > w.life) {
        activitiesGroup.remove(w.group);
        disposeGroupTree(w.group);
        waveSlices.splice(i, 1);
        continue;
      }
      w.pos.addScaledVector(w.dir, 18 * dt);
      w.group.position.copy(w.pos);
    }
  }

  // ============================================================================
  // 14. Tool [6]: Vehicle Pilot / Context-Aware Spawn & Drive + Live HUD
  // ============================================================================
  function enterVehicleRig(rig) {
    if (!rig) return false;
    if (typeof ctx.game?.enter === 'function') {
      ctx.game.enter(rig);
      return true;
    }
    if (typeof ctx.onEnterVehicle === 'function') {
      ctx.onEnterVehicle(rig);
      return true;
    }
    if (player) {
      player.rig = rig;
      rig.driver = player;
      if (rig.body?.p && player.pos) player.pos.copy(rig.body.p);
      emitSfx('click', 1.15);
      return true;
    }
    return false;
  }

  function exitVehicleRig() {
    if (!player?.rig) return false;
    if (typeof ctx.game?.leave === 'function') {
      ctx.game.leave();
      return true;
    }
    if (typeof ctx.onExitVehicle === 'function') {
      ctx.onExitVehicle(player.rig);
      return true;
    }
    const old = player.rig;
    if (old) old.driver = null;
    player.rig = null;
    if (player.pos) player.pos.y += 2.2;
    emitSfx('click', 0.92);
    return true;
  }

  function pickContextVehicle(targetPos) {
    const preset = VEHICLE_SPAWN_PRESETS[vehiclePresetIdx];
    if (preset && preset.id !== 'auto') return preset;
    // Context-aware: water/harbor -> Boat, Airfield/Spaceport -> Plane/X-Wing, Roads/Land -> Police Car!
    if (targetPos.y <= (SEA + 1.5) * H || currentZoneId === 'harbor' || targetPos.x < -36) {
      return VEHICLE_SPAWN_PRESETS.find(v => v.id === '314-1');
    }
    if (currentZoneId === 'spaceport' || targetPos.z < -30) {
      return VEHICLE_SPAWN_PRESETS.find(v => v.id === '7140-1');
    }
    if (currentZoneId === 'airfield' || targetPos.x > 70) {
      return VEHICLE_SPAWN_PRESETS.find(v => v.id === '10226-1');
    }
    return VEHICLE_SPAWN_PRESETS.find(v => v.id === '7236-1');
  }

  function pilotOrSpawnVehicle(ray) {
    // 1. If already inside a vehicle -> Turbo Boost burst!
    if (player?.rig) {
      const rig = player.rig;
      const fwd = typeof rig.fwd === 'function' ? rig.fwd(V3()) : ray.direction.clone();
      if (rig.body?.v) rig.body.v.addScaledVector(fwd, 14);
      if (rig.ctl) rig.ctl.boost = true;
      emitSfx('boom', 0.52);
      spawnStudBurst(rig.body?.p || getActorPos(), 3, ['silver', 'gold'], 5);
      showBanner('⚡ TURBO BOOST!', `${rig.name || 'Vehicle'} afterburners engaged!`, 1.4);
      return { ok: true, action: 'vehicle_boost', rig };
    }

    // 2. Check aimed rig or closest rig within 12 studs
    const hit = raycastAll(ray, 26, { includeRigs: true, includeRubble: false, includeTowers: false });
    let targetRig = hit?.kind === 'rig' ? hit.ref : null;
    if (!targetRig) {
      const p = getActorPos(tmpA);
      let bestD = 12;
      for (const r of getRigs()) {
        if (!r || r.alive === false || !r.body?.p) continue;
        const d = r.body.p.distanceTo(p);
        if (d < bestD) { bestD = d; targetRig = r; }
      }
    }
    if (targetRig) {
      enterVehicleRig(targetRig);
      showBanner(`🎮 Piloting ${targetRig.name || 'LEGO Vehicle'}`, 'WASD / Thumbstick Drive · Shift Boost · Right-Click Exit', 2.0);
      return { ok: true, action: 'vehicle_enter', rig: targetRig };
    }

    // 3. Context-aware spawn + hop right in!
    const groundHit = raycastAll(ray, 32, { includeRigs: false, includeRubble: false, includeTowers: false });
    const spawnPos = groundHit
      ? groundHit.point.clone().add(V3(0, 1.8, 0))
      : getActorPos(V3()).addScaledVector(ray.direction, 10).setY(getGroundY(getActorPos().x, getActorPos().z) + 1.8);
    const chosen = pickContextVehicle(spawnPos);
    const parts = resolveOmrParts(chosen.id);
    const yaw = player?.yaw || 0;

    let spawnedRig = null;
    if (typeof ctx.onSpawnSet === 'function') {
      try {
        spawnedRig = ctx.onSpawnSet({
          id: chosen.id,
          name: chosen.name,
          kind: chosen.kind,
          parts,
          position: spawnPos,
          yaw,
          enterImmediately: true,
        });
      } catch {}
    }
    if (!spawnedRig) {
      // Lightweight fallback rig object if host did not return one
      const modeMap = { air: chosen.id === '7140-1' ? 'starship' : chosen.id === '9396-1' ? 'helicopter' : 'plane', sea: 'boat', land: 'ground' };
      spawnedRig = {
        id: chosen.id,
        name: chosen.name,
        kind: chosen.kind,
        vehicleMode: modeMap[chosen.kind] || 'ground',
        alive: true,
        mine: true,
        fuel: 100,
        body: { p: spawnPos.clone(), v: V3(0, 0, 0) },
        ctl: { thr: 0, steer: 0, boost: false },
        parts,
      };
      if (Array.isArray(ctx.rigs)) ctx.rigs.push(spawnedRig);
    }
    enterVehicleRig(spawnedRig);
    emitSfx('rapidBuild', 8, 9);
    showBanner(`${chosen.icon} Spawned & Piloting ${chosen.name}!`, 'Context-matched to your terrain!', 2.2);
    return { ok: true, action: 'vehicle_spawn_enter', setId: chosen.id, kind: chosen.kind, rig: spawnedRig };
  }

  function getVehicleTelemetry() {
    const r = player?.rig;
    if (!r) return null;
    const speed = r.telemetry?.speed ?? (r.body?.v ? r.body.v.length() : 0);
    const y = r.body?.p?.y ?? player.pos?.y ?? SEA * H;
    const altitude = Math.max(0, Math.round((y - SEA * H) * 0.8));
    const boost = Math.round(Math.max(0, Math.min(100, r.fuel ?? 100)));
    const mode = r.vehicleMode || (r.kind === 'air' ? 'plane' : r.kind === 'sea' ? 'boat' : 'ground');
    return { name: r.name || 'LEGO Vehicle', mode, speed: +speed.toFixed(1), altitude, boost };
  }

  // ============================================================================
  // 15. Tool [7]: Live Material & Paint Wand (+ Eyedropper)
  // ============================================================================
  function applyPaintToBrick(brick, colorSpec, matSpec) {
    if (paintMode === 'both' || paintMode === 'color') {
      brick.colorHex = matSpec.colorOverride ?? colorSpec.hex;
    }
    if (paintMode === 'both' || paintMode === 'material') {
      brick.matId = matSpec.id;
      brick.explosive = !!matSpec.explosive;
      brick.maxHp = 18 * matSpec.hpMult;
      brick.hp = brick.maxHp;
      if (matSpec.colorOverride) brick.colorHex = matSpec.colorOverride;
    }
    const activeMatSpec = PAINT_MATERIAL_MAP[brick.matId] || PAINT_MATERIAL_MAP.abs;
    brick.mesh.traverse?.((node) => {
      if (node.isMesh && node.material && node !== brick.mesh.userData?.ledMesh) {
        node.material.color?.setHex?.(brick.colorHex);
        if ('roughness' in node.material) node.material.roughness = activeMatSpec.roughness;
        if ('metalness' in node.material) node.material.metalness = activeMatSpec.metalness;
        if ('transparent' in node.material) node.material.transparent = !!activeMatSpec.transparent;
        if ('opacity' in node.material) node.material.opacity = activeMatSpec.opacity ?? 1;
        if (node.material.emissive?.setHex) {
          node.material.emissive.setHex(activeMatSpec.emissive || 0x000000);
          node.material.emissiveIntensity = activeMatSpec.emissive ? 0.55 : 0;
        }
        node.material.needsUpdate = true;
      }
    });
    brick.springScale = 0.88;
    brick.springVel = 9;
  }

  function paintAimedTarget(ray) {
    const colorSpec = PAINT_COLORS[paintColorIdx];
    const matSpec = PAINT_MATERIALS[paintMaterialIdx];
    const hit = raycastAll(ray, 34, { includeRigs: true, includeRubble: true, includeTowers: true });
    if (!hit) return { ok: false, action: 'paint_miss' };

    if (hit.kind === 'brick' && hit.ref?.alive) {
      applyPaintToBrick(hit.ref, colorSpec, matSpec);
      emitSfx('click', 1.38);
      ctx.fx?.burst?.(hit.point, 8, colorSpec.hex, 5, 0.35, 0, 0.28, 6);
      showBanner(`🎨 Painted ${hit.ref.name}`, `${colorSpec.name} · ${matSpec.icon} ${matSpec.name}`, 1.5);
      return { ok: true, action: 'paint_brick', color: colorSpec.id, material: matSpec.id, brick: hit.ref };
    }

    if (hit.kind === 'towerBrick' && hit.ref?.alive) {
      hit.ref.colorHex = matSpec.colorOverride ?? colorSpec.hex;
      hit.ref.mesh.material?.color?.setHex?.(hit.ref.colorHex);
      emitSfx('click', 1.35);
      return { ok: true, action: 'paint_tower', color: colorSpec.id, material: matSpec.id };
    }

    if (hit.kind === 'rig' && hit.ref) {
      const rig = hit.ref;
      if (paintMode === 'both' || paintMode === 'material') {
        rig.materialId = matSpec.id;
        if (Array.isArray(rig.parts)) for (const p of rig.parts) p.mat = matSpec.id;
      }
      if (paintMode === 'both' || paintMode === 'color') {
        if (Array.isArray(rig.parts)) for (const p of rig.parts) p.c = colorSpec.partCol;
      }
      try { rig.refresh?.(); } catch {}
      emitSfx('click', 1.25);
      showBanner(`🎨 Refinished ${rig.name || 'Vehicle'}`, `${colorSpec.name} · ${matSpec.icon} ${matSpec.name}`, 1.7);
      return { ok: true, action: 'paint_rig', color: colorSpec.id, material: matSpec.id };
    }

    if (hit.kind === 'world' && hit.cell && world?.set && hit.cell.id !== 5) {
      world.set(hit.cell.x, hit.cell.y, hit.cell.z, colorSpec.worldId);
      emitSfx('click', 1.42);
      ctx.fx?.burst?.(hit.point, 7, colorSpec.hex, 5, 0.3, 0, 0.25, 6);
      return { ok: true, action: 'paint_world', color: colorSpec.id, worldId: colorSpec.worldId };
    }
    return { ok: false, action: 'paint_miss' };
  }

  function sampleAimedPaint(ray) {
    const hit = raycastAll(ray, 34, { includeRigs: false, includeRubble: false, includeTowers: true });
    if (!hit) return { ok: false, action: 'eyedropper_miss' };
    if (hit.kind === 'brick' && hit.ref) {
      const cIdx = PAINT_COLORS.findIndex(c => c.hex === hit.ref.colorHex);
      const mIdx = PAINT_MATERIALS.findIndex(m => m.id === hit.ref.matId);
      if (cIdx >= 0) paintColorIdx = cIdx;
      if (mIdx >= 0) paintMaterialIdx = mIdx;
      emitSfx('click', 1.5);
      showBanner('💧 Sampled Brick', `${PAINT_COLORS[paintColorIdx].name} · ${PAINT_MATERIALS[paintMaterialIdx].name}`, 1.4);
      return { ok: true, action: 'eyedropper', color: PAINT_COLORS[paintColorIdx].id, material: PAINT_MATERIALS[paintMaterialIdx].id };
    }
    return { ok: false, action: 'eyedropper_miss' };
  }

  // ============================================================================
  // 16. Live In-World Fun Activities (10 Golden Sky-Rings, Stunt Ramps, Towers!)
  // ============================================================================
  function spawnSkyRingsCourse() {
    // Scenic 10-ring course starting right off the Airfield Runway and sweeping over Downtown & Spaceport!
    const ringCoords = [
      [95, 58, 34],
      [95, 64, 68],
      [92, 72, 102],
      [74, 78, 126],
      [44, 76, 118],
      [24, 70, 88],
      [22, 66, 52],
      [24, 68, 12],
      [26, 72, -24],
      [56, 70, -18],
    ];
    const torusGeo = track(new THREE.TorusGeometry(7.5, 0.72, 10, 28));
    const innerGeo = track(new THREE.TorusGeometry(6.3, 0.16, 6, 24));

    ringCoords.forEach(([x, y, z], idx) => {
      const g = new THREE.Group();
      const mat = new (THREE.MeshPhysicalMaterial || THREE.MeshStandardMaterial || THREE.MeshBasicMaterial)({
        color: 0xffcc22,
        emissive: 0xff9400,
        emissiveIntensity: 0.75,
        metalness: 0.8,
        roughness: 0.16,
      });
      const outer = new THREE.Mesh(torusGeo, mat);
      const innerMat = new (THREE.MeshBasicMaterial || THREE.MeshStandardMaterial)({
        color: 0xfff3b0,
        transparent: true,
        opacity: 0.7,
      });
      const inner = new THREE.Mesh(innerGeo, innerMat);
      g.add(outer, inner);

      // 8 LEGO stud beacons around ring circumference
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * Math.PI * 2;
        const n = new THREE.Mesh(studGeo, mat);
        n.position.set(Math.cos(a) * 8.15, Math.sin(a) * 8.15, 0);
        n.scale.setScalar(1.9);
        g.add(n);
      }

      const next = ringCoords[(idx + 1) % ringCoords.length];
      const yaw = Math.atan2(next[0] - x, next[2] - z);
      g.position.set(x, y, z);
      g.rotation.y = yaw;
      activitiesGroup.add(g);

      skyRings.push({
        index: idx + 1,
        pos: V3(x, y, z),
        radius: 8.2,
        collected: false,
        group: g,
        mat,
        innerMat,
      });
    });
  }

  function spawnStuntRamps() {
    const specs = [
      { id: 'ramp_1', name: 'Downtown Launch Ramp', pos: V3(25, 36 * H, 28), yaw: 0, width: 7, length: 9, height: 3.4 },
      { id: 'ramp_2', name: 'Stunt Alley Mega Ramp', pos: V3(25, 36 * H, 56), yaw: 0, width: 8, length: 10, height: 4.0 },
      { id: 'ramp_3', name: 'Airfield Trick Ramp', pos: V3(86, 36 * H, 20), yaw: 0, width: 7, length: 9, height: 3.2 },
    ];
    for (const s of specs) {
      const g = new THREE.Group();
      const baseY = getGroundY(s.pos.x, s.pos.z);
      s.pos.y = baseY;
      // Stepped LEGO yellow & black chevron ramp plates
      const steps = 6;
      for (let i = 0; i < steps; i++) {
        const frac = (i + 1) / steps;
        const sh = s.height * frac;
        const col = i % 2 === 0 ? 0xf6b91c : 0x1f2327;
        const stepMesh = new THREE.Mesh(
          new THREE.BoxGeometry(s.width, sh, s.length / steps),
          makeAbsMaterial(col, 'abs'),
        );
        stepMesh.position.set(0, sh * 0.5, -s.length * 0.5 + (i + 0.5) * (s.length / steps));
        stepMesh.castShadow = true;
        stepMesh.receiveShadow = true;
        g.add(stepMesh);
      }
      g.position.copy(s.pos);
      g.rotation.y = s.yaw;
      activitiesGroup.add(g);
      stuntRamps.push({ ...s, group: g, lipPos: s.pos.clone().add(V3(Math.sin(s.yaw) * s.length * 0.45, s.height, Math.cos(s.yaw) * s.length * 0.45)) });
    }
  }

  function populateTargetTowerBricks(tower) {
    // Clear any leftover meshes
    while (tower.group.children.length) {
      const ch = tower.group.children[0];
      tower.group.remove(ch);
      ch.material?.dispose?.();
    }
    tower.bricks = [];
    tower.alive = true;
    const baseY = getGroundY(tower.origin.x, tower.origin.z);
    tower.origin.y = baseY;

    if (tower.kind === 'arch') {
      // Breakable LEGO Stunt Arch spanning over the road right after a stunt ramp!
      const colors = [0xd8402b, 0xf6b91c, 0x2358b8, 0x3f9d46];
      for (let row = 0; row < 5; row++) {
        for (const side of [-3.6, 3.6]) {
          const p = V3(tower.origin.x + side, baseY + row * H, tower.origin.z);
          const col = colors[row % colors.length];
          const m = new THREE.Mesh(new THREE.BoxGeometry(1.8, H - 0.03, 1.8), makeAbsMaterial(col, 'abs'));
          m.position.set(p.x, p.y + H * 0.5, p.z);
          m.castShadow = true;
          tower.group.add(m);
          tower.bricks.push({ alive: true, pos: p, size: [1.8, H, 1.8], colorHex: col, mesh: m });
        }
      }
      for (let ix = -3; ix <= 3; ix += 1.5) {
        const p = V3(tower.origin.x + ix, baseY + 5 * H, tower.origin.z);
        const col = Math.abs(ix) < 1 ? 0xd8402b : 0xf6b91c;
        const m = new THREE.Mesh(new THREE.BoxGeometry(1.5, H - 0.03, 1.8), makeAbsMaterial(col, 'abs'));
        m.position.set(p.x, p.y + H * 0.5, p.z);
        m.castShadow = true;
        tower.group.add(m);
        tower.bricks.push({ alive: true, pos: p, size: [1.5, H, 1.8], colorHex: col, mesh: m });
      }
    } else {
      // Stacked Red-Bullseye Demolition Target Tower
      const layers = 6;
      for (let row = 0; row < layers; row++) {
        for (const ox of [-1, 1]) {
          const p = V3(tower.origin.x + ox, baseY + row * H, tower.origin.z);
          const isBullseye = row === 3 || row === 4;
          const col = isBullseye ? (ox < 0 ? 0xd8402b : 0xf1eee6) : (row % 2 === 0 ? 0xf6b91c : 0xd8402b);
          const m = new THREE.Mesh(new THREE.BoxGeometry(1.9, H - 0.03, 2.0), makeAbsMaterial(col, 'abs'));
          m.position.set(p.x, p.y + H * 0.5, p.z);
          m.castShadow = true;
          tower.group.add(m);
          tower.bricks.push({ alive: true, pos: p, size: [1.9, H, 2.0], colorHex: col, mesh: m });
        }
      }
    }
  }

  function spawnTargetTowers() {
    const defs = [
      { id: 'arch_1',  name: 'Stunt Alley Arch',    kind: 'arch',  origin: V3(25, 36 * H, 40) },
      { id: 'tower_1', name: 'Bullseye Tower Alpha', kind: 'tower', origin: V3(34, 36 * H, 34) },
      { id: 'tower_2', name: 'Bullseye Tower Beta',  kind: 'tower', origin: V3(16, 36 * H, 48) },
      { id: 'arch_2',  name: 'Boulevard Stunt Arch', kind: 'arch',  origin: V3(25, 36 * H, 70) },
      { id: 'tower_3', name: 'Plaza Target Tower',   kind: 'tower', origin: V3(34, 36 * H, 62) },
      { id: 'tower_4', name: 'Airfield Target Tower',kind: 'tower', origin: V3(78, 36 * H, 28) },
    ];
    for (const d of defs) {
      const group = new THREE.Group();
      activitiesGroup.add(group);
      const tower = { ...d, group, bricks: [], alive: true, respawnTimer: 0 };
      populateTargetTowerBricks(tower);
      targetTowers.push(tower);
    }
  }

  spawnSkyRingsCourse();
  spawnStuntRamps();
  spawnTargetTowers();

  // Segment-to-point distance squared (prevents fast airplanes from tunneling through Sky-Rings!)
  function segmentPointDistSq(a, b, p) {
    const abx = b.x - a.x, aby = b.y - a.y, abz = b.z - a.z;
    const lenSq = abx * abx + aby * aby + abz * abz;
    if (lenSq < 1e-8) return a.distanceToSquared(p);
    const t = Math.max(0, Math.min(1, ((p.x - a.x) * abx + (p.y - a.y) * aby + (p.z - a.z) * abz) / lenSq));
    const cx = a.x + abx * t - p.x;
    const cy = a.y + aby * t - p.y;
    const cz = a.z + abz * t - p.z;
    return cx * cx + cy * cy + cz * cz;
  }

  function updateActivities(dt, time) {
    const actor = getActorPos(tmpA);
    const prev = prevActorPos || actor.clone();
    const vel = getActorVel(tmpB);
    const speed = vel.length();

    // 1. Golden Sky-Rings pulse & swept flight gate check
    const nextUncollected = skyRings.find(r => !r.collected);
    let clearedCount = 0;
    for (const ring of skyRings) {
      if (ring.collected) {
        clearedCount++;
        ring.group.rotation.z += dt * 0.4;
        continue;
      }
      const isNext = ring === nextUncollected;
      ring.group.rotation.z += dt * (isNext ? 1.5 : 0.7);
      const pulse = isNext ? 1 + Math.sin(time * 5.2) * 0.09 : 1;
      ring.group.scale.setScalar(pulse);
      if (ring.mat) ring.mat.emissiveIntensity = isNext ? 1.25 : 0.65;

      const dSq = segmentPointDistSq(prev, actor, ring.pos);
      if (dSq <= ring.radius * ring.radius) {
        ring.collected = true;
        clearedCount++;
        ring.mat?.color?.setHex?.(0x38e59d);
        ring.mat?.emissive?.setHex?.(0x149a6c);
        ring.innerMat && (ring.innerMat.opacity = 0.25);

        // Burst 15 Gold & Blue LEGO studs right around the plane!
        spawnStudBurst(ring.pos, 15, ['gold', 'gold', 'gold', 'blue'], 7.5);
        emitSfx('stud', Math.min(10, clearedCount), 'blue');

        if (clearedCount >= skyRings.length) {
          spawnStudBurst(actor, 5, ['purple', 'blue', 'gold'], 6);
          showBanner(`🏆 ALL ${skyRings.length}/${skyRings.length} SKY RINGS CLEARED!`, '+PURPLE 10,000-STUD JACKPOT!', 3.6);
        } else {
          showBanner(`⭕ SKY RING ${clearedCount}/${skyRings.length}!`, '+15 Gold & Blue LEGO Studs!', 2.0);
        }
      }
    }

    // 2. Stunt Ramps launch boost detection
    if (rampCooldown > 0) rampCooldown -= dt;
    if (rampCooldown <= 0) {
      for (const ramp of stuntRamps) {
        if (actor.distanceTo(ramp.lipPos) < 4.5 && (speed > 4.5 || player?.rig)) {
          rampCooldown = 1.6;
          stuntJumps++;
          const launchTarget = player?.rig?.body?.v || player?.vel;
          if (launchTarget) {
            launchTarget.y = Math.max(launchTarget.y, 14.5);
            launchTarget.z += Math.cos(ramp.yaw) * 7.5;
            launchTarget.x += Math.sin(ramp.yaw) * 7.5;
          }
          spawnStudBurst(ramp.lipPos, 8, ['gold', 'gold', 'blue'], 6.5);
          emitSfx('stud', 4, 'gold');
          showBanner(`🔥 STUNT JUMP #${stuntJumps}!`, `${ramp.name} · +8 Gold Studs!`, 2.0);
          break;
        }
      }
    }

    // 3. Vehicle ramming directly through Target Towers & Breakable Arches + Respawn timers
    for (const tower of targetTowers) {
      if (!tower.alive) {
        tower.respawnTimer -= dt;
        if (tower.respawnTimer <= 0) populateTargetTowerBricks(tower);
        continue;
      }
      if (player?.rig && speed > 7.5) {
        const hitBrick = tower.bricks.find(tb => tb.alive && tb.pos.distanceTo(actor) < 4.4);
        if (hitBrick) {
          blastAt(hitBrick.pos.clone(), 5.0, 34, 0);
        }
      }
    }

    // 4. Contextual Floating Prompts (Vehicles & Landmarks!)
    updateContextualPrompt(actor);

    if (!prevActorPos) prevActorPos = actor.clone();
    else prevActorPos.copy(actor);
  }

  function updateContextualPrompt(actor) {
    if (player?.rig) {
      activePrompt = null;
      return;
    }
    // Nearest vehicle rig within 11 studs
    let bestRig = null;
    let bestDist = 11;
    for (const r of getRigs()) {
      if (!r || r.alive === false || !r.body?.p) continue;
      const d = r.body.p.distanceTo(actor);
      if (d < bestDist) { bestDist = d; bestRig = r; }
    }
    if (bestRig) {
      const m = bestRig.vehicleMode || (bestRig.kind === 'air' ? 'plane' : bestRig.kind === 'sea' ? 'boat' : 'ground');
      const verb = m === 'plane' || m === 'helicopter' || m === 'starship' ? 'Fly'
        : m === 'boat' || m === 'submarine' ? 'Sail' : 'Drive';
      const icon = m === 'plane' ? '✈️' : m === 'helicopter' ? '🚁' : m === 'starship' ? '🚀' : m === 'boat' ? '⛵' : '🏎️';
      activePrompt = {
        id: 'vehicle_near',
        key: 'E',
        icon,
        label: `[E] ${verb} ${bestRig.name || 'LEGO Vehicle'}`,
        action: () => enterVehicleRig(bestRig),
      };
      return;
    }

    // Nearby Wardrobe / Workbench landmarks near Downtown Plaza
    const plazaDist = Math.hypot(actor.x - 22, actor.z - 42);
    if (plazaDist < 10 && typeof ctx.onOpenWardrobe === 'function') {
      activePrompt = {
        id: 'wardrobe_near',
        key: 'M',
        icon: '🎭',
        label: '[M] Change Minifig Outfit',
        action: () => ctx.onOpenWardrobe?.(),
      };
      return;
    }
    if (plazaDist < 16 && typeof ctx.onOpenWorkbench === 'function') {
      activePrompt = {
        id: 'workbench_near',
        key: 'B',
        icon: '🛠️',
        label: '[B] Open Pro Workbench',
        action: () => ctx.onOpenWorkbench?.(),
      };
      return;
    }
    activePrompt = null;
  }

  // ============================================================================
  // 17. 1-Tap Fast-Travel Teleport (Zero Empty Water Traps!)
  // ============================================================================
  function teleportTo(zoneId) {
    const normalized = ZONE_ALIASES[String(zoneId || '').toLowerCase().trim()];
    const zone = FAST_TRAVEL_ZONES.find(z => z.id === normalized);
    if (!zone) return null;

    if (player?.rig) exitVehicleRig();
    const [tx, tyHint, tz] = zone.pos;

    // Ensure nearby world chunks are loaded when world supports it
    if (world && typeof world.ensure === 'function') {
      const cx0 = Math.floor(tx) >> 4;
      const cz0 = Math.floor(tz) >> 4;
      for (let dx = -1; dx <= 1; dx++) {
        for (let dz = -1; dz <= 1; dz++) {
          const c = world.ensure(cx0 + dx, cz0 + dz);
          if (c && !c.mesh && typeof world.buildMesh === 'function') world.buildMesh(c);
        }
      }
    }

    const groundY = getGroundY(tx, tz);
    const safeY = Math.max(tyHint, groundY + 1.2, (SEA + 1.5) * H);

    if (player?.pos) {
      player.pos.set(tx, safeY, tz);
      player.vel?.set?.(0, 0, 0);
      player.yaw = zone.yaw;
      player.pitch = -0.08;
      if ('air' in player) player.air = 100;
    }
    prevActorPos = V3(tx, safeY, tz);
    currentZoneId = zone.id;

    emitSfx('stud', 5, 'gold');
    ctx.fx?.burst?.(V3(tx, safeY + 1, tz), 18, 0x5fe9ff, 8, 0.55, 1, 0.4, 4);
    showBanner(`${zone.icon} ${zone.name}`, zone.desc, 2.2);
    refreshDom();
    return { ...zone, landedPos: [tx, safeY, tz] };
  }

  // ============================================================================
  // 18. Self-Injected Glassmorphic LEGO Dock & iPad/Mac HUD (Headless-Safe!)
  // ============================================================================
  const hasDom = typeof document !== 'undefined' && !!document.body;
  let domRoot = null;
  let domStyle = null;
  let domEls = {};
  let uiDirty = true;
  let uiRefreshAcc = 0;

  const esc = (s) => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  function injectUI() {
    if (!hasDom || domRoot) return;

    domStyle = document.createElement('style');
    domStyle.id = 'eb-gp-style';
    domStyle.textContent = `
      #hot{display:none!important}
      #eb-gp-root{position:fixed;inset:0;pointer-events:none;z-index:24;font-family:"Rubik",system-ui,sans-serif;color:#fff;user-select:none;-webkit-user-select:none}
      body.building #eb-gp-root{display:none!important}
      #eb-gp-zones{position:absolute;top:max(10px,env(safe-area-inset-top));left:max(12px,env(safe-area-inset-left));display:flex;gap:5px;flex-wrap:nowrap;overflow-x:auto;max-width:min(680px,calc(100vw - 260px));padding:5px 7px;border-radius:13px;background:rgba(16,32,40,0.82);backdrop-filter:blur(12px);-webkit-backdrop-filter:blur(12px);border:1.5px solid rgba(255,255,255,0.16);box-shadow:0 6px 20px rgba(0,0,0,0.32);pointer-events:auto;scrollbar-width:none;touch-action:pan-x}
      #eb-gp-zones::-webkit-scrollbar{display:none}
      #eb-gp-zones button{min-height:36px;padding:6px 10px;border-radius:9px;border:1.5px solid rgba(255,255,255,0.14);background:rgba(255,255,255,0.1);color:#f3f8fa;font:700 12px/1 Rubik,sans-serif;white-space:nowrap;cursor:pointer;box-shadow:none;transition:transform .12s,background .15s}
      #eb-gp-zones button:hover{background:rgba(255,200,61,0.24);border-color:#ffc83d}
      #eb-gp-zones button[aria-pressed="true"]{background:#ffc83d;color:#14242a;border-color:#fff;box-shadow:0 2px 10px rgba(255,200,61,0.45)}

      #eb-gp-studs{position:absolute;top:max(10px,env(safe-area-inset-top));right:max(12px,env(safe-area-inset-right));display:flex;flex-direction:column;align-items:flex-end;gap:5px;pointer-events:none}
      .eb-stud-card{display:flex;align-items:center;gap:8px;padding:6px 12px;border-radius:13px;background:rgba(16,32,40,0.86);backdrop-filter:blur(12px);-webkit-backdrop-filter:blur(12px);border:1.5px solid rgba(255,208,64,0.45);box-shadow:0 6px 20px rgba(0,0,0,0.32)}
      .eb-stud-coin{width:22px;height:22px;border-radius:50%;background:radial-gradient(circle at 35% 32%,#fff6b0,#ffd23f 48%,#c47d00);box-shadow:inset 0 0 0 3px #f6b91c,0 0 10px rgba(255,210,63,0.6);flex:none}
      .eb-stud-val{font:700 20px/1 "Lilita One",Rubik,sans-serif;letter-spacing:.02em;color:#ffe47a;font-variant-numeric:tabular-nums;text-shadow:0 2px 0 rgba(0,0,0,0.5)}
      .eb-combo-pill{padding:3px 8px;border-radius:999px;font:700 12px/1 Rubik,sans-serif;background:#ef5a2f;color:#fff;box-shadow:0 0 12px rgba(239,90,47,0.65);transition:transform .14s}
      .eb-combo-pill.x4{background:#2f9bff;box-shadow:0 0 12px rgba(47,155,255,0.7)}
      .eb-combo-pill.x8{background:linear-gradient(90deg,#c24dff,#ff5f8a);box-shadow:0 0 16px rgba(194,77,255,0.85)}
      .eb-mb-bar{width:176px;height:14px;border-radius:999px;background:rgba(16,32,40,0.82);border:1px solid rgba(255,255,255,0.22);overflow:hidden;position:relative}
      .eb-mb-bar i{display:block;height:100%;background:linear-gradient(90deg,#ffc83d,#ff7828,#c24dff);width:var(--mb,0%);transition:width .22s}
      .eb-mb-bar span{position:absolute;inset:0;font:700 9.5px/14px Rubik,sans-serif;text-align:center;color:#fff;text-shadow:0 1px 2px #000}
      .eb-ring-pill{padding:3px 9px;border-radius:9px;background:rgba(16,32,40,0.82);border:1px solid rgba(255,204,34,0.45);font:700 11.5px/1.2 Rubik,sans-serif;color:#ffe68a}

      #eb-gp-banner{position:absolute;top:16%;left:50%;transform:translateX(-50%);text-align:center;padding:8px 18px;border-radius:14px;background:rgba(16,32,40,0.88);backdrop-filter:blur(10px);border:1.5px solid rgba(255,208,64,0.55);box-shadow:0 10px 28px rgba(0,0,0,0.4);opacity:0;transition:opacity .2s,transform .2s;pointer-events:none;max-width:min(460px,88vw)}
      #eb-gp-banner.show{opacity:1;transform:translateX(-50%) translateY(0)}
      #eb-gp-banner b{display:block;font:400 22px/1.1 "Lilita One",Rubik,sans-serif;color:#ffe066;letter-spacing:.02em}
      #eb-gp-banner span{display:block;font:600 12.5px/1.3 Rubik,sans-serif;color:#e5f3f7;margin-top:2px}

      #eb-gp-bottom{position:absolute;bottom:max(10px,env(safe-area-inset-bottom));left:50%;transform:translateX(-50%);display:flex;flex-direction:column;align-items:center;gap:6px;max-width:calc(100vw - 20px);pointer-events:none}
      #eb-gp-prompt{pointer-events:auto;min-height:38px;padding:7px 14px;border-radius:999px;background:#ffc83d;color:#14242a;border:2px solid #fff;font:700 13px/1 Rubik,sans-serif;box-shadow:0 6px 20px rgba(0,0,0,0.36);cursor:pointer}
      #eb-gp-prompt:hover{background:#ffe07d}

      #eb-gp-subbar{display:flex;align-items:center;gap:5px;max-width:min(760px,calc(100vw - 20px));overflow-x:auto;padding:5px 8px;border-radius:12px;background:rgba(16,32,40,0.84);backdrop-filter:blur(12px);-webkit-backdrop-filter:blur(12px);border:1.5px solid rgba(255,255,255,0.16);pointer-events:auto;scrollbar-width:none;touch-action:pan-x}
      #eb-gp-subbar::-webkit-scrollbar{display:none}
      #eb-gp-subbar button{min-height:34px;padding:5px 9px;border-radius:8px;border:1.5px solid rgba(255,255,255,0.14);background:rgba(255,255,255,0.1);color:#fff;font:700 11.5px/1 Rubik,sans-serif;white-space:nowrap;cursor:pointer;box-shadow:none}
      #eb-gp-subbar button[aria-pressed="true"]{background:#ffc83d;color:#14242a;border-color:#fff}
      #eb-gp-subbar button.cta{background:#ef5a2f;color:#fff;border-color:#ffd0b8}
      #eb-gp-subbar button.swatch{width:28px;min-width:28px;height:28px;min-height:28px;padding:0;border-radius:7px}
      #eb-gp-subbar .vstat{font:700 12px/1 Rubik,sans-serif;color:#d6f5ff;padding:0 5px;white-space:nowrap;font-variant-numeric:tabular-nums}

      #eb-gp-dock{display:flex;gap:5px;padding:6px 8px;border-radius:16px;background:rgba(14,28,36,0.88);backdrop-filter:blur(14px);-webkit-backdrop-filter:blur(14px);border:1.5px solid rgba(255,200,61,0.38);box-shadow:0 10px 30px rgba(0,0,0,0.42);pointer-events:auto;overflow-x:auto;max-width:calc(100vw - 16px);scrollbar-width:none}
      #eb-gp-dock::-webkit-scrollbar{display:none}
      #eb-gp-dock button{position:relative;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;min-width:62px;min-height:52px;padding:6px 8px;border-radius:11px;border:1.5px solid rgba(255,255,255,0.14);background:rgba(255,255,255,0.08);color:#eef7fa;font:700 11px/1 Rubik,sans-serif;cursor:pointer;box-shadow:none;transition:transform .12s,background .15s,border-color .15s}
      #eb-gp-dock button:hover{background:rgba(255,255,255,0.18);transform:translateY(-2px)}
      #eb-gp-dock button[aria-pressed="true"]{background:linear-gradient(180deg,#ffdb5c,#f2a61b);color:#14242a;border-color:#fff;transform:translateY(-3px);box-shadow:0 6px 16px rgba(255,200,61,0.42)}
      #eb-gp-dock .slot-k{position:absolute;top:3px;left:5px;font:700 10px/1 Rubik,sans-serif;opacity:.8}
      #eb-gp-dock .slot-ic{font-size:19px;line-height:1}
      #eb-gp-hint{font:600 11px/1.2 Rubik,sans-serif;color:#d6edf2;background:rgba(14,28,36,0.72);padding:3px 10px;border-radius:999px;text-shadow:0 1px 2px #000}
      @media(max-width:740px){#eb-gp-dock button{min-width:48px;min-height:46px;padding:5px 4px}#eb-gp-hint{display:none}}
    `;
    document.head.appendChild(domStyle);

    domRoot = document.createElement('div');
    domRoot.id = 'eb-gp-root';
    domRoot.innerHTML = `
      <div id="eb-gp-zones" aria-label="1-Tap Fast-Travel Zones"></div>
      <div id="eb-gp-studs" aria-label="LEGO Studs and Master Builder Progress">
        <div class="eb-stud-card">
          <span class="eb-stud-coin"></span>
          <span class="eb-stud-val" id="eb-stud-val">0</span>
          <span class="eb-combo-pill" id="eb-combo-pill" hidden>×2</span>
        </div>
        <div class="eb-mb-bar"><i id="eb-mb-fill" style="--mb:0%"></i><span id="eb-mb-lbl">MASTER BUILDER 0%</span></div>
        <div class="eb-ring-pill" id="eb-ring-pill">⭕ Sky Rings 0/10 · 🎯 0</div>
      </div>
      <div id="eb-gp-banner"><b id="eb-ban-t"></b><span id="eb-ban-s"></span></div>
      <div id="eb-gp-bottom">
        <button id="eb-gp-prompt" type="button" hidden></button>
        <div id="eb-gp-subbar"></div>
        <div id="eb-gp-dock" role="toolbar" aria-label="7-Tool Master-Builder Hotbar"></div>
        <div id="eb-gp-hint"></div>
      </div>
    `;
    document.body.appendChild(domRoot);

    domEls = {
      zones: domRoot.querySelector('#eb-gp-zones'),
      studVal: domRoot.querySelector('#eb-stud-val'),
      comboPill: domRoot.querySelector('#eb-combo-pill'),
      mbFill: domRoot.querySelector('#eb-mb-fill'),
      mbLbl: domRoot.querySelector('#eb-mb-lbl'),
      ringPill: domRoot.querySelector('#eb-ring-pill'),
      banner: domRoot.querySelector('#eb-gp-banner'),
      banT: domRoot.querySelector('#eb-ban-t'),
      banS: domRoot.querySelector('#eb-ban-s'),
      prompt: domRoot.querySelector('#eb-gp-prompt'),
      subbar: domRoot.querySelector('#eb-gp-subbar'),
      dock: domRoot.querySelector('#eb-gp-dock'),
      hint: domRoot.querySelector('#eb-gp-hint'),
    };

    // Wire click/tap delegates (unlocks WebAudio automatically on first gesture!)
    domEls.zones.addEventListener('click', (e) => {
      unlockGameplayAudio();
      const b = e.target.closest('[data-zone]');
      if (b) teleportTo(b.dataset.zone);
    });

    domEls.dock.addEventListener('click', (e) => {
      unlockGameplayAudio();
      const b = e.target.closest('[data-slot]');
      if (b) selectTool(Number(b.dataset.slot));
    });

    domEls.prompt.addEventListener('click', () => {
      unlockGameplayAudio();
      activePrompt?.action?.();
      refreshDom();
    });

    domEls.subbar.addEventListener('click', (e) => {
      unlockGameplayAudio();
      const b = e.target.closest('button');
      if (!b) return;
      const act = b.dataset.act;
      if (act === 'brick') { heroBrickIdx = Number(b.dataset.idx); rebuildGhostMesh(); emitSfx('click', 1.15); }
      else if (act === 'omr') { omrBlueprintIdx = Number(b.dataset.idx); buildFootprintPreview(); emitSfx('click', 1.1); }
      else if (act === 'tnt') { tntModeIdx = Number(b.dataset.idx); emitSfx('click', 1.0); }
      else if (act === 'detonate') { pushTntPlunger(); }
      else if (act === 'veh') { vehiclePresetIdx = Number(b.dataset.idx); emitSfx('click', 1.1); }
      else if (act === 'pcol') { paintColorIdx = Number(b.dataset.idx); emitSfx('click', 1.25); }
      else if (act === 'pmat') { paintMaterialIdx = Number(b.dataset.idx); emitSfx('click', 1.15); }
      else if (act === 'pmode') { onRotateKey(); }
      else if (act === 'rotate') { onRotateKey(); }
      else if (act === 'primary') { onPrimaryAction(); }
      else if (act === 'secondary') { onSecondaryAction(); }
      else if (act === 'arena') { ctx.onOpenTestArena?.(); }
      uiDirty = true;
      refreshDom();
    });

    refreshDom();
  }

  function refreshDomBanner() {
    if (!hasDom || !domEls.banner) return;
    if (bannerTimer > 0 && bannerText) {
      domEls.banT.textContent = bannerText;
      domEls.banS.textContent = bannerSub;
      domEls.banner.classList.add('show');
    } else {
      domEls.banner.classList.remove('show');
    }
  }

  function refreshDom() {
    if (!hasDom || !domRoot) return;
    uiDirty = false;

    // 1. Fast-travel bar
    domEls.zones.innerHTML = FAST_TRAVEL_ZONES.map(z =>
      `<button type="button" data-zone="${z.id}" aria-pressed="${z.id === currentZoneId}">${z.icon} ${esc(z.name)}</button>`
    ).join('');

    // 2. Studs, Combo & Master Builder bar
    domEls.studVal.textContent = studScore.toLocaleString();
    const mult = getComboMultiplier();
    if (mult > 1 && comboTimer > 0) {
      domEls.comboPill.hidden = false;
      domEls.comboPill.textContent = mult >= 8 ? '×8 MASTER!' : `×${mult}`;
      domEls.comboPill.className = `eb-combo-pill ${mult >= 8 ? 'x8' : mult >= 4 ? 'x4' : ''}`;
    } else {
      domEls.comboPill.hidden = true;
    }
    const mbPct = Math.min(100, Math.round(((studScore % MASTER_BUILDER_GOAL) / MASTER_BUILDER_GOAL) * 100));
    domEls.mbFill.style.setProperty('--mb', `${masterBuilderRank > 0 && mbPct === 0 ? 100 : mbPct}%`);
    domEls.mbLbl.textContent = masterBuilderRank > 0
      ? `TRUE MASTER BUILDER ★${masterBuilderRank}`
      : `MASTER BUILDER ${mbPct}%`;
    const cleared = skyRings.filter(r => r.collected).length;
    domEls.ringPill.textContent = `⭕ Sky Rings ${cleared}/${skyRings.length} · 🎯 ${targetsDestroyed}`;

    // 3. Contextual prompt
    if (activePrompt) {
      domEls.prompt.hidden = false;
      domEls.prompt.textContent = `${activePrompt.icon} ${activePrompt.label}`;
    } else {
      domEls.prompt.hidden = true;
    }

    // 4. 7-Tool Hotbar
    domEls.dock.innerHTML = TOOLS.map(t =>
      `<button type="button" data-slot="${t.slot}" aria-pressed="${t.slot === activeSlot}">
        <span class="slot-k">${t.slot}</span>
        <span class="slot-ic">${t.icon}</span>
        <span>${esc(t.short)}</span>
      </button>`
    ).join('');
    domEls.hint.textContent = TOOLS[activeSlot - 1]?.hint || '';

    // 5. Contextual Sub-bar per Tool (works cleanly on Mac & iPad!)
    const vTel = getVehicleTelemetry();
    if (activeSlot === 1) {
      domEls.subbar.innerHTML =
        `<button type="button" data-act="rotate">↻ ${rotationQuarter * 90}°</button>` +
        HERO_BRICKS.map((b, i) => `<button type="button" data-act="brick" data-idx="${i}" aria-pressed="${i === heroBrickIdx}">${b.icon} ${esc(b.name)}</button>`).join('') +
        `<button type="button" data-act="primary" class="cta">Snap!</button>`;
    } else if (activeSlot === 2) {
      const heldName = ultrahand.held?.name;
      domEls.subbar.innerHTML = heldName
        ? `<span class="vstat">🖐️ Holding: ${esc(heldName)}</span>
           <button type="button" data-act="rotate">↻ Rotate</button>
           <button type="button" data-act="primary">✨ Weld / Drop</button>
           <button type="button" data-act="secondary" class="cta">🚀 FLING!</button>`
        : `<span class="vstat">🖐️ Aim at any brick, rubble or car</span>
           <button type="button" data-act="primary" class="cta">Grab</button>`;
    } else if (activeSlot === 3) {
      domEls.subbar.innerHTML =
        `<button type="button" data-act="primary" class="cta">💥 Fire Blaster</button>
         <button type="button" data-act="secondary">🔨 Pop Brick</button>
         <span class="vstat">Shattered: ${bricksShattered}</span>`;
    } else if (activeSlot === 4) {
      domEls.subbar.innerHTML =
        `<button type="button" data-act="rotate">↻ ${rotationQuarter * 90}°</button>` +
        OMR_BLUEPRINTS.map((bp, i) => `<button type="button" data-act="omr" data-idx="${i}" aria-pressed="${i === omrBlueprintIdx}">${bp.icon} ${esc(bp.name)}</button>`).join('') +
        `<button type="button" data-act="primary" class="cta">📦 Build!</button>`;
    } else if (activeSlot === 5) {
      const armedCount = placedBricks.filter(b => b.alive && b.explosive).length;
      const arenaBtn = typeof ctx.onOpenTestArena === 'function'
        ? `<button type="button" data-act="arena">🧪 Arena (F8)</button>` : '';
      domEls.subbar.innerHTML =
        TNT_MODES.map((m, i) => `<button type="button" data-act="tnt" data-idx="${i}" aria-pressed="${i === tntModeIdx}">${m.icon} ${esc(m.name)}</button>`).join('') +
        `<button type="button" data-act="primary">Plant</button>` +
        `<button type="button" data-act="detonate" class="cta">🔴 Plunger (${armedCount})</button>` +
        arenaBtn;
    } else if (activeSlot === 6) {
      if (vTel) {
        domEls.subbar.innerHTML =
          `<span class="vstat">🏎️ ${esc(vTel.name)} (${vTel.mode.toUpperCase()})</span>
           <span class="vstat">Spd ${vTel.speed} st/s</span>
           <span class="vstat">Alt ${vTel.altitude}m</span>
           <span class="vstat">Boost ${vTel.boost}%</span>
           <button type="button" data-act="primary" class="cta">⚡ Boost</button>
           <button type="button" data-act="secondary">Exit</button>`;
      } else {
        domEls.subbar.innerHTML =
          VEHICLE_SPAWN_PRESETS.map((v, i) => `<button type="button" data-act="veh" data-idx="${i}" aria-pressed="${i === vehiclePresetIdx}">${v.icon} ${esc(v.name)}</button>`).join('') +
          `<button type="button" data-act="primary" class="cta">Hop In / Spawn</button>`;
      }
    } else if (activeSlot === 7) {
      const modeLbl = paintMode === 'both' ? 'Color+Mat' : paintMode === 'color' ? 'Color Only' : 'Mat Only';
      domEls.subbar.innerHTML =
        `<button type="button" data-act="pmode">Mode: ${modeLbl}</button>` +
        PAINT_COLORS.map((c, i) => `<button type="button" class="swatch" data-act="pcol" data-idx="${i}" aria-pressed="${i === paintColorIdx}" title="${esc(c.name)}" style="background:${c.css}"></button>`).join('') +
        PAINT_MATERIALS.map((m, i) => `<button type="button" data-act="pmat" data-idx="${i}" aria-pressed="${i === paintMaterialIdx}">${m.icon} ${esc(m.name)}</button>`).join('');
    }
  }

  injectUI();
  rebuildGhostMesh();
  buildFootprintPreview();

  // ============================================================================
  // 19. Public Director Methods
  // ============================================================================
  function selectTool(slot1to7) {
    const clamped = Math.max(1, Math.min(7, Number(slot1to7) | 0));
    if (clamped !== activeSlot && ultrahand.held) releaseOrWeldUltrahand();
    activeSlot = clamped;
    emitSfx('click', 0.95 + clamped * 0.06);
    if (activeSlot === 1 && !ghostMesh) rebuildGhostMesh();
    if (activeSlot === 4 && !footprintPreview) buildFootprintPreview();
    uiDirty = true;
    refreshDom();
    return TOOLS[activeSlot - 1];
  }

  function onRotateKey() {
    if (activeSlot === 7) {
      paintMode = paintMode === 'both' ? 'color' : paintMode === 'color' ? 'material' : 'both';
      emitSfx('click', 1.3);
      uiDirty = true;
      refreshDom();
      return { paintMode };
    }
    rotationQuarter = (rotationQuarter + 1) & 3;
    if (ultrahand.held?.kind === 'brick' && ultrahand.held.ref) {
      ultrahand.held.ref.rotQ = (ultrahand.held.ref.rotQ + 1) & 3;
      ultrahand.held.ref.mesh.rotation.y = ultrahand.held.ref.rotQ * (Math.PI / 2);
    }
    emitSfx('click', 1.22);
    uiDirty = true;
    refreshDom();
    return { rotationQuarter, degrees: rotationQuarter * 90 };
  }

  function onCyclePart(dir = 1) {
    const step = dir >= 0 ? 1 : -1;
    if (activeSlot === 1) {
      heroBrickIdx = (heroBrickIdx + step + HERO_BRICKS.length) % HERO_BRICKS.length;
      rebuildGhostMesh();
    } else if (activeSlot === 2 && ultrahand.held) {
      ultrahand.held.dist = Math.max(4, Math.min(24, ultrahand.held.dist + step * 2.5));
    } else if (activeSlot === 4) {
      omrBlueprintIdx = (omrBlueprintIdx + step + OMR_BLUEPRINTS.length) % OMR_BLUEPRINTS.length;
      buildFootprintPreview();
    } else if (activeSlot === 5) {
      tntModeIdx = (tntModeIdx + step + TNT_MODES.length) % TNT_MODES.length;
    } else if (activeSlot === 6) {
      vehiclePresetIdx = (vehiclePresetIdx + step + VEHICLE_SPAWN_PRESETS.length) % VEHICLE_SPAWN_PRESETS.length;
    } else if (activeSlot === 7) {
      if (paintMode === 'material') {
        paintMaterialIdx = (paintMaterialIdx + step + PAINT_MATERIALS.length) % PAINT_MATERIALS.length;
      } else {
        paintColorIdx = (paintColorIdx + step + PAINT_COLORS.length) % PAINT_COLORS.length;
      }
    }
    emitSfx('click', 1.15);
    uiDirty = true;
    refreshDom();
    return getState();
  }

  function onPrimaryAction(rayInput) {
    if (disposed) return { ok: false, disposed: true };
    unlockGameplayAudio();
    const ray = normalizeRay(rayInput);
    let result = { ok: false };

    if (activeSlot === 1) {
      const spec = HERO_BRICKS[heroBrickIdx];
      const hit = raycastAll(ray, 28, { includeRigs: false, includeRubble: false, includeTowers: true });
      const pos = hit
        ? snapToStudGrid(hit.point, hit.normal, spec, rotationQuarter)
        : snapToStudGrid(ray.origin.clone().addScaledVector(ray.direction, 8), [0, 1, 0], spec, rotationQuarter);
      const brick = placeHeroBrickAt(pos, spec, rotationQuarter);
      result = { ok: true, action: 'snap_place', brick, pos: brick.pos.clone() };
    } else if (activeSlot === 2) {
      result = ultrahand.held ? releaseOrWeldUltrahand() : grabWithUltrahand(ray);
    } else if (activeSlot === 3) {
      result = fireStudBlaster(ray);
    } else if (activeSlot === 4) {
      const bp = OMR_BLUEPRINTS[omrBlueprintIdx];
      const hit = raycastAll(ray, 44, { includeRigs: false, includeRubble: false, includeTowers: false });
      const rawPos = hit ? hit.point.clone() : ray.origin.clone().addScaledVector(ray.direction, 14);
      rawPos.y = Math.max(getGroundY(rawPos.x, rawPos.z), rawPos.y);
      const assembly = startOmrAssembly(bp, rawPos, rotationQuarter * (Math.PI / 2));
      result = { ok: true, action: 'omr_stamp', setId: bp.id, name: bp.name, assemblyId: assembly.id, partCount: assembly.allParts.length };
    } else if (activeSlot === 5) {
      const mode = TNT_MODES[tntModeIdx];
      const hit = raycastAll(ray, 30, { includeRigs: true, includeRubble: false, includeTowers: true });
      const pos = hit
        ? snapToStudGrid(hit.point, hit.normal, { size: mode.size }, rotationQuarter)
        : snapToStudGrid(ray.origin.clone().addScaledVector(ray.direction, 9), [0, 1, 0], { size: mode.size }, rotationQuarter);
      result = plantTntAt(pos, rotationQuarter);
    } else if (activeSlot === 6) {
      result = pilotOrSpawnVehicle(ray);
    } else if (activeSlot === 7) {
      result = paintAimedTarget(ray);
    }

    uiDirty = true;
    refreshDom();
    return result;
  }

  function onSecondaryAction(rayInput) {
    if (disposed) return { ok: false, disposed: true };
    unlockGameplayAudio();
    const ray = normalizeRay(rayInput);
    let result = { ok: false };

    if (activeSlot === 1) {
      result = popAimedBrick(ray);
    } else if (activeSlot === 2) {
      result = flingUltrahand(ray);
    } else if (activeSlot === 3) {
      result = popAimedBrick(ray);
    } else if (activeSlot === 4) {
      onCyclePart(1);
      result = { ok: true, action: 'omr_cycle', blueprint: OMR_BLUEPRINTS[omrBlueprintIdx] };
    } else if (activeSlot === 5) {
      result = pushTntPlunger();
    } else if (activeSlot === 6) {
      if (player?.rig) {
        exitVehicleRig();
        result = { ok: true, action: 'vehicle_exit' };
      } else {
        onCyclePart(1);
        result = { ok: true, action: 'vehicle_cycle', preset: VEHICLE_SPAWN_PRESETS[vehiclePresetIdx] };
      }
    } else if (activeSlot === 7) {
      result = sampleAimedPaint(ray);
    }

    uiDirty = true;
    refreshDom();
    return result;
  }

  function updatePreviews(dt, time, ray) {
    if (ghostMesh) ghostMesh.visible = false;
    if (footprintPreview) footprintPreview.visible = false;

    if (activeSlot === 1 && ghostMesh) {
      const spec = HERO_BRICKS[heroBrickIdx];
      if (ghostSpecId !== spec.id) rebuildGhostMesh();
      const hit = raycastAll(ray, 28, { includeRigs: false, includeRubble: false, includeTowers: true });
      const snap = hit
        ? snapToStudGrid(hit.point, hit.normal, spec, rotationQuarter)
        : snapToStudGrid(ray.origin.clone().addScaledVector(ray.direction, 8), [0, 1, 0], spec, rotationQuarter);
      ghostTargetPos.copy(snap);
      ghostValid = true;
      ghostMesh.visible = true;
      ghostMesh.position.lerp(ghostTargetPos, 1 - Math.exp(-dt * 24));
      const targetYaw = rotationQuarter * (Math.PI / 2);
      ghostMesh.rotation.y += (targetYaw - ghostMesh.rotation.y) * Math.min(1, dt * 22);
      const pulse = 0.42 + 0.16 * Math.sin(time * 6.5);
      if (ghostMesh.userData?.primaryMat) ghostMesh.userData.primaryMat.opacity = pulse;
    } else if (activeSlot === 4 && footprintPreview) {
      const hit = raycastAll(ray, 44, { includeRigs: false, includeRubble: false, includeTowers: false });
      const p = hit ? hit.point.clone() : ray.origin.clone().addScaledVector(ray.direction, 14);
      p.y = Math.max(getGroundY(p.x, p.z), p.y);
      footprintPreview.visible = true;
      footprintPreview.position.copy(p);
      footprintPreview.rotation.y = rotationQuarter * (Math.PI / 2);
    }
  }

  function update(dtRaw, timeRaw) {
    if (disposed) return;
    const dt = Math.max(0, Math.min(0.1, Number(dtRaw) || 0.016));
    elapsedTime = Number.isFinite(timeRaw) ? timeRaw : elapsedTime + dt;

    // Micro hit-stop feel (briefly slows physics step on punchy brick shatters)
    let simDt = dt;
    if (hitStopTimer > 0) {
      hitStopTimer = Math.max(0, hitStopTimer - dt);
      simDt = dt * 0.18;
    }

    // Smooth camera recoil & shake decay
    if (recoilPitch > 0) {
      recoilPitch = Math.max(0, recoilPitch - dt * 0.35);
      if (player && typeof player.pitch === 'number') {
        player.pitch = Math.min(1.4, player.pitch + recoilPitch * dt * 2.2);
      }
    }
    if (camShake > 0) camShake = Math.max(0, camShake - dt * 2.4);

    const ray = normalizeRay(null);
    updatePreviews(simDt, elapsedTime, ray);
    updateUltrahand(simDt, elapsedTime, ray);
    updatePlacedBricks(simDt, elapsedTime);
    updateFlungBodies(simDt);
    updateProjectiles(simDt);
    updateRubble(simDt);
    updateAssemblies(simDt);
    updateStuds(simDt, elapsedTime);
    updateWaves(simDt);
    updateActivities(simDt, elapsedTime);

    if (bannerTimer > 0) {
      bannerTimer = Math.max(0, bannerTimer - dt);
      if (bannerTimer <= 0) refreshDomBanner();
    }

    uiRefreshAcc += dt;
    if (hasDom && (uiDirty || uiRefreshAcc >= 0.12)) {
      uiRefreshAcc = 0;
      refreshDom();
    }
  }

  function getState() {
    const clearedRings = skyRings.filter(r => r.collected).length;
    return {
      activeSlot,
      activeTool: TOOLS[activeSlot - 1],
      rotationQuarter,
      rotationDegrees: rotationQuarter * 90,
      heroBrick: HERO_BRICKS[heroBrickIdx],
      omrBlueprint: OMR_BLUEPRINTS[omrBlueprintIdx],
      tntMode: TNT_MODES[tntModeIdx],
      vehiclePreset: VEHICLE_SPAWN_PRESETS[vehiclePresetIdx],
      paintColor: PAINT_COLORS[paintColorIdx],
      paintMaterial: PAINT_MATERIALS[paintMaterialIdx],
      paintMode,
      currentZoneId,
      studScore,
      studsCollected,
      comboCount,
      comboMultiplier: getComboMultiplier(),
      comboTimer: +comboTimer.toFixed(2),
      masterBuilderRank,
      masterBuilderPct: Math.min(100, Math.round(((studScore % MASTER_BUILDER_GOAL) / MASTER_BUILDER_GOAL) * 100)),
      bricksPlaced,
      bricksWelded,
      bricksShattered,
      setsStamped,
      tntDetonations,
      stuntJumps,
      targetsDestroyed,
      ringsCleared: clearedRings,
      ringsTotal: skyRings.length,
      placedBrickCount: placedBricks.filter(b => b.alive).length,
      armedTntCount: placedBricks.filter(b => b.alive && b.explosive).length,
      rubbleCount: rubbleChunks.filter(r => r.alive).length,
      projectileCount: projectiles.length,
      flungCount: flungBodies.length,
      activeStuds: collectibleStuds.length,
      activeAssemblies: activeAssemblies.filter(a => !a.complete).length,
      ultrahandHolding: ultrahand.held ? ultrahand.held.name : null,
      ghostValid,
      ghostPos: ghostTargetPos.clone(),
      vehicleTelemetry: getVehicleTelemetry(),
      activePrompt: activePrompt ? { key: activePrompt.key, label: activePrompt.label, icon: activePrompt.icon } : null,
      hitStopActive: hitStopTimer > 0,
      audioLog: { ...audioLog },
      disposed,
    };
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    ultrahand.held = null;
    hideUltrahandBeam();

    for (const b of placedBricks) disposeGroupTree(b.mesh);
    placedBricks.length = 0;
    for (const r of rubbleChunks) r.mesh.material?.dispose?.();
    rubbleChunks.length = 0;
    for (const pr of projectiles) pr.mesh.material?.dispose?.();
    projectiles.length = 0;
    for (const s of collectibleStuds) s.mesh.userData.mat?.dispose?.();
    collectibleStuds.length = 0;
    for (const a of activeAssemblies) disposeGroupTree(a.group);
    activeAssemblies.length = 0;
    for (const w of waveSlices) disposeGroupTree(w.group);
    waveSlices.length = 0;
    flungBodies.length = 0;

    disposeGroupTree(activitiesGroup);
    disposeGroupTree(previewGroup);
    scene?.remove?.(rootGroup);

    for (const d of ownedDisposables) {
      try { d.dispose?.(); } catch {}
    }
    ownedDisposables.length = 0;

    if (domRoot?.parentNode) domRoot.parentNode.removeChild(domRoot);
    if (domStyle?.parentNode) domStyle.parentNode.removeChild(domStyle);
    domRoot = null;
    domStyle = null;
    domEls = {};
  }

  // Expose internal helpers cleanly for rich testing / external orchestration while keeping required API exact
  return {
    update,
    selectTool,
    onPrimaryAction,
    onSecondaryAction,
    onRotateKey,
    onCyclePart,
    teleportTo,
    getState,
    dispose,
    // Helpful optional hooks for callers & tests:
    spawnStudBurst,
    triggerSolidBlockWave,
    getSkyRings: () => skyRings,
    getStuntRamps: () => stuntRamps,
    getTargetTowers: () => targetTowers,
    sfx: {
      playLegoClick,
      playStudChime,
      playPlasticClatter,
      playBrickBoom,
      playRapidBuild,
    },
  };
}
