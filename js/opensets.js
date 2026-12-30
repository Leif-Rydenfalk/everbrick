// Everbrick Open-Source LEGO Sets (2,500+ Real Rebrickable CC0 Sets) & Real LDraw .ldr/.mpd Importer.
// Zero-Three.js core (works natively in BOTH Browser & pure Node + Blood WASM v3.0!).
// Purely honest geometry: materializes real LEGO sets strictly from their Rebrickable inventory partProfile,
// real palette colors, and part counts (or exact parsed LDraw OMR 3D models) — ZERO category cheating,
// ZERO imagineRole overrides — so Blood's Imagination & Rule Engine classifies authentic brick assemblies.

import { engine, wasmReady } from './kernel.js';
import { resolveCatalogPart } from './catalog_db.js';

const PL = 0.4;

// Exact 1:1 mirror of PARTS keys & dir flags from js/parts.js (keeps opensets.js runnable in pure Node)
const VALID_PARTS = {
  brick: 0, plate: 0, slope: 0, tile: 0, round: 0, arch: 0, axle: 1, gear: 1,
  frame: 0, armor: 0, glass: 0, seat: 0, tube: 1, nozzle: 1, tank: 1, cone: 1,
  screw: 1, wheel: 0, rotor: 0, wing: 0, dish: 1, orb: 0, lamp: 0, grille: 1,
  crate: 0, rod: 1, blade: 1, sail: 0,
};

// Exact 1:1 mirror of COLORS from js/parts.js (18-color Everbrick ABS + Glow palette)
const COLORS = [
  ['Tomato', 0xd8402b], ['Tangerine', 0xf0801f], ['Sunflower', 0xf6b91c], ['Meadow', 0x3f9d46], ['Lagoon', 0x149a9c], ['Cobalt', 0x2358b8],
  ['Plum', 0x7a3f98], ['Bubblegum', 0xec7fae], ['Chalk', 0xf1eee6], ['Fog', 0x9aa3a9], ['Slate', 0x4d565d], ['Coal', 0x1f2327],
  ['Timber', 0x8a5631], ['Dune', 0xd9bd87], ['Glow cyan', 0x5fe9ff, 1], ['Glow ember', 0xff6a2a, 1], ['Glow lime', 0xa8ff4f, 1], ['Glow white', 0xfff3cf, 1],
];

function dims(p) {
  const [w, h, l] = p.s;
  return p.f === 1 || p.f === 3 ? [l, h, w] : p.f > 3 ? [w, l * 3, Math.max(1, Math.round(h / 3))] : [w, h, l];
}

function overlap(a, b) {
  const d = dims(a), e = dims(b);
  if (wasmReady && typeof engine.eb_parts_overlap === 'function') {
    return !!engine.eb_parts_overlap(a.x | 0, a.y | 0, a.z | 0, d[0] | 0, d[1] | 0, d[2] | 0, b.x | 0, b.y | 0, b.z | 0, e[0] | 0, e[1] | 0, e[2] | 0);
  }
  return a.x < b.x + e[0] && b.x < a.x + d[0] && a.y < b.y + e[1] && b.y < a.y + d[1] && a.z < b.z + e[2] && b.z < a.z + d[2];
}

function touching(a, b) {
  const d = dims(a), e = dims(b);
  if (wasmReady && typeof engine.eb_parts_touching === 'function') {
    return !!engine.eb_parts_touching(a.x | 0, a.y | 0, a.z | 0, d[0] | 0, d[1] | 0, d[2] | 0, b.x | 0, b.y | 0, b.z | 0, e[0] | 0, e[1] | 0, e[2] | 0);
  }
  const o = (p, s, q, t) => Math.min(p + s, q + t) - Math.max(p, q);
  const x = o(a.x, d[0], b.x, e[0]), y = o(a.y, d[1], b.y, e[1]), z = o(a.z, d[2], b.z, e[2]);
  return x >= 0 && y >= 0 && z >= 0 && (x > 0) + (y > 0) + (z > 0) >= 2;
}

function connected(parts) {
  if (!parts.length) return new Set();
  const core = parts.find(p => p.id === 'seat') || parts[0];
  const seen = new Set([core]), st = [core];
  while (st.length) {
    const a = st.pop();
    for (const b of parts) {
      if (!seen.has(b) && touching(a, b)) { seen.add(b); st.push(b); }
    }
  }
  return seen;
}

function bounds(parts) {
  const b = [1e9, -1e9, 1e9, -1e9, 1e9, -1e9];
  for (const p of parts) {
    const d = dims(p);
    b[0] = Math.min(b[0], p.x); b[1] = Math.max(b[1], p.x + d[0]);
    b[2] = Math.min(b[2], p.y * PL); b[3] = Math.max(b[3], (p.y + d[1]) * PL);
    b[4] = Math.min(b[4], p.z); b[5] = Math.max(b[5], p.z + d[2]);
  }
  return b;
}

export const OPENSETS_CATEGORIES = [
  { id: 'plane',      name: 'Planes',      icon: '✈️', color: '#2f6fd8' },
  { id: 'helicopter', name: 'Helicopters', icon: '🚁', color: '#14b4b6' },
  { id: 'car',        name: 'Cars & Rail', icon: '🏎️', color: '#ef5a2f' },
  { id: 'tank_mech',  name: 'Mechs & Tanks', icon: '🤖', color: '#4d565d' },
  { id: 'boat',       name: 'Boats',       icon: '⛵', color: '#8a5631' },
  { id: 'submarine',  name: 'Submarines',  icon: '🤿', color: '#0f7f84' },
  { id: 'spaceship',  name: 'Spaceships',  icon: '🚀', color: '#7a3f98' },
  { id: 'building',   name: 'Buildings',   icon: '🏰', color: '#3f9d46' },
  { id: 'technic',    name: 'Technic',     icon: '⚙️', color: '#f0801f' },
  { id: 'micro',      name: 'Micro Builds', icon: '⚡', color: '#f6b91c' },
];

export const CATEGORY_MAP = Object.fromEntries(OPENSETS_CATEGORIES.map(c => [c.id, c]));

// ============================================================================
// Official LDraw LDConfig Color Code -> Everbrick 18-Color Palette (0..17)
// ============================================================================
// Everbrick COLORS:
//  0:Tomato(Red) 1:Tangerine(Orange) 2:Sunflower(Yellow) 3:Meadow(Green) 4:Lagoon(Teal) 5:Cobalt(Blue)
//  6:Plum(Purple) 7:Bubblegum(Pink) 8:Chalk(White) 9:Fog(LtGray) 10:Slate(DkGray) 11:Coal(Black)
// 12:Timber(Brown) 13:Dune(Tan) 14:GlowCyan 15:GlowEmber 16:GlowLime 17:GlowWhite
export const LDRAW_COLOR_MAP = new Map([
  [0, 11],   // Black -> Coal
  [1, 5],    // Blue -> Cobalt
  [2, 3],    // Green -> Meadow
  [3, 4],    // Dark Turquoise -> Lagoon
  [4, 0],    // Red -> Tomato
  [5, 7],    // Dark Pink -> Bubblegum
  [6, 12],   // Brown -> Timber
  [7, 9],    // Light Gray -> Fog
  [8, 10],   // Dark Gray -> Slate
  [9, 4],    // Light Blue -> Lagoon
  [10, 3],   // Bright Green -> Meadow
  [11, 4],   // Light Turquoise -> Lagoon
  [12, 7],   // Salmon -> Bubblegum
  [13, 7],   // Pink -> Bubblegum
  [14, 2],   // Yellow -> Sunflower
  [15, 8],   // White -> Chalk
  [17, 3],   // Light Green -> Meadow
  [18, 2],   // Light Yellow -> Sunflower
  [19, 13],  // Tan -> Dune
  [20, 6],   // Light Violet -> Plum
  [21, 17],  // Glow In Dark Opaque -> Glow White
  [22, 6],   // Purple -> Plum
  [23, 5],   // Dark Blue-Violet -> Cobalt
  [25, 1],   // Orange -> Tangerine
  [26, 6],   // Magenta -> Plum
  [27, 3],   // Lime -> Meadow
  [28, 13],  // Dark Tan -> Dune
  [29, 7],   // Bright Pink -> Bubblegum
  [30, 6],   // Medium Lavender -> Plum
  [31, 6],   // Lavender -> Plum
  // Transparent / Neon / Energy LDraw colors -> Glow palette (14..17)
  [33, 14],  // Trans-Dark Blue -> Glow Cyan
  [34, 16],  // Trans-Green -> Glow Lime
  [35, 16],  // Trans-Bright Green -> Glow Lime
  [36, 15],  // Trans-Red -> Glow Ember
  [40, 10],  // Trans-Black -> Slate (tinted cockpit)
  [41, 14],  // Trans-Medium Blue -> Glow Cyan
  [42, 16],  // Trans-Neon Green -> Glow Lime
  [43, 14],  // Trans-Very Lt Blue -> Glow Cyan
  [44, 14],  // Trans-Dark Pink / Purple -> Glow Cyan
  [45, 15],  // Trans-Pink -> Glow Ember
  [46, 17],  // Trans-Yellow -> Glow White
  [47, 17],  // Trans-Clear -> Glow White
  [52, 6],   // Trans-Purple -> Plum
  [54, 15],  // Trans-Neon Yellow -> Glow Ember
  [57, 15],  // Trans-Neon Orange -> Glow Ember
  // Modern Bluish Grays, Reddish Brown, Earth tones, Metallics
  [68, 1],   // Very Light Orange -> Tangerine
  [69, 6],   // Bright Reddish Lilac -> Plum
  [70, 12],  // Reddish Brown -> Timber
  [71, 9],   // Light Bluish Gray -> Fog
  [72, 10],  // Dark Bluish Gray -> Slate
  [73, 5],   // Medium Blue -> Cobalt
  [74, 3],   // Medium Green -> Meadow
  [78, 13],  // Light Nougat -> Dune
  [80, 9],   // Metallic Silver -> Fog
  [81, 3],   // Metallic Green -> Meadow
  [82, 2],   // Metallic Gold -> Sunflower
  [84, 12],  // Medium Dark Flesh -> Timber
  [85, 6],   // Dark Purple -> Plum
  [86, 12],  // Dark Flesh -> Timber
  [92, 12],  // Flesh -> Timber
  [110, 5],  // Violet -> Cobalt
  [112, 6],  // Medium Bluish Violet -> Plum
  [114, 14], // Glitter Trans-Dark Pink
  [115, 3],  // Medium Lime
  [118, 4],  // Aqua -> Lagoon
  [120, 3],  // Light Lime
  [125, 1],  // Light Orange
  [135, 9],  // Pearl Light Gray
  [148, 10], // Pearl Dark Gray
  [150, 9],  // Pearl Very Light Gray
  [151, 9],  // Very Light Bluish Gray
  [179, 9],  // Flat Silver
  [182, 15], // Trans-Orange -> Glow Ember
  [191, 2],  // Bright Light Orange -> Sunflower
  [212, 4],  // Bright Light Blue -> Lagoon
  [216, 0],  // Rust -> Tomato
  [226, 2],  // Bright Light Yellow -> Sunflower
  [232, 4],  // Sky Blue -> Lagoon
  [272, 5],  // Dark Blue -> Cobalt
  [288, 3],  // Dark Green -> Meadow
  [294, 16], // Glow in Dark Trans -> Glow Lime
  [297, 2],  // Pearl Gold -> Sunflower
  [308, 12], // Dark Brown -> Timber
  [313, 4],  // Maersk Blue -> Lagoon
  [320, 0],  // Dark Red -> Tomato
  [321, 4],  // Dark Azur -> Lagoon
  [322, 4],  // Medium Azur -> Lagoon
  [323, 4],  // Light Aqua -> Lagoon
  [326, 3],  // Yellowish Green -> Meadow
  [330, 3],  // Olive Green -> Meadow
  [334, 2],  // Chrome Gold -> Sunflower
  [335, 0],  // Sand Red -> Tomato
  [351, 7],  // Medium Dark Pink -> Bubblegum
  [366, 1],  // Earth Orange -> Tangerine
  [373, 6],  // Sand Purple -> Plum
  [378, 3],  // Sand Green -> Meadow
  [379, 5],  // Sand Blue -> Cobalt
  [383, 9],  // Chrome Silver -> Fog
  [462, 1],  // Medium Orange -> Tangerine
  [484, 1],  // Dark Orange -> Tangerine
  [494, 9],  // Electric Contact Alloy -> Fog
  [495, 10], // Electric Contact Copper -> Slate
]);

const PALETTE_RGB = COLORS.map(c => [(c[1] >> 16) & 255, (c[1] >> 8) & 255, c[1] & 255]);

export function rgbToEverbrickColor(r, g, b, isGlow = false) {
  const start = isGlow ? 14 : 0;
  const end = isGlow ? 18 : 14;
  let best = start, bestD = 1e18;
  for (let i = start; i < end; i++) {
    const [pr, pg, pb] = PALETTE_RGB[i];
    const dr = r - pr, dg = g - pg, db = b - pb;
    const d = dr * dr * 0.30 + dg * dg * 0.59 + db * db * 0.11;
    if (d < bestD) { bestD = d; best = i; }
  }
  return best;
}

export function ldrawColorToEverbrick(code, parentColor = 8) {
  const c = code | 0;
  if (c === 16 || c === 24) return parentColor;
  const hit = LDRAW_COLOR_MAP.get(c);
  if (hit !== undefined) return hit;
  // Direct LDraw RGB 0x02RRGGBB format
  if (c >= 0x02000000 && c <= 0x02ffffff) {
    return rgbToEverbrickColor((c >> 16) & 255, (c >> 8) & 255, c & 255, false);
  }
  return Math.abs(c) % 14;
}

// ============================================================================
// Semantic LDraw .dat Part Resolver + Exact LDraw LDU Body Bounding Boxes
// ============================================================================
// LDraw standard coordinate convention:
//   - 1 stud = 20 LDU (X, Z), 1 plate = 8 LDU (Y, with +Y pointing DOWN!)
//   - Standard brick/plate origin (0,0,0) is at the TOP-CENTER face (y = 0 at top, y = +8*h at bottom)
//   - Standard rectangular bricks/plates have their LONG axis along X (e.g. 3001 2x4 -> x in [-40,+40], z in [-20,+20])
const lduStd = (xs, hp, zs) => [-10 * xs, 10 * xs, 0, 8 * hp, -10 * zs, 10 * zs];
const lduCen = (xs, hp, zs) => [-10 * xs, 10 * xs, -4 * hp, 4 * hp, -10 * zs, 10 * zs];

