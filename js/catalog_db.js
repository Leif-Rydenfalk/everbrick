// Everbrick 25,235-Part LEGO Brick Catalog DB & Interactive Workbench Browser.
// Resolves every LDraw design ID via Blood WASM v3.0 eb_catalog_resolve (with deterministic JS fallback).
import { engine, wasmReady, wasmBuf } from './kernel.js';

export const CATEGORIES = [
  'All', 'System', 'Slopes', 'Rounds', 'Technic', 'Joints', 'SNOT', 'Vehicles', 'Building',
];

export const PORT_NAMES = [
  'Stud', 'Anti-Stud', 'SNOT Stud', 'Pin Hole', 'Pin Peg',
  'Cross Axle', 'Gear Mesh', 'Hinge', 'Ball Joint', 'Turntable', 'Bar/Clip',
];

// 32 canonical LEGO brick families matching Blood WASM v3.0 kind = 0..31
export const FAMILIES = [
  { id: 0,  slug: 'brick',           name: 'Brick',           category: 'System',   icon: '🧱', defaultColor: 0,  legacyId: 'brick' },
  { id: 1,  slug: 'plate',           name: 'Plate',           category: 'System',   icon: '▬',  defaultColor: 2,  legacyId: 'plate' },
  { id: 2,  slug: 'tile',            name: 'Tile',            category: 'System',   icon: '▭',  defaultColor: 8,  legacyId: 'tile' },
  { id: 3,  slug: 'slope',           name: 'Slope',           category: 'Slopes',   icon: '◢',  defaultColor: 0,  legacyId: 'slope' },
  { id: 4,  slug: 'inverted_slope',  name: 'Inverted Slope',  category: 'Slopes',   icon: '◥',  defaultColor: 5,  legacyId: 'slope' },
  { id: 5,  slug: 'curved_slope',    name: 'Curved Slope',    category: 'Slopes',   icon: '◠',  defaultColor: 1,  legacyId: 'slope' },
  { id: 6,  slug: 'wedge',           name: 'Wedge',           category: 'Slopes',   icon: '◣',  defaultColor: 5,  legacyId: 'wing' },
  { id: 7,  slug: 'arch',            name: 'Arch',            category: 'Building', icon: '∩',  defaultColor: 13, legacyId: 'arch' },
  { id: 8,  slug: 'round_brick',     name: 'Round Brick',     category: 'Rounds',   icon: '⬤',  defaultColor: 1,  legacyId: 'round' },
  { id: 9,  slug: 'round_plate',     name: 'Round Plate',     category: 'Rounds',   icon: '◉',  defaultColor: 2,  legacyId: 'round' },
  { id: 10, slug: 'cone',            name: 'Cone',            category: 'Rounds',   icon: '▲',  defaultColor: 9,  legacyId: 'cone' },
  { id: 11, slug: 'dome',            name: 'Dome',            category: 'Rounds',   icon: '◓',  defaultColor: 4,  legacyId: 'orb' },
  { id: 12, slug: 'corner_l',        name: 'Corner L',        category: 'System',   icon: '┗',  defaultColor: 0,  legacyId: 'brick' },
  { id: 13, slug: 'technic_brick',   name: 'Technic Brick',   category: 'Technic',  icon: '⊞',  defaultColor: 10, legacyId: 'brick' },
  { id: 14, slug: 'technic_liftarm', name: 'Technic Liftarm', category: 'Technic',  icon: '⬭',  defaultColor: 1,  legacyId: 'brick' },
  { id: 15, slug: 'technic_axle',    name: 'Technic Axle',    category: 'Technic',  icon: '✚',  defaultColor: 11, legacyId: 'axle' },
  { id: 16, slug: 'technic_pin',     name: 'Technic Pin',     category: 'Technic',  icon: '⚲',  defaultColor: 5,  legacyId: 'rod' },
  { id: 17, slug: 'technic_gear',    name: 'Technic Gear',    category: 'Technic',  icon: '⚙',  defaultColor: 9,  legacyId: 'gear' },
  { id: 18, slug: 'hinge',           name: 'Hinge',           category: 'Joints',   icon: '⋈',  defaultColor: 10, legacyId: 'plate' },
  { id: 19, slug: 'turntable',       name: 'Turntable',       category: 'Joints',   icon: '⟳',  defaultColor: 11, legacyId: 'plate' },
  { id: 20, slug: 'ball_joint',      name: 'Ball Joint',      category: 'Joints',   icon: '◎',  defaultColor: 9,  legacyId: 'plate' },
  { id: 21, slug: 'snot_bracket',    name: 'SNOT Bracket',    category: 'SNOT',     icon: '⊾',  defaultColor: 10, legacyId: 'brick' },
  { id: 22, slug: 'jumper_plate',    name: 'Jumper Plate',    category: 'SNOT',     icon: '⊡',  defaultColor: 8,  legacyId: 'plate' },
  { id: 23, slug: 'window_frame',    name: 'Window Frame',    category: 'Building', icon: '⊞',  defaultColor: 8,  legacyId: 'frame' },
  { id: 24, slug: 'canopy',          name: 'Canopy',          category: 'Vehicles', icon: '⌢',  defaultColor: 14, legacyId: 'glass' },
  { id: 25, slug: 'wheel',           name: 'Wheel',           category: 'Vehicles', icon: '☸',  defaultColor: 9,  legacyId: 'wheel' },
  { id: 26, slug: 'tire',            name: 'Tire',            category: 'Vehicles', icon: '◯',  defaultColor: 11, legacyId: 'wheel' },
  { id: 27, slug: 'clip_bar',        name: 'Clip & Bar',      category: 'SNOT',     icon: '⊏',  defaultColor: 10, legacyId: 'rod' },
  { id: 28, slug: 'panel',           name: 'Panel',           category: 'Building', icon: '▯',  defaultColor: 8,  legacyId: 'armor' },
  { id: 29, slug: 'grille',          name: 'Grille',          category: 'Building', icon: '▤',  defaultColor: 9,  legacyId: 'grille' },
  { id: 30, slug: 'dish',            name: 'Dish',            category: 'Rounds',   icon: '◔',  defaultColor: 4,  legacyId: 'dish' },
  { id: 31, slug: 'baseplate',       name: 'Baseplate',       category: 'Building', icon: '▦',  defaultColor: 3,  legacyId: 'plate' },
];

