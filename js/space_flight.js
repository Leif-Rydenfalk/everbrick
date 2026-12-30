// Everbrick — Seamless Ground-to-Space Flight, Detailed Square Flat-Earth From Space,
// Real Huge Spherical LEGO Worlds & Arbitrary-Gravity Newtonian Cosmos Engine.
// Zero loading screens from Earth launchpad -> LEGO clouds -> Stratosphere ->
// Square Flat-Earth Orbital View -> Real Sphere Moon (R=240) -> Red Mars ->
// Colossal Ringed Gas Giant -> Ice World Europa -> Volcanic Moon Io -> Solar Core.
import * as THREE from 'three';
import { H, clamp, lerp, smooth, hash, noise2, noise3, fbm, ridge } from './util.js';
import { engine, wasmReady, wasmBuf } from './kernel.js';
import { MegaWorldCitySystem, MEGA_CITIES, findNearestMegaCity } from './mega_world.js';
import { BrickLodNearSystem } from './brick_lod_near.js';

export { MegaWorldCitySystem, BrickLodNearSystem, MEGA_CITIES };

export const SPACE_START_Y = 95;   // Stratosphere & orbital reveal begins
export const SPACE_FULL_Y  = 215;  // Full star-filled orbital deep space
export const G_UNIT        = 24.0; // 1.0 G in Everbrick studs/s^2 (matches DEFAULT_G)

// Canonical Square Flat-Earth geometry & gravity specification
export const FLAT_EARTH_SPEC = {
  id: 'flat_earth',
  name: 'Square Flat Earth',
  icon: '🗺️',
  kind: 'flat_slab',
  halfSize: 1024,          // 2048 x 2048 studs continent & rim ocean
  size: 2048,
  surfaceY: 36,            // SEA (30) * H (1.2) = 36 studs
  slabCenterY: -12,        // Effective gravitational mid-plane of bedrock slab
  softening: 12,           // Smooth slab-thickness regularization (studs)
  bedrockBottomY: -136,    // Deepest stepped obsidian under-keel
  waterfallBottomY: -240,  // Cascading blue edge waterfalls plunge into space
  surfaceG: 1.0,           // 1.00 G straight down at center (0, 36, 0)
  biomeCount: 12,
  biomes: [
    'Modern Capital Skyline',
    'Crystal Harbor',
    'Vitruvian Classical Citadel',
    'Spaceport Plateau',
    'Snow-Capped Alpine Peaks',
    'Emerald Forests',
    'Golden Desert Dunes',
    'Red Canyon Mesas',
    'Glowing Volcanic Caldera',
    'Polar Ice Shelf',
    'Coral Archipelago',
    'Rim Ocean & Edge Waterfalls',
  ],
};

// Precompute exact analytical solid-angle factor at center (0, surfaceY, 0)
// so Square Flat-Earth center surface gravity equals EXACTLY 1.000 G (24.0 st/s^2).
function _flatEarthUnitIntegral(x, y, z) {
  const L = FLAT_EARTH_SPEC.halfSize;
  const dy = y - FLAT_EARTH_SPEC.slabCenterY;
  const eps = FLAT_EARTH_SPEC.softening;
  const a2 = dy * dy + eps * eps;
  const a = Math.sqrt(a2);

  const u1 = -L - x;
  const u2 =  L - x;
  const v1 = -L - z;
  const v2 =  L - z;

  const r11 = Math.sqrt(u1 * u1 + v1 * v1 + a2);
  const r12 = Math.sqrt(u1 * u1 + v2 * v2 + a2);
  const r21 = Math.sqrt(u2 * u2 + v1 * v1 + a2);
  const r22 = Math.sqrt(u2 * u2 + v2 * v2 + a2);

  // Exact analytical solid-angle vertical component:
  //   d/du d/dv atan(u*v / (a*r)) = a / r^3
  const omega =
    Math.atan((u2 * v2) / (a * r22)) -
    Math.atan((u2 * v1) / (a * r21)) -
    Math.atan((u1 * v2) / (a * r12)) +
    Math.atan((u1 * v1) / (a * r11));
  const iy = -(dy / a) * omega;

  // Exact analytical horizontal components via numerically stable asinh:
  //   g_x ~ [-asinh(v / sqrt(u^2 + a^2))]_{u1,v1}^{u2,v2}
  const rhoU1 = Math.sqrt(u1 * u1 + a2);
  const rhoU2 = Math.sqrt(u2 * u2 + a2);
  const ix =
    -Math.asinh(v2 / rhoU2) + Math.asinh(v1 / rhoU2) +
     Math.asinh(v2 / rhoU1) - Math.asinh(v1 / rhoU1);

  const rhoV1 = Math.sqrt(v1 * v1 + a2);
  const rhoV2 = Math.sqrt(v2 * v2 + a2);
  const iz =
    -Math.asinh(u2 / rhoV2) + Math.asinh(u1 / rhoV2) +
     Math.asinh(u2 / rhoV1) - Math.asinh(u1 / rhoV1);

  return { ix, iy, iz, omega };
}

const _CENTER_OMEGA = Math.abs(_flatEarthUnitIntegral(0, FLAT_EARTH_SPEC.surfaceY, 0).iy);
const FLAT_EARTH_G_SIGMA = G_UNIT / _CENTER_OMEGA;
// Total equivalent GM = G*sigma * Area = G*sigma * (2L)^2 -> exact 1/r^2 far-field limit!
export const FLAT_EARTH_GM = FLAT_EARTH_G_SIGMA * (2 * FLAT_EARTH_SPEC.halfSize) * (2 * FLAT_EARTH_SPEC.halfSize);

// Ready-to-customize & 1-click launchable Spacecraft Templates for the Workbench Ship Builder!
export const SHIP_TEMPLATES = {
  starfighter: {
    name: 'Interceptor Starfighter',
    icon: '🛸',
    desc: 'Agile twin-ion orbital starfighter with swept wings & plasma blasters',
    kind: 'air',
    parts: [
      { id: 'plate',  x: -1, y: 0, z: -2, s: [3, 1, 8], c: 1, f: 0 },
      { id: 'brick',  x: -1, y: 1, z: -1, s: [3, 3, 5], c: 3, f: 0 },
      { id: 'seat',   x:  0, y: 4, z:  0, s: [1, 3, 2], c: 9, f: 0 },
      { id: 'canopy', x: -1, y: 4, z:  2, s: [3, 3, 3], c: 11, f: 0 },
      { id: 'slope',  x: -1, y: 1, z:  4, s: [3, 3, 3], c: 1, f: 0 },
      { id: 'wing',   x: -6, y: 1, z: -1, s: [5, 1, 4], c: 3, f: 0 },
      { id: 'wing',   x:  2, y: 1, z: -1, s: [5, 1, 4], c: 3, f: 0 },
      { id: 'slope',  x:  0, y: 4, z: -3, s: [1, 4, 2], c: 2, f: 2 },
      { id: 'engine', x: -2, y: 1, z: -4, s: [2, 3, 2], c: 9, f: 2 },
      { id: 'engine', x:  1, y: 1, z: -4, s: [2, 3, 2], c: 9, f: 2 },
      { id: 'hover',  x: -1, y: 0, z:  0, s: [3, 1, 2], c: 10, f: 0 },
      { id: 'tank',   x:  0, y: 1, z: -2, s: [1, 3, 1], c: 11, f: 0 },
      { id: 'gun',    x: -5, y: 2, z:  1, s: [1, 2, 2], c: 10, f: 0 },
      { id: 'gun',    x:  5, y: 2, z:  1, s: [1, 2, 2], c: 10, f: 0 },
    ],
  },
  rocket: {
    name: 'Apollo Moon Rocket',
    icon: '🚀',
    desc: 'Heavy tri-booster Saturn-V launcher built for high-G orbit & Moon landings',
    kind: 'air',
    parts: [
      { id: 'plate',  x: -2, y: 0,  z: -2, s: [5, 1, 5], c: 9, f: 0 },
      { id: 'engine', x: -2, y: 1,  z: -2, s: [2, 4, 2], c: 9, f: 2 },
      { id: 'engine', x:  1, y: 1,  z: -2, s: [2, 4, 2], c: 9, f: 2 },
      { id: 'engine', x: -1, y: 1,  z:  1, s: [3, 4, 2], c: 2, f: 2 },
      { id: 'hover',  x: -1, y: 0,  z: -1, s: [3, 1, 3], c: 10, f: 0 },
      { id: 'tank',   x: -1, y: 5,  z: -1, s: [3, 5, 3], c: 1, f: 0 },
      { id: 'brick',  x: -1, y: 10, z: -1, s: [3, 4, 3], c: 0, f: 0 },
      { id: 'seat',   x:  0, y: 14, z:  0, s: [1, 3, 2], c: 9, f: 0 },
      { id: 'canopy', x: -1, y: 14, z: -1, s: [3, 3, 3], c: 11, f: 0 },
      { id: 'slope',  x: -1, y: 17, z: -1, s: [3, 3, 3], c: 2, f: 0 },
      { id: 'wing',   x: -5, y: 1,  z: -1, s: [3, 3, 2], c: 2, f: 0 },
      { id: 'wing',   x:  3, y: 1,  z: -1, s: [3, 3, 2], c: 2, f: 0 },
    ],
  },
  cruiser: {
    name: 'Heavy Space Cruiser',
    icon: '🛰️',
    desc: 'Armored multi-engine frigate with shields, cargo hold & quad turbolasers',
    kind: 'air',
    parts: [
      { id: 'plate',  x: -3, y: 0, z: -4, s: [7, 1, 10], c: 9, f: 0 },
      { id: 'brick',  x: -2, y: 1, z: -3, s: [5, 3, 8],  c: 1, f: 0 },
      { id: 'seat',   x:  0, y: 4, z:  1, s: [1, 3, 2],  c: 9, f: 0 },
      { id: 'canopy', x: -2, y: 4, z:  2, s: [5, 3, 3],  c: 11, f: 0 },
      { id: 'wing',   x: -7, y: 1, z: -2, s: [4, 1, 6],  c: 3, f: 0 },
      { id: 'wing',   x:  4, y: 1, z: -2, s: [4, 1, 6],  c: 3, f: 0 },
      { id: 'engine', x: -3, y: 1, z: -6, s: [2, 3, 2],  c: 2, f: 2 },
      { id: 'engine', x:  2, y: 1, z: -6, s: [2, 3, 2],  c: 2, f: 2 },
      { id: 'engine', x: -1, y: 1, z: -6, s: [3, 3, 2],  c: 10, f: 2 },
      { id: 'hover',  x: -2, y: 0, z: -1, s: [5, 1, 4],  c: 10, f: 0 },
      { id: 'tank',   x: -1, y: 4, z: -3, s: [3, 3, 2],  c: 11, f: 0 },
      { id: 'gun',    x: -6, y: 2, z:  2, s: [1, 2, 2],  c: 10, f: 0 },
      { id: 'gun',    x:  6, y: 2, z:  2, s: [1, 2, 2],  c: 10, f: 0 },
    ],
  },
};

// ============================================================================
// 1. PROCEDURAL PLANETARY HEIGHT & BIOME SAMPLERS (DETERMINISTIC, ZERO ALLOC)
// ============================================================================

// 18 deterministic multi-scale lunar impact craters (unit normal, angular radius, depth, centralPeak)
const MOON_CRATERS = (() => {
  const list = [
    // Flagship front-facing & equatorial showcase craters (Tycho, Copernicus, Clavius, Mare Imbrium)
    { nx: -0.22, ny: -0.62, nz:  0.75, rad: 0.34, depth: 11.0, rim: 4.8, peak: 4.2, rays: true  }, // Tycho ray crater
    { nx:  0.34, ny:  0.28, nz:  0.90, rad: 0.42, depth: 12.5, rim: 4.4, peak: 3.6, rays: false }, // Copernicus
    { nx: -0.58, ny:  0.46, nz:  0.67, rad: 0.52, depth: 10.0, rim: 3.4, peak: 0.0, rays: false }, // Mare Imbrium basin
    { nx:  0.66, ny: -0.24, nz:  0.71, rad: 0.38, depth:  9.2, rim: 3.8, peak: 2.8, rays: false }, // Sea of Tranquility edge
    { nx:  0.04, ny:  0.88, nz:  0.47, rad: 0.30, depth:  8.4, rim: 3.4, peak: 2.2, rays: false }, // North Polar crater
    { nx: -0.14, ny: -0.92, nz: -0.36, rad: 0.36, depth: 10.5, rim: 4.0, peak: 2.6, rays: false }, // South Pole Aitken
  ];
  for (let i = 0; i < 12; i++) {
    const phi = Math.acos(clamp(1 - 2 * hash(i + 11, 3, 71), -0.98, 0.98));
    const theta = hash(i + 11, 7, 73) * Math.PI * 2;
    const nx = Math.sin(phi) * Math.cos(theta);
    const ny = Math.cos(phi);
    const nz = Math.sin(phi) * Math.sin(theta);
    const rad = 0.14 + hash(i + 11, 13, 79) * 0.22;
    list.push({
      nx, ny, nz, rad,
      depth: 4.2 + rad * 18,
      rim: 1.8 + rad * 8.5,
      peak: rad > 0.24 ? rad * 9.0 : 0,
      rays: i === 2,
    });
  }
  for (const c of list) {
    const inv = 1 / Math.hypot(c.nx, c.ny, c.nz);
    c.nx *= inv; c.ny *= inv; c.nz *= inv;
  }
  return list;
})();

// 10 deterministic Io volcanic calderas
const IO_CALDERAS = (() => {
  const list = [
    { nx:  0.35, ny:  0.20, nz:  0.91, rad: 0.22 }, // Loki Patera
    { nx: -0.45, ny: -0.25, nz:  0.86, rad: 0.19 }, // Pele
    { nx:  0.80, ny:  0.42, nz: -0.43, rad: 0.20 },
    { nx: -0.78, ny:  0.36, nz: -0.51, rad: 0.18 },
    { nx:  0.12, ny:  0.86, nz:  0.49, rad: 0.17 },
    { nx: -0.18, ny: -0.84, nz:  0.51, rad: 0.19 },
    { nx:  0.62, ny: -0.55, nz:  0.56, rad: 0.16 },
    { nx: -0.52, ny:  0.62, nz:  0.59, rad: 0.17 },
    { nx:  0.24, ny: -0.30, nz: -0.92, rad: 0.21 },
    { nx: -0.28, ny:  0.28, nz: -0.92, rad: 0.18 },
  ];
  for (const c of list) {
    const inv = 1 / Math.hypot(c.nx, c.ny, c.nz);
    c.nx *= inv; c.ny *= inv; c.nz *= inv;
  }
  return list;
})();