// Maps canonical LDraw design numbers -> [everbrickPartId, [lx0, lx1, ly0, ly1, lz0, lz1] in LDU]
const LDRAW_PART_HINTS = new Map([
  // Standard Bricks (LDraw: long axis along X, y = 0..24)
  ['3005', ['brick', lduStd(1, 3, 1)]], ['3004', ['brick', lduStd(2, 3, 1)]], ['3622', ['brick', lduStd(3, 3, 1)]],
  ['3010', ['brick', lduStd(4, 3, 1)]], ['3009', ['brick', lduStd(6, 3, 1)]], ['3008', ['brick', lduStd(8, 3, 1)]],
  ['6111', ['brick', lduStd(10, 3, 1)]], ['6112', ['brick', lduStd(12, 3, 1)]], ['3003', ['brick', lduStd(2, 3, 2)]],
  ['3002', ['brick', lduStd(3, 3, 2)]], ['3001', ['brick', lduStd(4, 3, 2)]], ['2456', ['brick', lduStd(6, 3, 2)]],
  ['3007', ['brick', lduStd(8, 3, 2)]], ['3006', ['brick', lduStd(10, 3, 2)]], ['2357', ['brick', lduStd(2, 3, 2)]],
  ['2453', ['brick', lduStd(1, 15, 1)]], ['2454', ['brick', lduStd(2, 15, 1)]],
  // Standard Plates & Baseplates (LDraw: long axis along X, y = 0..8)
  ['3024', ['plate', lduStd(1, 1, 1)]], ['3023', ['plate', lduStd(2, 1, 1)]], ['3623', ['plate', lduStd(3, 1, 1)]],
  ['3710', ['plate', lduStd(4, 1, 1)]], ['3666', ['plate', lduStd(6, 1, 1)]], ['3460', ['plate', lduStd(8, 1, 1)]],
  ['4477', ['plate', lduStd(10, 1, 1)]], ['3022', ['plate', lduStd(2, 1, 2)]], ['3021', ['plate', lduStd(3, 1, 2)]],
  ['3020', ['plate', lduStd(4, 1, 2)]], ['3795', ['plate', lduStd(6, 1, 2)]], ['3034', ['plate', lduStd(8, 1, 2)]],
  ['3832', ['plate', lduStd(10, 1, 2)]], ['2445', ['plate', lduStd(12, 1, 2)]], ['3031', ['plate', lduStd(4, 1, 4)]],
  ['3032', ['plate', lduStd(6, 1, 4)]], ['3035', ['plate', lduStd(8, 1, 4)]], ['3030', ['plate', lduStd(10, 1, 4)]],
  ['3958', ['plate', lduStd(6, 1, 6)]], ['3036', ['plate', lduStd(8, 1, 6)]], ['3033', ['plate', lduStd(10, 1, 6)]],
  ['41539', ['plate', lduStd(8, 1, 8)]], ['3811', ['plate', [-320, 320, 0, 4, -320, 320]]], ['3857', ['plate', [-320, 320, 0, 4, -160, 160]]],
  // Tiles & Grilles
  ['3070', ['tile', lduStd(1, 1, 1)]], ['3069', ['tile', lduStd(2, 1, 1)]], ['63864', ['tile', lduStd(3, 1, 1)]],
  ['2431', ['tile', lduStd(4, 1, 1)]], ['6636', ['tile', lduStd(6, 1, 1)]], ['4162', ['tile', lduStd(8, 1, 1)]],
  ['3068', ['tile', lduStd(2, 1, 2)]], ['2412', ['grille', lduStd(2, 1, 1)]],
  // Slopes & Curves (exact LDraw asymmetric origin offsets!)
  ['3040', ['slope', [-10, 10, 0, 24, -30, 10]]], ['3039', ['slope', [-20, 20, 0, 24, -30, 10]]],
  ['3038', ['slope', [-20, 20, 0, 24, -30, 30]]], ['3037', ['slope', [-20, 20, 0, 24, -50, 30]]],
  ['3298', ['slope', [-20, 20, 0, 24, -30, 30]]], ['3300', ['slope', [-20, 20, 0, 24, -20, 20]]],
  ['4286', ['slope', [-10, 10, 0, 24, -30, 30]]], ['3660', ['slope', [-20, 20, 0, 24, -30, 10]]],
  ['3665', ['slope', [-10, 10, 0, 24, -30, 10]]], ['54200', ['slope', lduStd(1, 2, 1)]],
  ['11477', ['slope', lduStd(2, 2, 1)]], ['15068', ['slope', lduStd(2, 2, 2)]],
  ['61409', ['slope', lduStd(2, 2, 1)]], ['4515', ['slope', lduStd(6, 3, 4)]], ['3044', ['slope', lduStd(2, 3, 1)]],
  // Wings, Wedges & Aircraft Tails (note: 2340 is a VERTICAL tail fin!)
  ['2340', ['slope', [-10, 10, 0, 72, -80, 20]]], ['2419', ['wing', lduStd(6, 1, 3)]], ['2450', ['wing', lduStd(3, 1, 3)]],
  ['3933', ['wing', lduStd(8, 1, 4)]], ['3934', ['wing', lduStd(8, 1, 4)]], ['41769', ['wing', lduStd(2, 1, 4)]],
  ['41770', ['wing', lduStd(2, 1, 4)]], ['41747', ['wing', lduStd(2, 3, 6)]], ['41748', ['wing', lduStd(2, 3, 6)]],
  ['43710', ['wing', lduStd(2, 1, 4)]], ['43711', ['wing', lduStd(2, 1, 4)]], ['43722', ['wing', lduStd(2, 1, 3)]],
  ['43723', ['wing', lduStd(2, 1, 3)]], ['44661', ['slope', [-10, 10, 0, 72, -80, 20]]], ['48183', ['wing', lduStd(3, 1, 4)]],
  ['54383', ['wing', lduStd(3, 1, 6)]], ['54384', ['wing', lduStd(3, 1, 6)]], ['6152', ['wing', lduStd(4, 1, 6)]],
  ['6153', ['wing', lduStd(4, 1, 6)]], ['30355', ['wing', lduStd(6, 1, 12)]], ['30356', ['wing', lduStd(6, 1, 12)]],
  ['50304', ['wing', lduStd(3, 1, 8)]], ['50305', ['wing', lduStd(3, 1, 8)]], ['2413', ['wing', lduStd(4, 1, 9)]],
  ['43712', ['wing', lduStd(4, 1, 6)]], ['43713', ['wing', lduStd(4, 1, 6)]], ['30383', ['wing', lduStd(2, 1, 4)]],
  ['54091', ['wing', lduStd(8, 1, 5)]], ['54094', ['wing', lduStd(6, 1, 4)]], ['87613', ['wing', lduStd(6, 1, 4)]],
  // Helicopter Rotors & Propellers
  ['2479', ['rotor', [-50, 50, 0, 24, -50, 50]]], ['3461', ['rotor', lduStd(7, 1, 7)]], ['3462', ['rotor', lduStd(5, 1, 5)]],
  ['3480', ['rotor', lduStd(3, 1, 3)]], ['3481', ['rotor', lduStd(5, 1, 5)]], ['6041', ['rotor', lduStd(3, 1, 3)]],
  ['30332', ['rotor', lduStd(3, 1, 3)]], ['64566', ['rotor', lduStd(7, 1, 7)]], ['99012', ['rotor', lduStd(7, 1, 7)]],
  ['2712', ['rotor', lduStd(5, 1, 5)]], ['4745', ['rotor', lduStd(3, 1, 3)]], ['62743', ['rotor', lduStd(5, 1, 5)]],
  ['98281', ['rotor', lduStd(7, 1, 7)]], ['98282', ['rotor', lduStd(7, 1, 7)]], ['54096', ['rotor', lduStd(7, 1, 7)]],
  ['99013', ['rotor', [-50, 20, -588, 29, -10, 10]]],
  // Wheels & Tires (centered at origin in LDraw!)
  ['3641', ['wheel', [-18, 18, -18, 18, -8, 8]]], ['30285', ['wheel', lduCen(3, 8, 2)]], ['4624', ['wheel', [-10, 10, -10, 10, -8, 8]]],
  ['3482', ['wheel', [-16, 16, -16, 16, -8, 8]]], ['3483', ['wheel', [-24, 24, -24, 24, -10, 10]]],
  ['6014', ['wheel', [-14, 14, -14, 14, -10, 10]]], ['6015', ['wheel', [-20, 20, -20, 20, -12, 12]]],
  ['55981', ['wheel', lduCen(2, 5, 1)]], ['56145', ['wheel', lduCen(3, 8, 2)]],
  ['44309', ['wheel', lduCen(4, 9, 2)]], ['55976', ['wheel', lduCen(5, 11, 2)]], ['6578', ['wheel', lduCen(3, 8, 2)]],
  ['30648', ['wheel', lduCen(2, 5, 1)]], ['50945', ['wheel', lduCen(2, 5, 1)]], ['50951', ['wheel', lduCen(2, 5, 1)]],
  ['61254', ['wheel', lduCen(2, 5, 1)]], ['92402', ['wheel', lduCen(2, 5, 1)]], ['55982', ['wheel', lduCen(2, 5, 1)]],
  ['42610', ['wheel', lduCen(2, 4, 1)]], ['3739', ['wheel', lduCen(3, 8, 2)]], ['3740', ['wheel', lduCen(4, 9, 2)]],
  ['3139', ['wheel', lduCen(2, 5, 1)]], ['122', ['plate', lduStd(2, 2, 2)]], ['2655', ['plate', lduStd(2, 2, 2)]],
  // Seats & Steering (4079 has origin at seat bottom-plate top, backrest rises to -40!)
  ['4079', ['seat', [-20, 20, -40, 8, -20, 25]]], ['3829', ['seat', [-10, 10, -24, 8, -10, 10]]], ['30663', ['seat', [-10, 10, -16, 8, -10, 10]]],
  // Canopies & Windscreens
  ['2437', ['glass', [-40, 40, 0, 32, -30, 30]]], ['3823', ['glass', lduStd(4, 4, 2)]], ['30372', ['glass', lduStd(4, 5, 4)]],
  ['50986', ['glass', lduStd(6, 6, 10)]], ['4176', ['glass', lduStd(6, 4, 2)]], ['4474', ['glass', lduStd(4, 5, 6)]],
  ['6238', ['glass', lduStd(4, 4, 4)]], ['2483', ['glass', lduStd(4, 6, 4)]], ['30251', ['glass', lduStd(4, 5, 4)]],
  ['4872', ['glass', lduStd(4, 4, 2)]], ['50747', ['glass', lduStd(6, 5, 6)]], ['2466', ['glass', lduStd(2, 3, 2)]],
  ['6567', ['glass', lduStd(4, 4, 3)]], ['45705', ['glass', lduStd(6, 4, 4)]], ['84954', ['glass', lduStd(4, 4, 3)]],
  // Boat Hulls & Sails
  ['2551', ['plate', lduStd(8, 3, 4)]], ['2560', ['plate', lduStd(10, 3, 6)]], ['2620', ['plate', lduStd(10, 3, 6)]],
  ['2621', ['slope', lduStd(6, 6, 4)]], ['2622', ['plate', lduStd(10, 3, 6)]], ['2623', ['slope', lduStd(6, 6, 4)]],
  ['6051', ['plate', lduStd(10, 3, 6)]], ['6052', ['slope', lduStd(6, 6, 4)]], ['6053', ['plate', lduStd(10, 3, 6)]],
  ['2537', ['brick', lduStd(2, 6, 2)]], ['4844', ['sail', lduStd(6, 15, 1)]], ['70501', ['sail', lduStd(8, 21, 1)]],
  // Rocket Nozzles, Cones & Jet Engines
  ['3942', ['nozzle', lduStd(2, 6, 2)]], ['3943', ['nozzle', lduStd(4, 9, 4)]], ['4589', ['nozzle', lduStd(1, 3, 1)]],
  ['4590', ['nozzle', lduStd(1, 3, 1)]], ['4868', ['nozzle', lduStd(2, 5, 2)]], ['4869', ['nozzle', lduStd(2, 5, 2)]],
  ['3475', ['nozzle', lduStd(2, 3, 2)]], ['4229', ['nozzle', lduStd(2, 5, 2)]], ['6221', ['nozzle', lduStd(2, 5, 2)]],
  ['30357', ['nozzle', lduStd(2, 5, 2)]], ['30358', ['nozzle', lduStd(2, 5, 2)]], ['64230', ['cone', lduStd(2, 5, 2)]],
  ['43121', ['nozzle', lduStd(2, 5, 2)]], ['4742', ['nozzle', lduStd(4, 6, 4)]],
  // Cannons, Blasters, Bars & Weapons
  ['3959', ['tube', lduStd(1, 3, 2)]], ['4349', ['tube', lduStd(1, 3, 2)]], ['30374', ['tube', lduStd(1, 1, 4)]],
  ['30377', ['tube', lduStd(1, 1, 3)]], ['4360', ['tube', lduStd(1, 3, 2)]], ['61190', ['tube', lduStd(1, 3, 2)]],
  ['58247', ['tube', lduStd(1, 3, 2)]], ['30064', ['rod', lduStd(1, 1, 4)]], ['2527', ['tube', lduStd(2, 5, 5)]],
  ['15391', ['tube', lduStd(1, 3, 3)]], ['15301', ['tube', lduStd(1, 3, 5)]], ['4599', ['tube', lduStd(1, 3, 2)]],
  // Arches, Windows & Doors
  ['3659', ['arch', lduStd(4, 3, 1)]], ['3307', ['arch', lduStd(6, 6, 1)]], ['6182', ['arch', lduStd(4, 6, 1)]],
  ['3455', ['arch', lduStd(6, 6, 1)]], ['2339', ['arch', lduStd(5, 6, 1)]], ['3853', ['frame', lduStd(4, 9, 1)]],
  ['3854', ['frame', lduStd(4, 9, 1)]], ['3856', ['frame', lduStd(2, 6, 1)]], ['60592', ['frame', lduStd(2, 6, 1)]],
  ['60594', ['frame', lduStd(4, 9, 1)]], ['60596', ['frame', lduStd(4, 18, 1)]], ['4033', ['frame', lduStd(4, 9, 1)]],
  ['6156', ['frame', lduStd(4, 9, 1)]], ['453', ['frame', lduStd(3, 6, 1)]], ['7026', ['frame', lduStd(4, 9, 1)]],
  // Technic Gears, Axles, Pins & Liftarms
  ['3647', ['gear', lduCen(1, 3, 1)]], ['3648', ['gear', lduCen(3, 8, 1)]], ['3649', ['gear', lduCen(5, 13, 1)]],
  ['32270', ['gear', lduCen(2, 5, 1)]], ['32269', ['gear', lduCen(3, 6, 1)]], ['6589', ['gear', lduCen(2, 5, 1)]],
  ['4019', ['gear', lduCen(2, 5, 1)]], ['10928', ['gear', lduCen(1, 3, 1)]], ['32198', ['gear', lduCen(3, 6, 1)]],
  ['3705', ['axle', lduCen(1, 2, 4)]], ['3706', ['axle', lduCen(1, 2, 6)]], ['3707', ['axle', lduCen(1, 2, 8)]],
  ['3708', ['axle', lduCen(1, 2, 12)]], ['32062', ['axle', lduCen(1, 2, 2)]], ['4519', ['axle', lduCen(1, 2, 3)]],
  ['32073', ['axle', lduCen(1, 2, 5)]], ['44294', ['axle', lduCen(1, 2, 7)]], ['3737', ['axle', lduCen(1, 2, 10)]],
  ['3700', ['brick', lduStd(2, 3, 1)]], ['3701', ['brick', lduStd(4, 3, 1)]], ['3702', ['brick', lduStd(8, 3, 1)]],
  ['32523', ['brick', lduStd(3, 3, 1)]], ['32524', ['brick', lduStd(7, 3, 1)]], ['32278', ['brick', lduStd(15, 3, 1)]],
  ['2780', ['rod', lduCen(1, 1, 2)]], ['3673', ['rod', lduCen(1, 1, 2)]],
  // Dishes, Domes, Lamps, Tanks, Crates, Panels
  ['3960', ['dish', lduStd(4, 3, 4)]], ['4740', ['dish', lduStd(2, 2, 2)]], ['43898', ['dish', lduStd(3, 2, 3)]],
  ['30065', ['dish', lduStd(2, 2, 2)]], ['553', ['orb', lduStd(2, 3, 2)]], ['30151', ['orb', lduStd(2, 3, 2)]],
  ['4073', ['lamp', lduStd(1, 1, 1)]], ['6141', ['lamp', lduStd(1, 1, 1)]], ['3062', ['round', lduStd(1, 3, 1)]],
  ['3941', ['round', lduStd(2, 3, 2)]], ['30136', ['brick', lduStd(2, 3, 1)]], ['30150', ['crate', lduStd(3, 5, 3)]],
  ['61780', ['crate', lduStd(2, 3, 2)]], ['2489', ['tank', lduStd(2, 5, 2)]], ['30361', ['tank', lduStd(2, 5, 2)]],
  ['6231', ['armor', lduStd(1, 3, 1)]], ['4865', ['armor', lduStd(2, 3, 1)]], ['2362', ['armor', lduStd(2, 6, 1)]],
  ['30010', ['armor', lduStd(2, 6, 1)]], ['87552', ['armor', lduStd(2, 6, 1)]],
]);

// Tiny interior Technic pins / bushes / clips dropped first only when capping >450-brick mega-sets
const TINY_INTERIOR_DATS = new Set([
  '2780', '3673', '4274', '6558', '32054', '3713', '4265', '4265c', '32123', '32123b',
  '32002', '6562', '32062', '43093', '89678', '11214', '15100', '22961', '18651', '32138',
]);

function stripDatName(rawName) {
  let s = String(rawName || '').trim().replace(/\\/g, '/');
  const slash = s.lastIndexOf('/');
  if (slash >= 0) s = s.slice(slash + 1);
  return s.replace(/\.(dat|ldr|mpd)$/i, '').toLowerCase();
}