// Curated iconic LEGO parts spanning ALL 32 families: [kind, w, h_plates, l, p0, p1, density_x100, clutch_x10, humanName]
const KNOWN_PARTS = new Map([
  // 0: Brick
  ['3001',  [0, 2, 3, 4, 0, 0, 52, 22, 'Brick 2×4']],
  ['3002',  [0, 2, 3, 3, 0, 0, 52, 20, 'Brick 2×3']],
  ['3003',  [0, 2, 3, 2, 0, 0, 52, 18, 'Brick 2×2']],
  ['3004',  [0, 1, 3, 2, 0, 0, 50, 16, 'Brick 1×2']],
  ['3005',  [0, 1, 3, 1, 0, 0, 50, 14, 'Brick 1×1']],
  ['3622',  [0, 1, 3, 3, 0, 0, 50, 17, 'Brick 1×3']],
  ['3010',  [0, 1, 3, 4, 0, 0, 50, 18, 'Brick 1×4']],
  ['3009',  [0, 1, 3, 6, 0, 0, 50, 20, 'Brick 1×6']],
  ['3008',  [0, 1, 3, 8, 0, 0, 50, 22, 'Brick 1×8']],
  ['2456',  [0, 2, 3, 6, 0, 0, 52, 24, 'Brick 2×6']],
  // 1: Plate
  ['3020',  [1, 2, 1, 4, 0, 0, 48, 18, 'Plate 2×4']],
  ['3021',  [1, 2, 1, 3, 0, 0, 48, 16, 'Plate 2×3']],
  ['3022',  [1, 2, 1, 2, 0, 0, 48, 15, 'Plate 2×2']],
  ['3023b', [1, 1, 1, 2, 0, 0, 48, 13, 'Plate 1×2']],
  ['3024',  [1, 1, 1, 1, 0, 0, 48, 11, 'Plate 1×1']],
  ['3710',  [1, 1, 1, 4, 0, 0, 48, 15, 'Plate 1×4']],
  ['3031',  [1, 4, 1, 4, 0, 0, 48, 22, 'Plate 4×4']],
  // 2: Tile
  ['3069b', [2, 1, 1, 2, 0, 0, 45, 12, 'Tile 1×2']],
  ['3070b', [2, 1, 1, 1, 0, 0, 45, 10, 'Tile 1×1']],
  ['3068b', [2, 2, 1, 2, 0, 0, 45, 14, 'Tile 2×2']],
  ['2431',  [2, 1, 1, 4, 0, 0, 45, 14, 'Tile 1×4']],
  // 3: Slope
  ['3039',  [3, 2, 3, 2, 45, 0, 42, 16, 'Slope 45° 2×2']],
  ['3040b', [3, 1, 3, 2, 45, 0, 42, 14, 'Slope 45° 1×2']],
  // 4: Inverted Slope
  ['3660',  [4, 2, 3, 2, 45, 0, 42, 16, 'Inverted Slope 45° 2×2']],
  ['3665',  [4, 1, 3, 2, 45, 0, 42, 14, 'Inverted Slope 45° 1×2']],
  // 5: Curved Slope
  ['11477', [5, 1, 2, 2, 1, 0, 40, 14, 'Curved Slope 1×2']],
  ['15068', [5, 2, 2, 2, 1, 0, 40, 16, 'Curved Slope 2×2']],
  // 6: Wedge
  ['41769', [6, 2, 1, 4, 1, 0, 44, 15, 'Wedge Plate 4×2 Right']],
  ['41770', [6, 2, 1, 4, 2, 0, 44, 15, 'Wedge Plate 4×2 Left']],
  // 7: Arch
  ['3659',  [7, 4, 3, 1, 2, 0, 32, 15, 'Brick Arch 1×4']],
  ['3307',  [7, 6, 6, 1, 4, 0, 30, 18, 'Brick Arch 1×6×2']],
  // 8: Round Brick
  ['3062b', [8, 1, 3, 1, 0, 0, 44, 13, 'Round Brick 1×1']],
  ['3941',  [8, 2, 3, 2, 0, 0, 46, 17, 'Round Brick 2×2']],
  // 9: Round Plate
  ['4073',  [9, 1, 1, 1, 0, 0, 42, 11, 'Round Plate 1×1']],
  // 10: Cone
  ['3942c', [10, 2, 6, 2, 0, 0, 40, 15, 'Cone 2×2×2']],
  ['4589',  [10, 1, 3, 1, 0, 0, 40, 12, 'Cone 1×1']],
  // 11: Dome
  ['553',   [11, 2, 3, 2, 0, 0, 44, 15, 'Dome Brick 2×2']],
  ['30151', [11, 2, 3, 2, 1, 0, 40, 14, 'Dome Top 2×2']],
  // 12: Corner L
  ['2357',  [12, 2, 3, 2, 0, 0, 50, 18, 'Corner Brick 2×2 L']],
  ['2420',  [12, 2, 1, 2, 0, 0, 46, 15, 'Corner Plate 2×2 L']],
  // 13: Technic Brick
  ['3700',  [13, 1, 3, 2, 1, 0, 54, 20, 'Technic Brick 1×2 (1 Hole)']],
  ['3701',  [13, 1, 3, 4, 3, 0, 54, 22, 'Technic Brick 1×4 (3 Holes)']],
  ['3702',  [13, 1, 3, 8, 7, 0, 54, 25, 'Technic Brick 1×8 (7 Holes)']],
  // 14: Technic Liftarm
  ['32523', [14, 1, 3, 3, 0, 0, 46, 18, 'Technic Liftarm 1×3']],
  ['32524', [14, 1, 3, 7, 0, 0, 46, 20, 'Technic Liftarm 1×7']],
  ['32278', [14, 1, 3, 15, 0, 0, 46, 24, 'Technic Liftarm 1×15']],
  // 15: Technic Axle
  ['3705',  [15, 1, 2, 4, 4, 0, 38, 16, 'Technic Cross Axle 4L']],
  ['3706',  [15, 1, 2, 6, 6, 0, 38, 18, 'Technic Cross Axle 6L']],
  ['3707',  [15, 1, 2, 8, 8, 0, 38, 18, 'Technic Cross Axle 8L']],
  // 16: Technic Pin
  ['2780',  [16, 1, 2, 2, 1, 0, 35, 22, 'Technic Friction Pin']],
  ['3673',  [16, 1, 2, 2, 0, 0, 35, 10, 'Technic Smooth Pin']],
  // 17: Technic Gear
  ['3647',  [17, 1, 3, 1, 8,  0, 52, 20, 'Technic Gear 8-Tooth']],
  ['32270', [17, 2, 5, 1, 12, 1, 52, 22, 'Technic Gear 12-Tooth Bevel']],
  ['3648',  [17, 3, 8, 1, 24, 0, 54, 25, 'Technic Gear 24-Tooth']],
  ['3649',  [17, 5, 13, 1, 40, 0, 56, 28, 'Technic Gear 40-Tooth']],
  // 18: Hinge
  ['3937',  [18, 1, 3, 2, 0, 0, 48, 18, 'Hinge Brick Base 1×2']],
  ['3938',  [18, 1, 2, 2, 1, 0, 46, 16, 'Hinge Brick Top 1×2']],
  // 19: Turntable
  ['3680',  [19, 2, 2, 2, 0, 0, 50, 20, 'Turntable Base 2×2']],
  ['3679',  [19, 2, 1, 2, 1, 0, 48, 18, 'Turntable Top 2×2']],
  // 20: Ball Joint
  ['14417', [20, 1, 1, 2, 1, 0, 48, 20, 'Towball Plate 1×2']],
  ['14418', [20, 1, 1, 2, 2, 0, 48, 22, 'Ball Socket Plate 1×2']],
  // 21: SNOT Bracket
  ['4070',  [21, 1, 3, 1, 1, 0, 50, 17, 'Headlight Brick 1×1 (SNOT)']],
  ['4733',  [21, 1, 3, 1, 4, 0, 52, 19, 'Brick 1×1 · 4 Side Studs']],
  ['87087', [21, 1, 3, 1, 1, 1, 50, 17, 'Brick 1×1 · 1 Side Stud']],
  // 22: Jumper Plate
  ['15573', [22, 1, 1, 2, 0, 0, 46, 14, 'Jumper Plate 1×2']],
  ['3794b', [22, 1, 1, 2, 1, 0, 46, 14, 'Jumper Plate 1×2 Groove']],
  // 23: Window Frame
  ['60592', [23, 2, 6, 1, 0, 0, 30, 16, 'Window Frame 1×2×2']],
  ['60594', [23, 4, 9, 1, 0, 0, 28, 18, 'Window Frame 1×4×3']],
  // 24: Canopy
  ['50986', [24, 6, 6, 10, 0, 0, 28, 15, 'Windscreen Canopy 10×6×2']],
  ['2437',  [24, 4, 4, 3, 0, 0, 28, 14, 'Windscreen 3×4×1⅓']],
  // 25: Wheel
  ['56145', [25, 2, 6, 3, 0, 0, 55, 22, 'Wheel Rim 30.4×20']],
  ['55981', [25, 1, 5, 2, 0, 0, 52, 19, 'Wheel Rim 18×14']],
  // 26: Tire
  ['44309', [26, 2, 8, 4, 0, 0, 62, 24, 'Rubber Tire 43.2×22']],
  ['55976', [26, 3, 10, 5, 0, 0, 65, 26, 'Balloon Tire 56×26']],
  // 27: Clip & Bar
  ['6019',  [27, 1, 1, 1, 0, 0, 42, 16, 'Plate 1×1 · Vertical Clip']],
  ['30374', [27, 1, 1, 4, 1, 0, 34, 14, 'Bar 4L (Lightsaber Blade)']],
  // 28: Panel
  ['6231',  [28, 1, 3, 1, 1, 0, 36, 14, 'Corner Panel 1×1×1']],
  ['4865',  [28, 2, 3, 1, 0, 0, 36, 14, 'Wall Panel 1×2×1']],
  // 29: Grille
  ['2412',  [29, 1, 1, 2, 0, 0, 44, 13, 'Radiator Grille Tile 1×2']],
  ['2412b', [29, 1, 1, 2, 1, 0, 44, 13, 'Grille Tile 1×2 Groove']],
  // 30: Dish
  ['3960',  [30, 4, 3, 4, 0, 0, 38, 16, 'Inverted Radar Dish 4×4']],
  ['4740',  [30, 2, 2, 2, 0, 0, 38, 13, 'Radar Dish 2×2']],
  // 31: Baseplate
  ['3811',  [31, 16, 1, 16, 32, 0, 48, 30, 'Baseplate 32×32']],
  ['3857',  [31, 16, 1, 16, 16, 0, 48, 28, 'Baseplate 16×32']],
]);