export function sampleMoonHeight(nx, ny, nz, baseRadius = 240) {
  const n1 = noise3(nx * 2.4, ny * 2.4, nz * 2.4, 11);
  const n2 = noise3(nx * 6.2, ny * 6.2, nz * 6.2, 23);
  const mareMask = smooth(-0.08, 0.42, -n1 * 0.85 - 0.15 * ny);
  let dh = n1 * 7.5 + n2 * 2.6 - mareMask * 5.2;
  let rayBoost = 0;
  let rimBoost = 0;

  for (let i = 0; i < MOON_CRATERS.length; i++) {
    const c = MOON_CRATERS[i];
    const dot = clamp(nx * c.nx + ny * c.ny + nz * c.nz, -1, 1);
    const ang = Math.acos(dot);
    const q = ang / c.rad;
    if (q < 1.45) {
      if (q < 0.92) {
        const bowl = 1 - (q / 0.92) * (q / 0.92);
        dh -= c.depth * bowl;
        if (c.peak > 0 && q < 0.28) {
          dh += c.peak * (1 - q / 0.28);
        }
      } else {
        const rimT = 1 - Math.abs(q - 1.06) / 0.39;
        if (rimT > 0) {
          const rAmt = rimT * rimT * c.rim;
          dh += rAmt;
          rimBoost = Math.max(rimBoost, rimT);
        }
      }
    }
    if (c.rays && ang > c.rad * 0.85 && ang < c.rad * 3.8) {
      const az = Math.atan2(ny - c.ny, nx - c.nx);
      const streak = Math.pow(Math.max(0, Math.cos(az * 9 + 0.6) * Math.cos(az * 5 - 1.1)), 2);
      const fade = 1 - smooth(c.rad * 0.85, c.rad * 3.8, ang);
      rayBoost = Math.max(rayBoost, streak * fade);
    }
  }

  // Quantize into stepped LEGO brick terraces (2.2-stud tiers)
  const stepped = Math.round(dh / 2.2) * 2.2;
  return { radius: baseRadius + stepped, dh: stepped, mareMask, rimBoost, rayBoost };
}

export function sampleMarsHeight(nx, ny, nz, baseRadius = 320) {
  const n1 = noise3(nx * 2.2, ny * 2.2, nz * 2.2, 31);
  const n2 = noise3(nx * 5.8, ny * 5.8, nz * 5.8, 37);
  const ridges = 1 - Math.abs(noise3(nx * 4.0, ny * 4.0, nz * 4.0, 41));
  let dh = n1 * 11.0 + n2 * 3.5 + ridges * ridges * 7.0;

  // Valles Marineris grand equatorial rift canyon (front hemisphere)
  const lon = Math.atan2(nx, nz);
  const lat = Math.asin(clamp(ny, -1, 1));
  const canyonPath = lat - (0.06 * Math.sin(lon * 3.5) - 0.08);
  const canyonLon = smooth(-0.72, -0.42, lon) * (1 - smooth(0.45, 0.78, lon));
  const canyonCut = Math.exp(-(canyonPath * canyonPath) / 0.0055) * canyonLon;
  dh -= canyonCut * 26.0;

  // Olympus Mons towering shield volcano (northwest front quadrant)
  const omDot = clamp(nx * -0.52 + ny * 0.34 + nz * 0.78, -1, 1);
  const omAng = Math.acos(omDot);
  let caldera = 0;
  if (omAng < 0.36) {
    const t = 1 - omAng / 0.36;
    dh += Math.pow(t, 1.35) * 38.0;
    if (omAng < 0.065) {
      dh -= (1 - omAng / 0.065) * 10.5;
      caldera = 1;
    }
  }

  // Polar ice caps
  const polar = smooth(0.80, 0.88, Math.abs(ny) + n2 * 0.06);
  dh += polar * 5.5;

  const stepped = Math.round(dh / 2.6) * 2.6;
  return { radius: baseRadius + stepped, dh: stepped, canyonCut, polar, caldera };
}

export function sampleEuropaHeight(nx, ny, nz, baseRadius = 190) {
  const n1 = noise3(nx * 2.6, ny * 2.6, nz * 2.6, 51);
  const n2 = noise3(nx * 7.0, ny * 7.0, nz * 7.0, 53);
  // Crisp fractured glacial rift seams (lineae)
  const c1 = Math.abs(noise3(nx * 3.8 + 0.4, ny * 3.8, nz * 3.8, 59));
  const c2 = Math.abs(noise3(nx * 5.2, ny * 5.2 - 0.7, nz * 5.2 + 0.5, 61));
  const rift1 = 1 - smooth(0.0, 0.085, c1);
  const rift2 = 1 - smooth(0.0, 0.075, c2);
  const rift = clamp(Math.max(rift1, rift2 * 0.9), 0, 1);
  const dh = n1 * 3.8 + n2 * 1.4 - rift * 6.5;
  const stepped = Math.round(dh / 1.8) * 1.8;
  return { radius: baseRadius + stepped, dh: stepped, rift };
}

export function sampleIoHeight(nx, ny, nz, baseRadius = 170) {
  const n1 = noise3(nx * 3.1, ny * 3.1, nz * 3.1, 67);
  const n2 = noise3(nx * 7.2, ny * 7.2, nz * 7.2, 71);
  let dh = n1 * 6.2 + n2 * 2.4;
  let lava = 0;
  for (let i = 0; i < IO_CALDERAS.length; i++) {
    const c = IO_CALDERAS[i];
    const ang = Math.acos(clamp(nx * c.nx + ny * c.ny + nz * c.nz, -1, 1));
    const q = ang / c.rad;
    if (q < 1.35) {
      if (q < 0.55) {
        dh -= (1 - q / 0.55) * 6.5;
        lava = Math.max(lava, 1 - q / 0.55);
      } else {
        const rimT = 1 - Math.abs(q - 0.85) / 0.5;
        if (rimT > 0) dh += rimT * 4.8;
      }
    }
  }
  const stepped = Math.round(dh / 1.8) * 1.8;
  return { radius: baseRadius + stepped, dh: stepped, lava };
}

// ============================================================================
// 2. DETAILED 12-BIOME SQUARE FLAT-EARTH ELEVATION & COLOR SAMPLER (2048x2048)
// ============================================================================

export function sampleFlatEarthBiome(x, z) {
  const L = FLAT_EARTH_SPEC.halfSize; // 1024
  const sea = FLAT_EARTH_SPEC.surfaceY; // 36
  const edgeDist = Math.min(L - Math.abs(x), L - Math.abs(z));
  const coastNoise = fbm(x / 210, z / 210, 3, 19) * 95;
  const effectiveEdge = edgeDist + coastNoise;

  // 12) Outer Rim Ocean & Waterfall Perimeter (surrounding the continent out to +/-1024)
  if (effectiveEdge < 135) {
    const rimShallow = smooth(25, 135, effectiveEdge);
    const col = edgeDist < 38 ? 0x3ec8ff : (rimShallow > 0.55 ? 0x1680cf : 0x0d58a8);
    return { biomeId: 11, biomeName: FLAT_EARTH_SPEC.biomes[11], height: sea, colorHex: col, emissive: edgeDist < 28 ? 0.25 : 0 };
  }

  // Exact 1:1 regional centers matching our 6-city 2048x2048 Mega-World Continent!
  const inMetro   = Math.abs(x - (-40)) <= 280 && Math.abs(z - 20) <= 260;
  const inVenice  = Math.abs(x - 480) <= 220 && Math.abs(z - 40) <= 220;
  const inHarbor  = Math.abs(x - (-520)) <= 230 && Math.abs(z - 160) <= 210;
  const inSpace   = Math.abs(x - (-460)) <= 230 && Math.abs(z - (-480)) <= 210;
  const inAlpine  = Math.abs(x - 180) <= 290 && Math.abs(z - (-640)) <= 210;
  const inGiza    = Math.abs(x - 380) <= 280 && Math.abs(z - 620) <= 210;
  const dVolcano  = Math.hypot(x - 720, z - (-580));
  const dCoral    = Math.hypot(x - (-180), z - 690);
  const dCoralE   = Math.hypot(x - 760, z - 310);

  const nMacro = fbm(x / 170, z / 170, 4, 7);
  const nDetail = fbm(x / 52, z / 52, 3, 13);
  const rMtn = ridge(x / 185, z / 185, 4, 29);

  // 10) Polar Ice Shelf (far southern/western glacial rim z > 720 & x < 60, or x < -730 & z < -540)
  if ((z > 710 + nMacro * 60 && x < 70) || (z < -760 + nMacro * 45 && x < -140)) {
    const berg = smooth(0.42, 0.85, ridge(x / 120, z / 120, 3, 43)) * 52;
    const h = Math.round((sea + 10 + berg + nDetail * 8) / 3) * 3;
    const col = berg > 18 ? 0xf2faff : (nDetail > 0.05 ? 0xbbeeff : 0x7fd4f7);
    return { biomeId: 9, biomeName: FLAT_EARTH_SPEC.biomes[9], height: h, colorHex: col, emissive: 0.06 };
  }

  // 1) Neo-Brick Mega-Metropolis (-40, 20), 560x520
  if (inMetro) {
    const park = Math.hypot(x - 16, z - 22) < 46;
    const grid = (Math.abs(((x % 34) + 34) % 34 - 17) < 3.5) || (Math.abs(((z % 34) + 34) % 34 - 17) < 3.5);
    const h = park ? sea + 6 : sea + 8;
    const col = park ? 0x4db848 : (grid ? 0x454f5c : 0x9aa6b5);
    return { biomeId: 0, biomeName: FLAT_EARTH_SPEC.biomes[0], height: h, colorHex: col, emissive: grid ? 0.14 : 0 };
  }

  // 2) Harbor Megaport & 320-Stud Golden-Gate Bridge (-520, 160), 460x420
  if (inHarbor) {
    const inChannel = x > -635 && x < -325 && z > 72 && z < 248;
    if (inChannel) {
      return { biomeId: 1, biomeName: FLAT_EARTH_SPEC.biomes[1], height: sea, colorHex: 0x0f75c8, emissive: 0.08 };
    }
    return { biomeId: 1, biomeName: FLAT_EARTH_SPEC.biomes[1], height: sea + 4, colorHex: 0xb8c2cc, emissive: 0 };
  }

  // 3) Vitruvian Grand Acropolis & Venetian Canal Old Town (480, 40), 440x440
  if (inVenice) {
    const dAcrop = Math.hypot(x - 500, z - (-40));
    const canalZ = 58 + Math.sin((x - 480) / 55) * 38;
    if (dAcrop < 86) {
      const tier = dAcrop < 48 ? 24 : 15;
      return { biomeId: 2, biomeName: FLAT_EARTH_SPEC.biomes[2], height: sea + tier, colorHex: 0xf6eedc, emissive: 0.04 };
    }
    if (Math.abs(z - canalZ) < 13 || (Math.abs(x - 495) < 11 && z > 20 && z < 235)) {
      return { biomeId: 2, biomeName: FLAT_EARTH_SPEC.biomes[2], height: sea, colorHex: 0x1eb8d8, emissive: 0.06 };
    }
    return { biomeId: 2, biomeName: FLAT_EARTH_SPEC.biomes[2], height: sea + 4, colorHex: 0xe5d7ba, emissive: 0.02 };
  }

  // 4) International Airport & Orbital Spaceport (-460, -480), 460x420
  if (inSpace) {
    const onRunway = x > -600 && x < -300 && (Math.abs(z - (-460)) < 14 || Math.abs(z - (-530)) < 14);
    const pad = Math.abs(x - (-620)) < 32;
    const h = sea + 8;
    const col = onRunway ? 0x2d3540 : (pad ? 0x454e5a : 0x6c7785);
    return { biomeId: 3, biomeName: FLAT_EARTH_SPEC.biomes[3], height: h, colorHex: col, emissive: onRunway ? 0.14 : 0 };
  }

  // 9) Glowing Volcanic Caldera (720, -580), height 165 above sea
  if (dVolcano < 210 + nDetail * 24) {
    const cone = Math.max(0, 1 - dVolcano / 210);
    const rim = dVolcano < 48;
    const h = rim
      ? Math.round((sea + 128 - (1 - dVolcano / 48) * 24) / 3) * 3
      : Math.round((sea + 12 + Math.pow(cone, 1.08) * 144 + rMtn * 12) / 3) * 3;
    const lavaChannel = Math.abs(Math.atan2(z - (-580), x - 720) - 2.3) < 0.18 && dVolcano < 165;
    const isMagma = dVolcano < 40 || lavaChannel;
    const col = isMagma ? (dVolcano < 22 ? 0xffe04a : 0xff5414) : (h > sea + 80 ? 0x2c272e : 0x453b44);
    return { biomeId: 8, biomeName: FLAT_EARTH_SPEC.biomes[8], height: h, colorHex: col, emissive: isMagma ? 0.92 : 0 };
  }

  // 5) Alpine Citadel & Glacier Mountain Range (180, -640), 580x420
  if (inAlpine) {
    const ridgeFactor = smooth(-500, -780, z);
    const elev = 14 + ridgeFactor * (76 + rMtn * 64);
    const h = Math.round((sea + elev) / 3) * 3;
    const col = h > sea + 88 ? 0xf5f9fc : (h > sea + 56 ? 0x7a8592 : 0x2f7d49);
    return { biomeId: 4, biomeName: FLAT_EARTH_SPEC.biomes[4], height: h, colorHex: col, emissive: 0 };
  }

  // 7 & 8) Giza Pyramid Complex & Red-Rock Grand Canyon (380, 620), 560x420
  if (inGiza) {
    if (x > 475) {
      const gorgeX = 568 + Math.sin((z - 620) / 52) * 24;
      const gorge = Math.abs(x - gorgeX) < 22;
      const plateau = smooth(0.05, 0.22, nMacro + 0.15) * 36 + smooth(0.35, 0.48, nDetail) * 18;
      const h = gorge ? sea + 3 : Math.round((sea + 12 + plateau) / 3) * 3;
      const col = gorge ? 0x1b8bc2 : (h > sea + 38 ? 0xd96b38 : (h > sea + 22 ? 0xb84826 : 0xe39b56));
      return { biomeId: 7, biomeName: FLAT_EARTH_SPEC.biomes[7], height: h, colorHex: col, emissive: 0 };
    }
    const oasis = Math.hypot(x - 405, z - 555) < 32;
    if (oasis) {
      return { biomeId: 6, biomeName: FLAT_EARTH_SPEC.biomes[6], height: sea + 2, colorHex: 0x1fc7b8, emissive: 0.08 };
    }
    const duneWave = Math.sin((x * 0.6 + z * 0.8) / 34 + nDetail * 3) * 6;
    const h = Math.round((sea + 6 + Math.max(0, duneWave + nMacro * 8)) / 3) * 3;
    const col = duneWave > 2 ? 0xf5d47a : 0xdeae52;
    return { biomeId: 6, biomeName: FLAT_EARTH_SPEC.biomes[6], height: h, colorHex: col, emissive: 0 };
  }

  // 11) Coral Archipelago (south lagoon [-180, 690] & east lagoon [760, 310])
  if (dCoral < 185 || dCoralE < 175) {
    const reefNoise = fbm(x / 68, z / 68, 3, 61);
    const isIsland = reefNoise > 0.24;
    const isCoral = reefNoise > 0.06 && reefNoise <= 0.24;
    const h = isIsland ? sea + 9 : sea;
    const col = isIsland ? 0x3eb84d : (isCoral ? (nDetail > 0 ? 0xff6b8a : 0xffa642) : 0x20d6d2);
    return { biomeId: 10, biomeName: FLAT_EARTH_SPEC.biomes[10], height: h, colorHex: col, emissive: isCoral ? 0.14 : 0.05 };
  }

  // 6) Emerald Forests (default verdant rolling LEGO continent!)
  const elev = 12 + nMacro * 18 + nDetail * 9 + rMtn * 12;
  const h = Math.round((sea + Math.max(6, elev)) / 3) * 3;
  const col = h > sea + 36 ? 0x2a7a3e : (nDetail > 0.08 ? 0x57b844 : 0x3e9b3c);
  return { biomeId: 5, biomeName: FLAT_EARTH_SPEC.biomes[5], height: h, colorHex: col, emissive: 0 };
}