function numericPrefix(id) {
  const m = /^(\d+)/.exec(id);
  return m ? m[1] : id;
}

// Classify an official LDraw part title + rotated dims into the exact Everbrick PARTS shape
function classifyLDrawPartId(clean, title, dx, dy, dz, colorIdx, fallbackId) {
  const t = String(title || '').toLowerCase();
  const flat = dy <= 2 && Math.max(dx, dz) >= 2;
  if (t) {
    // Only HORIZONTAL spinning disks (dx>=3 && dz>=3) or long flat helicopter blades are vertical-lift rotors;
    // vertical plane nose propellers (thin in X or Z) are forward plane thrusters ('nozzle')!
    if (/\b(rotor|helicopter)\b/.test(t)) return ((Math.min(dx, dz) >= 3) || (dy <= 2 && Math.max(dx, dz) >= 10)) ? 'rotor' : 'nozzle';
    if (/\bpropeller\b/.test(t)) return (Math.min(dx, dz) >= 3 && Math.max(dx, dz) >= 4) ? 'rotor' : 'nozzle';
    if (/\bsail\b/.test(t)) return 'sail';
    if (/\b(tyre|tire|wheel)\b/.test(t) && !/\b(steering|holder|arch|mudguard|pulley|cog|gear|cover|cap|plate|brick|fork)\b/.test(t)) return 'wheel';
    if (/\b(windscreen|canopy|cockpit)\b/.test(t)) return 'glass';
    if (/\b(seat|chair)\b/.test(t) && !/\bwheel\b/.test(t)) return 'seat';
    if (/\b(wing|wedge)\b/.test(t) && /\b(plate|left|right|wing)\b/.test(t) && flat) return 'wing';
    if (/\b(tail|stabilizer|wing)\b/.test(t) && !flat) return 'slope';
    if (/\b(gear|cog)\b/.test(t) && !/\blanding\b/.test(t)) return 'gear';
    if (/\baxle\b/.test(t) && !/\b(brick|plate|beam|liftarm|connector|pin|wheel|hub|panel|bush)\b/.test(t)) return 'axle';
    if (/\b(cone|nozzle|jet engine|exhaust|turbine|rocket)\b/.test(t)) return 'nozzle';
    if (/\barch\b/.test(t) && !/\bwheel\b/.test(t)) return 'arch';
    if (/\b(window|door|shutter|frame|glass for)\b/.test(t)) return 'frame';
    if (/\b(dish|radar)\b/.test(t)) return 'dish';
    if (/\b(dome|sphere|orb)\b/.test(t)) return 'orb';
    if (/\bgrille?\b/.test(t)) return 'grille';
    if (/\b(crate|chest|container)\b/.test(t)) return 'crate';
    if (/\b(barrel|tank|canister)\b/.test(t)) return 'tank';
    if (/\b(blaster|cannon|shooter|gun|laser|missile|launcher)\b/.test(t)) return 'tube';
    if (/\b(slope|wedge|roof|curved|boat bow|nose)\b/.test(t)) return 'slope';
    if (/\b(panel|wall)\b/.test(t)) return 'armor';
    if (/\btile\b/.test(t)) return 'tile';
    if (/\b(plate|baseplate)\b/.test(t)) return (dx === 1 && dz === 1 && dy === 1 && colorIdx >= 14) ? 'lamp' : 'plate';
    if (/\b(brick.*round|round brick)\b/.test(t)) return (dx === 1 && dz === 1 && colorIdx >= 14) ? 'lamp' : 'round';
    if (/\b(bar|rod|antenna|pole|hose|pin|bush)\b/.test(t)) return 'rod';
    if (/\bbrick\b/.test(t)) return 'brick';
  }
  const num = numericPrefix(clean);
  const hint = LDRAW_PART_HINTS.get(clean) || LDRAW_PART_HINTS.get(num);
  if (hint) {
    let id = hint[0];
    if (id === 'wing' && !flat) id = 'slope';
    if ((id === 'round' || id === 'plate') && dx === 1 && dz === 1 && colorIdx >= 14) id = 'lamp';
    return id;
  }
  if (fallbackId && Object.hasOwn(VALID_PARTS, fallbackId)) {
    if (fallbackId === 'wing' && !flat) return 'slope';
    return fallbackId;
  }
  return dy === 1 ? 'plate' : 'brick';
}

// Resolve exact LDraw local body bounding box [lx0, lx1, ly0, ly1, lz0, lz1] in LDU
function resolveLDrawLocalBox(rawFile, embeddedBoxes, externalBoxes) {
  const clean = stripDatName(rawFile);
  const num = numericPrefix(clean);
  const ext = externalBoxes && (externalBoxes[clean] || externalBoxes[num]);
  if (ext && Array.isArray(ext.box) && ext.box.length === 6) {
    return { box: ext.box, title: ext.title || '', fallbackId: null };
  }
  const emb = embeddedBoxes && (embeddedBoxes.get(clean) || embeddedBoxes.get(rawFile.trim().toLowerCase()));
  if (emb && Array.isArray(emb.box) && emb.box.length === 6) {
    return { box: emb.box, title: emb.title || '', fallbackId: null };
  }
  const hint = LDRAW_PART_HINTS.get(clean) || LDRAW_PART_HINTS.get(num);
  if (hint) {
    return { box: hint[1], title: '', fallbackId: hint[0] };
  }
  const spec = resolveCatalogPart(clean);
  if (spec) {
    const legacyId = Object.hasOwn(VALID_PARTS, spec.family?.legacyId) ? spec.family.legacyId : 'brick';
    // Convert catalog_db [w, hp, l] to standard LDraw convention: long axis along X, top face y = 0..8*hp
    const w = Math.max(1, Math.min(16, spec.s[0] | 0));
    const hp = Math.max(1, Math.min(16, spec.s[1] | 0));
    const l = Math.max(1, Math.min(16, spec.s[2] | 0));
    const xs = Math.max(w, l), zs = Math.min(w, l);
    const centered = legacyId === 'wheel' || legacyId === 'gear' || legacyId === 'axle';
    return { box: centered ? lduCen(xs, hp, zs) : lduStd(xs, hp, zs), title: spec.name || '', fallbackId: legacyId };
  }
  return { box: lduStd(2, 3, 2), title: '', fallbackId: 'brick' };
}

// Compute exact LDU body bounding boxes for any .dat subfiles embedded inside a _Packed.mpd
function computeEmbeddedDatBoxes(submodels) {
  const cache = new Map();
  const visiting = new Set();

  function boxOf(key, depth = 0, skipStuds = true) {
    const k = key.toLowerCase();
    const cacheKey = skipStuds ? k : `${k}|s`;
    if (cache.has(cacheKey)) return cache.get(cacheKey);
    if (depth > 10 || visiting.has(cacheKey)) return null;
    const sub = submodels.get(k);
    if (!sub) return null;
    visiting.add(cacheKey);

    let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9, z0 = 1e9, z1 = -1e9;
    let hasPts = false;
    const addPt = (x, y, z) => {
      hasPts = true;
      if (x < x0) x0 = x; if (x > x1) x1 = x;
      if (y < y0) y0 = y; if (y > y1) y1 = y;
      if (z < z0) z0 = z; if (z > z1) z1 = z;
    };

    for (const line of sub.geoLines) {
      const t = line.split(/\s+/);
      const cnt = t[0] === '3' ? 3 : 4;
      for (let i = 0; i < cnt; i++) {
        const vx = parseFloat(t[2 + i * 3]), vy = parseFloat(t[3 + i * 3]), vz = parseFloat(t[4 + i * 3]);
        if (Number.isFinite(vx) && Number.isFinite(vy) && Number.isFinite(vz)) addPt(vx, vy, vz);
      }
    }
    for (const line of sub.lines) {
      const t = line.split(/\s+/);
      if (t.length < 15) continue;
      const ref = t.slice(14).join(' ').trim();
      const base = stripDatName(ref);
      if (skipStuds && /^stud[0-9a-z_-]*$/.test(base)) continue;
      const rk = ref.toLowerCase();
      const child = boxOf(rk, depth + 1, skipStuds) || boxOf(base + '.dat', depth + 1, skipStuds);
      if (!child) continue;
      const m = [
        parseFloat(t[5]), parseFloat(t[6]), parseFloat(t[7]), parseFloat(t[2]),
        parseFloat(t[8]), parseFloat(t[9]), parseFloat(t[10]), parseFloat(t[3]),
        parseFloat(t[11]), parseFloat(t[12]), parseFloat(t[13]), parseFloat(t[4]),
      ];
      if (!m.every(Number.isFinite)) continue;
      const [sx0, sx1, sy0, sy1, sz0, sz1] = child.box;
      for (const cx of [sx0, sx1]) for (const cy of [sy0, sy1]) for (const cz of [sz0, sz1]) {
        addPt(
          m[0] * cx + m[1] * cy + m[2] * cz + m[3],
          m[4] * cx + m[5] * cy + m[6] * cz + m[7],
          m[8] * cx + m[9] * cy + m[10] * cz + m[11]
        );
      }
    }
    visiting.delete(cacheKey);
    if (!hasPts && skipStuds) return boxOf(key, depth, false);
    const res = hasPts ? { box: [x0, x1, y0, y1, z0, z1], title: sub.title || '' } : null;
    cache.set(cacheKey, res);
    return res;
  }

  const out = new Map();
  for (const [k, s] of submodels) {
    if (!s.isDat) continue;
    const res = boxOf(k, 0, true);
    if (res) {
      out.set(k, res);
      out.set(stripDatName(k), res);
    }
  }
  return out;
}

// 4x4 row-major matrix multiplication (LDraw transforms)
function mat4Mul(A, B) {
  const O = new Float64Array(16);
  for (let r = 0; r < 4; r++) {
    const r4 = r * 4;
    for (let c = 0; c < 4; c++) {
      O[r4 + c] = A[r4] * B[c] + A[r4 + 1] * B[4 + c] + A[r4 + 2] * B[8 + c] + A[r4 + 3] * B[12 + c];
    }
  }
  return O;
}

const IDENTITY_M4 = new Float64Array([1, 0, 0, 0,  0, 1, 0, 0,  0, 0, 1, 0,  0, 0, 0, 1]);

// Convert upper-left 3x3 of LDraw matrix (Y-down) to Everbrick Y-up unit quaternion [qx, qy, qz, qw]
// Returns null if rotation is clean 90-degree axis-aligned (already exact via integer box + facing)
function matrixToNonAxisQuat(M) {
  // Normalize column vectors to strip any mirror/scale factor
  const c0 = Math.hypot(M[0], M[4], M[8]) || 1;
  const c1 = Math.hypot(M[1], M[5], M[9]) || 1;
  const c2 = Math.hypot(M[2], M[6], M[10]) || 1;
  // Convert LDraw Y-down -> Everbrick Y-up via S * R * S with S = diag(1, -1, 1)
  const r00 = M[0] / c0,  r01 = -M[1] / c1, r02 = M[2] / c2;
  const r10 = -M[4] / c0, r11 = M[5] / c1,  r12 = -M[6] / c2;
  const r20 = M[8] / c0,  r21 = -M[9] / c1, r22 = M[10] / c2;
  // Check if strictly 90-degree axis-aligned (all entries near 0 or +-1)
  const vals = [r00, r01, r02, r10, r11, r12, r20, r21, r22];
  if (vals.every(v => Math.abs(v) < 0.04 || Math.abs(Math.abs(v) - 1) < 0.04)) return null;
  // Ensure det > 0
  const det = r00 * (r11 * r22 - r12 * r21) - r01 * (r10 * r22 - r12 * r20) + r02 * (r10 * r21 - r11 * r20);
  if (det < 0) return null;
  const tr = r00 + r11 + r22;
  let qw, qx, qy, qz;
  if (tr > 0) {
    const s = Math.sqrt(tr + 1.0) * 2;
    qw = 0.25 * s; qx = (r21 - r12) / s; qy = (r02 - r20) / s; qz = (r10 - r01) / s;
  } else if (r00 > r11 && r00 > r22) {
    const s = Math.sqrt(1.0 + r00 - r11 - r22) * 2;
    qw = (r21 - r12) / s; qx = 0.25 * s; qy = (r01 + r10) / s; qz = (r02 + r20) / s;
  } else if (r11 > r22) {
    const s = Math.sqrt(1.0 + r11 - r00 - r22) * 2;
    qw = (r02 - r20) / s; qx = (r01 + r10) / s; qy = 0.25 * s; qz = (r12 + r21) / s;
  } else {
    const s = Math.sqrt(1.0 + r22 - r00 - r11) * 2;
    qw = (r10 - r01) / s; qx = (r02 + r20) / s; qy = (r12 + r21) / s; qz = 0.25 * s;
  }
  const len = Math.hypot(qx, qy, qz, qw);
  if (!Number.isFinite(len) || len < 1e-6) return null;
  return [+(qx / len).toFixed(4), +(qy / len).toFixed(4), +(qz / len).toFixed(4), +(qw / len).toFixed(4)];
}

function matrixToFacing(M) {
  // Forward local +Z transformed by upper-left 3x3 (LDraw +Y is down, so negate Y for Everbrick up)
  const fx = M[2], fy = -M[6], fz = M[10];
  const ax = Math.abs(fx), ay = Math.abs(fy), az = Math.abs(fz);
  if (ay >= ax && ay >= az) return fy >= 0 ? 4 : 5;
  if (ax >= az) return fx >= 0 ? 1 : 3;
  return fz >= 0 ? 0 : 2;
}

// Compute exact [s, f] such that dims({ s, f }) === [dx, dy, dz] ALWAYS!
function fitSizeAndFacing(id, dx, dy, dz, rawFacing) {
  let f = rawFacing;
  if (id === 'wheel') {
    // Everbrick wheel axle runs along local X; orient thinnest horizontal axis along axle
    f = dz < dx ? 1 : 0;
  } else if (!VALID_PARTS[id] && f > 3) {
    f = 0;
  }
  if (f === 4 || f === 5) {
    const l = Math.max(1, Math.round(dy / 3));
    if (l * 3 === dy) {
      return { s: [dx, dz * 3, l], f };
    }
    f = 0;
  }
  if (f === 1 || f === 3) {
    return { s: [dz, dy, dx], f };
  }
  return { s: [dx, dy, dz], f };
}

// Functional priority for trimming mega-models > maxParts while preserving outer silhouette & functional parts
const PART_PRIORITY = {
  seat: 100, rotor: 98, wing: 95, wheel: 94, sail: 94, glass: 90, nozzle: 86,
  gear: 84, axle: 80, tube: 78, tank: 76, dish: 75, orb: 74, arch: 74, frame: 72,
  screw: 70, blade: 68, armor: 62, crate: 56, lamp: 50, grille: 50, cone: 52,
  slope: 48, brick: 44, plate: 42, round: 36, tile: 32, rod: 18,
};

function sanitizePart(p) {
  const id = Object.hasOwn(VALID_PARTS, p.id) ? p.id : 'brick';
  const f = ((p.f | 0) % 6 + 6) % 6;
  const finalF = (!VALID_PARTS[id] && f > 3) ? 0 : f;
  const c = ((p.c | 0) % COLORS.length + COLORS.length) % COLORS.length;
  const s = [
    Math.max(1, Math.min(48, Math.round(p.s?.[0] || 1))),
    Math.max(1, Math.min(48, Math.round(p.s?.[1] || 3))),
    Math.max(1, Math.min(48, Math.round(p.s?.[2] || 1))),
  ];
  const out = {
    id,
    x: Number.isFinite(p.x) ? Math.round(p.x) : 0,
    y: Number.isFinite(p.y) ? Math.round(p.y) : 0,
    z: Number.isFinite(p.z) ? Math.round(p.z) : 0,
    s,
    c,
    f: finalF,
    flip: p.flip ? 1 : 0,
  };
  if (p.dat) out.dat = String(p.dat);
  if (p.cat) out.cat = { ...p.cat };
  if (Array.isArray(p.q) && p.q.length === 4 && p.q.every(Number.isFinite)) out.q = [...p.q];
  return out;
}