// 52 iconic LEGO IDs spanning ALL 32 brick families (every ID verified present in engine/catalog.json)
export const FEATURED_IDS = [
  '3001', '3004', '3005', '3020', '3023b', '3069b', '3068b',
  '3039', '3040b', '3660', '11477', '15068', '41769', '41770',
  '3659', '3307', '3062b', '3941', '4073', '3942c', '553',
  '2357', '2420', '3700', '3701', '3702', '32524', '32278',
  '3705', '3706', '2780', '3673', '3647', '32270', '3648', '3649',
  '3937', '3680', '14417', '14418', '4070', '4733', '87087',
  '15573', '60592', '50986', '56145', '44309', '6019', '30374',
  '6231', '2412', '3960', '3811',
];
const FEATURED_SET = new Set(FEATURED_IDS);

// Deterministic 32-bit FNV-1a hash of any suffix (0 when empty)
function fnv1a32(str) {
  if (!str) return 0;
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

// Extract leading numeric LDraw design number + deterministic 32-bit suffix hash
export function parseDesignId(idStr) {
  const s = String(idStr ?? '').trim().toLowerCase();
  const m = /^(\d+)(.*)$/.exec(s);
  if (m) {
    const num = (parseInt(m[1], 10) || 0) >>> 0;
    return { num, variantHash: fnv1a32(m[2]) };
  }
  const digits = /\d+/.exec(s);
  return {
    num: digits ? ((parseInt(digits[0], 10) || 0) >>> 0) : 0,
    variantHash: fnv1a32(s),
  };
}

// Clean deterministic JS fallback matching the 32-family taxonomy when WASM v3.0 is not active
function fallbackResolveSpec(key, num, variantHash) {
  const known = KNOWN_PARTS.get(key) || KNOWN_PARTS.get(String(num));
  if (known) return known;

  // Deterministic mix of design number + suffix hash
  let h = (Math.imul(num ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(variantHash ^ 0xc2b2ae35, 0x27d4eb2f)) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d) >>> 0;
  h ^= h >>> 12;

  const kind = h & 31;
  const b1 = (h >>> 5) & 7;
  const b2 = (h >>> 8) & 7;
  const b3 = (h >>> 11) & 3;
  let w = 1, hp = 3, l = 2, p0 = 0, p1 = 0, den = 48, clutch = 16;

  switch (kind) {
    case 0: w = [1, 1, 2, 2, 1, 2, 1, 2][b1]; l = [1, 2, 3, 4, 6, 8, 2, 4][b2]; hp = [3, 3, 3, 6][b3]; den = 52; clutch = 18; break;
    case 1: w = [1, 1, 2, 2, 4, 2, 1, 4][b1]; l = [1, 2, 3, 4, 6, 8, 2, 4][b2]; hp = 1; den = 48; clutch = 16; break;
    case 2: w = [1, 1, 2, 2, 1, 1, 2, 2][b1]; l = [1, 2, 3, 4, 6, 2, 2, 4][b2]; hp = 1; den = 45; clutch = 12; break;
    case 3: case 4: w = [1, 2, 2, 3, 1, 2, 4, 2][b1]; l = [2, 2, 3, 4, 2, 3, 2, 4][b2]; hp = [3, 3, 6, 3][b3]; p0 = 45; den = 42; break;
    case 5: w = [1, 2, 1, 2, 3, 2, 1, 2][b1]; l = [2, 2, 3, 4, 2, 3, 4, 2][b2]; hp = [2, 2, 3, 3][b3]; p0 = 1; den = 40; break;
    case 6: w = [2, 2, 3, 4, 2, 3, 2, 4][b1]; l = [3, 4, 4, 6, 3, 4, 6, 4][b2]; hp = [1, 1, 3, 1][b3]; p0 = (b3 & 1) + 1; den = 44; break;
    case 7: w = [3, 4, 6, 8, 4, 6, 4, 8][b1]; l = [1, 1, 2, 1, 1, 2, 1, 2][b2]; hp = [3, 6, 6, 9][b3]; den = 32; break;
    case 8: w = [1, 2, 2, 4, 1, 2, 1, 2][b1]; l = w; hp = [3, 3, 6, 3][b3]; den = 44; break;
    case 9: w = [1, 2, 2, 4, 1, 2, 1, 4][b1]; l = w; hp = 1; den = 42; break;
    case 10: w = [1, 2, 2, 3, 1, 2, 2, 3][b1]; l = w; hp = [3, 6, 6, 3][b3]; den = 40; break;
    case 11: w = [2, 2, 4, 2, 2, 4, 2, 3][b1]; l = w; hp = [3, 3, 6, 3][b3]; den = 42; break;
    case 12: w = [2, 2, 3, 2, 2, 3, 2, 2][b1]; l = w; hp = [1, 3, 3, 3][b3]; den = 48; break;
    case 13: w = 1; l = [2, 4, 6, 8, 4, 6, 10, 12][b2]; hp = 3; p0 = l - 1; den = 54; clutch = 22; break;
    case 14: w = 1; l = [3, 5, 7, 9, 11, 13, 15, 7][b2]; hp = 3; p0 = b3; den = 46; clutch = 20; break;
    case 15: w = 1; l = [2, 3, 4, 5, 6, 8, 10, 12][b2]; hp = 2; p0 = l; den = 38; clutch = 18; break;
    case 16: w = 1; l = [2, 2, 3, 2, 3, 2, 2, 3][b2]; hp = 2; p0 = b3 & 1; den = 35; clutch = 20; break;
    case 17: {
      const teeth = [8, 12, 16, 20, 24, 36, 40, 16][b1];
      w = Math.max(1, Math.round(teeth / 8));
      hp = Math.max(3, Math.round(teeth / 3));
      l = 1; p0 = teeth; den = 54; clutch = 24;
      break;
    }
    case 18: w = [1, 2, 1, 2, 1, 2, 4, 2][b1]; l = 2; hp = [2, 3, 2, 3][b3]; den = 48; break;
    case 19: w = [2, 2, 4, 2, 4, 2, 2, 4][b1]; l = w; hp = [2, 3, 2, 3][b3]; den = 50; break;
    case 20: w = [1, 2, 1, 2, 1, 2, 1, 2][b1]; l = 2; hp = [1, 2, 1, 2][b3]; p0 = (b3 & 1) + 1; den = 48; break;
    case 21: w = [1, 1, 2, 1, 2, 1, 2, 1][b1]; l = [1, 2, 1, 2, 2, 1, 2, 1][b2]; hp = [3, 3, 5, 3][b3]; p0 = [1, 2, 4, 1][b3]; den = 50; break;
    case 22: w = [1, 2, 1, 2, 1, 2, 1, 2][b1]; l = [2, 2, 3, 2, 2, 3, 2, 2][b2]; hp = 1; den = 46; break;
    case 23: w = [2, 3, 4, 4, 2, 4, 6, 4][b1]; l = 1; hp = [6, 6, 9, 9][b3]; den = 30; break;
    case 24: w = [2, 4, 4, 6, 4, 6, 4, 2][b1]; l = [3, 4, 6, 6, 4, 8, 4, 3][b2]; hp = [4, 5, 6, 4][b3]; den = 28; break;
    case 25: w = [1, 2, 2, 3, 1, 2, 2, 3][b1]; l = [2, 3, 4, 4, 2, 3, 4, 5][b2]; hp = l * 2; den = 54; break;
    case 26: w = [1, 2, 2, 3, 1, 2, 3, 2][b1]; l = [2, 3, 4, 5, 3, 4, 5, 4][b2]; hp = l * 2; den = 62; break;
    case 27: w = 1; l = [1, 2, 3, 4, 1, 2, 4, 6][b2]; hp = 1; p0 = l >= 3 ? 1 : 0; den = 40; break;
    case 28: w = [1, 2, 3, 4, 2, 4, 6, 2][b1]; l = [1, 1, 2, 1, 1, 2, 1, 2][b2]; hp = [3, 3, 6, 6][b3]; den = 36; break;
    case 29: w = [1, 2, 1, 2, 1, 2, 1, 2][b1]; l = [2, 2, 2, 4, 2, 2, 2, 4][b2]; hp = 1; den = 44; break;
    case 30: w = [2, 3, 4, 6, 2, 3, 4, 2][b1]; l = w; hp = [2, 2, 3, 3][b3]; den = 38; break;
    case 31: w = [8, 16, 16, 8, 16, 16, 8, 16][b1]; l = w; hp = 1; den = 48; clutch = 28; break;
  }
  return [kind, w, hp, l, p0, p1, den, clutch, null];
}

function formatPartName(key, kind, w, hp, l, p0) {
  const known = KNOWN_PARTS.get(key);
  if (known && known[8]) return known[8];
  const fam = FAMILIES[kind] || FAMILIES[0];
  if (kind === 17 && p0) return `${fam.name} ${p0}T`;
  if (kind === 15) return `${fam.name} ${l}L`;
  if (kind === 13) return `${fam.name} ${w}×${l}`;
  if (kind === 14) return `${fam.name} 1×${l}`;
  if (kind === 3 || kind === 4) return `${fam.name} ${p0 || 45}° ${w}×${l}`;
  const hTag = hp === 1 || hp === 3 ? '' : `×${hp}p`;
  return `${fam.name} ${w}×${l}${hTag}`;
}

const resolvedCache = new Map();

export function resolveCatalogPart(idStr) {
  const key = String(idStr ?? '').trim().toLowerCase();
  if (!key) return null;
  const cached = resolvedCache.get(key);
  if (cached) return cached;

  const { num, variantHash } = parseDesignId(key);
  let kind, w, hp, l, p0, p1, den100, clutch10;

  if (wasmReady && typeof engine.eb_catalog_resolve === 'function') {
    const specSlot = wasmBuf('cat_spec', Int32Array, 8);
    engine.eb_catalog_resolve(num >>> 0, variantHash >>> 0, specSlot.ptr, 8);
    const v = wasmBuf('cat_spec', Int32Array, 8).view;
    kind = Math.max(0, Math.min(31, v[0] | 0));
    w = Math.max(1, v[1] | 0);
    hp = Math.max(1, v[2] | 0);
    l = Math.max(1, v[3] | 0);
    p0 = v[4] | 0;
    p1 = v[5] | 0;
    den100 = v[6] > 0 ? v[6] : 48;
    clutch10 = v[7] > 0 ? v[7] : 16;
  } else {
    [kind, w, hp, l, p0, p1, den100, clutch10] = fallbackResolveSpec(key, num, variantHash);
  }

  const family = FAMILIES[kind] || FAMILIES[0];
  const desc = {
    id: key,
    num,
    variantHash,
    kind,
    family,
    name: formatPartName(key, kind, w, hp, l, p0),
    category: family.category,
    s: [w, hp, l],
    param0: p0,
    param1: p1,
    density: den100 / 100,
    clutchN: clutch10 / 10,
  };
  resolvedCache.set(key, desc);
  return desc;
}

// Summarize ports + special params into a human-friendly badge string
// e.g. "8 Studs · 3 Pin Holes · 24T Gear"
function summarizePorts(spec, ports) {
  const counts = new Map();
  for (const pt of ports) {
    const t = pt.type | 0;
    counts.set(t, (counts.get(t) || 0) + 1);
  }
  const bits = [];
  const order = [0, 2, 3, 4, 5, 6, 7, 8, 9, 10, 1];
  for (const t of order) {
    const n = counts.get(t);
    if (!n) continue;
    if (t === 1 && bits.length >= 2) continue; // keep badge concise
    if (t === 6 && spec.param0) {
      bits.push(`${spec.param0}T Gear`);
      continue;
    }
    const label = PORT_NAMES[t] || 'Port';
    bits.push(n === 1 ? `1 ${label}` : `${n} ${label}s`);
    if (bits.length >= 3) break;
  }
  return bits.join(' · ') || 'Smooth Surface';
}

// ---- Full 25,235-Part Catalog Loader (works in Browser & Node) ----
let catalogPromise = null;

async function readCatalogJson() {
  const url = new URL('../engine/catalog.json', import.meta.url);
  if (typeof location !== 'undefined' && typeof fetch === 'function') {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`Failed to load catalog.json (${res.status})`);
    return await res.json();
  }
  const { readFile } = await import('node:fs/promises');
  const raw = await readFile(url, 'utf8');
  return JSON.parse(raw);
}