// ============================================================================
// 3. CANONICAL PLAYABLE SOLAR SYSTEM CATALOG & NEWTONIAN GRAVITY ENGINE
// ============================================================================

export const COSMOS_BODIES = [
  {
    id: 'flat_earth',
    name: 'Square Flat Earth',
    icon: '🗺️',
    kind: 'flat_slab',
    pos: { x: 0, y: 0, z: 0 },
    radius: FLAT_EARTH_SPEC.halfSize,
    surfaceY: FLAT_EARTH_SPEC.surfaceY,
    surfaceG: FLAT_EARTH_SPEC.surfaceG,
    gm: FLAT_EARTH_GM,
    biomeCount: FLAT_EARTH_SPEC.biomeCount,
    sampleRadius: () => FLAT_EARTH_SPEC.surfaceY,
  },
  {
    id: 'station',
    name: 'Orbital Station',
    icon: '🛰️',
    kind: 'station',
    pos: { x: -140, y: 520, z: 180 },
    radius: 22,
    surfaceG: 0.0,
    gm: 0.0,
    padY: 520 + 2.0,
    sampleRadius: () => 22,
  },
  {
    id: 'moon',
    name: 'LEGO Moon',
    icon: '🌕',
    kind: 'sphere',
    pos: { x: 2100, y: 4950, z: -1950 },
    radius: 240,
    surfaceG: 0.165,
    gm: 0.165 * G_UNIT * 240 * 240, // 228,096 st^3/s^2
    atmoColor: null,
    sampleRadius: (nx, ny, nz) => sampleMoonHeight(nx, ny, nz, 240).radius,
  },
  {
    id: 'mars',
    name: 'Red Mars',
    icon: '🔴',
    kind: 'sphere',
    pos: { x: -4600, y: 6200, z: -3800 },
    radius: 320,
    surfaceG: 0.38,
    gm: 0.38 * G_UNIT * 320 * 320, // 933,888 st^3/s^2
    atmoColor: 0xf28b63,
    sampleRadius: (nx, ny, nz) => sampleMarsHeight(nx, ny, nz, 320).radius,
  },
  {
    id: 'gas_giant',
    name: 'Ringed Giant Chronos',
    icon: '🪐',
    kind: 'gas_giant',
    pos: { x: 7400, y: 8600, z: 5600 },
    radius: 680,
    ringInner: 920,
    ringOuter: 1580,
    ringTilt: 0.42,
    surfaceG: 1.85,
    gm: 1.85 * G_UNIT * 680 * 680, // 20,530,560 st^3/s^2
    atmoColor: 0xf5c876,
    sampleRadius: () => 680,
  },
  {
    id: 'europa',
    name: 'Ice World Europa',
    icon: '🧊',
    kind: 'sphere',
    pos: { x: 1600, y: 6400, z: 6200 },
    radius: 190,
    surfaceG: 0.13,
    gm: 0.13 * G_UNIT * 190 * 190, // 112,632 st^3/s^2
    atmoColor: 0x62e6ff,
    sampleRadius: (nx, ny, nz) => sampleEuropaHeight(nx, ny, nz, 190).radius,
  },
  {
    id: 'io',
    name: 'Volcanic Moon Io',
    icon: '🌋',
    kind: 'sphere',
    pos: { x: 12400, y: 6800, z: 1400 },
    radius: 170,
    surfaceG: 0.18,
    gm: 0.18 * G_UNIT * 170 * 170, // 124,848 st^3/s^2
    atmoColor: 0xff9b32,
    sampleRadius: (nx, ny, nz) => sampleIoHeight(nx, ny, nz, 170).radius,
  },
  {
    id: 'sun',
    name: 'Solar Core Sol',
    icon: '☀️',
    kind: 'star',
    pos: { x: -18000, y: 17500, z: 15500 },
    radius: 900,
    surfaceG: 3.33,
    gm: 3.3333333 * G_UNIT * 900 * 900, // 64,800,000 st^3/s^2
    atmoColor: 0xffd260,
    sampleRadius: () => 900,
  },
];

// Exact analytical Newtonian gravity of the finite 2048x2048 Square Flat-Earth slab:
//   - Straight -Y (1.000 G) at center (0, 36, 0)
//   - Smooth inward horizontal bend near the +/-1024 edges
//   - Exact GM / r^2 inverse-square falloff far out in space!
export function computeFlatEarthGravity(x, y, z) {
  const { ix, iy, iz } = _flatEarthUnitIntegral(x, y, z);
  const gx = FLAT_EARTH_G_SIGMA * ix;
  const gy = FLAT_EARTH_G_SIGMA * iy;
  const gz = FLAT_EARTH_G_SIGMA * iz;
  const mag = Math.hypot(gx, gy, gz);
  return { gx, gy, gz, mag, g: mag / G_UNIT };
}

// Exact inverse-square radial Newtonian gravity for any spherical moon/planet/star
export function computeSphereGravity(x, y, z, body) {
  if (!body || !body.gm) return { gx: 0, gy: 0, gz: 0, mag: 0, g: 0, dist: Infinity };
  const dx = body.pos.x - x;
  const dy = body.pos.y - y;
  const dz = body.pos.z - z;
  const r2 = dx * dx + dy * dy + dz * dz;
  const r = Math.sqrt(r2);
  // Smooth interior core clamp so r->0 stays finite and NaN-free
  const minR = Math.max(8, (body.radius || 100) * 0.25);
  let aMag;
  if (r < minR) {
    aMag = (body.gm / (minR * minR * minR)) * r;
  } else {
    aMag = body.gm / r2;
  }
  const invR = r > 1e-9 ? 1 / r : 0;
  const gx = dx * invR * aMag;
  const gy = dy * invR * aMag;
  const gz = dz * invR * aMag;
  return { gx, gy, gz, mag: aMag, g: aMag / G_UNIT, dist: r };
}

export function computeOrbitalSpeeds(body, posOrDist) {
  if (!body || !body.gm) return { orbitSpeed: 0, escapeSpeed: 0, dist: 0 };
  let r;
  if (typeof posOrDist === 'number') {
    r = posOrDist;
  } else {
    const px = posOrDist.x ?? posOrDist[0] ?? 0;
    const py = posOrDist.y ?? posOrDist[1] ?? 0;
    const pz = posOrDist.z ?? posOrDist[2] ?? 0;
    if (body.kind === 'flat_slab') {
      r = Math.max(FLAT_EARTH_SPEC.halfSize * 0.5, Math.hypot(px, py - FLAT_EARTH_SPEC.slabCenterY, pz));
    } else {
      r = Math.max(body.radius || 10, Math.hypot(px - body.pos.x, py - body.pos.y, pz - body.pos.z));
    }
  }
  const safeR = Math.max(12, r);
  const orbitSpeed = Math.sqrt(body.gm / safeR);
  const escapeSpeed = orbitSpeed * Math.SQRT2;
  return { orbitSpeed, escapeSpeed, dist: safeR };
}

// Unified arbitrary-gravity Newtonian solver:
//   - Automatically uses WASM `engine.eb_nc_gravity_at` when exported by everbrick.wasm
//   - Identical closed-form Square Flat-Earth + all spherical bodies N-body superposition in JS!
export function computeNewtonianGravity(pos, bodies = COSMOS_BODIES) {
  const px = Array.isArray(pos) ? pos[0] : (pos?.x ?? 0);
  const py = Array.isArray(pos) ? pos[1] : (pos?.y ?? 0);
  const pz = Array.isArray(pos) ? pos[2] : (pos?.z ?? 0);

  const list = bodies || COSMOS_BODIES;
  let gx = 0, gy = 0, gz = 0;
  let dominantBody = list[0];
  let dominantPull = -1;
  let dominantAlt = Math.max(0, py - FLAT_EARTH_SPEC.surfaceY);
  let dominantDist = Math.hypot(px, py, pz);
  let wasmUsed = false;

  // Evaluate per-body dominance & JS exact Newtonian superposition
  for (let i = 0; i < list.length; i++) {
    const b = list[i];
    if (b.kind === 'flat_slab') {
      const fe = computeFlatEarthGravity(px, py, pz);
      gx += fe.gx; gy += fe.gy; gz += fe.gz;
      if (fe.mag > dominantPull) {
        dominantPull = fe.mag;
        dominantBody = b;
        const dxEdge = Math.max(0, Math.abs(px) - FLAT_EARTH_SPEC.halfSize);
        const dzEdge = Math.max(0, Math.abs(pz) - FLAT_EARTH_SPEC.halfSize);
        const dyTop = Math.max(0, py - FLAT_EARTH_SPEC.surfaceY);
        dominantAlt = Math.hypot(dxEdge, dyTop, dzEdge);
        dominantDist = Math.hypot(px, py - FLAT_EARTH_SPEC.slabCenterY, pz);
      }
    } else if (b.gm > 0) {
      const sp = computeSphereGravity(px, py, pz, b);
      gx += sp.gx; gy += sp.gy; gz += sp.gz;
      if (sp.mag > dominantPull) {
        dominantPull = sp.mag;
        dominantBody = b;
        dominantDist = sp.dist;
        dominantAlt = Math.max(0, sp.dist - b.radius);
      }
    }
  }

  // Pure-Blood WASM accelerated cosmos bridge (exact 6-arg ABI: x, y, z, time_s, ptr, len).
  // Kept strictly coordinate-consistent: only applied when caller requests the native WASM
  // orbital frame (`bodies === null`), while `COSMOS_BODIES` keeps 1:1 parity with rendered meshes.
  if (bodies === null && wasmReady && typeof engine?.eb_nc_gravity_at === 'function') {
    try {
      const slot = wasmBuf('nc_grav_out', Float64Array, 8);
      if (slot) {
        const ok = engine.eb_nc_gravity_at(px, py, pz, 0.0, slot.ptr, 8);
        const o = wasmBuf('nc_grav_out', Float64Array, 8).view;
        if (ok === 1 && Number.isFinite(o[0]) && Number.isFinite(o[1]) && Number.isFinite(o[2]) &&
            Math.hypot(o[0], o[1], o[2]) > 0) {
          gx = o[0]; gy = o[1]; gz = o[2];
          wasmUsed = true;
        }
      }
    } catch {
      // Keep exact analytical result cleanly on fallback
    }
  }

  const mag = Math.hypot(gx, gy, gz);
  const gG = mag / G_UNIT;
  let upX = 0, upY = 1, upZ = 0;
  if (mag > 1e-6) {
    upX = -gx / mag;
    upY = -gy / mag;
    upZ = -gz / mag;
  }
  const orb = computeOrbitalSpeeds(dominantBody, { x: px, y: py, z: pz });

  return {
    gx, gy, gz,
    mag,
    g: gG,
    upX, upY, upZ,
    dominantBody,
    dominantAlt,
    dominantDist,
    orbitSpeed: orb.orbitSpeed,
    escapeSpeed: orb.escapeSpeed,
    wasmUsed,
  };
}

// ============================================================================
// 4. HIGH-CRAFT 3D GEOMETRY BUILDERS (SINGLE-PASS VERTEX COLORED, LOW DRAW CALLS)
// ============================================================================

function makeAtmosphereHalo(radius, colorHex, intensity = 0.85, power = 3.2) {
  const geo = new THREE.SphereGeometry(radius, 36, 24);
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    fog: false,
    side: THREE.BackSide,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uColor: { value: new THREE.Color(colorHex) },
      uIntensity: { value: intensity },
      uPower: { value: power },
    },
    vertexShader: `
      varying vec3 vNormalW;
      varying vec3 vViewDir;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vNormalW = normalize(mat3(modelMatrix) * normal);
        vViewDir = normalize(cameraPosition - wp.xyz);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      uniform float uIntensity;
      uniform float uPower;
      varying vec3 vNormalW;
      varying vec3 vViewDir;
      void main() {
        float rim = clamp(1.0 - abs(dot(normalize(vNormalW), normalize(vViewDir))), 0.0, 1.0);
        float glow = pow(rim, uPower) * uIntensity;
        gl_FragColor = vec4(uColor * glow, glow);
      }
    `,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  return mesh;
}