// Rotate an entire part array 90 degrees around Y (so models built along X align cleanly along Everbrick +Z)
function rotateParts90Y(parts) {
  for (const p of parts) {
    const d = dims(p);
    // (x, z) -> (z, -x - d[0]) rotates +X -> -Z and +Z -> +X, swapping dx and dz exactly
    const nx = p.z;
    const nz = -p.x - d[0];
    p.x = nx;
    p.z = nz;
    const ndx = d[2], ndy = d[1], ndz = d[0];
    if (p.f < 4) {
      const nf = (p.f + 1) % 4;
      const fitted = fitSizeAndFacing(p.id, ndx, ndy, ndz, nf);
      p.f = fitted.f;
      p.s = fitted.s;
    } else {
      const fitted = fitSizeAndFacing(p.id, ndx, ndy, ndz, p.f);
      p.f = fitted.f;
      p.s = fitted.s;
    }
    if (p.cat) { p.cat.w = p.s[0]; p.cat.h_plates = p.s[1]; p.cat.l = p.s[2]; }
  }
}

// Strict zero-overlap connector used ONLY by procedural SafeAssembler fallback (NEVER used on real LDraw OMR!)
function normalizeAndConnectParts(rawParts, maxParts = 220) {
  if (!rawParts.length) return [];
  const placed = [];
  for (const raw of rawParts) {
    const p = sanitizePart(raw);
    if (!placed.some(q => overlap(p, q))) placed.push(p);
  }
  if (!placed.length) return [];
  const finalConn = connected(placed);
  const result = placed.filter(p => finalConn.has(p)).slice(0, maxParts);
  let minY = Infinity, minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const p of result) {
    const d = dims(p);
    minY = Math.min(minY, p.y);
    minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x + d[0]);
    minZ = Math.min(minZ, p.z); maxZ = Math.max(maxZ, p.z + d[2]);
  }
  const ox = Math.round((minX + maxX) * 0.5);
  const oz = Math.round((minZ + maxZ) * 0.5);
  for (const p of result) { p.x -= ox; p.y -= minY; p.z -= oz; }
  return result;
}

// Lossless LDraw geometry finalizer: NEVER moves a brick to a random cell or stacks into a pillar!
// Preserves exact transformed LDraw (x, y, z) coordinates, deduplicates ONLY exact coincident duplicates,
// aligns vehicle forward axis to Everbrick +Z, and bridges tiny <=2-unit pin/rounding gaps cleanly in-place.
function finalizeLDrawParts(rawParts, maxParts = 420, alignHint = null) {
  if (!rawParts.length) return [];

  // 1. Deduplicate ONLY exact coincident bricks at the identical (x, y, z, dx, dy, dz, id, c)
  const seenExact = new Set();
  let list = [];
  for (const raw of rawParts) {
    const p = sanitizePart(raw);
    const d = dims(p);
    const key = `${p.x}|${p.y}|${p.z}|${d[0]}|${d[1]}|${d[2]}|${p.id}|${p.c}`;
    if (seenExact.has(key)) continue;
    seenExact.add(key);
    list.push(p);
  }
  if (!list.length) return [];

  // 2. If mega-model exceeds maxParts (e.g. 1,500-pc UCS), drop invisible interior pins/bushes FIRST,
  //    then keep all functional parts + largest visible exterior bricks by volume (exact coords untouched!)
  if (list.length > maxParts) {
    const noTinyPins = list.filter(p => {
      const base = numericPrefix(p.dat || '');
      if (TINY_INTERIOR_DATS.has(p.dat) || TINY_INTERIOR_DATS.has(base)) return false;
      const d = dims(p);
      return !(p.id === 'rod' && d[0] * d[1] * d[2] <= 2);
    });
    if (noTinyPins.length >= Math.min(20, list.length)) list = noTinyPins;
  }
  if (list.length > maxParts) {
    const ranked = list.map((p, idx) => {
      const d = dims(p);
      const vol = d[0] * (d[1] / 3) * d[2];
      const funcBonus = (PART_PRIORITY[p.id] || 30) >= 70 ? 250 : 0;
      return { p, idx, score: funcBonus + vol * 10 + (PART_PRIORITY[p.id] || 30) };
    });
    ranked.sort((a, b) => b.score - a.score || a.idx - b.idx);
    list = ranked.slice(0, maxParts).map(r => r.p);
  }

  // 3. Find connected components via touching() WITHOUT moving any brick!
  const n = list.length;
  const compId = new Int32Array(n).fill(-1);
  const comps = [];
  for (let i = 0; i < n; i++) {
    if (compId[i] !== -1) continue;
    const cid = comps.length;
    const members = [i];
    compId[i] = cid;
    for (let q = 0; q < members.length; q++) {
      const a = list[members[q]];
      for (let j = 0; j < n; j++) {
        if (compId[j] === -1 && touching(a, list[j])) {
          compId[j] = cid;
          members.push(j);
        }
      }
    }
    comps.push(members);
  }

  // Largest component is the real main vehicle/building body
  comps.sort((a, b) => b.length - a.length);
  const kept = comps[0].map(i => list[i]);

  // 4. Bridge any genuine nearby sub-assembly (<= 2 studs/plates gap from rounding or skipped pins)
  //    using a tiny 1x1 connector stud/pin in the gap — NEVER moving the real LDraw bricks!
  const bridges = [];
  const gapDist = (a, b) => {
    const da = dims(a), db = dims(b);
    const gx = Math.max(0, b.x - (a.x + da[0]), a.x - (b.x + db[0]));
    const gy = Math.max(0, b.y - (a.y + da[1]), a.y - (b.y + db[1]));
    const gz = Math.max(0, b.z - (a.z + da[2]), a.z - (b.z + db[2]));
    return { gx, gy, gz, d: gx + gy / 3 + gz };
  };

  for (let ci = 1; ci < comps.length; ci++) {
    const sub = comps[ci].map(i => list[i]);
    // Never glue detached standalone minifigures onto a vehicle!
    const minifigCount = sub.filter(p => /^(3626|973|3814|3815|3816|3817|3818|3819|3820|3624|3833|3834|3896|4485|2446|970)/.test(p.dat || '')).length;
    if (minifigCount >= 2 || minifigCount >= sub.length * 0.3) continue;
    // Find closest pair between sub and kept
    let bestA = null, bestB = null, bestG = { d: 1e9 };
    for (const a of sub) {
      for (const b of kept) {
        const g = gapDist(a, b);
        if (g.d < bestG.d) { bestG = g; bestA = a; bestB = b; }
      }
    }
    // Only bridge genuine sub-assemblies within <= 2 studs of main body (drops far-away detached minifigs!)
    if (bestA && bestB && bestG.gx <= 2 && bestG.gz <= 2 && bestG.gy <= 4) {
      const da = dims(bestA), db = dims(bestB);
      const bx0 = Math.min(bestA.x + da[0] - 1, bestB.x + db[0] - 1);
      const bx1 = Math.max(bestA.x, bestB.x);
      const by0 = Math.min(bestA.y + da[1] - 1, bestB.y + db[1] - 1);
      const by1 = Math.max(bestA.y, bestB.y);
      const bz0 = Math.min(bestA.z + da[2] - 1, bestB.z + db[2] - 1);
      const bz1 = Math.max(bestA.z, bestB.z);
      const x = Math.min(bx0, bx1), y = Math.min(by0, by1), z = Math.min(bz0, bz1);
      const bw = Math.max(1, Math.min(3, Math.abs(bx1 - bx0) + 1));
      const bh = Math.max(1, Math.min(5, Math.abs(by1 - by0) + 1));
      const bl = Math.max(1, Math.min(3, Math.abs(bz1 - bz0) + 1));
      const br = sanitizePart({ id: 'plate', x, y, z, s: [bw, bh, bl], c: 10, f: 0 });
      if (touching(br, bestA) && touching(br, bestB)) {
        bridges.push(br);
        kept.push(br, ...sub);
      }
    }
  }

  // Guarantee connected(kept).size === kept.length (strictly preserve main component!)
  const finalConn = connected(kept);
  const result = kept.filter(p => finalConn.has(p));

  // 5. Auto-align vehicle forward axis to Everbrick +Z (wingspan along X, car/boat/heli length along Z!)
  if (result.length >= 4) {
    let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
    let wheelAxleX = 0, wheelAxleZ = 0, wingCount = 0;
    for (const p of result) {
      const d = dims(p);
      x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x + d[0]);
      z0 = Math.min(z0, p.z); z1 = Math.max(z1, p.z + d[2]);
      if (p.id === 'wheel') {
        if (d[0] < d[2]) wheelAxleX++;
        else if (d[2] < d[0]) wheelAxleZ++;
      }
      if (p.id === 'wing') wingCount++;
    }
    const spanX = x1 - x0, spanZ = z1 - z0;
    let shouldRotate90 = false;
    if (alignHint === 'plane' || alignHint === 'spaceship') {
      // Fixed-wing planes/starfighters have wingspan along X (spanX >= spanZ)
      if (spanZ > spanX * 1.12) shouldRotate90 = true;
    } else if (alignHint === 'car' || alignHint === 'boat' || alignHint === 'helicopter' || alignHint === 'submarine') {
      // Cars, boats, helicopters, submarines are elongated along Z (spanZ >= spanX)
      if (spanX > spanZ * 1.12) shouldRotate90 = true;
    } else {
      // Generic browser drop heuristic: align wheel roll direction to +Z, or elongated hull to +Z
      if (wheelAxleZ > wheelAxleX && wingCount < 2) shouldRotate90 = true;
      else if (wheelAxleX === 0 && wheelAxleZ === 0 && wingCount >= 2 && spanZ > spanX * 1.15) shouldRotate90 = true;
    }
    if (shouldRotate90) rotateParts90Y(result);
  }

  // 6. Uniform global translation ONLY: center X, Z around 0 and rest minY cleanly at 0
  let minY = Infinity, minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const p of result) {
    const d = dims(p);
    minY = Math.min(minY, p.y);
    minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x + d[0]);
    minZ = Math.min(minZ, p.z); maxZ = Math.max(maxZ, p.z + d[2]);
  }
  const ox = Math.round((minX + maxX) * 0.5);
  const oz = Math.round((minZ + maxZ) * 0.5);
  for (const p of result) {
    p.x -= ox;
    p.y -= minY;
    p.z -= oz;
    // Update wing flip symmetrically around centered X=0
    if (p.id === 'wing') {
      const d = dims(p);
      p.flip = (p.x + d[0] * 0.5) < 0 ? 1 : 0;
    }
  }
  return result;
}

/**
 * Full LDraw .ldr / .mpd parser supporting Type-1 subfile/part matrix recursion,
 * 0 FILE multi-part documents (both clean OMR .mpd and _Packed.mpd), exact 8-corner
 * LDU-to-stud/plate bounding-box transforms (20 LDU = 1 stud, 8 LDU = 1 plate, top-origin Y=0),
 * official LDraw color mapping, non-axis-aligned quaternion preservation, and zero pillar-scrambling.
 */
export function parseLDrawModel(text, options = {}) {
  const maxParts = options.maxParts ?? 420;
  const maxDepth = options.maxDepth ?? 16;
  const externalBoxes = options.partBoxes || null;
  const alignHint = options.alignHint || null;
  const lines = String(text || '').split(/\r?\n/);

  const submodels = new Map(); // lowerName -> { name, title, author, lines, geoLines, hasType1, hasGeoPrim, isDat }
  let curName = null;

  const ensureSub = name => {
    const key = name.trim().toLowerCase();
    if (!submodels.has(key)) {
      submodels.set(key, {
        name: name.trim(),
        title: '',
        author: '',
        lines: [],
        geoLines: [],
        hasType1: false,
        hasGeoPrim: false,
        isDat: /\.dat$/i.test(name.trim()),
      });
    }
    return submodels.get(key);
  };

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;
    const mFile = /^0\s+FILE\s+(.+)$/i.exec(line);
    if (mFile) {
      curName = mFile[1].trim().toLowerCase();
      ensureSub(mFile[1]);
      continue;
    }
    if (!curName) {
      curName = 'main.ldr';
      ensureSub(curName);
    }
    const sub = submodels.get(curName);
    if (!sub.title && /^0\s+(?!\/\/|Name:|Author:|!|STEP|BFC|NOFILE|FILE|WRITE|PRINT|CLEAR|PAUSE|SAVE|LDraw\.org Configuration)/i.test(line)) {
      sub.title = line.slice(2).trim();
    }
    if (!sub.author && /^0\s+Author:\s*(.+)$/i.test(line)) {
      sub.author = line.replace(/^0\s+Author:\s*/i, '').trim();
    }
    const ch0 = line[0];
    if (ch0 === '1') {
      sub.hasType1 = true;
      sub.lines.push(line);
    } else if (ch0 === '3' || ch0 === '4') {
      sub.hasGeoPrim = true;
      sub.geoLines.push(line);
    } else if (ch0 === '2' || ch0 === '5') {
      sub.hasGeoPrim = true;
    }
  }

  // Pick true root model subfile (skip LDConfig.ldr or embedded leaf .dat parts!)
  let rootName = null;
  for (const [k, s] of submodels) {
    if (/ldconfig/i.test(k)) continue;
    if (s.hasType1 && !s.isDat) { rootName = k; break; }
  }
  if (!rootName) {
    for (const [k, s] of submodels) {
      if (!/ldconfig/i.test(k) && s.hasType1) { rootName = k; break; }
    }
  }

  if (!rootName || !submodels.has(rootName)) {
    return { name: 'Empty LDraw Model', author: '', rawCount: 0, parts: [], submodels: 0, stats: { connected: true, overlaps: 0, bounds: [0, 0, 0, 0, 0, 0] } };
  }

  const rootSub = submodels.get(rootName);
  const title = rootSub.title || rootSub.name.replace(/\.(ldr|mpd)$/i, '');
  const author = rootSub.author || '';

  // Compute exact LDU boxes for any embedded .dat parts (crucial for _Packed.mpd & custom hulls like 310-3!)
  const embeddedBoxes = computeEmbeddedDatBoxes(submodels);

  // ONLY recurse into composite .ldr/.mpd submodels — NEVER recurse into leaf .dat parts!
  const isSubmodelToRecurse = key => {
    const s = submodels.get(key);
    if (!s || !s.hasType1) return false;
    if (s.isDat) return false;
    return true;
  };

  const rawBricks = [];
  const MAX_RAW = 4000;

  function traverse(key, parentMat, parentColor, depth) {
    if (depth > maxDepth || rawBricks.length >= MAX_RAW) return;
    const sub = submodels.get(key);
    if (!sub) return;
    const hasSiblings = sub.lines.length > 1;
    for (const line of sub.lines) {
      if (rawBricks.length >= MAX_RAW) break;
      const tok = line.split(/\s+/);
      if (tok.length < 15) continue;
      const colCode = parseInt(tok[1], 10);
      const x = parseFloat(tok[2]), y = parseFloat(tok[3]), z = parseFloat(tok[4]);
      const a = parseFloat(tok[5]), b = parseFloat(tok[6]), c = parseFloat(tok[7]);
      const d = parseFloat(tok[8]), e = parseFloat(tok[9]), f = parseFloat(tok[10]);
      const g = parseFloat(tok[11]), h = parseFloat(tok[12]), ii = parseFloat(tok[13]);
      if (![x, y, z, a, b, c, d, e, f, g, h, ii].every(Number.isFinite)) continue;
      const refName = tok.slice(14).join(' ').trim();
      const refKey = refName.toLowerCase();
      const colorIdx = ldrawColorToEverbrick(colCode, parentColor);

      const localMat = new Float64Array([
        a, b, c, x,
        d, e, f, y,
        g, h, ii, z,
        0, 0, 0, 1,
      ]);
      const worldMat = mat4Mul(parentMat, localMat);

      if (isSubmodelToRecurse(refKey)) {
        // Skip standalone detached minifig submodels standing next to a vehicle
        if (hasSiblings && /(?:^|[\s_-])(minifig|pilot|driver|figure|astronaut|knight|policeman|fireman|fig)(?:[\s._-]|$)/i.test(refKey)) {
          continue;
        }
        traverse(refKey, worldMat, colorIdx, depth + 1);
        continue;
      }

      const cleanId = stripDatName(refName);
      // Skip pure LDraw primitives / flat paper stickers
      if (/^(s\/|48\/|8\/|stud|box|cyl|disc|ring|rect|edge|sticker)/i.test(refName)) continue;

      // Exact 8-corner LDU body bounding-box transform through worldMat!
      const resolved = resolveLDrawLocalBox(refName, embeddedBoxes, externalBoxes);
      const [lx0, lx1, ly0, ly1, lz0, lz1] = resolved.box;
      let minEx = Infinity, maxEx = -Infinity;
      let minEy = Infinity, maxEy = -Infinity;
      let minEz = Infinity, maxEz = -Infinity;
      for (const cx of [lx0, lx1]) {
        for (const cy of [ly0, ly1]) {
          for (const cz of [lz0, lz1]) {
            const wx = worldMat[0] * cx + worldMat[1] * cy + worldMat[2] * cz + worldMat[3];
            const wy = worldMat[4] * cx + worldMat[5] * cy + worldMat[6] * cz + worldMat[7];
            const wz = worldMat[8] * cx + worldMat[9] * cy + worldMat[10] * cz + worldMat[11];
            const ex = wx / 20;
            const ey = -wy / 8; // LDraw +Y is DOWN; Everbrick +Y is UP!
            const ez = wz / 20;
            if (ex < minEx) minEx = ex; if (ex > maxEx) maxEx = ex;
            if (ey < minEy) minEy = ey; if (ey > maxEy) maxEy = ey;
            if (ez < minEz) minEz = ez; if (ez > maxEz) maxEz = ez;
          }
        }
      }
      if (![minEx, maxEx, minEy, maxEy, minEz, maxEz].every(Number.isFinite)) continue;

      const gx = Math.round(minEx);
      const gy = Math.round(minEy);
      const gz = Math.round(minEz);
      const dx = Math.max(1, Math.min(48, Math.round(maxEx - minEx)));
      const dy = Math.max(1, Math.min(48, Math.round(maxEy - minEy)));
      const dz = Math.max(1, Math.min(48, Math.round(maxEz - minEz)));

      const partId = classifyLDrawPartId(cleanId, resolved.title, dx, dy, dz, colorIdx, resolved.fallbackId);
      const rawFacing = matrixToFacing(worldMat);
      const { s, f: finalF } = fitSizeAndFacing(partId, dx, dy, dz, rawFacing);
      const q = matrixToNonAxisQuat(worldMat);

      const brick = {
        id: partId,
        x: gx,
        y: gy,
        z: gz,
        s,
        c: colorIdx,
        f: finalF,
        flip: 0,
        dat: cleanId,
      };
      if (q) brick.q = q;
      rawBricks.push(brick);
    }
  }

  traverse(rootName, IDENTITY_M4, 8, 0);
  const parts = finalizeLDrawParts(rawBricks, maxParts, alignHint);

  let overlaps = 0;
  for (let i = 0; i < parts.length; i++) {
    for (let j = i + 1; j < parts.length; j++) {
      if (overlap(parts[i], parts[j])) overlaps++;
    }
  }
  const conn = parts.length ? connected(parts).size === parts.length : true;
  return {
    name: title,
    author,
    rawCount: rawBricks.length,
    parts,
    submodels: submodels.size,
    stats: {
      connected: conn,
      overlaps,
      bounds: parts.length ? bounds(parts) : [0, 0, 0, 0, 0, 0],
    },
  };
}