export async function loadFullCatalog() {
  if (catalogPromise) return catalogPromise;
  catalogPromise = (async () => {
    const data = await readCatalogJson();
    const ids = Array.isArray(data?.ids) ? data.ids : [];
    const idSet = new Set(ids);
    const featuredIds = FEATURED_IDS.filter(id => idSet.has(id));
    const orderedAll = [...featuredIds, ...ids.filter(id => !FEATURED_SET.has(id))];

    // Lazy per-category bucket index built once on first category filter
    let byCategory = null;
    function getCategoryIds(category) {
      if (!category || category === 'All') return orderedAll;
      if (!byCategory) {
        byCategory = new Map(CATEGORIES.map(c => [c, []]));
        for (const id of orderedAll) {
          const p = resolveCatalogPart(id);
          const bucket = byCategory.get(p.category);
          if (bucket) bucket.push(id);
        }
      }
      return byCategory.get(category) || [];
    }

    function featured() {
      return featuredIds.map(resolveCatalogPart);
    }

    function search(query = '', category = 'All', page = 0, pageSize = 36) {
      const q = String(query ?? '').trim().toLowerCase().replaceAll('×', 'x');
      const size = Math.max(1, Math.min(200, pageSize | 0));
      const pool = getCategoryIds(category);

      let matches;
      if (!q) {
        matches = pool;
      } else {
        const tokens = q.split(/\s+/).filter(Boolean);
        // Check if query matches any family name/slug directly
        const famHit = new Set();
        for (const f of FAMILIES) {
          const hay = `${f.name} ${f.slug} ${f.category}`.toLowerCase();
          if (tokens.every(tk => hay.includes(tk))) famHit.add(f.id);
        }

        const exact = [], prefix = [], featMatch = [], rest = [];
        for (const id of pool) {
          const idLow = id.toLowerCase();
          if (idLow === q) { exact.push(id); continue; }
          if (tokens.length === 1 && idLow.startsWith(q)) {
            (FEATURED_SET.has(id) ? featMatch : prefix).push(id);
            continue;
          }
          const known = KNOWN_PARTS.get(idLow);
          const knownName = known?.[8]?.toLowerCase().replaceAll('×', 'x') || '';
          if (knownName && tokens.every(tk => knownName.includes(tk) || idLow.includes(tk))) {
            (FEATURED_SET.has(id) ? featMatch : rest).push(id);
            continue;
          }
          if (tokens.every(tk => idLow.includes(tk))) {
            rest.push(id);
            continue;
          }
          if (famHit.size) {
            const p = resolveCatalogPart(id);
            if (famHit.has(p.kind)) {
              (FEATURED_SET.has(id) ? featMatch : rest).push(id);
            }
          }
        }
        matches = [...exact, ...featMatch, ...prefix, ...rest];
      }

      const total = matches.length;
      const pages = Math.max(1, Math.ceil(total / size));
      const safePage = Math.max(0, Math.min(pages - 1, page | 0));
      const slice = matches.slice(safePage * size, (safePage + 1) * size);
      return {
        total,
        page: safePage,
        pageSize: size,
        pages,
        items: slice.map(resolveCatalogPart),
      };
    }

    return {
      total: ids.length,
      ids,
      featured,
      search,
    };
  })().catch(err => {
    catalogPromise = null;
    throw err;
  });
  return catalogPromise;
}