// Build a high-detail displaced stepped-LEGO vertex-colored icosphere (1 draw call!)
function buildSculptedSpherePlanet(spec, isMobile) {
  const detail = isMobile ? 3 : 4; // detail 4 = 5,120 tris, detail 3 = 1,280 tris
  const baseGeo = new THREE.IcosahedronGeometry(1, detail).toNonIndexed();
  const posAttr = baseGeo.attributes.position;
  const count = posAttr.count;
  const colors = new Float32Array(count * 3);
  const C = new THREE.Color();

  for (let i = 0; i < count; i += 3) {
    // Compute face centroid normal for crisp LEGO faceted color coherence
    let cx = 0, cy = 0, cz = 0;
    for (let k = 0; k < 3; k++) {
      const vx = posAttr.getX(i + k);
      const vy = posAttr.getY(i + k);
      const vz = posAttr.getZ(i + k);
      const inv = 1 / Math.hypot(vx, vy, vz);
      const nx = vx * inv, ny = vy * inv, nz = vz * inv;
      cx += nx; cy += ny; cz += nz;

      let r = spec.radius;
      if (spec.id === 'moon') r = sampleMoonHeight(nx, ny, nz, spec.radius).radius;
      else if (spec.id === 'mars') r = sampleMarsHeight(nx, ny, nz, spec.radius).radius;
      else if (spec.id === 'europa') r = sampleEuropaHeight(nx, ny, nz, spec.radius).radius;
      else if (spec.id === 'io') r = sampleIoHeight(nx, ny, nz, spec.radius).radius;
      else if (spec.id === 'gas_giant') {
        const band = Math.sin(ny * 19.0 + noise3(nx * 3, ny * 3, nz * 3, 83) * 1.4);
        r = spec.radius * (1.0 - 0.045 * ny * ny) + Math.round(band * 2.5) * 1.5;
      }
      posAttr.setXYZ(i + k, nx * r, ny * r, nz * r);
    }

    const cinv = 1 / Math.hypot(cx, cy, cz);
    const fnx = cx * cinv, fny = cy * cinv, fnz = cz * cinv;

    if (spec.id === 'moon') {
      const s = sampleMoonHeight(fnx, fny, fnz, spec.radius);
      C.setHex(0xc4cbd4);
      if (s.mareMask > 0.35) C.lerp(new THREE.Color(0x525a66), clamp((s.mareMask - 0.35) * 1.5, 0, 0.92));
      if (s.dh > 5) C.lerp(new THREE.Color(0xdbe1ea), 0.45);
      if (s.rimBoost > 0.2) C.lerp(new THREE.Color(0xeef3fa), s.rimBoost * 0.55);
      if (s.rayBoost > 0.15) C.lerp(new THREE.Color(0xf8fbff), clamp(s.rayBoost * 0.8, 0, 0.85));
    } else if (spec.id === 'mars') {
      const s = sampleMarsHeight(fnx, fny, fnz, spec.radius);
      C.setHex(0xc85530);
      if (s.dh > 10) C.lerp(new THREE.Color(0xe4844a), 0.55);
      if (s.dh < -4) C.lerp(new THREE.Color(0x88301a), 0.65);
      if (s.canyonCut > 0.22) C.lerp(new THREE.Color(0x5e1d11), clamp(s.canyonCut * 1.1, 0, 0.9));
      if (s.caldera > 0.5) C.lerp(new THREE.Color(0x6e2718), 0.7);
      if (s.polar > 0.25) C.lerp(new THREE.Color(0xf6f9fc), clamp(s.polar * 1.2, 0, 1));
    } else if (spec.id === 'europa') {
      const s = sampleEuropaHeight(fnx, fny, fnz, spec.radius);
      C.setHex(0xe4f5fc);
      const patch = noise3(fnx * 3.5, fny * 3.5, fnz * 3.5, 63);
      if (patch < -0.1) C.lerp(new THREE.Color(0xb8dce8), 0.45);
      if (s.rift > 0.12) C.lerp(new THREE.Color(0x16c8ff), clamp(s.rift * 1.35, 0, 1));
    } else if (spec.id === 'io') {
      const s = sampleIoHeight(fnx, fny, fnz, spec.radius);
      C.setHex(0xf2d744);
      const blotch = noise3(fnx * 4.5, fny * 4.5, fnz * 4.5, 77);
      if (blotch > 0.15) C.lerp(new THREE.Color(0xd99224), 0.58);
      else if (blotch < -0.25) C.lerp(new THREE.Color(0xe6e09a), 0.45);
      if (s.lava > 0.08) {
        C.lerp(new THREE.Color(s.lava > 0.45 ? 0xff4512 : 0x3a261e), clamp(s.lava * 1.4, 0, 1));
      }
    } else if (spec.id === 'gas_giant') {
      const swirl = noise3(fnx * 4.2, fny * 8.0, fnz * 4.2, 89) * 0.16;
      const lat = fny + swirl;
      const b1 = Math.sin(lat * 18.0);
      const b2 = Math.cos(lat * 9.5 + 0.7);
      C.setHex(0xe7be7c);
      if (b1 > 0.25) C.lerp(new THREE.Color(0xf7e6c1), 0.62);
      else if (b1 < -0.35) C.lerp(new THREE.Color(0xc47335), 0.68);
      if (b2 < -0.45) C.lerp(new THREE.Color(0x9e5429), 0.45);
      if (Math.abs(fny) > 0.78) C.lerp(new THREE.Color(0x8a7d6a), 0.52);
      // Iconic Great Amber-Red Storm Oval
      const stormDist = Math.hypot((Math.atan2(fnx, fnz) - 0.35) * 1.2, (fny + 0.28) * 3.2);
      if (stormDist < 0.42) C.lerp(new THREE.Color(0xd94b28), (1 - stormDist / 0.42) * 0.85);
    }

    // Subtle per-triangle LEGO brick micro-tone variation
    const jitter = 0.96 + hash(i, 7, 19) * 0.08;
    for (let k = 0; k < 3; k++) {
      colors[(i + k) * 3]     = clamp(C.r * jitter, 0, 1);
      colors[(i + k) * 3 + 1] = clamp(C.g * jitter, 0, 1);
      colors[(i + k) * 3 + 2] = clamp(C.b * jitter, 0, 1);
    }
  }

  baseGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  baseGeo.computeVertexNormals();

  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: spec.id === 'europa' ? 0.22 : (spec.id === 'gas_giant' ? 0.58 : 0.46),
    metalness: spec.id === 'europa' ? 0.14 : 0.04,
    flatShading: true,
    fog: false,
  });

  // Add subtle self-luminous rift/lava glow on Europa & Io so they gleam even on their nightside!
  if (spec.id === 'europa' || spec.id === 'io') {
    mat.onBeforeCompile = (shader) => {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <emissivemap_fragment>',
        spec.id === 'europa'
          ? `#include <emissivemap_fragment>
             float riftGlow = max(0.0, diffuseColor.b - diffuseColor.r) * 1.15;
             totalEmissiveRadiance += vec3(0.12, 0.78, 1.0) * riftGlow;`
          : `#include <emissivemap_fragment>
             float lavaGlow = max(0.0, diffuseColor.r - diffuseColor.g * 1.35) * 1.8;
             totalEmissiveRadiance += vec3(1.0, 0.36, 0.06) * lavaGlow;`
      );
    };
  }

  const mesh = new THREE.Mesh(baseGeo, mat);
  mesh.frustumCulled = false;
  return { mesh, tris: count / 3 };
}

// ============================================================================
// 5. DETAILED 2048x2048 SQUARE FLAT-EARTH SEEN FROM SPACE
// ============================================================================