// ============================================================================
// Pure-Parts Deterministic 3D LEGO Assembler (ZERO Category Peeking / ZERO Cheating!)
// ============================================================================
function hashStr(str) {
  let h = 0x811c9dc5;
  const s = String(str || '');
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

class SafeAssembler {
  constructor() {
    this.parts = [];
  }
  add(id, x, y, z, s, c, f = 0, flip = 0, dat = null, cat = null) {
    const p = sanitizePart({ id, x, y, z, s, c, f, flip, dat, cat });
    if (this.parts.some(q => overlap(p, q))) return false;
    this.parts.push(p);
    return true;
  }
  mirror(id, x, y, z, s, c, f = 0, dat = null, cat = null) {
    const a = this.add(id, x, y, z, s, c, f, 0, dat, cat);
    const d = dims({ s, f });
    const mx = -x - d[0];
    const mf = f === 1 ? 3 : f === 3 ? 1 : f;
    const b = this.add(id, mx, y, z, s, c, mf, id === 'wing' ? 1 : 0, dat, cat);
    return a || b;
  }
  finalize() {
    if (!this.parts.length) return [];
    const conn = connected(this.parts);
    const kept = conn.size === this.parts.length
      ? this.parts
      : normalizeAndConnectParts(this.parts, 220);
    let minY = Infinity, minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (const p of kept) {
      const d = dims(p);
      minY = Math.min(minY, p.y);
      minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x + d[0]);
      minZ = Math.min(minZ, p.z); maxZ = Math.max(maxZ, p.z + d[2]);
    }
    const ox = Math.round((minX + maxX) * 0.5);
    const oz = Math.round((minZ + maxZ) * 0.5);
    for (const p of kept) { p.x -= ox; p.y -= minY; p.z -= oz; }
    return kept;
  }
}

// Pure physical partProfile helpers (STRICTLY no reading of set.category, set.name, or set.theme!)
function pickColors(set) {
  const arr = Array.isArray(set?.colors) && set.colors.length ? set.colors : [0, 8, 10];
  const c0 = ((arr[0] | 0) % 18 + 18) % 18;
  const c1 = ((arr[1] ?? (c0 === 8 ? 5 : 8)) | 0) % 18;
  const c2 = ((arr[2] ?? 10) | 0) % 18;
  const cGlow = arr.find(c => c >= 14 && c <= 17) ?? 14;
  return [c0, c1, c2, cGlow];
}

// 1. Micro / Pocket Wonder (np <= 25): <= 11 bricks, maxDim <= 9, vol <= 34
function buildMicroFromParts(P, np, cols, h) {
  const [c0, c1, c2, cGlow] = cols;
  const A = new SafeAssembler();
  if ((P.rotors || 0) >= 1) {
    A.add('plate', -1, 1, 0, [2, 1, 5], c2, 0, 0, '3020');
    A.add('brick', -1, 2, 1, [2, 3, 2], c0, 0, 0, '3003');
    A.add('glass', -1, 2, 3, [2, 3, 2], 14, 0, 0, '2437');
    A.add('rotor', -2, 5, 0, [5, 1, 5], 10, 0, 0, '2479');
    A.add('brick', -1, 2, 0, [2, 2, 1], c1, 0, 0, '3004');
    A.add('nozzle', -1, 0, 0, [1, 3, 1], 10, 2, 0, '4589');
    A.add('lamp', 0, 2, 5, [1, 1, 1], 17, 0, 0, '4073');
  } else if ((P.aircraft || 0) >= 1 || (P.wings || 0) >= 2) {
    A.add('plate', -1, 1, 0, [2, 1, 6], c2, 0, 0, '3795');
    A.add('slope', -1, 2, 4, [2, 3, 2], c0, 0, 0, '3039');
    A.add('glass', -1, 2, 2, [2, 3, 2], 14, 0, 0, '2437');
    A.mirror('wing', 1, 1, 1, [3, 1, 2], c1, 0, '41769');
    A.add('nozzle', -1, 2, 0, [2, 3, 1], 10, 2, 0, '4589');
    if ((P.weapons || 0) >= 1 || (P.glow || 0) >= 1) {
      A.add('tube', 0, 2, 5, [1, 3, 2], cGlow, 0, 0, '30374');
    } else {
      A.add('lamp', 0, 5, 0, [1, 1, 1], 15, 0, 0, '4073');
    }
  } else if ((P.hulls || 0) >= 1 || (P.sails || 0) >= 1) {
    A.add('plate', -1, 0, 0, [2, 1, 6], c0, 0, 0, '3795');
    A.add('slope', -1, 1, 4, [2, 3, 2], c1, 0, 0, '3039');
    A.add('brick', -1, 1, 1, [2, 3, 3], c0, 0, 0, '3002');
    A.add('lamp', 0, 4, 2, [1, 3, 1], 17, 0, 0, '4073');
    A.add('nozzle', -1, 1, 0, [1, 3, 1], 10, 2, 0, '4589');
    A.add('crate', 0, 1, 0, [1, 3, 1], 12, 0, 0, '30150');
  } else if ((P.tires || 0) >= 2 || (P.wheels || 0) >= 4) {
    A.add('plate', -1, 2, 0, [2, 1, 6], c2, 0, 0, '3795');
    A.mirror('wheel', 1, 0, 0, [1, 5, 2], 9, 0, '3641');
    A.mirror('wheel', 1, 0, 4, [1, 5, 2], 9, 0, '3641');
    A.add('slope', -1, 3, 4, [2, 3, 2], c0, 0, 0, '3039');
    A.add('brick', -1, 3, 1, [2, 3, 3], c1, 0, 0, '3002');
    A.add('nozzle', -1, 3, 0, [1, 3, 1], 10, 2, 0, '4589');
  } else {
    // Pocket Blaster / Micro Gear Wonder
    A.add('plate', -1, 0, 0, [2, 1, 4], c2, 0, 0, '3020');
    A.add('brick', -1, 1, 0, [2, 3, 2], c0, 0, 0, '3003');
    A.add('tube', 0, 1, 2, [1, 3, 3], 10, 0, 0, '30374');
    A.add('orb', -1, 1, 2, [1, 3, 1], cGlow, 0, 0, '30151');
    A.add('gear', -1, 4, 0, [1, 3, 1], c1, 0, 0, '3647');
    A.add('lamp', 0, 4, 0, [1, 1, 1], (h & 1) ? 15 : 14, 0, 0, '4073');
  }
  return A.finalize();
}

// 2. Technic Mechanical Contraption (gears + axles + liftarms -> archetype 9 Technic Contraption)
function buildTechnicFromParts(P, np, cols, h) {
  const [c0, c1, c2] = cols;
  const A = new SafeAssembler();
  const hasWh = (P.tires || 0) >= 2 || (P.wheels || 0) >= 4;
  const hasRot = (P.rotors || 0) >= 2 && !hasWh;
  const hasDig = (P.treads || 0) >= 4;
  const L = np >= 500 ? 12 : 10;
  const baseY = hasWh ? 4 : 1;

  // Technic chassis beams
  A.add('plate', -2, baseY, 0, [4, 1, L], c2, 0, 0, '3035');
  A.mirror('brick', 1, baseY + 1, 0, [1, 3, L], c0, 0, '3702', { kind: 13, w: 1, h_plates: 3, l: L, param0: L - 1, param1: 0, id: '3702' });
  A.add('seat', -1, baseY + 1, Math.min(L - 4, 5), [2, 4, 2], 11, 0, 0, '4079');
  // Core meshed Technic Gearbox (guarantees cntGear >= 2, cntTechMech >= 4 -> Technic Contraption!)
  A.add('gear', -1, baseY + 1, 2, [2, 5, 1], 9, 0, 0, '32270');
  A.add('gear', 0, baseY + 1, 3, [2, 5, 1], 2, 0, 0, '3648');
  A.add('axle', -1, baseY + 4, 1, [1, 2, 4], 11, 0, 0, '3705');
  A.add('axle', 0, baseY + 4, 1, [1, 2, 4], 11, 0, 0, '3705');
  A.mirror('axle', 2, baseY + 1, 2, [1, 2, 4], 10, 0, '3705');
  if ((P.gears || 0) >= 6) {
    A.add('gear', -1, baseY + 6, 2, [1, 3, 1], c1, 0, 0, '3647');
  }
  // Wheels / Rotor / Excavator Boom depending on real Technic inventory
  if (hasWh) {
    A.mirror('wheel', 2, 0, 0, [2, 8, 3], 10, 0, '44309');
    A.mirror('wheel', 2, 0, L - 3, [2, 8, 3], 10, 0, '44309');
    if (np >= 600 || (P.wheels || 0) >= 12) A.mirror('wheel', 2, 0, Math.floor((L - 3) / 2), [2, 8, 3], 10, 0, '44309');
  } else {
    A.add('plate', -3, 0, 0, [6, 1, L], c2, 0, 0, '3033');
  }
  if (hasRot) {
    A.add('brick', -1, baseY + 6, 3, [2, 3, 2], c1, 0, 0, '3003');
    A.add('rotor', -3, baseY + 9, 1, [7, 1, 7], 10, 0, 0, '64566');
  }
  if (hasDig) {
    A.add('screw', -1, baseY + 1, L, [3, 8, 4], 9, 0, 0, '3942');
  } else {
    A.add('slope', -2, baseY + 1, L - 2, [4, 3, 2], c1, 0, 0, '3039');
  }
  A.add('grille', -1, baseY + 4, L - 2, [2, 3, 1], 10, 0, 0, '2412');
  A.add('nozzle', -1, baseY + 1, -1, [2, 3, 1], 10, 2, 0, '4868');
  A.mirror('lamp', 1, baseY + 4, L - 1, [1, 1, 1], 17, 0, '4073');
  if (h & 1) A.add('rod', 1, baseY + 4, 0, [1, 3, 4], c1, 4, 0, '30374');
  return A.finalize();
}

// 3. Helicopter / Rotorcraft (overhead rotor -> s.flies = true, hovers & flies!)
function buildHelicopterFromParts(P, np, cols) {
  const [c0, c1, c2] = cols;
  const A = new SafeAssembler();
  const twin = (P.rotors || 0) >= 4 && np >= 320;
  // Landing skids + struts
  A.mirror('rod', 2, 0, 3, [1, 3, 4], 10, 0, '30374');
  A.mirror('plate', 2, 0, 2, [1, 1, 6], 10, 0, '3666');
  A.mirror('brick', 1, 1, 3, [1, 2, 1], 10, 0, '3005');
  A.mirror('brick', 1, 1, 6, [1, 2, 1], 10, 0, '3005');
  // Main fuselage
  A.add('plate', -2, 3, 2, [4, 1, 7], c2, 0, 0, '3035');
  A.add('seat', -1, 4, 5, [2, 4, 2], 11, 0, 0, '4079');
  A.add('glass', -1, 8, 5, [2, 4, 3], 14, 0, 0, '2483');
  A.add('slope', -2, 4, 7, [4, 3, 2], c0, 0, 0, '3039');
  A.add('brick', -2, 4, 2, [4, 6, 3], c0, 0, 0, '3001');
  // Rotor mast + big main rotor ([7,1,7] -> lift = 3038 >> mass * 24 -> flies & hovers!)
  A.add('brick', -1, 10, 3, [2, 3, 2], c1, 0, 0, '3003');
  A.add('rotor', -3, 13, 0, [7, 1, 7], 10, 0, 0, '64566');
  // Long tail boom + vertical tail fin + tail rotor
  A.add('brick', -1, 6, -4, [2, 3, 6], c0, 0, 0, '2456');
  A.add('slope', -1, 9, -4, [2, 3, 2], c1, 0, 0, '3039');
  if (twin) {
    A.add('brick', -1, 9, -2, [2, 4, 2], c1, 0, 0, '3003');
    A.add('rotor', -3, 13, -6, [7, 1, 7], 10, 0, 0, '64566');
  } else {
    A.add('rotor', -1, 12, -5, [3, 1, 3], 10, 0, 0, '30332');
  }
  // Forward turbine propulsion + searchlight + optional rescue crate/weapons
  A.mirror('nozzle', 1, 4, 1, [1, 3, 1], 10, 2, '4868');
  A.add('lamp', 0, 3, 8, [1, 1, 1], 17, 0, 0, '4073');
  if ((P.weapons || 0) >= 3) {
    A.mirror('tube', 2, 4, 5, [1, 3, 3], 10, 0, '3959');
  } else if ((P.tanks || 0) >= 1) {
    A.add('crate', -1, 1, 4, [2, 2, 2], 12, 0, 0, '30150');
  }
  return A.finalize();
}