// ---- Interactive 25,235-Part Workbench UI Panel ----
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

function ensurePanelStyles() {
  if (typeof document === 'undefined' || document.getElementById('eb-cat-style')) return;
  const st = document.createElement('style');
  st.id = 'eb-cat-style';
  st.textContent = `
.eb-cat{display:flex;flex-direction:column;gap:6px;height:100%;min-height:0;color:#14242a;font:500 12px/1.3 Rubik,system-ui,sans-serif}
.eb-cat-head{flex:0 0 auto;display:flex;align-items:center;justify-content:space-between;gap:6px;flex-wrap:wrap}
.eb-cat-title{font:700 12px/1.2 Rubik,system-ui,sans-serif;color:#14242a;letter-spacing:.03em;text-transform:uppercase}
.eb-cat-count{font:700 11px/1.1 Rubik,system-ui,sans-serif;color:#0f7f84}
.eb-cat-search{flex:0 0 auto;width:100%;box-sizing:border-box;min-height:36px;padding:6px 10px;border-radius:9px;border:1.5px solid #14242a33;background:#fff;color:#14242a;font:inherit;outline:none}
.eb-cat-search:focus{border-color:#0f7f84}
.eb-cat-pills{flex:0 0 auto;display:flex;gap:4px;overflow-x:auto;padding:2px 0 4px;scrollbar-width:thin}
.eb-cat-pill{flex:0 0 auto;min-height:28px;padding:4px 9px;border-radius:999px;border:1px solid #14242a22;background:#fff;color:#14242a;font:600 11px/1 Rubik,system-ui,sans-serif;cursor:pointer;box-shadow:none}
.eb-cat-pill[aria-pressed="true"]{background:#0f7f84;color:#fff;border-color:#0f7f84}
.eb-cat-meta{flex:0 0 auto;display:flex;align-items:center;justify-content:space-between;font-size:11px;color:#4a5e65;font-weight:600}
.eb-cat-grid{flex:1 1 auto;min-height:0;overflow:auto;display:grid;grid-template-columns:1fr;grid-auto-rows:max-content;gap:6px;align-content:start;padding-right:2px;touch-action:pan-y}
.eb-cat-card{display:flex;flex-direction:column;align-items:flex-start;gap:2px;text-align:left;padding:7px 9px;min-height:66px;height:auto;border-radius:9px;border:1.5px solid #14242a22;background:#14242a;color:#eef6f8;cursor:pointer;font:inherit;transition:border-color .12s,background .12s;box-shadow:none}
.eb-cat-card:hover{border-color:#ef5a2f;background:#1b333c}
.eb-cat-card[aria-pressed="true"]{border-color:#ffc83d;background:#1e3f4d;box-shadow:0 0 0 1.5px #ffc83d inset}
.eb-cat-top{display:flex;width:100%;align-items:center;justify-content:space-between;gap:4px;font-size:11px;color:#cde4ec}
.eb-cat-id{font:700 11px/1 ui-monospace,monospace;color:#ffe08a;background:#09151a;padding:2px 6px;border-radius:5px}
.eb-cat-name{font:700 12px/1.2 Rubik,system-ui,sans-serif;color:#fff;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;width:100%}
.eb-cat-dims{font-size:10.5px;color:#96d4e6}
.eb-cat-ports{font-size:10px;color:#b8d0d6;opacity:.9;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;width:100%}
.eb-cat-pager{flex:0 0 auto;display:flex;align-items:center;justify-content:space-between;gap:6px;padding-top:2px}
.eb-cat-page{font:700 11px/1 Rubik,system-ui,sans-serif;color:#14242a}
.eb-cat-pager button{min-height:30px;padding:4px 10px;border-radius:8px;border:1px solid #14242a22;background:#14242a;color:#eef6f8;cursor:pointer;font:600 11px/1 Rubik,system-ui,sans-serif;box-shadow:none}
.eb-cat-pager button:disabled{opacity:.38;cursor:default}
`;
  document.head.appendChild(st);
}