export function buildFlatEarthSpaceMesh(options = {}) {
  const isMobile = !!options.isMobile;
  const L = FLAT_EARTH_SPEC.halfSize; // 1024
  const sea = FLAT_EARTH_SPEC.surfaceY; // 36
  const N = isMobile ? 76 : 128; // 128x128 macro LEGO stepped grid on desktop
  const step = (2 * L) / N;

  const root = new THREE.Group();
  root.name = 'SquareFlatEarthSpaceMesh';

  let totalTris = 0;
  let drawCalls = 0;

  // --- (1) 12-Biome Stepped LEGO Continental Surface (1 draw call!) ---
  const hGrid = new Float32Array((N + 1) * (N + 1));
  const cGrid = new Uint32Array((N + 1) * (N + 1));
  const eGrid = new Float32Array((N + 1) * (N + 1));

  for (let iz = 0; iz <= N; iz++) {
    const z = -L + iz * step;
    for (let ix = 0; ix <= N; ix++) {
      const x = -L + ix * step;
      const idx = iz * (N + 1) + ix;
      const s = sampleFlatEarthBiome(x, z);
      hGrid[idx] = s.height;
      cGrid[idx] = s.colorHex;
      eGrid[idx] = s.emissive || 0;
    }
  }

  const cellCount = N * N;
  const posArr = new Float32Array(cellCount * 6 * 3);
  const colArr = new Float32Array(cellCount * 6 * 3);
  const C = new THREE.Color();
  let p = 0;

  for (let iz = 0; iz < N; iz++) {
    const z0 = -L + iz * step, z1 = z0 + step;
    for (let ix = 0; ix < N; ix++) {
      const x0 = -L + ix * step, x1 = x0 + step;
      const k00 = iz * (N + 1) + ix;
      const k10 = k00 + 1;
      const k01 = k00 + (N + 1);
      const k11 = k01 + 1;

      const h00 = hGrid[k00], h10 = hGrid[k10], h01 = hGrid[k01], h11 = hGrid[k11];
      // Brighten emissive cells (volcano caldera, capital avenues, coral) slightly so they gleam from space
      const em = Math.max(eGrid[k00], eGrid[k11]);
      C.setHex(cGrid[k00]);
      const boost = 1 + em * 0.55 + (hash(ix, iz, 91) - 0.5) * 0.06;
      const r = clamp(C.r * boost, 0, 1.4);
      const g = clamp(C.g * boost, 0, 1.4);
      const b = clamp(C.b * boost, 0, 1.4);

      // Triangle 1: (x0,z0) -> (x0,z1) -> (x1,z0)
      posArr[p] = x0; posArr[p + 1] = h00; posArr[p + 2] = z0;
      posArr[p + 3] = x0; posArr[p + 4] = h01; posArr[p + 5] = z1;
      posArr[p + 6] = x1; posArr[p + 7] = h10; posArr[p + 8] = z0;

      // Triangle 2: (x1,z0) -> (x0,z1) -> (x1,z1)
      posArr[p + 9]  = x1; posArr[p + 10] = h10; posArr[p + 11] = z0;
      posArr[p + 12] = x0; posArr[p + 13] = h01; posArr[p + 14] = z1;
      posArr[p + 15] = x1; posArr[p + 16] = h11; posArr[p + 17] = z1;

      for (let v = 0; v < 6; v++) {
        colArr[p + v * 3]     = r;
        colArr[p + v * 3 + 1] = g;
        colArr[p + v * 3 + 2] = b;
      }
      p += 18;
    }
  }

  const surfGeo = new THREE.BufferGeometry();
  surfGeo.setAttribute('position', new THREE.BufferAttribute(posArr, 3));
  surfGeo.setAttribute('color', new THREE.BufferAttribute(colArr, 3));
  surfGeo.computeVertexNormals();

  const surfMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.36,
    metalness: 0.06,
    flatShading: true,
    fog: false,
  });
  surfMat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vFEPos;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFEPos = position;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vFEPos;')
      .replace('#include <color_fragment>', `#include <color_fragment>
        float brickLine = abs(fract(vFEPos.y / 6.0) - 0.5);
        diffuseColor.rgb *= 1.0 - smoothstep(0.42, 0.49, brickLine) * 0.14;`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        float hot = max(0.0, diffuseColor.r - 1.0) + max(0.0, diffuseColor.g - 1.0) + max(0.0, diffuseColor.b - 1.0);
        totalEmissiveRadiance += diffuseColor.rgb * hot * 1.35;`);
  };
  const surfMesh = new THREE.Mesh(surfGeo, surfMat);
  surfMesh.frustumCulled = false;
  root.add(surfMesh);
  totalTris += cellCount * 2;
  drawCalls += 1;

  // --- (2) Thick Stepped Brick-Strata Bedrock Crust Underneath (1 draw call!) ---
  const strataLayers = [
    { yTop: sea,  yBot: 12,   half: L,        col: 0x1680cf }, // Rim ocean lip
    { yTop: 12,   yBot: -18,  half: L + 4,    col: 0xb8864b }, // Sandstone brick crust
    { yTop: -18,  yBot: -52,  half: L - 16,   col: 0x737d87 }, // Granite grey strata
    { yTop: -52,  yBot: -86,  half: L - 52,   col: 0x424a54 }, // Deep basalt layer
    { yTop: -86,  yBot: -108, half: L - 96,   col: 0x2fd0ff }, // Glowing crystal/magma vein
    { yTop: -108, yBot: -136, half: L - 160,  col: 0x1c2028 }, // Obsidian under-keel
  ];
  const strataVerts = [];
  const strataCols = [];
  const pushQuad = (a, b, c, d, hex) => {
    C.setHex(hex);
    const pts = [a, b, c, a, c, d];
    for (const pt of pts) {
      strataVerts.push(pt[0], pt[1], pt[2]);
      strataCols.push(C.r, C.g, C.b);
    }
  };
  for (let i = 0; i < strataLayers.length; i++) {
    const s = strataLayers[i];
    const h = s.half;
    const yt = s.yTop, yb = s.yBot;
    // 4 vertical perimeter cliff faces of each stepped strata tier
    pushQuad([-h, yt,  h], [ h, yt,  h], [ h, yb,  h], [-h, yb,  h], s.col); // +Z
    pushQuad([ h, yt, -h], [-h, yt, -h], [-h, yb, -h], [ h, yb, -h], s.col); // -Z
    pushQuad([ h, yt,  h], [ h, yt, -h], [ h, yb, -h], [ h, yb,  h], s.col); // +X
    pushQuad([-h, yt, -h], [-h, yt,  h], [-h, yb,  h], [-h, yb, -h], s.col); // -X
    // Underside stepped ledge shelf
    const nextH = i + 1 < strataLayers.length ? strataLayers[i + 1].half : 0;
    if (nextH === 0) {
      pushQuad([-h, yb, -h], [h, yb, -h], [h, yb, h], [-h, yb, h], 0x14171d);
    } else {
      pushQuad([-h, yb,  h], [ h, yb,  h], [ nextH, yb,  nextH], [-nextH, yb,  nextH], s.col);
      pushQuad([ h, yb, -h], [-h, yb, -h], [-nextH, yb, -nextH], [ nextH, yb, -nextH], s.col);
      pushQuad([ h, yb,  h], [ h, yb, -h], [ nextH, yb, -nextH], [ nextH, yb,  nextH], s.col);
      pushQuad([-h, yb, -h], [-h, yb,  h], [-nextH, yb,  nextH], [-nextH, yb, -nextH], s.col);
    }
  }
  const crustGeo = new THREE.BufferGeometry();
  crustGeo.setAttribute('position', new THREE.Float32BufferAttribute(strataVerts, 3));
  crustGeo.setAttribute('color', new THREE.Float32BufferAttribute(strataCols, 3));
  crustGeo.computeVertexNormals();
  const crustMat = new THREE.MeshStandardMaterial({
    vertexColors: true, roughness: 0.55, metalness: 0.12, flatShading: true, fog: false,
  });
  const crustMesh = new THREE.Mesh(crustGeo, crustMat);
  crustMesh.frustumCulled = false;
  root.add(crustMesh);
  totalTris += strataVerts.length / 9;
  drawCalls += 1;

  // --- (3) Cascading Blue Waterfalls Over All 4 Square Rim Edges Into Space (1 draw call!) ---
  const wfTop = sea + 1;
  const wfBot = FLAT_EARTH_SPEC.waterfallBottomY;
  const wfOut = L + 10;
  const wfVerts = [];
  const wfUvs = [];
  const segs = isMobile ? 16 : 28;
  const addWaterfallEdge = (x0, z0, x1, z1) => {
    for (let i = 0; i < segs; i++) {
      const t0 = i / segs, t1 = (i + 1) / segs;
      const ax = lerp(x0, x1, t0), az = lerp(z0, z1, t0);
      const bx = lerp(x0, x1, t1), bz = lerp(z0, z1, t1);
      // Slight stepped flare outward as water tumbles off the world rim into space!
      const nx = Math.abs(x0) === Math.abs(x1) ? Math.sign(x0) : 0;
      const nz = Math.abs(z0) === Math.abs(z1) ? Math.sign(z0) : 0;
      const flare = 26;
      const axB = ax + nx * flare, azB = az + nz * flare;
      const bxB = bx + nx * flare, bzB = bz + nz * flare;
      wfVerts.push(
        ax, wfTop, az,  bx, wfTop, bz,  bxB, wfBot, bzB,
        ax, wfTop, az,  bxB, wfBot, bzB, axB, wfBot, azB
      );
      wfUvs.push(t0 * 12, 1, t1 * 12, 1, t1 * 12, 0, t0 * 12, 1, t1 * 12, 0, t0 * 12, 0);
    }
  };
  addWaterfallEdge(-wfOut,  wfOut,  wfOut,  wfOut); // +Z edge
  addWaterfallEdge( wfOut, -wfOut, -wfOut, -wfOut); // -Z edge
  addWaterfallEdge( wfOut,  wfOut,  wfOut, -wfOut); // +X edge
  addWaterfallEdge(-wfOut, -wfOut, -wfOut,  wfOut); // -X edge

  const wfGeo = new THREE.BufferGeometry();
  wfGeo.setAttribute('position', new THREE.Float32BufferAttribute(wfVerts, 3));
  wfGeo.setAttribute('uv', new THREE.Float32BufferAttribute(wfUvs, 2));
  const wfUniforms = { uTime: { value: 0 } };
  const wfMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    fog: false,
    uniforms: wfUniforms,
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      varying vec2 vUv;
      void main() {
        // Stepped brick-pixelated cascading waterfall ribbons!
        float colCell = floor(vUv.x * 8.0);
        float flow = fract(vUv.y * 6.0 + uTime * (1.2 + fract(colCell * 0.37) * 0.8));
        float stream = step(0.18, fract(sin(colCell * 12.9898) * 43758.5453));
        float foam = smoothstep(0.62, 0.96, flow) + smoothstep(0.86, 1.0, vUv.y) * 0.8;
        vec3 deepBlue = vec3(0.08, 0.56, 0.96);
        vec3 brightCyan = vec3(0.38, 0.90, 1.0);
        vec3 whiteFoam = vec3(0.94, 0.99, 1.0);
        vec3 col = mix(deepBlue, brightCyan, 0.45 + 0.55 * flow);
        col = mix(col, whiteFoam, clamp(foam * 0.72, 0.0, 1.0));
        float fadeBot = smoothstep(0.0, 0.45, vUv.y);
        float alpha = (0.35 + 0.58 * stream) * fadeBot;
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
  const wfMesh = new THREE.Mesh(wfGeo, wfMat);
  wfMesh.frustumCulled = false;
  root.add(wfMesh);
  totalTris += wfVerts.length / 9;
  drawCalls += 1;

  // --- (4) Overhead Discrete 1x1 Brick Cloud Clusters (1 draw call!) ---
  // Note: All 6 massive playable cities (528+ buildings & 65+ landmarks) are rendered
  // 1:1 from street level to high orbit by MegaWorldCitySystem in SpaceFlightSystem!
  const boxGeo = new THREE.BoxGeometry(1, 1, 1);
  const M4 = new THREE.Matrix4();
  const cloudBricks = [];
  const clusterCount = isMobile ? 16 : 30;
  for (let c = 0; c < clusterCount; c++) {
    const cx = (hash(c, 1, 311) * 2 - 1) * 860;
    const cz = (hash(c, 2, 311) * 2 - 1) * 860;
    const cy = 165 + hash(c, 3, 311) * 42;
    const parts = isMobile ? 6 : 10;
    for (let k = 0; k < parts; k++) {
      const ox = (hash(c * 17 + k, 4, 311) - 0.5) * 95;
      const oz = (hash(c * 17 + k, 5, 311) - 0.5) * 65;
      const oy = (hash(c * 17 + k, 6, 311) - 0.5) * 14;
      const sx = 24 + hash(c * 17 + k, 7, 311) * 28;
      const sy = 9 + hash(c * 17 + k, 8, 311) * 8;
      const sz = 20 + hash(c * 17 + k, 9, 311) * 24;
      cloudBricks.push([cx + ox, cy + oy, cz + oz, sx, sy, sz]);
    }
  }
  const cloudInst = new THREE.InstancedMesh(
    boxGeo,
    new THREE.MeshStandardMaterial({
      color: 0xf7fbff, emissive: 0x9ec4e8, emissiveIntensity: 0.28, roughness: 0.38, fog: false,
    }),
    cloudBricks.length
  );
  cloudInst.frustumCulled = false;
  for (let i = 0; i < cloudBricks.length; i++) {
    const b = cloudBricks[i];
    M4.makeScale(b[3], b[4], b[5]).setPosition(b[0], b[1], b[2]);
    cloudInst.setMatrixAt(i, M4);
  }
  cloudInst.instanceMatrix.needsUpdate = true;
  root.add(cloudInst);
  totalTris += cloudBricks.length * 12;
  drawCalls += 1;

  // --- (6) Subtle Rayleigh Blue Atmospheric Limb Halo Around Square Flat-Earth (1 draw call!) ---
  const atmoGeo = new THREE.SphereGeometry(L * 1.46, 32, 18);
  const atmoMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    fog: false,
    side: THREE.BackSide,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uColor: { value: new THREE.Color(0x4cb8ff) },
      uOpacity: { value: 0.52 },
    },
    vertexShader: `
      varying vec3 vN;
      varying vec3 vV;
      varying vec3 vLocal;
      void main() {
        vLocal = position;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vN = normalize(mat3(modelMatrix) * normal);
        vV = normalize(cameraPosition - wp.xyz);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      uniform float uOpacity;
      varying vec3 vN;
      varying vec3 vV;
      varying vec3 vLocal;
      void main() {
        float rim = pow(clamp(1.0 - abs(dot(normalize(vN), normalize(vV))), 0.0, 1.0), 3.0);
        float topMask = smoothstep(-280.0, 120.0, vLocal.y);
        float a = rim * topMask * uOpacity;
        gl_FragColor = vec4(uColor * a, a);
      }
    `,
  });
  const atmoMesh = new THREE.Mesh(atmoGeo, atmoMat);
  atmoMesh.scale.set(1.0, 0.24, 1.0);
  atmoMesh.position.set(0, sea + 20, 0);
  atmoMesh.frustumCulled = false;
  root.add(atmoMesh);
  totalTris += (32 * 18 * 2);
  drawCalls += 1;

  root.userData = {
    drawCalls,
    totalTris,
    wfUniforms,
    cloudInst,
    atmoMat,
    biomeCount: FLAT_EARTH_SPEC.biomeCount,
  };
  return root;
}

// ============================================================================
// 6. MAIN SPACE FLIGHT & REAL SOLAR SYSTEM CLASS (`SpaceFlightSystem`)
// ============================================================================

export class SpaceFlightSystem {
  constructor(game) {
    this.game = game;
    this.scene = game?.view?.scene || new THREE.Scene();
    this.isMobile = !!game?.view?.isMobile;
    this.templates = SHIP_TEMPLATES;
    this.time = 0;

    this.root = new THREE.Group();
    this.root.name = 'EverbrickCosmosRoot';
    this.scene.add(this.root);

    this.drawCallStats = {
      flatEarth: 0,
      megaWorld: 0,
      brickLodNear: 0,
      moon: 0,
      mars: 0,
      gasGiant: 0,
      europa: 0,
      io: 0,
      sun: 0,
      station: 0,
      asteroidBelt: 0,
      starfieldNebula: 0,
      totalDrawCalls: 0,
      combinedDrawCalls: 0,
      totalTris: 0,
    };

    // 1) Detailed Square Flat-Earth From Space (2048x2048, 12 biomes, waterfalls, bedrock)
    this.flatEarthGroup = buildFlatEarthSpaceMesh({ isMobile: this.isMobile });
    this.flatEarthGroup.visible = false; // Revealed smoothly when climbing above y > 90
    this.root.add(this.flatEarthGroup);
    this.drawCallStats.flatEarth = this.flatEarthGroup.userData.drawCalls;
    this.drawCallStats.totalTris += this.flatEarthGroup.userData.totalTris;

    // 1b) Live Playable 6-City Mega-World (638 WASM / 528+ JS buildings, 62+ landmarks, ONLY 3 draw calls!)
    // Visible BOTH from street level AND seamlessly from high orbit — 100% 1:1 parity!
    const deviceTier = this.isMobile
      ? (typeof innerWidth === 'number' && innerWidth < 600 ? 'phone' : 'ipad')
      : 'desktop';
    this.device = deviceTier;
    this.megaWorld = new MegaWorldCitySystem({
      tier: deviceTier === 'ipad' ? 'mobile' : deviceTier,
      isMobile: this.isMobile,
    });
    this.megaWorld.group.visible = true;
    this.root.add(this.megaWorld.group);
    this.drawCallStats.megaWorld = this.megaWorld.stats.drawCalls;
    this.drawCallStats.totalTris += this.megaWorld.stats.totalTris;

    // 1c) Seamless Real-Time 1:1 Individual LEGO Brick LOD-0 Promoter (+7 draw calls = 37 combined!)
    this.brickLodNear = new BrickLodNearSystem(this.root, {
      megaWorld: this.megaWorld,
      device: this.device,
    });
    this.drawCallStats.brickLodNear = this.brickLodNear.getStats().drawCalls;
    this._lastPromotedBldRef = null;
    this._lastPromotedBldSize = -1;
    this._lastPromotedLmRef = null;
    this._lastPromotedLmSize = -1;
    this._hideableLandmarks = new Set();

    // 2) Deep Starfield + Galactic Milky Way Nebula Dome (2 draw calls)
    this._buildStarfieldAndNebula();

    // 3) All Real Huge Spherical Worlds + Orbital Space Station + Solar Core
    this.bodies = [];
    this._ringMesh = null;
    this._beltMesh = null;
    this._buildSolarSystem();

    // 4) Interactive Destructible Low-Orbit LEGO Asteroids (preserves existing gameplay!)
    this.asteroids = [];
    this._buildLowOrbitAsteroids();

    // Sum draw calls (30 Cosmos + Macro Mega-World, +7 1:1 Brick LOD-0 = 37 combined <= 38!)
    this.drawCallStats.totalDrawCalls =
      this.drawCallStats.flatEarth +
      this.drawCallStats.megaWorld +
      this.drawCallStats.moon +
      this.drawCallStats.mars +
      this.drawCallStats.gasGiant +
      this.drawCallStats.europa +
      this.drawCallStats.io +
      this.drawCallStats.sun +
      this.drawCallStats.station +
      this.drawCallStats.asteroidBelt +
      this.drawCallStats.starfieldNebula;
    this.drawCallStats.combinedDrawCalls =
      this.drawCallStats.totalDrawCalls + this.drawCallStats.brickLodNear;

    // Local curved-horizon up vector (smoothly aligns to any spherical world!)
    this.localUp = new THREE.Vector3(0, 1, 0);
    this._tmpUp = new THREE.Vector3();
    this._tmpQ = new THREE.Quaternion();
    this._worldUp = new THREE.Vector3(0, 1, 0);
    this._spaceSkyA = new THREE.Color(0x01030a);
    this._spaceSkyB = new THREE.Color(0x051028);

    // Telemetry (preserves 100% of existing main.js HUD keys + adds full orbital telemetry!)
    const moonBody = this.bodies.find(b => b.id === 'moon') || this.bodies[0];
    this.telemetry = {
      altStuds: 0,
      altKm: 0,
      altitude: 0,
      atmoPct: 100,
      gravityG: 1.0,
      gravityVec: { x: 0, y: -G_UNIT, z: 0 },
      spaceBlend: 0,
      reentryHeat: 0,
      nearestBody: moonBody,
      nearestDist: 5480,
      body: FLAT_EARTH_SPEC.name,
      bodyId: FLAT_EARTH_SPEC.id,
      dominantBody: this.bodies[0],
      orbitSpeed: 0,
      escapeSpeed: 0,
      speed: 0,
      localUp: { x: 0, y: 1, z: 0 },
      inSphereGravity: false,
      wasmGravityActive: false,
      brickLodStats: this.brickLodNear.getStats(),
    };

    // Hook scene.onBeforeRender so deep-space sky/fog/cam.far cleanly survive render.js view.light()!
    this._installRenderHook();
  }

  _installRenderHook() {
    if (!this.scene || this.scene.userData.__everbrickCosmosHooked) return;
    this.scene.userData.__everbrickCosmosHooked = true;
    const prev = this.scene.onBeforeRender;
    this.scene.onBeforeRender = (renderer, scene, camera, renderTarget) => {
      if (typeof prev === 'function') prev.call(scene, renderer, scene, camera, renderTarget);
      const blend = this.telemetry.spaceBlend;
      const cam = camera || this.game?.view?.cam;
      if (cam) {
        const wantFar = blend > 0.05 ? 62000 : 38000;
        if (cam.far < wantFar - 100) {
          cam.far = wantFar;
          cam.updateProjectionMatrix();
        }
        // Keep starfield/nebula centered on active camera so parallax is infinite!
        if (this._starGroup) this._starGroup.position.copy(cam.position);
      }
      const skyU = this.game?.view?.sky?.material?.uniforms;
      if (skyU && blend > 0.01) {
        skyU.a.value.lerp(this._spaceSkyA, blend * 0.98);
        skyU.b.value.lerp(this._spaceSkyB, blend * 0.94);
        skyU.star.value = Math.max(skyU.star.value, blend);
      }
      if (scene.fog && blend > 0.01) {
        scene.fog.near = lerp(scene.fog.near, 18000, blend);
        scene.fog.far  = lerp(scene.fog.far,  48000, blend);
      }
    };
  }

  _buildStarfieldAndNebula() {
    this._starGroup = new THREE.Group();
    this._starGroup.name = 'DeepSpaceStarfieldNebula';
    this.root.add(this._starGroup);

    // 1) Crisp multi-color 3D Starfield Points (1 draw call)
    const starCount = this.isMobile ? 950 : 2400;
    const sPos = new Float32Array(starCount * 3);
    const sCol = new Float32Array(starCount * 3);
    const C = new THREE.Color();
    const starPalette = [0xffffff, 0xcce4ff, 0xffe9c4, 0x9ec5ff, 0xffcaa0, 0xd8f4ff];
    for (let i = 0; i < starCount; i++) {
      const u = hash(i, 1, 503) * 2 - 1;
      const phi = hash(i, 2, 503) * Math.PI * 2;
      const rHoriz = Math.sqrt(Math.max(0, 1 - u * u));
      const R = 36000;
      sPos[i * 3]     = rHoriz * Math.cos(phi) * R;
      sPos[i * 3 + 1] = u * R;
      sPos[i * 3 + 2] = rHoriz * Math.sin(phi) * R;
      const bright = 0.55 + Math.pow(hash(i, 3, 503), 2) * 0.85;
      C.setHex(starPalette[i % starPalette.length]).multiplyScalar(bright);
      sCol[i * 3] = C.r; sCol[i * 3 + 1] = C.g; sCol[i * 3 + 2] = C.b;
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(sPos, 3));
    starGeo.setAttribute('color', new THREE.BufferAttribute(sCol, 3));
    this._starMat = new THREE.PointsMaterial({
      size: this.isMobile ? 160 : 120,
      sizeAttenuation: true,
      vertexColors: true,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      fog: false,
      blending: THREE.AdditiveBlending,
    });
    const stars = new THREE.Points(starGeo, this._starMat);
    stars.frustumCulled = false;
    stars.renderOrder = -8;
    this._starGroup.add(stars);

    // 2) Galactic Nebula & Milky Way Band Dome (1 draw call)
    this._nebulaMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      transparent: true,
      depthWrite: false,
      fog: false,
      blending: THREE.AdditiveBlending,
      uniforms: { uOpacity: { value: 0 } },
      vertexShader: `
        varying vec3 vDir;
        void main() {
          vDir = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform float uOpacity;
        varying vec3 vDir;
        float h3(vec3 p) {
          p = fract(p * 0.3183099 + 0.1);
          p *= 17.0;
          return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
        }
        float n3(vec3 x) {
          vec3 i = floor(x), f = fract(x);
          f = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(mix(h3(i+vec3(0,0,0)), h3(i+vec3(1,0,0)), f.x),
                mix(h3(i+vec3(0,1,0)), h3(i+vec3(1,1,0)), f.x), f.y),
            mix(mix(h3(i+vec3(0,0,1)), h3(i+vec3(1,0,1)), f.x),
                mix(h3(i+vec3(0,1,1)), h3(i+vec3(1,1,1)), f.x), f.y), f.z);
        }
        void main() {
          vec3 d = normalize(vDir);
          // Tilted Milky Way galactic plane
          float gal = abs(dot(d, normalize(vec3(0.32, 0.84, -0.44))));
          float band = exp(-gal * gal * 9.5);
          float cloud = n3(d * 5.0) * 0.6 + n3(d * 11.0) * 0.4;
          vec3 teal = vec3(0.06, 0.24, 0.42);
          vec3 violet = vec3(0.24, 0.10, 0.38);
          vec3 gold = vec3(0.36, 0.26, 0.14);
          vec3 col = mix(violet, teal, cloud) * band * 0.65 + gold * pow(band * cloud, 2.4) * 0.5;
          gl_FragColor = vec4(col * uOpacity, uOpacity);
        }
      `,
    });
    const nebMesh = new THREE.Mesh(new THREE.SphereGeometry(39000, 24, 16), this._nebulaMat);
    nebMesh.frustumCulled = false;
    nebMesh.renderOrder = -9;
    this._starGroup.add(nebMesh);

    this.drawCallStats.starfieldNebula = 2;
    this.drawCallStats.totalTris += 24 * 16 * 2;
  }

  _buildSolarSystem() {
    const M4 = new THREE.Matrix4();
    const Q = new THREE.Quaternion();
    const UP = new THREE.Vector3(0, 1, 0);
    const C = new THREE.Color();

    for (const spec of COSMOS_BODIES) {
      if (spec.kind === 'flat_slab') {
        this.bodies.push({
          ...spec,
          mesh: this.flatEarthGroup,
          pos: new THREE.Vector3(spec.pos.x, spec.pos.y, spec.pos.z),
          padY: spec.surfaceY,
        });
        continue;
      }

      if (spec.kind === 'station') {
        const stGrp = this._buildSpaceStation(spec);
        this.root.add(stGrp);
        this.bodies.push({
          ...spec,
          mesh: stGrp,
          pos: new THREE.Vector3(spec.pos.x, spec.pos.y, spec.pos.z),
        });
        continue;
      }

      const pg = new THREE.Group();
      pg.name = `CosmosBody_${spec.id}`;
      pg.position.set(spec.pos.x, spec.pos.y, spec.pos.z);

      if (spec.kind === 'star') {
        // Blazing Solar Core (2 draw calls: stepped solar sphere + radiant corona halo)
        const sunGeo = new THREE.IcosahedronGeometry(spec.radius, this.isMobile ? 2 : 3);
        const sunMat = new THREE.MeshBasicMaterial({ color: 0xfff0b2, toneMapped: false, fog: false });
        const sunMesh = new THREE.Mesh(sunGeo, sunMat);
        sunMesh.frustumCulled = false;
        pg.add(sunMesh);
        const corona = makeAtmosphereHalo(spec.radius * 1.38, 0xffaa30, 1.25, 2.2);
        pg.add(corona);
        this.drawCallStats.sun = 2;
        this.drawCallStats.totalTris += (sunGeo.index ? sunGeo.index.count / 3 : sunGeo.attributes.position.count / 3) + 36 * 24 * 2;
      } else {
        // Sculpted High-Detail Stepped LEGO Sphere (Moon, Mars, Gas Giant, Europa, Io)
        const { mesh, tris } = buildSculptedSpherePlanet(spec, this.isMobile);
        pg.add(mesh);
        this.drawCallStats.totalTris += tris;

        let bodyDrawCalls = 1;

        // Atmospheric Fresnel Limb Halo
        if (spec.atmoColor) {
          const haloScale = spec.id === 'gas_giant' ? 1.075 : 1.085;
          const haloIntensity = spec.id === 'mars' ? 0.78 : (spec.id === 'europa' ? 0.65 : 0.72);
          pg.add(makeAtmosphereHalo(spec.radius * haloScale, spec.atmoColor, haloIntensity, 3.0));
          bodyDrawCalls += 1;
          this.drawCallStats.totalTris += 36 * 24 * 2;
        }

        // Moon: Instanced 3D Lunar Boulders + Apollo Outpost + Flag oriented radially on the sphere!
        if (spec.id === 'moon') {
          const featureCount = this.isMobile ? 54 : 96;
          const fBox = new THREE.BoxGeometry(1, 1, 1);
          const fMat = new THREE.MeshStandardMaterial({ roughness: 0.42, metalness: 0.14, fog: false });
          const fInst = new THREE.InstancedMesh(fBox, fMat, featureCount);
          fInst.frustumCulled = false;
          const nVec = new THREE.Vector3();
          const pVec = new THREE.Vector3();
          const sVec = new THREE.Vector3();

          // Feature 0..5: Lunar Outpost Dome, Solar Wings, Gold Lander & Flag on sunlit front highland!
          const outpostDir = new THREE.Vector3(-0.26, 0.74, 0.62).normalize();
          const oR = sampleMoonHeight(outpostDir.x, outpostDir.y, outpostDir.z, spec.radius).radius;
          const oQ = new THREE.Quaternion().setFromUnitVectors(UP, outpostDir);
          const addLocal = (idx, lx, ly, lz, sx, sy, sz, hex) => {
            pVec.set(lx, oR + ly, lz).applyQuaternion(oQ);
            sVec.set(sx, sy, sz);
            M4.compose(pVec, oQ, sVec);
            fInst.setMatrixAt(idx, M4);
            fInst.setColorAt(idx, C.setHex(hex));
          };
          addLocal(0,   0,  5.5,  0, 18, 11, 18, 0xf2f6fa); // White habitat module
          addLocal(1, -18,  6.0,  0, 16,  1.2, 8, 0x1e5ec8); // Left solar wing
          addLocal(2,  18,  6.0,  0, 16,  1.2, 8, 0x1e5ec8); // Right solar wing
          addLocal(3,  14,  4.0, 16,  9,  8,  9, 0xf2bc38); // Gold-foil lunar lander
          addLocal(4, -14,  8.0, 14,  1.2, 16, 1.2, 0xe8edf2); // Flagpole
          addLocal(5, -10, 13.5, 14,  7.5, 4.5, 0.8, 0xffd236); // Bright LEGO Gold Flag!

          // Feature 6..N: Distributed lunar boulders around crater rims across 360° sphere
          for (let i = 6; i < featureCount; i++) {
            const u = hash(i, 1, 709) * 2 - 1;
            const phi = hash(i, 2, 709) * Math.PI * 2;
            const rh = Math.sqrt(Math.max(0, 1 - u * u));
            nVec.set(rh * Math.cos(phi), u, rh * Math.sin(phi));
            const rSurf = sampleMoonHeight(nVec.x, nVec.y, nVec.z, spec.radius).radius;
            const sz = 2.6 + hash(i, 3, 709) * 6.5;
            pVec.copy(nVec).multiplyScalar(rSurf + sz * 0.35);
            Q.setFromUnitVectors(UP, nVec);
            sVec.set(sz, sz * (0.65 + hash(i, 4, 709) * 0.5), sz * (0.75 + hash(i, 5, 709) * 0.5));
            M4.compose(pVec, Q, sVec);
            fInst.setMatrixAt(i, M4);
            fInst.setColorAt(i, C.setHex(i % 3 === 0 ? 0x8b929e : 0xb5bcc7));
          }
          fInst.instanceMatrix.needsUpdate = true;
          if (fInst.instanceColor) fInst.instanceColor.needsUpdate = true;
          pg.add(fInst);
          bodyDrawCalls += 1;
          this.drawCallStats.totalTris += featureCount * 12;
        }

        // Colossal Ringed Gas Giant: Thousands of Orbiting 1x1 Instanced LEGO Stud Ring Particles!
        if (spec.id === 'gas_giant') {
          const ringCount = this.isMobile ? 900 : 2400;
          const ringGeo = new THREE.BoxGeometry(1, 1, 1);
          const ringMat = new THREE.MeshStandardMaterial({
            roughness: 0.32, metalness: 0.14, fog: false,
          });
          const ringInst = new THREE.InstancedMesh(ringGeo, ringMat, ringCount);
          ringInst.frustumCulled = false;
          const ringPalette = [0xf6e6c4, 0xe8c488, 0xd49c56, 0xfff4dc, 0xc2894a, 0xa8d4f0];
          const pVec = new THREE.Vector3();
          const sVec = new THREE.Vector3();
          const euler = new THREE.Euler();

          for (let i = 0; i < ringCount; i++) {
            const ang = hash(i, 1, 809) * Math.PI * 2;
            let rad = lerp(spec.ringInner, spec.ringOuter, hash(i, 2, 809));
            // Authentic Cassini Division gap at R = 1230..1310!
            if (rad > 1230 && rad < 1310) {
              rad = rad < 1270 ? 1230 - (1270 - rad) * 0.7 : 1310 + (rad - 1270) * 0.7;
            }
            const yOff = (hash(i, 3, 809) - 0.5) * 26;
            const sz = 6 + hash(i, 4, 809) * 14;
            pVec.set(Math.cos(ang) * rad, yOff, Math.sin(ang) * rad);
            euler.set(hash(i, 5, 809) * 6, ang, hash(i, 6, 809) * 6);
            Q.setFromEuler(euler);
            sVec.set(sz * 1.25, sz * 0.55, sz);
            M4.compose(pVec, Q, sVec);
            ringInst.setMatrixAt(i, M4);
            ringInst.setColorAt(i, C.setHex(ringPalette[i % ringPalette.length]));
          }
          ringInst.instanceMatrix.needsUpdate = true;
          if (ringInst.instanceColor) ringInst.instanceColor.needsUpdate = true;

          const ringGroup = new THREE.Group();
          ringGroup.rotation.set(spec.ringTilt, 0.25, -0.18);
          ringGroup.add(ringInst);
          pg.add(ringGroup);
          this._ringMesh = ringInst;
          bodyDrawCalls += 1;
          this.drawCallStats.totalTris += ringCount * 12;
        }

        if (spec.id === 'moon') this.drawCallStats.moon = bodyDrawCalls;
        else if (spec.id === 'mars') this.drawCallStats.mars = bodyDrawCalls;
        else if (spec.id === 'gas_giant') this.drawCallStats.gasGiant = bodyDrawCalls;
        else if (spec.id === 'europa') this.drawCallStats.europa = bodyDrawCalls;
        else if (spec.id === 'io') this.drawCallStats.io = bodyDrawCalls;
      }

      this.root.add(pg);
      this.bodies.push({
        ...spec,
        mesh: pg,
        pos: new THREE.Vector3(spec.pos.x, spec.pos.y, spec.pos.z),
        padY: spec.pos.y + spec.radius + 1.8,
      });
    }

    // Grand Sweeping LEGO Asteroid Belt in Deep Space (1 instanced draw call!)
    const beltCount = this.isMobile ? 64 : 150;
    const beltInst = new THREE.InstancedMesh(
      new THREE.DodecahedronGeometry(1, 0),
      new THREE.MeshStandardMaterial({ roughness: 0.72, metalness: 0.12, flatShading: true, fog: false }),
      beltCount
    );
    beltInst.frustumCulled = false;
    const bPalette = [0x78726c, 0x948c82, 0x5c5854, 0xa89278, 0x6b645c];
    const pV = new THREE.Vector3(), sV = new THREE.Vector3(), eR = new THREE.Euler();
    for (let i = 0; i < beltCount; i++) {
      const a = (i / beltCount) * Math.PI * 2 + (hash(i, 1, 907) - 0.5) * 0.2;
      const rad = 2200 + hash(i, 2, 907) * 950;
      const bx = Math.cos(a) * rad;
      const bz = Math.sin(a) * rad;
      const by = 2250 + Math.sin(a * 1.0) * 320 + (hash(i, 3, 907) - 0.5) * 420;
      const sz = 14 + hash(i, 4, 907) * 28;
      pV.set(bx, by, bz);
      eR.set(hash(i, 5, 907) * 6, hash(i, 6, 907) * 6, hash(i, 7, 907) * 6);
      Q.setFromEuler(eR);
      sV.set(sz, sz * (0.7 + hash(i, 8, 907) * 0.5), sz * (0.8 + hash(i, 9, 907) * 0.45));
      M4.compose(pV, Q, sV);
      beltInst.setMatrixAt(i, M4);
      beltInst.setColorAt(i, C.setHex(bPalette[i % bPalette.length]));
    }
    beltInst.instanceMatrix.needsUpdate = true;
    if (beltInst.instanceColor) beltInst.instanceColor.needsUpdate = true;
    this._beltMesh = beltInst;
    this.root.add(beltInst);
    this.drawCallStats.asteroidBelt = 1;
    this.drawCallStats.totalTris += beltCount * 36;
  }

  _buildSpaceStation(spec) {
    const stGrp = new THREE.Group();
    stGrp.name = 'OrbitalSpaceStation';
    stGrp.position.set(spec.pos.x, spec.pos.y, spec.pos.z);

    const whiteMat = new THREE.MeshStandardMaterial({ color: 0xeaf0f5, roughness: 0.26, metalness: 0.16, fog: false });
    const solarMat = new THREE.MeshStandardMaterial({ color: 0x164fa3, roughness: 0.18, metalness: 0.52, fog: false });
    const glowMat  = new THREE.MeshBasicMaterial({ color: 0x5fe9ff, toneMapped: false, fog: false });
    const goldMat  = new THREE.MeshStandardMaterial({ color: 0xf0be42, roughness: 0.28, metalness: 0.65, fog: false });

    const deck = new THREE.Mesh(new THREE.BoxGeometry(38, 3.2, 38), whiteMat);
    const hub  = new THREE.Mesh(new THREE.CylinderGeometry(7, 8, 16, 12), whiteMat);
    hub.position.set(0, 9, -11);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(13, 1.8, 8, 24), goldMat);
    ring.rotation.x = Math.PI / 2;
    ring.position.set(0, 11, -11);
    const panelL = new THREE.Mesh(new THREE.BoxGeometry(34, 0.9, 10), solarMat);
    panelL.position.set(-34, 7, 0);
    const panelR = panelL.clone();
    panelR.position.x = 34;
    const beacon = new THREE.Mesh(new THREE.BoxGeometry(2.8, 2.8, 2.8), glowMat);
    beacon.position.set(0, 19, -11);

    stGrp.add(deck, hub, ring, panelL, panelR, beacon);
    this.drawCallStats.station = 6;
    this.drawCallStats.totalTris += 12 * 4 + 48 + 384;
    return stGrp;
  }

  _buildLowOrbitAsteroids() {
    const astGeo = new THREE.BoxGeometry(1, 1, 1);
    const astMat = new THREE.MeshStandardMaterial({ color: 0x6b6762, roughness: 0.65, fog: false });
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      const rad = 145 + (i % 5) * 48;
      const ax = Math.cos(a) * rad, ay = 260 + ((i * 37) % 150), az = Math.sin(a) * rad;
      const sz = 5.5 + (i % 4) * 2.5;
      const m = new THREE.Mesh(astGeo, astMat);
      m.position.set(ax, ay, az);
      m.scale.set(sz, sz * 0.85, sz * 1.1);
      m.rotation.set(i * 0.7, i * 1.1, i * 0.3);
      this.root.add(m);
      this.asteroids.push({ mesh: m, pos: m.position, r: sz * 0.68, alive: true, rotSpeed: 0.25 + (i % 3) * 0.15 });
    }
  }

  // --- Public Cosmos Query & Navigation API ---

  computeNewtonianGravity(pos) {
    return computeNewtonianGravity(pos, this.bodies);
  }

  getSurfaceUp(pos) {
    const g = this.computeNewtonianGravity(pos);
    return new THREE.Vector3(g.upX, g.upY, g.upZ);
  }

  getBodyList() {
    return this.bodies.map(b => ({
      id: b.id,
      name: b.name,
      icon: b.icon,
      kind: b.kind,
      pos: { x: b.pos.x, y: b.pos.y, z: b.pos.z },
      radius: b.radius,
      surfaceG: b.surfaceG,
      gm: b.gm,
      ...(b.ringInner ? { ringInner: b.ringInner, ringOuter: b.ringOuter } : {}),
      ...(b.biomeCount ? { biomeCount: b.biomeCount } : {}),
    }));
  }

  getActiveBodyInfo() {
    const t = this.telemetry;
    return {
      id: t.bodyId,
      name: t.body,
      icon: t.dominantBody?.icon || '🗺️',
      kind: t.dominantBody?.kind || 'flat_slab',
      altitude: t.altitude,
      altKm: t.altKm,
      gravityG: t.gravityG,
      gravityVec: { ...t.gravityVec },
      orbitSpeed: t.orbitSpeed,
      escapeSpeed: t.escapeSpeed,
      speed: t.speed,
      atmoPct: t.atmoPct,
      spaceBlend: t.spaceBlend,
      localUp: { ...t.localUp },
      inSphereGravity: t.inSphereGravity,
      wasmGravityActive: t.wasmGravityActive,
    };
  }

  getDrawCallStats() {
    return { ...this.drawCallStats };
  }

  _findBody(nameOrId) {
    const q = String(nameOrId || '').trim().toLowerCase();
    if (!q) return this.bodies[0];
    if (q === 'earth' || q === 'flat' || q === 'flat earth' || q === 'flat_earth' || q === 'square flat earth') {
      return this.bodies.find(b => b.id === 'flat_earth');
    }
    if (q === 'luna' || q === 'moon' || q === 'lego moon') {
      return this.bodies.find(b => b.id === 'moon');
    }
    if (q === 'saturn' || q === 'chronos' || q === 'giant' || q === 'gas giant' || q === 'gas_giant' || q === 'ringed giant') {
      return this.bodies.find(b => b.id === 'gas_giant');
    }
    if (q === 'sol' || q === 'sun' || q === 'star') {
      return this.bodies.find(b => b.id === 'sun');
    }
    return this.bodies.find(b =>
      b.id.toLowerCase() === q ||
      b.name.toLowerCase().includes(q)
    ) || null;
  }

  warpToBody(nameOrId, options = {}) {
    const q = String(nameOrId || '').trim().toLowerCase();
    const P = this.game?.player;
    const targetPos = new THREE.Vector3();
    const targetVel = new THREE.Vector3();
    let body = null;

    if (q === 'overview' || q === 'cosmos' || q === 'panorama') {
      // Iconic panoramic space vista showing the 2048x2048 Square Flat Earth + waterfalls + Moon + planets!
      body = this.bodies[0];
      targetPos.set(-950, 2250, 2550);
    } else {
      body = this._findBody(q);
      if (!body) return { ok: false, error: `Unknown body: ${nameOrId}` };

      if (body.kind === 'flat_slab') {
        const alt = typeof options.altitude === 'number' ? options.altitude : 1280;
        targetPos.set(options.x ?? -240, FLAT_EARTH_SPEC.surfaceY + alt, options.z ?? 1180);
      } else if (body.kind === 'station') {
        targetPos.set(body.pos.x, body.padY + (options.altitude ?? 14), body.pos.z + 24);
      } else {
        // Approach along Earth-facing sunlit direction so planet & craters shine brightly!
        const dir = new THREE.Vector3(-0.35, 0.42, 0.84).normalize();
        const surfR = body.sampleRadius ? body.sampleRadius(dir.x, dir.y, dir.z) : body.radius;
        const alt = options.surface
          ? 6
          : (typeof options.altitude === 'number' ? options.altitude : Math.max(95, body.radius * 0.72));
        targetPos.copy(body.pos).addScaledVector(dir, surfR + alt);
        if (options.orbit && body.gm > 0) {
          const orb = computeOrbitalSpeeds(body, surfR + alt);
          const tang = new THREE.Vector3(-dir.z, 0, dir.x).normalize();
          targetVel.copy(tang).multiplyScalar(orb.orbitSpeed);
        }
      }
    }

    if (P) {
      if (P.rig?.body) {
        P.rig.body.p.copy(targetPos);
        P.rig.body.v.copy(targetVel);
        if (P.rig.fs) {
          P.rig.fs.p.x = targetPos.x; P.rig.fs.p.y = targetPos.y; P.rig.fs.p.z = targetPos.z;
          P.rig.fs.v.x = targetVel.x; P.rig.fs.v.y = targetVel.y; P.rig.fs.v.z = targetVel.z;
        }
      }
      if (P.pos) P.pos.copy(targetPos);
      if (P.vel) P.vel.copy(targetVel);
    }

    // Immediately step once so telemetry, spaceBlend, flatEarthGroup & camera far plane sync!
    this.update(0.016);
    const orb = computeOrbitalSpeeds(body, targetPos);
    return {
      ok: true,
      body: body.name,
      id: body.id,
      pos: { x: targetPos.x, y: targetPos.y, z: targetPos.z },
      altitude: Math.round(this.telemetry.altitude),
      orbitSpeed: +orb.orbitSpeed.toFixed(1),
      escapeSpeed: +orb.escapeSpeed.toFixed(1),
    };
  }

  warpTo(nameOrId, options = {}) {
    return this.warpToBody(nameOrId, options);
  }

  travelToPlanet(nameOrId, options = {}) {
    return this.warpToBody(nameOrId, options);
  }

  launchRocket(templateKey = 'rocket', options = {}) {
    const P = this.game?.player;
    const tpl = SHIP_TEMPLATES[templateKey] || SHIP_TEMPLATES.rocket;
    if (!P) return { ok: false, template: tpl.name };
    const climbVy = typeof options.vy === 'number' ? options.vy : 62;
    if (P.rig?.body) {
      P.rig.body.v.y = Math.max(P.rig.body.v.y, climbVy);
      if (P.rig.fs) P.rig.fs.v.y = Math.max(P.rig.fs.v.y, climbVy);
    } else if (P.vel) {
      P.vel.y = Math.max(P.vel.y, climbVy);
    }
    this.game?.toast?.(`${tpl.icon} ${tpl.name} Ignition!`, 'Full throttle into orbit — Square Flat Earth & Moon ahead!');
    return { ok: true, template: tpl.name, climbVy };
  }

  // --- Per-Frame Real-Time Cosmos & Arbitrary Newtonian Gravity Step ---

  update(dt) {
    const safeDt = clamp(Number.isFinite(dt) ? dt : 0.016, 0, 0.05);
    this.time += safeDt;

    const P = this.game?.player;
    if (!P) return;
    const pos = P.rig?.body?.p || P.pos;
    const vel = P.rig?.body?.v || P.vel;
    if (!pos || !vel) return;

    // 1) Animate cosmos: edge waterfalls, cloud drift, Gas Giant Keplerian LEGO rings, planetary spin & asteroid belt
    const feData = this.flatEarthGroup.userData;
    if (feData.wfUniforms) feData.wfUniforms.uTime.value = this.time;
    if (feData.cloudInst) feData.cloudInst.position.x = Math.sin(this.time * 0.03) * 32;
    if (this._ringMesh) this._ringMesh.rotation.y += safeDt * 0.035;
    if (this._beltMesh) this._beltMesh.rotation.y += safeDt * 0.008;

    // Gentle axial spin on planets (visual only; Moon keeps front craters oriented nicely)
    for (let i = 0; i < this.bodies.length; i++) {
      const b = this.bodies[i];
      if (b.id === 'gas_giant' && b.mesh?.children[0]) b.mesh.children[0].rotation.y += safeDt * 0.022;
      else if (b.id === 'mars' && b.mesh?.children[0]) b.mesh.children[0].rotation.y += safeDt * 0.006;
    }

    // 2) Exact Arbitrary-Gravity Newtonian Physics Evaluation
    const gInfo = this.computeNewtonianGravity(pos);
    const dom = gInfo.dominantBody;
    const inSphere = dom && (dom.kind === 'sphere' || dom.kind === 'gas_giant' || dom.kind === 'star');

    // Space blend: 0 on ground (y <= 95), ramps smoothly to 1 by y >= 215 OR whenever outside Flat-Earth's atmosphere!
    const radialFromEarth = Math.hypot(
      Math.max(0, Math.abs(pos.x) - FLAT_EARTH_SPEC.halfSize),
      Math.max(0, pos.y - FLAT_EARTH_SPEC.surfaceY),
      Math.max(0, Math.abs(pos.z) - FLAT_EARTH_SPEC.halfSize)
    );
    const earthAlt = inSphere ? 9999 : Math.max(pos.y, radialFromEarth + FLAT_EARTH_SPEC.surfaceY);
    const blend = inSphere
      ? 1.0
      : clamp((earthAlt - SPACE_START_Y) / (SPACE_FULL_Y - SPACE_START_Y), 0, 1);

    // Reveal the Detailed 2048x2048 Square Flat-Earth From Space smoothly above y > 90!
    const showFlatEarth = earthAlt > 90 || inSphere || Math.abs(pos.x) > 850 || Math.abs(pos.z) > 850;
    this.flatEarthGroup.visible = showFlatEarth;
    if (showFlatEarth) {
      // Smoothly seat beneath local terrain when transitioning (y = 90..220), exact y = 0 in orbit!
      const transitionSink = inSphere ? 0 : lerp(-4.5, 0, clamp((earthAlt - 90) / 140, 0, 1));
      this.flatEarthGroup.position.y = transitionSink;
      if (feData.atmoMat) feData.atmoMat.uniforms.uOpacity.value = lerp(0.18, 0.56, blend);
    }

    // Drive Live 6-City Mega-World living animations & 3-tier distance LOD every frame!
    if (this.megaWorld) {
      this.megaWorld.group.visible = true;
      this.megaWorld.update(safeDt, pos, blend);
    }
    // Seamless 1:1 Individual LEGO Brick LOD-0 promotion & zero-Z-fighting macro handoff!
    if (this.brickLodNear) {
      this.brickLodNear.update(safeDt, pos);
      const promotedBld = this.brickLodNear.getPromotedBuildingIndices();
      const promotedLm = this.brickLodNear.getPromotedLandmarkIds();
      const bldChanged = promotedBld !== this._lastPromotedBldRef || promotedBld.size !== this._lastPromotedBldSize;
      const lmChanged = promotedLm !== this._lastPromotedLmRef || promotedLm.size !== this._lastPromotedLmSize;
      if (this.megaWorld && (bldChanged || lmChanged)) {
        this._lastPromotedBldRef = promotedBld;
        this._lastPromotedBldSize = promotedBld.size;
        this._lastPromotedLmRef = promotedLm;
        this._lastPromotedLmSize = promotedLm.size;
        this.megaWorld.setHiddenBuildings(promotedBld);
        // Hide fully-promoted nearby landmarks (keep >160-stud spans like bridge/aqueduct in macro for distant bays)
        this._hideableLandmarks.clear();
        for (const id of promotedLm) {
          if (id !== 'harbor_gg_bridge' && !id.startsWith('vitruvian_aqueduct')) {
            this._hideableLandmarks.add(id);
          }
        }
        this.megaWorld.setHiddenLandmarks(this._hideableLandmarks);
      }
      this.telemetry.brickLodStats = this.brickLodNear.getStats();
    }
    this.telemetry.activeCity = dom?.kind === 'flat_slab' ? findNearestMegaCity(pos.x, pos.z) : null;
    // Hide infinite ground `view.far` plane once high in space so the crisp 2048x2048 Square Rim & Waterfalls stand cleanly in space!
    if (this.game?.view?.far) {
      this.game.view.far.visible = !(earthAlt > 225 || inSphere);
    }

    // Update Starfield & Nebula visibility cleanly
    if (this._starMat) this._starMat.opacity = clamp(blend * 1.15, 0, 1);
    if (this._nebulaMat) this._nebulaMat.uniforms.uOpacity.value = clamp((blend - 0.15) * 1.18, 0, 0.92);

    // Apply 3D Newtonian Gravity & 360° Spherical Horizon Landing when in Space or near a Spherical World!
    const inOrbitalRegime = blend > 0.35 || inSphere;
    if (inOrbitalRegime && safeDt > 0) {
      // Counter legacy flat -Y gravity applied by rig.js (2.0 above y=165) or game.js on foot,
      // and integrate exact 3D Newtonian acceleration vector (gx, gy, gz)!
      const legacyYCancel = P.rig ? (pos.y > 165 ? 2.0 : 0) : (inSphere ? G_UNIT : 0);
      if (inSphere) {
        vel.x += gInfo.gx * safeDt;
        vel.y += (gInfo.gy + legacyYCancel) * safeDt;
        vel.z += gInfo.gz * safeDt;
        if (P.rig?.fs) {
          P.rig.fs.v.x = vel.x; P.rig.fs.v.y = vel.y; P.rig.fs.v.z = vel.z;
        }
      } else if (blend > 0.55) {
        // High orbit around Square Flat Earth: apply true edge-inward & 1/r^2 horizontal + vertical pull!
        vel.x += gInfo.gx * safeDt;
        vel.z += gInfo.gz * safeDt;
        const desiredDy = (gInfo.gy + legacyYCancel) * safeDt;
        vel.y += clamp(desiredDy, -18 * safeDt, 18 * safeDt);
        if (P.rig?.fs) {
          P.rig.fs.v.x = vel.x; P.rig.fs.v.y = vel.y; P.rig.fs.v.z = vel.z;
        }
      }
    }

    // 360° Spherical Surface Landing & Curved-Horizon Alignment on EVERY Sphere Moon & Planet!
    let landedOnSphere = false;
    let nearestOrbital = this.bodies.find(b => b.id === 'moon') || this.bodies[0];
    let nearestOrbitalDist = Infinity;

    for (let i = 0; i < this.bodies.length; i++) {
      const b = this.bodies[i];
      if (b.kind === 'flat_slab') continue;
      const d = pos.distanceTo(b.pos);
      if (d < nearestOrbitalDist) {
        nearestOrbitalDist = d;
        nearestOrbital = b;
      }

      if (b.kind === 'station') {
        const dx = Math.abs(pos.x - b.pos.x), dz = Math.abs(pos.z - b.pos.z);
        const padHalf = 19;
        if (dx < padHalf && dz < padHalf && Math.abs(pos.y - b.padY) < 4.5) {
          if (P.rig && vel.y < 0 && pos.y < b.padY + (P.rig.lo ? -P.rig.lo.y : 2)) {
            pos.y = b.padY + (P.rig.lo ? -P.rig.lo.y : 2);
            vel.y = 0; vel.x *= 0.88; vel.z *= 0.88;
            P.rig.grounded = 4;
          } else if (!P.rig && vel.y <= 0 && pos.y < b.padY + 0.5) {
            pos.y = b.padY; vel.y = 0; P.ground = true;
          }
        }
        continue;
      }

      // True 360° Spherical Radial Collision & Upside-Down Walk/Land Support!
      if (d < b.radius * 1.45 && d > 1e-4) {
        const ux = (pos.x - b.pos.x) / d;
        const uy = (pos.y - b.pos.y) / d;
        const uz = (pos.z - b.pos.z) / d;
        const surfR = b.sampleRadius ? b.sampleRadius(ux, uy, uz) : b.radius;
        const clearR = P.rig ? Math.max(2.4, (P.rig.rad || 3.0) * 0.65) : 0.25;
        const minDist = surfR + clearR;

        if (d < minDist) {
          pos.set(b.pos.x + ux * minDist, b.pos.y + uy * minDist, b.pos.z + uz * minDist);
          const vRad = vel.x * ux + vel.y * uy + vel.z * uz;
          if (vRad < 0) {
            vel.x -= vRad * ux;
            vel.y -= vRad * uy;
            vel.z -= vRad * uz;
          }
          const damp = Math.pow(0.24, safeDt);
          vel.multiplyScalar(damp);
          if (P.rig) {
            P.rig.grounded = 4;
            if (P.rig.fs) {
              P.rig.fs.p.x = pos.x; P.rig.fs.p.y = pos.y; P.rig.fs.p.z = pos.z;
              P.rig.fs.v.x = vel.x; P.rig.fs.v.y = vel.y; P.rig.fs.v.z = vel.z;
              P.rig.fs.grounded = true;
            }
          } else {
            P.ground = true;
          }
          landedOnSphere = true;
        }
      }
    }

    // Smooth curved-horizon localUp alignment (so walking/landing anywhere on the 360° Moon feels seamless!)
    this._tmpUp.set(gInfo.upX, gInfo.upY, gInfo.upZ);
    if (this._tmpUp.lengthSq() < 0.1) this._tmpUp.set(0, 1, 0);
    this.localUp.lerp(this._tmpUp, clamp(safeDt * 6, 0, 1)).normalize();
    if (!P.rig && inSphere && P.man?.g && (landedOnSphere || gInfo.dominantAlt < 90)) {
      this._tmpQ.setFromUnitVectors(this._worldUp, this.localUp);
      P.man.g.quaternion.slerp(this._tmpQ, clamp(safeDt * 8, 0, 1));
    }

    // 3) Interactive Low-Orbit Destructible Brick Asteroids
    for (let i = 0; i < this.asteroids.length; i++) {
      const ast = this.asteroids[i];
      if (!ast.alive) continue;
      ast.mesh.rotation.x += safeDt * ast.rotSpeed;
      ast.mesh.rotation.y += safeDt * ast.rotSpeed * 0.7;
      if (P.rig && P.rig.alive && pos.distanceTo(ast.pos) < ast.r + (P.rig.rad || 3) + 1.2) {
        ast.alive = false;
        ast.mesh.visible = false;
        this.game.brickFx?.emitLegoExplosion?.(ast.pos, ast.r * 1.1, 1.25, [0x6b6762, 0x8b8680, 0xff8c24, 0x3b3835]);
        this.game.sfx?.('boom', ast.pos);
        if (typeof this.game.shake === 'number') this.game.shake = Math.max(this.game.shake, 0.55);
        P.rig.hurt?.(ast.pos, 18, 2.5, null);
      }
    }

    // 4) Update Full Orbital & Atmospheric Telemetry
    const speed = vel.length();
    const altStuds = Math.max(0, gInfo.dominantAlt);
    const atmoPct = dom.kind === 'flat_slab'
      ? Math.round(Math.exp(-Math.max(0, altStuds - 4) / 56) * 100)
      : (dom.id === 'mars' ? Math.round(Math.exp(-altStuds / 48) * 32)
        : (dom.id === 'gas_giant' ? Math.round(Math.exp(-altStuds / 110) * 100) : 0));

    this.telemetry.altStuds = Math.round(altStuds);
    this.telemetry.altitude = Math.round(altStuds);
    this.telemetry.altKm = +(altStuds * 0.38).toFixed(1);
    this.telemetry.atmoPct = atmoPct;
    this.telemetry.gravityG = +gInfo.g.toFixed(3);
    this.telemetry.gravityVec.x = +gInfo.gx.toFixed(3);
    this.telemetry.gravityVec.y = +gInfo.gy.toFixed(3);
    this.telemetry.gravityVec.z = +gInfo.gz.toFixed(3);
    this.telemetry.spaceBlend = +blend.toFixed(3);
    this.telemetry.nearestBody = nearestOrbital;
    this.telemetry.nearestDist = Math.round(Math.max(0, nearestOrbitalDist - (nearestOrbital?.radius || 0)));
    this.telemetry.body = dom.name;
    this.telemetry.bodyId = dom.id;
    this.telemetry.dominantBody = dom;
    this.telemetry.orbitSpeed = +gInfo.orbitSpeed.toFixed(1);
    this.telemetry.escapeSpeed = +gInfo.escapeSpeed.toFixed(1);
    this.telemetry.speed = +speed.toFixed(1);
    this.telemetry.localUp.x = +this.localUp.x.toFixed(3);
    this.telemetry.localUp.y = +this.localUp.y.toFixed(3);
    this.telemetry.localUp.z = +this.localUp.z.toFixed(3);
    this.telemetry.inSphereGravity = !!inSphere;
    this.telemetry.wasmGravityActive = !!gInfo.wasmUsed;

    // 5) Atmospheric Reentry Plasma Heating (descending rapidly back into Flat Earth or Mars!)
    const rho = atmoPct / 100;
    const rawHeat = (dom.kind === 'flat_slab' && pos.y > 70 && pos.y < 240 && vel.y < -8 && speed > 22)
      ? clamp(Math.sqrt(rho) * ((speed - 20) / 36), 0, 1)
      : 0;
    this.telemetry.reentryHeat = lerp(this.telemetry.reentryHeat, rawHeat, Math.min(1, safeDt * 4));
    if (P.rig && this.telemetry.reentryHeat > 0.12) {
      this.game.brickFx?.emitReentryPlasma?.(pos, vel, this.telemetry.reentryHeat, P.rig.rad || 3.2);
      if (typeof this.game.shake === 'number') this.game.shake = Math.max(this.game.shake, this.telemetry.reentryHeat * 0.25);
    }

    // 6) Saturn-V Launchpad Smoke, Rocket Plumes & Damaged-Ship Trails for Active Rigs
    const rigs = this.game?.rigs || [];
    for (let i = 0; i < rigs.length; i++) {
      const r = rigs[i];
      if (!r.alive || !r.parts?.length) continue;
      const gndY = ((this.game.world?.topAt?.(r.body.p.x, r.body.p.z) ?? 30) + 1) * H;
      const groundDist = Math.max(0.2, r.body.p.y - gndY);
      const firing = (r.ctl?.boost && r.boosting) || Math.abs(r.ctl?.thr || 0) > 0.15 || (r.flying && (r.ctl?.lift || 0) > 0.15);
      if (firing && r.s?.engines?.length) {
        const fwd = r.fwd(new THREE.Vector3());
        for (const e of r.s.engines) {
          const at = r.toWorld(e.rel);
          this.game.brickFx?.emitRocketPlume?.(at, fwd, r.body.v, groundDist, Math.max(0.7, (e.p.s[0] || 1) * 0.55), !!(r.ctl.boost || blend > 0.35));
        }
      }
      if (r.damageSmoke > 0.15) {
        r.damageSmoke = Math.max(0, r.damageSmoke - safeDt * 0.04);
        if (Math.random() < 0.65) this.game.brickFx?.emitDamageTrail?.(r.body.p, r.body.v, r.damageSmoke);
      }
    }
  }

  dispose() {
    this.brickLodNear?.dispose?.();
    this.megaWorld?.dispose?.();
    this.root.traverse(obj => {
      if (obj.geometry) obj.geometry.dispose();
      if (obj.material) {
        if (Array.isArray(obj.material)) obj.material.forEach(m => m.dispose());
        else obj.material.dispose();
      }
    });
    this.scene?.remove(this.root);
  }
}

export function createSpaceOrbitSystem(game) {
  return new SpaceFlightSystem(game);
}