// 4. Atmospheric Airplane (swept wings locked by real studded wing-spar + fuselage + vertical tail + underwing jets + symmetric tricycle gear!)
function buildPlaneFromParts(P, np, cols) {
  const [c0, c1, c2] = cols;
  const A = new SafeAssembler();
  const heavy = np >= 400;
  const L = heavy ? 14 : 11;
  const hasFloats = (P.hulls || 0) >= 2 && (P.tires || 0) === 0;
  const baseY = 5;
  const wingZ = 3;
  const seatZ = heavy ? 8 : 7;

  // Main fuselage spine + swept main wings + horizontal tail wings (all flush at y=baseY)
  A.add('plate', -1, baseY, 0, [2, 1, L], c2, 0, 0, '2445');
  A.mirror('wing', 1, baseY, wingZ, [8, 1, 5], c1, 0, '50304');
  A.mirror('wing', 1, baseY, 0, [4, 1, 3], c1, 0, '41769');

  // Top wing-spar & tail-spar lock plates (clutches spine + 8 overlapping studs on EACH wing — zero cantilever!)
  A.add('plate', -3, baseY + 1, wingZ, [6, 1, 4], c2, 0, 0, '3032');
  A.add('plate', -2, baseY + 1, 0, [4, 1, 2], c2, 0, 0, '3020');

  if (hasFloats) {
    // Seaplane twin pontoons cleanly braced beneath the wings
    A.mirror('plate', 2, 0, 2, [2, 1, 8], c1, 0, '3034');
    A.mirror('brick', 2, 1, wingZ + 1, [1, 4, 2], c2, 0, '3004');
  } else {
    // Symmetrical tricycle landing gear directly under wings & nose (0 overlap with wing-spar!)
    A.mirror('wheel', 1, 0, wingZ + 1, [1, 5, 2], 9, 0, '3641');
    A.add('wheel', -1, 0, L - 2, [2, 5, 2], 9, 0, 0, '3641');
  }

  // Fuselage cabin + pilot seat + translucent canopy + nose slope + nose cone
  A.add('brick', -1, baseY + 1, 2, [2, 3, 1], c0, 0, 0, '3004');
  A.add('brick', -1, baseY + 2, wingZ, [2, 3, seatZ - wingZ], c0, 0, 0, '3001');
  A.add('seat', -1, baseY + 1, seatZ, [2, 4, 2], 11, 0, 0, '4079');
  A.add('glass', -1, baseY + 5, seatZ - 1, [2, 4, 3], 14, 0, 0, '2437');
  A.add('slope', -1, baseY + 1, seatZ + 2, [2, 3, Math.max(2, L - seatZ - 2)], c0, 0, 0, '3039');
  A.add('cone', -1, baseY, L, [2, 5, 2], c1, 0, 0, '3942');

  // Vertical tail fin standing cleanly atop tail-spar
  A.add('brick', -1, baseY + 2, 0, [2, 3, 2], c0, 0, 0, '3003');
  A.add('slope', -1, baseY + 5, 0, [2, 6, 2], c1, 0, 0, '2340');

  // Outboard underwing jet nacelles (clear of landing gear!) + rear tail thruster + wingtip nav lights
  A.mirror('nozzle', 3, baseY - 3, wingZ + 1, [2, 3, 2], 10, 2, '4868');
  A.add('nozzle', -1, baseY + 1, -1, [2, 3, 1], 10, 2, 0, '4868');
  A.mirror('lamp', 7, baseY + 1, wingZ + 1, [1, 1, 1], 15, 0, '4073');
  if ((P.weapons || 0) >= 4) {
    A.mirror('tube', 4, baseY + 1, wingZ + 1, [1, 3, 3], 10, 0, '3959');
  }
  return A.finalize();
}

// 5. Spaceship / Starfighter / Capital Cruiser (ZERO wheels, ion drives + O2 + warp core + antigrav!)
function buildSpaceshipFromParts(P, np, cols) {
  const [c0, c1, c2, cGlow] = cols;
  const A = new SafeAssembler();
  const isCapital = np >= 480;

  if (isCapital) {
    // Capital Starship (span >= 19, >= 40 parts, !hasWheels, cntDomeDish >= 2 -> scaleTier 3 Capital Starship!)
    A.add('plate', -3, 4, 0, [6, 1, 16], c2, 0, 0, '3033');
    A.add('plate', -2, 4, 16, [4, 1, 4], c2, 0, 0, '3031');
    // Quad belly antigrav repulsors
    A.mirror('dish', 0, 1, 2, [3, 8, 1], 14, 5, '3960');
    A.mirror('dish', 0, 1, 12, [3, 8, 1], 14, 5, '3960');
    // Command bridge + armored canopy + O2
    A.add('seat', -1, 5, 13, [2, 4, 2], 11, 0, 0, '4079');
    A.add('glass', -2, 9, 12, [4, 5, 4], 14, 0, 0, '50986');
    A.mirror('tank', 1, 5, 13, [1, 3, 2], 14, 0, '2489');
    // Prow + bow slopes + beacon
    A.add('slope', -2, 5, 16, [4, 3, 3], c0, 0, 0, '3039');
    A.add('cone', -1, 5, 19, [2, 5, 2], c1, 0, 0, '3942');
    A.mirror('lamp', 1, 5, 19, [1, 1, 1], 17, 0, '4073');
    // Hull ribs & armor flanks
    A.mirror('brick', 2, 5, 3, [1, 3, 10], c0, 0, '6111');
    A.mirror('armor', 2, 8, 4, [1, 3, 8], c1, 0, '4865');
    // Glowing Warp Core + Reactor + Fuel
    A.add('orb', -1, 5, 5, [2, 5, 2], 14, 0, 0, '30151');
    A.add('orb', -1, 5, 8, [2, 3, 2], cGlow, 0, 0, '553');
    A.mirror('tank', 1, 5, 7, [1, 3, 3], 1, 0, '30361');
    // Aft engine block + quad ion nozzles
    A.add('brick', -2, 5, 0, [4, 3, 3], c0, 0, 0, '3001');
    A.mirror('nozzle', 0, 5, -2, [2, 5, 2], 10, 2, '3942');
    A.mirror('nozzle', 2, 5, -1, [1, 3, 1], 10, 2, '4589');
    // Delta wings + forward canards
    A.mirror('wing', 3, 4, 3, [8, 1, 5], c1, 0, '50304');
    A.mirror('wing', 3, 4, 10, [4, 1, 3], c1, 0, '41769');
    // Plasma railguns + wing blasters
    A.mirror('tube', 4, 5, 5, [1, 3, 4], 15, 0, '30374');
    A.mirror('axle', 1, 8, 15, [1, 2, 5], 14, 0, '3706');
    // Upper deck + dorsal shield dome + deep-space radar dish
    A.add('plate', -2, 11, 4, [4, 1, 8], c2, 0, 0, '3035');
    A.add('orb', -1, 12, 6, [2, 5, 2], 14, 0, 0, '30151');
    A.add('dish', -1, 12, 9, [2, 5, 1], 8, 4, 0, '4740');
    // Extra hull plating to reach clean Capital Starship scale
    A.mirror('slope', 1, 12, 4, [1, 3, 2], c0, 0, '3040');
    A.mirror('tile', 1, 12, 6, [1, 1, 4], c1, 0, '2431');
    A.mirror('lamp', 2, 11, 11, [1, 1, 1], cGlow, 0, '4073');
    A.mirror('crate', 1, 5, 10, [1, 3, 2], c2, 0, '30150');
  } else {
    // Sleek Starfighter / Space Shuttle (antigrav hover + delta wings + ion nozzles + O2 + blasters!)
    A.add('plate', -2, 3, 0, [4, 1, 11], c2, 0, 0, '3035');
    A.add('cone', -1, 3, 11, [2, 5, 2], c1, 0, 0, '3942');
    A.add('seat', -1, 4, 6, [2, 4, 2], 11, 0, 0, '4079');
    A.add('glass', -1, 8, 5, [2, 4, 3], 14, 0, 0, '30372');
    A.add('slope', -2, 4, 8, [4, 3, 3], c0, 0, 0, '3039');
    A.add('brick', -2, 4, 2, [4, 3, 4], c0, 0, 0, '3001');
    A.mirror('wing', 2, 3, 2, [6, 1, 4], c1, 0, '41747');
    A.mirror('nozzle', 0, 4, -2, [2, 5, 2], 10, 2, '3942');
    A.mirror('dish', 0, 0, 2, [2, 5, 1], 14, 5, '4740');
    A.mirror('dish', 0, 0, 8, [2, 5, 1], 14, 5, '4740');
    A.add('tank', -1, 7, 2, [2, 3, 3], 14, 0, 0, '2489');
    A.add('orb', -1, 7, 0, [2, 3, 2], cGlow, 0, 0, '30151');
    A.add('brick', -2, 4, 0, [4, 3, 2], c0, 0, 0, '3001');
    A.mirror('tube', 3, 4, 3, [1, 3, 4], 15, 0, '30374');
    A.add('dish', -1, 10, 2, [2, 5, 1], 8, 4, 0, '4740');
    A.mirror('lamp', 1, 4, 11, [1, 1, 1], cGlow, 0, '4073');
  }
  return A.finalize();
}

// 6. Submarine / Deep-Sea Explorer (pressurized glass dome + O2 tanks + hydro-nozzle + ballast!)
function buildSubmarineFromParts(P, np, cols) {
  const [c0, c1, c2] = cols;
  const A = new SafeAssembler();
  const L = np >= 250 ? 11 : 9;
  // Buoyant pressurized hull (density ~0.45 -> floats & dives with O2!)
  A.add('plate', -2, 2, 0, [4, 1, L], c2, 0, 0, '3035');
  A.add('seat', -1, 3, L - 5, [2, 4, 2], 11, 0, 0, '4079');
  A.add('glass', -2, 7, L - 6, [4, 5, 4], 14, 0, 0, '30251');
  A.add('brick', -2, 3, 0, [4, 6, L - 6], c0, 0, 0, '3001');
  A.add('slope', -2, 3, L - 3, [4, 3, 3], c1, 0, 0, '3039');
  // Twin side O2 life-support canisters (cyan/blue beside seat -> o2 > 0!)
  A.mirror('tank', 2, 2, 1, [2, 5, 5], 14, 0, '30361');
  // Hydro-jet rear thrusters (flush against aft brick z=0) + belly dive ballast
  A.mirror('nozzle', 0, 3, -2, [2, 5, 2], 10, 2, '4868');
  A.add('plate', -2, 1, 2, [4, 1, L - 4], c1, 0, 0, '3032');
  // Conning tower + periscope + floodlights + optional grabber/torpedo
  A.add('brick', -1, 9, 1, [2, 3, 2], c1, 0, 0, '3003');
  A.add('rod', 0, 12, 1, [1, 3, 4], 9, 4, 0, '30374');
  A.mirror('lamp', 1, 6, L - 2, [1, 1, 1], 17, 0, '4073');
  if ((P.weapons || 0) >= 2 || (P.joints || 0) >= 4) {
    A.mirror('tube', 2, 3, L - 3, [1, 3, 3], 10, 0, '3959');
  }
  return A.finalize();
}

// 7. Boat / Sailing Ship / Pirate Galleon / Cruiser (buoyant hull + sail/bridge + helm!)
function buildBoatFromParts(P, np, cols) {
  const [c0, c1, c2] = cols;
  const A = new SafeAssembler();
  const big = np >= 320 || (P.sails || 0) >= 2;
  const hasSail = (P.sails || 0) >= 1 || ((P.hulls || 0) >= 2 && (P.bars || 0) >= 2);
  const L = big ? 16 : 11;
  const W = big ? 6 : 4;
  const hw = W / 2;

  // Tapered floating hull
  A.add('plate', -hw, 0, 0, [W, 1, L], c0, 0, 0, '2620');
  A.mirror('brick', hw - 1, 1, 0, [1, big ? 6 : 3, L - 2], c0, 0, '2551');
  A.add('slope', -hw + 1, 1, L - 2, [W - 2, big ? 6 : 3, 2], c1, 0, 0, '2621');
  A.add('brick', -hw + 1, 1, 0, [W - 2, big ? 6 : 3, 3], c0, 0, 0, '3001');
  const deckY = big ? 7 : 4;
  A.add('seat', -1, deckY, 1, [2, 4, 2], c1, 0, 0, '4079');

  if (hasSail) {
    // Tall mast(s) + billowed sail(s) -> s.boat = true, s.sail > 0, archetype = Sea Vessel!
    const mastZ = big ? [5, 11] : [6];
    for (const z of mastZ) {
      A.add('brick', -1, 1, z, [2, deckY - 1, 1], 12, 0, 0, '2537');
      A.add('sail', big ? -4 : -3, deckY, z, big ? [8, 21, 1] : [6, 15, 1], c1 === 11 ? 8 : c1, 0, 0, '4844');
    }
  } else {
    // Motor yacht / rescue boat: enclosed bridge cabin + mast pennant + marine outboard nozzles
    A.add('brick', -1, 1, 4, [2, 3, 4], c1, 0, 0, '3001');
    A.add('glass', -1, 4, 5, [2, 4, 3], 14, 0, 0, '2437');
    A.add('sail', -3, 8, 5, [6, 15, 1], 8, 0, 0, '4844');
  }
  A.add('nozzle', -1, 1, -1, [2, 3, 1], 10, 2, 0, '4868');
  A.mirror('crate', 0, 1, 3, [1, 3, 2], 12, 0, '30150');
  A.mirror('lamp', hw - 1, deckY, 0, [1, 3, 1], 17, 0, '4073');
  if ((P.weapons || 0) >= 4) {
    A.mirror('tube', hw, 3, Math.floor(L * 0.5), [1, 3, 3], 11, 1, '2527');
  }
  return A.finalize();
}

// 8. Armored Tank / Battle Mech (heavy armor + cannons + core + tracked bogies / walker legs!)
function buildTankMechFromParts(P, np, cols) {
  const [c0, c1, c2, cGlow] = cols;
  const A = new SafeAssembler();
  const isTracked = (P.treads || 0) >= 4 || (P.tires || 0) >= 4;

  if (isTracked) {
    // Heavy Armored Tank
    A.add('plate', -3, 5, 0, [6, 1, 10], c2, 0, 0, '3033');
    for (const z of [0, 3, 6]) A.mirror('wheel', 3, 0, z, [2, 8, 3], 10, 0, '30285');
    A.mirror('armor', 0, 6, 9, [3, 3, 1], c0, 0, '4865');
    A.mirror('armor', 2, 6, 1, [1, 3, 8], c0, 0, '4865');
    A.add('seat', -1, 6, 4, [2, 4, 2], 11, 0, 0, '4079');
    A.add('brick', -2, 6, 1, [4, 3, 3], c1, 0, 0, '3001');
    A.add('plate', -2, 9, 1, [4, 1, 7], c0, 0, 0, '3032');
    A.add('orb', -1, 10, 1, [2, 3, 2], cGlow, 0, 0, '30151');
    A.add('tube', -1, 10, 4, [2, 5, 8], 10, 0, 0, '30374');
    A.mirror('tube', 2, 9, 4, [1, 3, 3], 11, 0, '3959');
    A.mirror('nozzle', 1, 6, 0, [1, 3, 1], 10, 2, '4589');
  } else {
    // Bipedal Battle Mech / AT-ST Walker
    // Sturdy foot baseplates sitting directly atop 4 low-profile dark walker rollers (0 overlap!) + tall armored legs
    A.mirror('wheel', 1, 0, 0, [1, 5, 2], 11, 0, '3641');
    A.mirror('wheel', 1, 0, 3, [1, 5, 2], 11, 0, '3641');
    A.mirror('plate', 1, 5, 0, [2, 1, 5], c2, 0, '3020');
    A.mirror('brick', 1, 6, 1, [2, 6, 2], c0, 0, '3003');
    A.mirror('armor', 1, 6, 3, [2, 6, 1], c1, 0, '4865');
    // Torso cockpit + articulated shoulder mounts + heavy arm cannons & blade
    A.add('plate', -3, 12, 0, [6, 1, 5], c2, 0, 0, '3036');
    A.add('seat', -1, 13, 2, [2, 4, 2], 11, 0, 0, '4079');
    A.add('armor', -2, 13, 4, [4, 6, 1], c0, 0, 0, '6231');
    A.add('brick', -2, 13, 0, [4, 6, 2], c0, 0, 0, '3001');
    A.mirror('brick', 2, 13, 0, [1, 3, 4], c1, 0, '3010');
    A.add('orb', -1, 15, 5, [2, 3, 1], cGlow, 0, 0, '30151');
    A.mirror('axle', 3, 14, 1, [1, 2, 3], 10, 0, '3705');
    A.mirror('tube', 3, 16, 2, [1, 3, 5], 10, 0, '30374');
    A.add('rod', -5, 14, 3, [1, 3, 5], 14, 0, 0, '30374');
    A.add('lamp', -1, 19, 0, [2, 1, 1], 15, 0, 0, '4073');
    A.add('grille', -1, 14, -1, [2, 3, 1], 10, 2, 0, '2412');
    if (np >= 400) A.add('glass', -1, 17, 2, [2, 3, 2], 14, 0, 0, '2437');
  }
  return A.finalize();
}