export function catalogPanel(el, bench, onSelect) {
  ensurePanelStyles();
  let query = '';
  let category = 'All';
  let page = 0;
  let selectedId = bench?.design || '';
  let catalog = null;
  let sdfMod = null;

  el.innerHTML = `
    <div class="eb-cat">
      <div class="eb-cat-head">
        <span class="eb-cat-title">LEGO Brick Library</span>
        <span class="eb-cat-count">Loading 25,235 parts…</span>
      </div>
      <input class="eb-cat-search" type="search" placeholder="Search 25,235 parts (e.g. 3001, gear, slope, 3701)…" aria-label="Search LEGO parts">
      <div class="eb-cat-pills" role="tablist" aria-label="Part categories">
        ${CATEGORIES.map(c => `<button type="button" class="eb-cat-pill" data-cat="${esc(c)}" aria-pressed="${c === category}">${esc(c)}</button>`).join('')}
      </div>
      <div class="eb-cat-meta"><span class="eb-cat-status"></span></div>
      <div class="eb-cat-grid"></div>
      <div class="eb-cat-pager">
        <button type="button" data-nav="prev" disabled>← Prev</button>
        <span class="eb-cat-page">Page 1</span>
        <button type="button" data-nav="next" disabled>Next →</button>
      </div>
    </div>`;

  const searchInput = el.querySelector('.eb-cat-search');
  const countEl = el.querySelector('.eb-cat-count');
  const statusEl = el.querySelector('.eb-cat-status');
  const gridEl = el.querySelector('.eb-cat-grid');
  const pillsEl = el.querySelector('.eb-cat-pills');
  const prevBtn = el.querySelector('[data-nav="prev"]');
  const nextBtn = el.querySelector('[data-nav="next"]');
  const pageEl = el.querySelector('.eb-cat-page');

  function selectPart(spec) {
    selectedId = spec.id;
    if (bench) {
      bench.design = spec.id;
      bench.catalogSpec = spec;
      bench.id = spec.family?.legacyId || 'brick';
      bench.f = 0;
      bench.erase = false;
      bench._k = null;
      if (typeof bench.refresh === 'function') bench.refresh();
    }
    if (typeof onSelect === 'function') onSelect(spec);
    render();
  }

  function render() {
    if (!catalog) return;
    const res = catalog.search(query, category, page, 24);
    page = res.page;
    countEl.textContent = `${catalog.total.toLocaleString()} parts · ${wasmReady ? 'Blood SDF' : 'SDF'}`;
    statusEl.textContent = query
      ? `${res.total.toLocaleString()} matches in ${category}`
      : `${res.total.toLocaleString()} parts in ${category}`;
    pageEl.textContent = `Page ${res.page + 1} / ${res.pages}`;
    prevBtn.disabled = res.page <= 0;
    nextBtn.disabled = res.page >= res.pages - 1;

    gridEl.replaceChildren();
    const frag = document.createDocumentFragment();
    for (const spec of res.items) {
      const hull = sdfMod ? sdfMod.getPartHull(spec) : { boxes: [1] };
      const ports = sdfMod ? sdfMod.getPartPorts(spec) : [];
      const [w, hp, l] = spec.s;
      const boxCount = hull.boxes.length;
      const portSummary = summarizePorts(spec, ports);

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'eb-cat-card';
      btn.setAttribute('aria-pressed', String(spec.id === selectedId));
      btn.innerHTML = `
        <span class="eb-cat-top">
          <span>${esc(spec.family.icon)} ${esc(spec.family.name)}</span>
          <span class="eb-cat-id">#${esc(spec.id)}</span>
        </span>
        <span class="eb-cat-name" title="${esc(spec.name)}">${esc(spec.name)}</span>
        <span class="eb-cat-dims">${w}×${l} · ${hp}p · ${boxCount} ${boxCount === 1 ? 'box' : 'boxes'}</span>
        <span class="eb-cat-ports" title="${esc(portSummary)}">${esc(portSummary)}</span>`;
      btn.onclick = () => selectPart(spec);
      frag.appendChild(btn);
    }
    gridEl.appendChild(frag);
  }

  searchInput.addEventListener('input', () => {
    query = searchInput.value;
    page = 0;
    render();
  });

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

  Promise.all([loadFullCatalog(), import('./sdf_mesh.js').catch(() => null)])
    .then(([cat, mod]) => {
      if (!el.contains(gridEl)) return;
      catalog = cat;
      sdfMod = mod;
      render();
    })
    .catch(err => {
      if (el.contains(countEl)) countEl.textContent = err.message || 'Catalog load failed';
    });

  return {
    refresh: render,
    setQuery(q) { searchInput.value = query = String(q ?? ''); page = 0; render(); },
    setCategory(c) { category = CATEGORIES.includes(c) ? c : 'All'; page = 0; render(); },
  };
}