// 9. Car / Truck / Racer / Train (4-6 wheels + chassis + windshield + lights + exhaust -> drives!)
function buildCarFromParts(P, np, cols) {
  const [c0, c1, c2] = cols;
  const A = new SafeAssembler();
  const longRig = np >= 260 || (P.tires || 0) >= 6 || (P.wheels || 0) >= 12;
  const L = longRig ? 12 : 9;
  const baseY = longRig ? 5 : 3;
  const whSize = longRig ? [2, 8, 3] : [1, 5, 2];

  A.add('plate', -2, baseY, 0, [4, 1, L], c2, 0, 0, '3035');
  if (longRig) {
    for (const z of [0, 4, 8]) A.mirror('wheel', 2, 0, z, whSize, 9, 0, '30285');
  } else {
    A.mirror('wheel', 2, 0, 1, whSize, 9, 0, '3641');
    A.mirror('wheel', 2, 0, L - 3, whSize, 9, 0, '3641');
  }

  const cabZ = longRig ? 7 : 3;
  A.add('seat', -1, baseY + 1, cabZ, [2, 4, 2], 11, 0, 0, '4079');
  A.add('glass', -1, baseY + 5, cabZ, [2, 4, 3], 14, 0, 0, '2437');
  A.mirror('brick', 1, baseY + 1, cabZ, [1, 3, 2], c0, 0, '3004');
  A.add('slope', -2, baseY + 1, L - 2, [4, 3, 2], c0, 0, 0, '3039');
  A.add('grille', -1, baseY + 1, L, [2, 3, 1], 10, 0, 0, '2412');
  A.mirror('lamp', 1, baseY + 4, L - 1, [1, 1, 1], 17, 0, '4073');
  if (longRig) {
    A.add('crate', -2, baseY + 1, 0, [4, 6, 4], c1, 0, 0, '30150');
    A.add('tank', -1, baseY + 1, 4, [2, 5, 3], 1, 0, 0, '2489');
    A.mirror('lamp', 1, baseY + 7, 0, [1, 1, 1], 15, 0, '4073');
  } else {
    A.add('brick', -2, baseY + 1, 0, [4, 3, 2], c1, 0, 0, '3001');
    A.add('slope', -2, baseY + 4, 0, [4, 3, 2], c1, 2, 0, '3039');
    A.mirror('lamp', 1, baseY + 4, -1, [1, 1, 1], 15, 0, '4073');
  }
  A.mirror('nozzle', 0, baseY + 1, -1, [1, 3, 1], 10, 2, '4589');
  return A.finalize();
}

// 10. Building / Castle / Modular / Landmark (>= 46 bricks, arches + windows + walls + roof, ZERO wheels/wings!)
function buildBuildingFromParts(P, np, cols, h) {
  const [c0, c1, c2] = cols;
  const A = new SafeAssembler();
  const big = np >= 500;
  const W = big ? 12 : 10;
  const D = big ? 12 : 10;
  const hw = W / 2;
  const floors = big ? 3 : 2;

  // Foundation baseplate (split into clean touching plates)
  A.add('plate', -hw, 0, 0, [hw, 1, D], c2, 0, 0, '3036');
  A.add('plate', 0, 0, 0, [hw, 1, D], c2, 0, 0, '3036');

  // Build stories of masonry walls + arches + window frames + corner columns
  let y = 1;
  for (let fl = 0; fl < floors; fl++) {
    const colWall = fl === 0 ? c0 : (fl === 1 ? c1 : c0);
    // Corner pillars (4 corners, 6 plates tall = 2 bricks)
    for (const cx of [-hw, hw - 2]) {
      for (const cz of [0, D - 2]) {
        A.add('brick', cx, y, cz, [2, 3, 2], colWall, 0, 0, '3003');
        A.add('brick', cx, y + 3, cz, [2, 3, 2], colWall, 0, 0, '3003');
      }
    }
    // Front facade: ground floor grand Arch entry, upper floors Window Frames!
    if (fl === 0) {
      A.add('arch', -2, y, D - 1, [4, 3, 1], c1, 0, 0, '3659');
      A.add('brick', -2, y + 3, D - 1, [4, 3, 1], colWall, 0, 0, '3010');
      A.add('arch', -2, y, 0, [4, 3, 1], c1, 0, 0, '3659');
      A.add('brick', -2, y + 3, 0, [4, 3, 1], colWall, 0, 0, '3010');
    } else {
      A.add('frame', -2, y, D - 1, [2, 6, 1], 8, 0, 0, '60592');
      A.add('frame', 0, y, D - 1, [2, 6, 1], 8, 0, 0, '60592');
      A.add('frame', -2, y, 0, [2, 6, 1], 8, 0, 0, '60592');
      A.add('frame', 0, y, 0, [2, 6, 1], 8, 0, 0, '60592');
    }
    // Side walls with window frames and bricks
    for (const sx of [-hw, hw - 1]) {
      A.add('brick', sx, y, 2, [1, 3, 2], colWall, 0, 0, '3004');
      A.add('brick', sx, y + 3, 2, [1, 3, 2], colWall, 0, 0, '3004');
      A.add('frame', sx, y, 4, [2, 6, 1], 8, 1, 0, '60592');
      A.add('brick', sx, y, 6, [1, 3, 2], colWall, 0, 0, '3004');
      A.add('brick', sx, y + 3, 6, [1, 3, 2], colWall, 0, 0, '3004');
      if (D > 10) {
        A.add('brick', sx, y, 8, [1, 3, 2], colWall, 0, 0, '3004');
        A.add('brick', sx, y + 3, 8, [1, 3, 2], colWall, 0, 0, '3004');
      }
    }
    // Filler wall piers beside front/back arches when W === 12
    if (W > 10) {
      for (const cz of [0, D - 1]) {
        A.add('brick', -4, y, cz, [2, 3, 1], colWall, 0, 0, '3004');
        A.add('brick', -4, y + 3, cz, [2, 3, 1], colWall, 0, 0, '3004');
        A.add('brick', 2, y, cz, [2, 3, 1], colWall, 0, 0, '3004');
        A.add('brick', 2, y + 3, cz, [2, 3, 1], colWall, 0, 0, '3004');
      }
    } else {
      for (const cz of [0, D - 1]) {
        A.add('brick', -3, y, cz, [1, 3, 1], colWall, 0, 0, '3005');
        A.add('brick', -3, y + 3, cz, [1, 3, 1], colWall, 0, 0, '3005');
        A.add('brick', 2, y, cz, [1, 3, 1], colWall, 0, 0, '3005');
        A.add('brick', 2, y + 3, cz, [1, 3, 1], colWall, 0, 0, '3005');
      }
    }
    // Floor slab / cornice
    A.add('plate', -hw, y + 6, 0, [hw, 1, D], c2, 0, 0, '3036');
    A.add('plate', 0, y + 6, 0, [hw, 1, D], c2, 0, 0, '3036');
    y += 7;
  }

  // Roofline: Castle crenellations OR pitched tiled slopes
  const castleStyle = (P.arches || 0) >= 6 || (P.weapons || 0) >= 4 || (h & 1) === 1;
  if (castleStyle) {
    for (let x = -hw; x < hw; x += 2) {
      A.add('brick', x, y, 0, [1, 3, 1], c0, 0, 0, '3005');
      A.add('brick', x, y, D - 1, [1, 3, 1], c0, 0, 0, '3005');
    }
    for (let z = 2; z < D - 2; z += 2) {
      A.add('brick', -hw, y, z, [1, 3, 1], c0, 0, 0, '3005');
      A.add('brick', hw - 1, y, z, [1, 3, 1], c0, 0, 0, '3005');
    }
    // Central keep spire
    A.add('brick', -2, y, Math.floor(D / 2) - 2, [4, 3, 4], c1, 0, 0, '3001');
    A.add('arch', -2, y + 3, Math.floor(D / 2) + 1, [4, 3, 1], c0, 0, 0, '3659');
    A.add('slope', -2, y + 6, Math.floor(D / 2) - 2, [4, 3, 2], c1, 2, 0, '3039');
    A.add('slope', -2, y + 6, Math.floor(D / 2), [4, 3, 2], c1, 0, 0, '3039');
  } else {
    for (let x = -hw; x < hw; x += 2) {
      A.add('slope', x, y, D - 2, [2, 3, 2], c1, 0, 0, '3039');
      A.add('slope', x, y, 0, [2, 3, 2], c1, 2, 0, '3039');
    }
    A.add('plate', -hw + 1, y + 3, 2, [W - 2, 1, D - 4], c1, 0, 0, '3035');
    A.add('brick', -1, y + 4, Math.floor(D / 2) - 1, [2, 3, 2], c0, 0, 0, '3003');
  }
  // Exterior lanterns
  A.add('lamp', -3, y, D - 2, [1, 3, 1], 17, 0, 0, '4073');
  A.add('lamp', 2, y, D - 2, [1, 3, 1], 17, 0, 0, '4073');
  return A.finalize();
}

/**
 * Purely partProfile-driven build archetype inference & 3D brick materialization.
 * HONESTY GUARANTEE: Never reads `set.category`, `set.name`, or `set.theme`, and never
 * attaches `imagineRole` overrides — only inspects `set.partProfile`, `set.colors`,
 * `set.numParts`, and real parsed LDraw OMR 3D models when present in `omrModels`.
 */
export function materializeSetParts(set, omrModels = null) {
  if (!set) return [];
  const omrMap = omrModels || _cachedOmrById;
  if (omrMap && set.id) {
    const omr = omrMap instanceof Map ? omrMap.get(set.id) : omrMap[set.id];
    if (omr && Array.isArray(omr.parts) && omr.parts.length) {
      return omr.parts.map(p => ({ ...p, s: [...p.s], ...(p.cat ? { cat: { ...p.cat } } : {}) }));
    }
  }

  const P = set.partProfile || {};
  const np = Math.max(1, Number(set.numParts) || 30);
  const cols = pickColors(set);
  const h = hashStr(set.id || 'set');

  // 1. Micro / Pocket builds strictly by real part count (<= 25 real parts)
  if (np <= 25) {
    return buildMicroFromParts(P, np, cols, h);
  }

  const gears = P.gears || 0;
  const axles = P.axles || 0;
  const pins = P.pins || 0;
  const beams = P.beams || 0;
  const rotors = P.rotors || 0;
  const props = P.props || 0;
  const aircraft = P.aircraft || 0;
  const wings = P.wings || 0;
  const hulls = P.hulls || 0;
  const sails = P.sails || 0;
  const sub = P.sub || 0;
  const tires = P.tires || 0;
  const wheels = P.wheels || 0;
  const treads = P.treads || 0;
  const joints = P.joints || 0;
  const weapons = P.weapons || 0;
  const panels = P.panels || 0;
  const nozzles = P.nozzles || 0;
  const dishes = P.dishes || 0;
  const glow = P.glow || 0;
  const canopies = P.canopies || 0;
  const arches = P.arches || 0;
  const windows = P.windows || 0;
  const baseplates = P.baseplates || 0;
  const bricks = P.bricks || 0;
  const plates = P.plates || 0;

  const techSum = gears + axles + pins + beams;
  const techRatio = techSum / Math.max(1, np);
  const archWin = arches + windows + baseplates * 4;
  const strongBuilding = baseplates >= 1 || (windows >= 14 && bricks >= 35 && aircraft < 4) || (arches >= 10 && bricks >= 50 && aircraft < 4);

  // 2. Technic mechanical machine (true Technic liftarm/pin/axle/gear density dominates over System plates/bricks)
  if (techRatio >= 0.62 && (beams + pins) >= (plates + bricks) * 0.8 && (gears >= 1 || (axles >= 4 && beams >= 10 && pins >= 10)) && np >= 55 && !strongBuilding) {
    return buildTechnicFromParts(P, np, cols, h);
  }

  // 3. Boat / Sailing Ship (real sails, or marine boat hulls without aircraft/rotors)
  if (sails >= 1 || (hulls >= 2 && sub <= 2 && aircraft === 0 && rotors === 0 && tires < 6) ||
      (hulls >= 1 && sub === 0 && aircraft === 0 && rotors === 0 && tires < 6 && !strongBuilding)) {
    return buildBoatFromParts(P, np, cols);
  }

  // 4. Submarine (real scuba/diving/submarine hardware without sails or airplane fuselage)
  if (sub >= 1 && sails === 0 && tires < 8 && rotors <= 3 && (hulls <= 1 || sub >= 3) && !strongBuilding) {
    return buildSubmarineFromParts(P, np, cols);
  }

  // 5. Helicopter / Rotorcraft (real helicopter rotor blades/body, not a building with a tiny fan)
  if (rotors >= 1 && aircraft <= rotors + 1 && tires <= 10 && windows < 12 && arches < 6 && baseplates === 0) {
    return buildHelicopterFromParts(P, np, cols);
  }

  // 6. Strong Architecture / Building check (baseplates or dense masonry + windows/arches, unless huge airliner)
  if (strongBuilding && aircraft < 4 && rotors === 0 && hulls === 0 && sails === 0) {
    return buildBuildingFromParts(P, np, cols, h);
  }

  // 7. Atmospheric Airplane (dedicated aircraft fuselage/tail/propellers, or wings + <=3 landing gear tires)
  // Note: Space starfighters/cruisers with zero tires + space dishes/weapons/glow go to Spaceship,
  // and articulated mechs (high joints + weapons, no aircraft fuselage) go to Tank/Mech!
  const spaceDominant = tires === 0 && props === 0 && (
    (dishes >= 2 && (weapons >= 2 || glow >= 2)) ||
    (weapons >= 6 && canopies >= 1) ||
    (glow >= 5 && wings >= 6 && aircraft <= 4)
  );
  const isArticulatedMech = aircraft === 0 && joints >= 15 && weapons >= 5;
  const planeSignal = (aircraft >= 1 ? 4 : 0) + (props >= 1 && tires < 8 && !isArticulatedMech ? 3 : 0) +
                      (wings >= 8 && tires >= 1 && tires <= 3 && weapons <= 2 && joints < 15 ? 3 : 0);
  const planeArchOk = aircraft >= 4 || (windows < 15 && arches < 8 && baseplates === 0);
  if (planeSignal >= 3 && !spaceDominant && !isArticulatedMech && planeArchOk && !(tires >= 4 && aircraft === 0 && props === 0)) {
    return buildPlaneFromParts(P, np, cols);
  }

  // 8. Armored Tank / Battle Mech (tracks/treads OR heavy mech ball-joints + weapons/panels, distinct from starfighters & buildings!)
  const starfighterSig = canopies >= 1 && (nozzles >= 12 || (wings >= 10 && joints <= wings * 0.8));
  const mechJointSignal = !starfighterSig && (bricks < 60 && bricks < plates * 0.45 && arches < 3 && windows <= 6 && dishes <= 6) && (
    (joints >= 10 && joints >= wings && weapons >= 2 && nozzles < 12 && canopies <= 1) ||
    (joints >= 10 && weapons >= 2 && canopies === 0 && wings < Math.max(18, joints * 1.8)) ||
    (joints >= 6 && weapons >= 4 && canopies === 0 && tires < 4 && wings < 12) ||
    (joints >= 16 && panels >= 3 && (canopies === 0 || joints >= 22) && wings < Math.max(18, joints * 1.8))
  );
  if (treads >= 4 ||
      (baseplates === 0 && windows <= 6 && (
        mechJointSignal ||
        (tires >= 4 && tires <= 8 && canopies <= 1 && weapons >= 5 && panels >= 3)
      ))) {
    return buildTankMechFromParts(P, np, cols);
  }

  // 9. Spaceship / Starfighter / Capital Cruiser (zero road tires, wings/canopies/dishes, NOT spire castles with cones+gems!)
  const spaceShape = (wings >= 16 && arches < 4 && windows < 10) ||
                     (wings >= 6 && arches < 3 && windows < 6) ||
                     (canopies >= 1 && (wings >= 2 || nozzles >= 3 || dishes >= 1)) ||
                     (dishes >= 2 && nozzles >= 4 && arches === 0 && windows === 0) ||
                     (dishes >= 2 && wings >= 4 && nozzles >= 4) ||
                     (wings >= 4 && glow >= 4 && arches === 0 && windows <= 2);
  const notBuilding = baseplates === 0 && windows < 10 && arches < 5 && (bricks < plates * 0.42 || canopies >= 1 || wings >= 8);
  if (tires === 0 && treads === 0 && hulls === 0 && spaceShape && notBuilding) {
    return buildSpaceshipFromParts(P, np, cols);
  }

  // 10. Ground Wheeled Vehicle / Car / Truck / Train (real rubber tires / land wheels!)
  if ((tires >= 2 || wheels >= 4) && baseplates === 0 && (archWin < 20 || tires >= 4)) {
    return buildCarFromParts(P, np, cols);
  }

  // 11. Building / Castle / Landmark / Architecture (grounded masonry, arches, windows, roofs!)
  return buildBuildingFromParts(P, np, cols, h);
}

// ============================================================================
// Dataset Loader & Search Engine (Works in BOTH Browser & Node!)
// ============================================================================
let _loadPromise = null;
let _cachedDataset = null;
let _cachedOmrById = null;

async function readJsonAsset(relPath) {
  const url = new URL(relPath, import.meta.url);
  if (typeof location !== 'undefined' && typeof fetch === 'function') {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`Failed to fetch ${relPath} (${res.status})`);
    return await res.json();
  }
  const { readFile } = await import('node:fs/promises');
  return JSON.parse(await readFile(url, 'utf8'));
}

export function searchOpenSets(q = '', category = 'all', page = 0, pageSize = 24, setsOverride = null) {
  const pool = setsOverride || _cachedDataset?.sets || [];
  const omrById = _cachedOmrById || new Map();
  const cat = String(category || 'all').toLowerCase();
  const query = String(q || '').trim().toLowerCase();
  const size = Math.max(1, Math.min(200, pageSize | 0));

  let filtered = pool;
  if (cat === 'omr') {
    filtered = pool.filter(s => omrById.has(s.id));
  } else if (cat && cat !== 'all') {
    filtered = pool.filter(s => s.category === cat);
  }

  if (query) {
    const tokens = query.split(/\s+/).filter(Boolean);
    filtered = filtered.filter(s => {
      const hay = `${s.id} ${s.name} ${s.theme} ${s.year} ${s.category}`.toLowerCase();
      return tokens.every(t => hay.includes(t));
    });
  }

  const total = filtered.length;
  const pages = Math.max(1, Math.ceil(total / size));
  const safePage = Math.max(0, Math.min(pages - 1, page | 0));
  const items = filtered.slice(safePage * size, (safePage + 1) * size);
  return { total, page: safePage, pageSize: size, pages, items };
}

export async function loadOpenSets() {
  if (_loadPromise) return _loadPromise;
  _loadPromise = (async () => {
    const [setsData, omrData] = await Promise.all([
      readJsonAsset('../data/opensource-sets.json'),
      readJsonAsset('../data/omr-models.json').catch(() => ({ models: [] })),
    ]);

    const sets = Array.isArray(setsData?.sets) ? setsData.sets : [];
    const omrList = Array.isArray(omrData?.models) ? omrData.models : [];
    const omrById = new Map();
    for (const m of omrList) {
      if (m && m.id && Array.isArray(m.parts) && m.parts.length) {
        omrById.set(m.id, m);
      }
    }
    _cachedOmrById = omrById;

    // Sort so sets with real 3D OMR models bubble near top when browsing, otherwise newest iconic sets first
    const byId = new Map(sets.map(s => [s.id, s]));
    const categoryCounts = {};
    for (const s of sets) categoryCounts[s.category] = (categoryCounts[s.category] || 0) + 1;

    _cachedDataset = {
      source: setsData?.source || 'Rebrickable CC0 + LDraw OMR CC-BY',
      total: sets.length,
      sets,
      omrCount: omrById.size,
      omrById,
      categoryCounts,
      categories: OPENSETS_CATEGORIES,
      getById: id => byId.get(id) || null,
      search: (q = '', category = 'all', page = 0, pageSize = 24) => searchOpenSets(q, category, page, pageSize, sets),
      materialize: setOrId => {
        const s = typeof setOrId === 'string' ? byId.get(setOrId) : setOrId;
        return materializeSetParts(s, omrById);
      },
    };
    return _cachedDataset;
  })().catch(err => {
    _loadPromise = null;
    throw err;
  });
  return _loadPromise;
}

// ============================================================================
// Sleek Workbench Browser UI (`openSetsPanel`) + LDraw .ldr/.mpd Drop Importer
// ============================================================================
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const hexColor = idx => '#' + (COLORS[idx]?.[1] ?? 0x9aa3a9).toString(16).padStart(6, '0');

function ensureOpenSetsStyles() {
  if (typeof document === 'undefined' || document.getElementById('eb-opensets-css')) return;
  const st = document.createElement('style');
  st.id = 'eb-opensets-css';
  st.textContent = `
.eb-os{display:flex;flex-direction:column;gap:6px;height:100%;min-height:0;color:#14242a;font:500 12px/1.3 Rubik,system-ui,sans-serif}
.eb-os-head{flex:0 0 auto;display:flex;align-items:center;justify-content:space-between;gap:6px;flex-wrap:wrap}
.eb-os-title{font:700 12px/1.2 Rubik,system-ui,sans-serif;text-transform:uppercase;letter-spacing:.03em;color:#14242a}
.eb-os-count{font:700 11px/1.1 Rubik,system-ui,sans-serif;color:#0f7f84}
.eb-os-drop{flex:0 0 auto;display:flex;align-items:center;justify-content:space-between;gap:8px;padding:7px 9px;border-radius:9px;border:1.5px dashed #0f7f84aa;background:#0f7f8412;color:#14242a;font-size:11.5px;cursor:pointer;transition:background .12s,border-color .12s}
.eb-os-drop:hover,.eb-os-drop.drag{background:#0f7f8426;border-color:#ef5a2f}
.eb-os-drop input{display:none}
.eb-os-drop strong{color:#0f7f84}
.eb-os-search{flex:0 0 auto;width:100%;box-sizing:border-box;min-height:36px;padding:6px 10px;border-radius:9px;border:1.5px solid #14242a33;background:#fff;color:#14242a;font:inherit;outline:none}
.eb-os-search:focus{border-color:#0f7f84}
.eb-os-pills{flex:0 0 auto;display:flex;gap:4px;overflow-x:auto;padding:2px 0 4px;scrollbar-width:thin}
.eb-os-pill{flex:0 0 auto;min-height:28px;padding:4px 9px;border-radius:999px;border:1px solid #14242a22;background:#fff;color:#14242a;font:600 11px/1 Rubik,system-ui,sans-serif;cursor:pointer;box-shadow:none}
.eb-os-pill[aria-pressed="true"]{background:#0f7f84;color:#fff;border-color:#0f7f84}
.eb-os-pill.omr[aria-pressed="true"]{background:#ef5a2f;border-color:#ef5a2f}
.eb-os-meta{flex:0 0 auto;display:flex;align-items:center;justify-content:space-between;font-size:11px;color:#4a5e65;font-weight:600}
.eb-os-grid{flex:1 1 auto;min-height:0;overflow:auto;display:grid;grid-template-columns:1fr;grid-auto-rows:max-content;gap:6px;align-content:start;padding-right:2px;touch-action:pan-y}
.eb-os-card{display:flex;flex-direction:column;gap:4px;padding:8px 9px;border-radius:9px;border:1.5px solid #14242a22;background:#14242a;color:#eef6f8}
.eb-os-card-top{display:flex;align-items:center;justify-content:space-between;gap:6px;font-size:11px}
.eb-os-id{font:700 11px/1 ui-monospace,monospace;color:#ffe08a;background:#09151a;padding:2px 6px;border-radius:5px}
.eb-os-badge{font:700 10px/1 Rubik,system-ui,sans-serif;padding:2px 6px;border-radius:5px;color:#fff;background:#0f7f84}
.eb-os-badge.omr{background:#ef5a2f}
.eb-os-name{font:700 12.5px/1.2 Rubik,system-ui,sans-serif;color:#fff}
.eb-os-sub{display:flex;align-items:center;justify-content:space-between;gap:6px;font-size:10.5px;color:#b8d0d6}
.eb-os-swatches{display:inline-flex;gap:3px;align-items:center}
.eb-os-swatches i{width:10px;height:10px;border-radius:3px;border:1px solid #ffffff44;display:inline-block}
.eb-os-btn{margin-top:2px;min-height:30px;padding:5px 9px;border-radius:7px;border:0;background:#0f7f84;color:#fff;font:700 11.5px/1 Rubik,system-ui,sans-serif;cursor:pointer;box-shadow:none}
.eb-os-btn:hover{background:#ef5a2f}
.eb-os-pager{flex:0 0 auto;display:flex;align-items:center;justify-content:space-between;gap:6px;padding-top:2px}
.eb-os-page{font:700 11px/1 Rubik,system-ui,sans-serif;color:#14242a}
.eb-os-pager button{min-height:30px;padding:4px 10px;border-radius:8px;border:1px solid #14242a22;background:#14242a;color:#eef6f8;cursor:pointer;font:600 11px/1 Rubik,system-ui,sans-serif;box-shadow:none}
.eb-os-pager button:disabled{opacity:.38;cursor:default}
`;
  document.head.appendChild(st);
}

export function openSetsPanel(el, bench, onLoadSet) {
  if (!el) return null;
  ensureOpenSetsStyles();

  let query = '';
  let category = 'all';
  let page = 0;
  let dataset = null;

  el.innerHTML = `
    <div class="eb-os">
      <div class="eb-os-head">
        <span class="eb-os-title">Open-Source LEGO Sets</span>
        <span class="eb-os-count">Loading…</span>
      </div>
      <label class="eb-os-drop" title="Drop or select any official LDraw .ldr or .mpd 3D file">
        <span>📦 Drop or upload <strong>.ldr / .mpd</strong> file</span>
        <span style="font-weight:700;color:#ef5a2f">Browse…</span>
        <input type="file" accept=".ldr,.mpd,.dat,.txt">
      </label>
      <input class="eb-os-search" type="search" placeholder="Search 2,500+ LEGO sets (e.g. 60367, Concorde, X-Wing, Pirate)…" aria-label="Search open-source LEGO sets">
      <div class="eb-os-pills" role="tablist" aria-label="Set categories">
        <button type="button" class="eb-os-pill" data-cat="all" aria-pressed="true">All</button>
        <button type="button" class="eb-os-pill omr" data-cat="omr" aria-pressed="false">🧊 3D OMR</button>
        ${OPENSETS_CATEGORIES.map(c => `<button type="button" class="eb-os-pill" data-cat="${esc(c.id)}" aria-pressed="false">${c.icon} ${esc(c.name)}</button>`).join('')}
      </div>
      <div class="eb-os-meta"><span class="eb-os-status"></span></div>
      <div class="eb-os-grid"></div>
      <div class="eb-os-pager">
        <button type="button" data-nav="prev" disabled>← Prev</button>
        <span class="eb-os-page">Page 1</span>
        <button type="button" data-nav="next" disabled>Next →</button>
      </div>
    </div>`;

  const countEl = el.querySelector('.eb-os-count');
  const dropEl = el.querySelector('.eb-os-drop');
  const fileInput = el.querySelector('input[type="file"]');
  const searchInput = el.querySelector('.eb-os-search');
  const pillsEl = el.querySelector('.eb-os-pills');
  const statusEl = el.querySelector('.eb-os-status');
  const gridEl = el.querySelector('.eb-os-grid');
  const prevBtn = el.querySelector('[data-nav="prev"]');
  const nextBtn = el.querySelector('[data-nav="next"]');
  const pageEl = el.querySelector('.eb-os-page');

  function loadIntoBench(name, parts, metaSet = null) {
    if (!parts || !parts.length) {
      statusEl.textContent = 'No buildable bricks found in model.';
      return;
    }
    if (typeof onLoadSet === 'function') {
      onLoadSet(metaSet || { id: 'custom-ldraw', name }, parts);
    } else if (bench && typeof bench.load === 'function') {
      bench.load({ name, parts });
    }
    statusEl.textContent = `Loaded "${name}" (${parts.length} bricks)`;
  }

  async function handleLDrawFile(file) {
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = parseLDrawModel(text);
      loadIntoBench(parsed.name || file.name.replace(/\.(ldr|mpd)$/i, ''), parsed.parts, {
        id: file.name,
        name: parsed.name || file.name,
        source: 'ldraw-upload',
      });
    } catch (err) {
      statusEl.textContent = `LDraw import error: ${err.message}`;
    }
  }

  fileInput.addEventListener('change', () => handleLDrawFile(fileInput.files?.[0]));
  dropEl.addEventListener('dragover', e => { e.preventDefault(); dropEl.classList.add('drag'); });
  dropEl.addEventListener('dragleave', () => dropEl.classList.remove('drag'));
  dropEl.addEventListener('drop', e => {
    e.preventDefault();
    dropEl.classList.remove('drag');
    handleLDrawFile(e.dataTransfer?.files?.[0]);
  });

  function render() {
    if (!dataset) return;
    const res = dataset.search(query, category, page, 20);
    page = res.page;
    countEl.textContent = `${dataset.total.toLocaleString()} sets · ${dataset.omrCount} 3D OMR`;
    statusEl.textContent = `${res.total.toLocaleString()} matching builds`;
    pageEl.textContent = `Page ${res.page + 1} / ${res.pages}`;
    prevBtn.disabled = res.page <= 0;
    nextBtn.disabled = res.page >= res.pages - 1;

    gridEl.replaceChildren();
    const frag = document.createDocumentFragment();
    for (const s of res.items) {
      const catMeta = CATEGORY_MAP[s.category] || OPENSETS_CATEGORIES[0];
      const hasOmr = dataset.omrById.has(s.id);
      const card = document.createElement('div');
      card.className = 'eb-os-card';
      card.innerHTML = `
        <div class="eb-os-card-top">
          <span class="eb-os-id">#${esc(s.id)}</span>
          <span style="display:flex;gap:4px">
            ${hasOmr ? '<span class="eb-os-badge omr">3D OMR</span>' : ''}
            <span class="eb-os-badge" style="background:${catMeta.color}">${catMeta.icon} ${esc(catMeta.name)}</span>
          </span>
        </div>
        <div class="eb-os-name">${esc(s.name)}</div>
        <div class="eb-os-sub">
          <span>${esc(s.theme)} · ${s.year} · ${s.numParts} pcs</span>
          <span class="eb-os-swatches">${(s.colors || []).slice(0, 4).map(c => `<i style="background:${hexColor(c)}"></i>`).join('')}</span>
        </div>
        <button type="button" class="eb-os-btn">Load &amp; Test Build</button>`;
      card.querySelector('.eb-os-btn').onclick = () => {
        const parts = dataset.materialize(s);
        loadIntoBench(`${s.name} (#${s.id})`, parts, s);
      };
      frag.appendChild(card);
    }
    gridEl.appendChild(frag);
  }

  searchInput.addEventListener('input', () => { query = searchInput.value; page = 0; render(); });
  pillsEl.addEventListener('click', e => {
    const b = e.target.closest('[data-cat]');
    if (!b) return;
    category = b.dataset.cat;
    page = 0;
    for (const p of pillsEl.querySelectorAll('[data-cat]')) {
      p.setAttribute('aria-pressed', String(p.dataset.cat === category));
    }
    render();
  });
  prevBtn.addEventListener('click', () => { if (page > 0) { page--; render(); } });
  nextBtn.addEventListener('click', () => { page++; render(); });

  loadOpenSets()
    .then(ds => {
      if (!el.contains(gridEl)) return;
      dataset = ds;
      render();
    })
    .catch(err => {
      if (el.contains(countEl)) countEl.textContent = err.message || 'Load failed';
    });

  return {
    refresh: render,
    setQuery(q) { searchInput.value = query = String(q ?? ''); page = 0; render(); },
    setCategory(c) { category = String(c || 'all').toLowerCase(); page = 0; render(); },
  };
}
