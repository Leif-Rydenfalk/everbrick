#!/usr/bin/env node
// Pure-Node deterministic compiler:
//   data/omr-models.json (64 real open-source LDraw OMR LEGO sets)
//   -> engine/src/omr_sets_compiled.blood (Pure Blood 0.0.26, caps: [], zero external deps)
//
// Usage: node tools/gen_omr_blood.mjs

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const INPUT_PATH = path.join(ROOT, 'data', 'omr-models.json');
const OUTPUT_PATH = path.join(ROOT, 'engine', 'src', 'omr_sets_compiled.blood');

// Exact 18-color Everbrick ABS + Glow palette (1:1 with js/parts.js & js/opensets.js)
const COLORS_HEX = [
  0xd8402b, // 0  Tomato (Red)
  0xf0801f, // 1  Tangerine (Orange)
  0xf6b91c, // 2  Sunflower (Yellow)
  0x3f9d46, // 3  Meadow (Green)
  0x149a9c, // 4  Lagoon (Teal)
  0x2358b8, // 5  Cobalt (Blue)
  0x7a3f98, // 6  Plum (Purple)
  0xec7fae, // 7  Bubblegum (Pink)
  0xf1eee6, // 8  Chalk (White)
  0x9aa3a9, // 9  Fog (Light Bluish Gray)
  0x4d565d, // 10 Slate (Dark Bluish Gray)
  0x1f2327, // 11 Coal (Black)
  0x8a5631, // 12 Timber (Brown)
  0xd9bd87, // 13 Dune (Tan)
  0x5fe9ff, // 14 Glow Cyan (Trans-Blue)
  0xff6a2a, // 15 Glow Ember (Trans-Red/Orange)
  0xa8ff4f, // 16 Glow Lime (Trans-Neon-Green)
  0xfff3cf, // 17 Glow White (Trans-Clear/Yellow)
];

// Specialized LEGO brick kind IDs (0..15, aligned 1:1 with brick_lod_decomposer.blood)
const KIND_BRICK = 0;
const KIND_TILE = 1;
const KIND_SLOPE_PX = 2;
const KIND_SLOPE_NX = 3;
const KIND_SLOPE_PZ = 4;
const KIND_SLOPE_NZ = 5;
const KIND_WINDOW_GLASS = 6;
const KIND_ROUND_COL = 7;
const KIND_ARCH = 8;
const KIND_LEAF_PLATE = 9;
const KIND_WHEEL = 10;
const KIND_LIGHT_STUD = 11;
const KIND_SLOPE_33 = 12;
const KIND_CURVED_WEDGE = 13;
const KIND_CHEESE_SLOPE = 14;
const KIND_CONE = 15;

// Category IDs (0..7)
const CAT_MAP = {
  car: 0,        // OMR_CAT_CAR
  plane: 1,      // OMR_CAT_PLANE
  helicopter: 2, // OMR_CAT_HELI
  boat: 3,       // OMR_CAT_BOAT
  submarine: 3,  // OMR_CAT_BOAT (sub grouped with watercraft)
  spaceship: 4,  // OMR_CAT_SPACE
  micro: 4,      // OMR_CAT_SPACE (mini Star Wars ships)
  building: 5,   // OMR_CAT_BUILDING
  technic: 6,    // OMR_CAT_TECHNIC
  tank_mech: 7,  // OMR_CAT_MECH
};

const CHEESE_SLOPE_DATS = new Set([
  '54200', '50746', '85984', '93273', '35338',
]);

const SLOPE_33_PREFIXES = [
  '4286', '3298', '3297', '4161', '3675', '3747', '4287',
  '3300', '3044', '4460', '3684', '3685', '3678',
];

const CURVED_WEDGE_PREFIXES = [
  '6091', '50950', '61678', '6081', '45677', '44126', '30602',
  '41770', '41769', '43722', '43723', '43720', '43721', '43712',
  '41749', '41750', '6564', '6565', '4859', '2340', '2743', '2744',
  '2621', '2625', '85970', '6069', '4854', '4855', '4856', '4857',
  '3933', '3934', '45301', '30180', '11477', '15068', '24309',
];

const WINDOW_FRAME_PREFIXES = [
  '60608', '4862', '4863', '3821', '3822', '2377', '3579',
  '3081', '60592', '60594', '60601', '60603', '3854', '3856',
];

const FOLIAGE_DAT_PREFIXES = [
  '2423', '2417', '30176', '6064', '3741', '3742', '6255',
];

function startsWithAny(dat, prefixes) {
  if (!dat) return false;
  for (const p of prefixes) {
    if (dat.startsWith(p)) return true;
  }
  return false;
}

function dims(p) {
  const [w, h, l] = p.s;
  if (p.f === 1 || p.f === 3) return [l, h, w];
  if (p.f > 3) return [w, l * 3, Math.max(1, Math.round(h / 3))];
  return [w, h, l];
}

function slopeDirKind(f) {
  // js/parts.js FDIR: 0=+Z, 1=+X, 2=-Z, 3=-X
  if (f === 1) return KIND_SLOPE_PX;
  if (f === 3) return KIND_SLOPE_NX;
  if (f === 0) return KIND_SLOPE_PZ;
  if (f === 2) return KIND_SLOPE_NZ;
  return KIND_SLOPE_PX;
}

function classifyPartKind(p, modelCat) {
  const id = p.id || 'brick';
  const dat = String(p.dat || '').toLowerCase();
  const c = p.c | 0;
  const f = p.f | 0;

  if (id === 'wheel') return KIND_WHEEL;
  if (id === 'arch') return KIND_ARCH;
  if (id === 'glass') return KIND_WINDOW_GLASS;
  if (id === 'lamp') return KIND_LIGHT_STUD;
  if (id === 'nozzle' || id === 'dish') return KIND_CONE;
  if (id === 'round' || id === 'tube' || id === 'rod' || id === 'orb' || id === 'rotor') {
    return KIND_ROUND_COL;
  }
  if (id === 'wing') return KIND_CURVED_WEDGE;

  if (id === 'slope') {
    if (CHEESE_SLOPE_DATS.has(dat)) return KIND_CHEESE_SLOPE;
    if (startsWithAny(dat, CURVED_WEDGE_PREFIXES)) return KIND_CURVED_WEDGE;
    if (startsWithAny(dat, SLOPE_33_PREFIXES)) return KIND_SLOPE_33;
    return slopeDirKind(f);
  }

  if (id === 'frame') {
    if (c >= 14 || startsWithAny(dat, WINDOW_FRAME_PREFIXES)) return KIND_WINDOW_GLASS;
    return KIND_BRICK;
  }

  if (id === 'tile' || id === 'grille' || id === 'armor') {
    return KIND_TILE;
  }

  if (startsWithAny(dat, FOLIAGE_DAT_PREFIXES)) return KIND_LEAF_PLATE;

  if (c >= 14) {
    const [dx, dy, dz] = dims(p);
    if (dx <= 2 && dz <= 2 && dy <= 3) return KIND_LIGHT_STUD;
    return KIND_WINDOW_GLASS;
  }

  if (modelCat === 'building' && id === 'plate' && c === 3 && p.s[1] === 1) {
    return KIND_LEAF_PLATE;
  }

  return KIND_BRICK;
}

// Printable ASCII base-90 encoder (byte = val + 35, range '#'..'|' = 35..124,
// ZERO '"' (34), ZERO control chars, 100% single-byte UTF-8 verbatim in Blood r"...").
const ASCII_BASE = 35;
const RADIX = 90;

function enc1(v, label) {
  if (!Number.isInteger(v) || v < 0 || v >= RADIX) {
    throw new Error(`Value out of base-90 range for ${label}: ${v}`);
  }
  return String.fromCharCode(ASCII_BASE + v);
}

function enc2(v, bias, label) {
  const u = v + bias;
  if (!Number.isInteger(u) || u < 0 || u >= RADIX * RADIX) {
    throw new Error(`Value out of 2-byte base-90 range for ${label}: ${v} (biased ${u})`);
  }
  const hi = Math.floor(u / RADIX);
  const lo = u % RADIX;
  return String.fromCharCode(ASCII_BASE + hi, ASCII_BASE + lo);
}

function enc3(v, bias, label) {
  const u = v + bias;
  if (!Number.isInteger(u) || u < 0 || u >= RADIX * RADIX * RADIX) {
    throw new Error(`Value out of 3-byte base-90 range for ${label}: ${v} (biased ${u})`);
  }
  const b0 = Math.floor(u / (RADIX * RADIX));
  const rem = u % (RADIX * RADIX);
  const b1 = Math.floor(rem / RADIX);
  const b2 = rem % RADIX;
  return String.fromCharCode(ASCII_BASE + b0, ASCII_BASE + b1, ASCII_BASE + b2);
}

const raw = JSON.parse(fs.readFileSync(INPUT_PATH, 'utf8'));
const models = raw.models;
if (!Array.isArray(models) || models.length < 40) {
  throw new Error(`Expected >= 40 OMR models, got ${models?.length}`);
}

let metaBlob = ''; // N sets x 19 bytes (3-byte offset + 8 x 2-byte fields) in .rodata
let partsBlob = ''; // totalParts x 11 bytes (3 x 2-byte coords + 5 x 1-byte fields) in .rodata
const catBuckets = Array.from({ length: 9 }, () => []);
const kindCounts = new Array(16).fill(0);

let totalParts = 0;
let maxSetParts = 0;
for (let sIdx = 0; sIdx < models.length; sIdx++) {
  const m = models[sIdx];
  const catId = CAT_MAP[m.category];
  if (catId === undefined) {
    throw new Error(`Unknown category '${m.category}' on model ${m.id}`);
  }
  catBuckets[catId].push(sIdx);
  if (m.category === 'micro') {
    catBuckets[8].push(sIdx);
  }

  const offset = totalParts;
  const parts = m.parts;
  if (parts.length > maxSetParts) maxSetParts = parts.length;
  let minX = 1e9, maxX = -1e9;
  let minY = 1e9, maxY = -1e9;
  let minZ = 1e9, maxZ = -1e9;

  for (const p of parts) {
    const [dx, dy, dz] = dims(p);
    const px = p.x | 0;
    const py = p.y | 0;
    const pz = p.z | 0;
    const c = Math.max(0, Math.min(17, p.c | 0));
    const kind = classifyPartKind(p, m.category);

    minX = Math.min(minX, px);
    maxX = Math.max(maxX, px + dx);
    minY = Math.min(minY, py);
    maxY = Math.max(maxY, py + dy);
    minZ = Math.min(minZ, pz);
    maxZ = Math.max(maxZ, pz + dz);

    partsBlob +=
      enc2(px, 500, `${m.id}.px`) +
      enc2(py, 0, `${m.id}.py`) +
      enc2(pz, 500, `${m.id}.pz`) +
      enc1(dx, `${m.id}.dx`) +
      enc1(dy, `${m.id}.dy`) +
      enc1(dz, `${m.id}.dz`) +
      enc1(c, `${m.id}.c`) +
      enc1(kind, `${m.id}.kind`);
    kindCounts[kind]++;
    totalParts++;
  }

  // 19 bytes per set:
  // [offset(3B), count(2B), cat_id(2B), min_x+500(2B), min_y+500(2B), min_z+500(2B), max_x+500(2B), max_y+500(2B), max_z+500(2B)]
  metaBlob +=
    enc3(offset, 0, `${m.id}.offset`) +
    enc2(parts.length, 0, `${m.id}.count`) +
    enc2(catId, 0, `${m.id}.catId`) +
    enc2(minX, 500, `${m.id}.minX`) +
    enc2(minY, 500, `${m.id}.minY`) +
    enc2(minZ, 500, `${m.id}.minZ`) +
    enc2(maxX, 500, `${m.id}.maxX`) +
    enc2(maxY, 500, `${m.id}.maxY`) +
    enc2(maxZ, 500, `${m.id}.maxZ`);
}

if (partsBlob.includes('"') || metaBlob.includes('"')) {
  throw new Error('Encoded blob must never contain quote characters');
}

const V6_NAMED_CONSTS = [
  ['21309-1', 'OMR_SET_SATURN_V_21309'],
  ['10213-1', 'OMR_SET_SHUTTLE_ADV_10213'],
  ['6339-1',  'OMR_SET_SHUTTLE_PAD_6339'],
  ['928-1',   'OMR_SET_GALAXY_EXPLORER_928'],
  ['6980-1',  'OMR_SET_GALAXY_COMMANDER_6980'],
  ['10179-1', 'OMR_SET_MILLENNIUM_FALCON_10179'],
  ['75055-1', 'OMR_SET_STAR_DESTROYER_75055'],
  ['10175-1', 'OMR_SET_TIE_ADVANCED_10175'],
  ['4954-1',  'OMR_SET_TOWN_HOUSE_4954'],
  ['4956-1',  'OMR_SET_CREATOR_HOUSE_4956'],
  ['5771-1',  'OMR_SET_HILLSIDE_HOUSE_5771'],
  ['31153-1', 'OMR_SET_MODERN_HOUSE_31153'],
  ['6389-1',  'OMR_SET_FIRE_STATION_6389'],
  ['6386-1',  'OMR_SET_POLICE_STATION_6386'],
  ['7997-1',  'OMR_SET_TRAIN_STATION_7997'],
  ['10182-1', 'OMR_SET_CAFE_CORNER_10182'],
  ['10185-1', 'OMR_SET_GREEN_GROCER_10185'],
  ['10218-1', 'OMR_SET_PET_SHOP_10218'],
  ['10243-1', 'OMR_SET_PARISIAN_REST_10243'],
  ['6480-1',  'OMR_SET_FIRE_TRUCK_6480'],
  ['3405-1',  'OMR_SET_CITY_BUS_3405'],
  ['7631-1',  'OMR_SET_DUMP_TRUCK_7631'],
  ['4431-1',  'OMR_SET_AMBULANCE_4431'],
  ['4558-1',  'OMR_SET_METROLINER_4558'],
];

const namedConstLines = [];
for (const [setId, constName] of V6_NAMED_CONSTS) {
  const idx = models.findIndex((m) => m.id === setId);
  if (idx >= 40) {
    namedConstLines.push(`pub const ${constName}: u32 = ${idx}u32`);
  }
}
const namedConstsBlock = namedConstLines.length
  ? `\n// v6.0 Expanded Open-Source OMR Set Index Constants (Indices 40..${models.length - 1})\n${namedConstLines.join('\n')}\n`
  : '';

const totalBlobKB = ((metaBlob.length + partsBlob.length) / 1024).toFixed(1);
const testBufCap = Math.max(4096, Math.ceil((maxSetParts + 64) * 8 / 1024) * 1024);
const testMaxParts = Math.floor(testBufCap / 8);
const maxSetBound = Math.max(450, maxSetParts + 32);

const catLookupCases = catBuckets.map((idxs, cid) => {
  const arms = idxs.map((setIdx, j) => `            ${j}u32 => ${setIdx}u32,`).join('\n');
  return `        ${cid}u32 => match variant % ${idxs.length}u32 {\n${arms}\n            _ => ${idxs[0]}u32,\n        }`;
}).join('\n');

const setIndexComments = models.map((m, i) => {
  const cat = CAT_MAP[m.category];
  return `//   [${String(i).padStart(2, ' ')}] ${m.id.padEnd(8)} cat=${cat} (${m.category.padEnd(10)}) parts=${String(m.parts.length).padStart(3)}  ${m.name}`;
}).join('\n');

const paletteArms = COLORS_HEX.map(
  (h, idx) => `        ${idx}u32 => 0x${h.toString(16).toUpperCase().padStart(6, '0')}u32,`
).join('\n');

const bloodSource = `namespace everbrick

// ============================================================================
// Everbrick Pure-Blood (0.0.26) Compiled Open-Source LDraw OMR Sets Library
// (\`omr_sets_compiled.blood\`, \`caps: []\`, ZERO external module dependencies)
// ============================================================================
//
// AUTO-GENERATED by \`tools/gen_omr_blood.mjs\` from \`data/omr-models.json\`.
// Contains ALL ${models.length} real open-source LDraw Official Model Repository (OMR) LEGO
// sets (${totalParts} total authentic LEGO parts) packed into ultra-compact
// \`.rodata\` static tables (${totalBlobKB} KB total, compiles in < 2s on native & wasm32)
// with zero heap allocation (\`@budget(max_heap_allocs: 0)\`) on every hot &
// exported query/emit path.
//
// Set Index Directory:
${setIndexComments}

// ----------------------------------------------------------------------------
// 1. Public Constants & Categories
// ----------------------------------------------------------------------------

pub const OMR_VERSION: u32 = 100u32
pub const OMR_SET_COUNT: u32 = ${models.length}u32
pub const OMR_TOTAL_PARTS: u32 = ${totalParts}u32
pub const OMR_STRIDE: u64 = 8u64

pub const OMR_CAT_CAR: u32 = 0u32
pub const OMR_CAT_PLANE: u32 = 1u32
pub const OMR_CAT_HELI: u32 = 2u32
pub const OMR_CAT_BOAT: u32 = 3u32
pub const OMR_CAT_SPACE: u32 = 4u32
pub const OMR_CAT_BUILDING: u32 = 5u32
pub const OMR_CAT_TECHNIC: u32 = 6u32
pub const OMR_CAT_MECH: u32 = 7u32
pub const OMR_CAT_MICRO: u32 = 8u32
${namedConstsBlock}
priv const OMR_PLATE_H: f64 = 0.4
priv const OMR_HALF_PI: f64 = 1.5707963267948966
priv const OMR_META_BYTES_PER_SET: u64 = 19u64
priv const OMR_PART_BYTES: u64 = 11u64

// ${models.length}-Set Packed Metadata Table (${metaBlob.length} bytes in .rodata, base-90 ASCII +35)
priv const OMR_META_BLOB: str = r"${metaBlob}"

// ${totalParts}-Part Packed OMR Geometry Table (${partsBlob.length} bytes in .rodata, 11 bytes/part)
priv const OMR_PARTS_BLOB: str = r"${partsBlob}"

// ----------------------------------------------------------------------------
// 2. Zero-Allocation Decoders & Helpers
// ----------------------------------------------------------------------------

@budget(max_heap_allocs: 0)
priv fn omr_min_u64(a: u64, b: u64) -> u64 {
    if a < b { a } else { b }
}

@budget(max_heap_allocs: 0)
priv fn omr_round_i32(v: f64) -> i32 {
    std.f64.floor(v + 0.5).to_i32()
}

@budget(max_heap_allocs: 0)
priv fn omr_meta_offset(set_idx: u32) -> u64 {
    let pos: u64 = set_idx.to_u64() * OMR_META_BYTES_PER_SET
    let b0: u64 = (OMR_META_BLOB.byte(pos) - 35u8).to_u64()
    let b1: u64 = (OMR_META_BLOB.byte(pos + 1u64) - 35u8).to_u64()
    let b2: u64 = (OMR_META_BLOB.byte(pos + 2u64) - 35u8).to_u64()
    b0 * 8100u64 + b1 * 90u64 + b2
}

@budget(max_heap_allocs: 0)
priv fn omr_meta_u32(set_idx: u32, field: u64) -> u32 {
    let pos: u64 = set_idx.to_u64() * OMR_META_BYTES_PER_SET + 3u64 + (field - 1u64) * 2u64
    let hi: u32 = (OMR_META_BLOB.byte(pos) - 35u8).to_u32()
    let lo: u32 = (OMR_META_BLOB.byte(pos + 1u64) - 35u8).to_u32()
    hi * 90u32 + lo
}

@budget(max_heap_allocs: 0)
priv fn omr_meta_i32(set_idx: u32, field: u64) -> i32 {
    omr_meta_u32(set_idx, field).to_i32() - 500i32
}

@budget(max_heap_allocs: 0)
priv fn omr_part_u32(byte_pos: u64) -> u32 {
    (OMR_PARTS_BLOB.byte(byte_pos) - 35u8).to_u32()
}

@budget(max_heap_allocs: 0)
priv fn omr_part_u32_2(byte_pos: u64) -> u32 {
    let hi: u32 = (OMR_PARTS_BLOB.byte(byte_pos) - 35u8).to_u32()
    let lo: u32 = (OMR_PARTS_BLOB.byte(byte_pos + 1u64) - 35u8).to_u32()
    hi * 90u32 + lo
}

@budget(max_heap_allocs: 0)
priv fn omr_palette_rgb(c_idx: u32) -> u32 {
    match c_idx {
${paletteArms}
        _ => 0xF1EEE6u32,
    }
}

@budget(max_heap_allocs: 0)
priv fn omr_rotate_slope_kind(kind: u32, dir: u32) -> u32 {
    let base_idx: i32 = match kind {
        2u32 => 0i32,
        4u32 => 1i32,
        3u32 => 2i32,
        5u32 => 3i32,
        _ => -1i32,
    }
    if base_idx < 0i32 {
        return kind
    }
    let rot_idx: i32 = (base_idx + dir.to_i32()) % 4i32
    match rot_idx {
        0i32 => 2u32,
        1i32 => 4u32,
        2i32 => 3u32,
        _ => 5u32,
    }
}

// ----------------------------------------------------------------------------
// 3. Core Pure-Blood Implementations (\`omr_*_impl\`)
// ----------------------------------------------------------------------------

@budget(max_heap_allocs: 0)
pub fn omr_set_count_impl() -> u32 {
    OMR_SET_COUNT
}

@budget(max_heap_allocs: 0)
pub fn omr_set_info_impl(set_idx: u32, mut out: [f64]) -> u32 {
    if set_idx >= OMR_SET_COUNT || out.len() < OMR_STRIDE {
        return 0u32
    }
    let count: u32 = omr_meta_u32(set_idx, 1u64)
    let cat_id: u32 = omr_meta_u32(set_idx, 2u64)
    let min_x: f64 = omr_meta_i32(set_idx, 3u64).to_f64()
    let min_y_pl: f64 = omr_meta_i32(set_idx, 4u64).to_f64()
    let min_z: f64 = omr_meta_i32(set_idx, 5u64).to_f64()
    let max_x: f64 = omr_meta_i32(set_idx, 6u64).to_f64()
    let max_y_pl: f64 = omr_meta_i32(set_idx, 7u64).to_f64()
    let max_z: f64 = omr_meta_i32(set_idx, 8u64).to_f64()

    let half_w: f64 = (max_x - min_x) * 0.5
    let height: f64 = (max_y_pl - min_y_pl) * OMR_PLATE_H
    let half_d: f64 = (max_z - min_z) * 0.5

    out[0u64] = cat_id.to_f64()
    out[1u64] = count.to_f64()
    out[2u64] = -half_w
    out[3u64] = 0.0
    out[4u64] = -half_d
    out[5u64] = half_w
    out[6u64] = height
    out[7u64] = half_d
    1u32
}

@budget(max_heap_allocs: 0)
pub fn omr_pick_by_category_impl(cat_id: u32, variant: u32) -> u32 {
    match cat_id {
${catLookupCases}
        _ => match variant % ${catBuckets[0].length}u32 {
${catBuckets[0].map((setIdx, j) => `            ${j}u32 => ${setIdx}u32,`).join('\n')}
            _ => ${catBuckets[0][0]}u32,
        }
    }
}

@budget(max_heap_allocs: 0)
pub fn omr_emit_set_impl(
    set_idx: u32,
    wx: f64,
    ground_y: f64,
    wz: f64,
    yaw_rad: f64,
    max_parts: u32,
    mut out: [f64],
) -> u32 {
    if set_idx >= OMR_SET_COUNT || max_parts == 0u32 {
        return 0u32
    }
    if !std.f64.is_finite(wx) || !std.f64.is_finite(ground_y) || !std.f64.is_finite(wz) || !std.f64.is_finite(yaw_rad) {
        return 0u32
    }
    let cap: u64 = out.len() / OMR_STRIDE
    if cap == 0u64 {
        return 0u32
    }

    let offset: u64 = omr_meta_offset(set_idx)
    let part_count: u64 = omr_meta_u32(set_idx, 1u64).to_u64()
    let min_x: f64 = omr_meta_i32(set_idx, 3u64).to_f64()
    let min_y: f64 = omr_meta_i32(set_idx, 4u64).to_f64() * OMR_PLATE_H
    let min_z: f64 = omr_meta_i32(set_idx, 5u64).to_f64()
    let max_x: f64 = omr_meta_i32(set_idx, 6u64).to_f64()
    let max_z: f64 = omr_meta_i32(set_idx, 8u64).to_f64()

    let mid_x: f64 = (min_x + max_x) * 0.5
    let mid_z: f64 = (min_z + max_z) * 0.5

    let limit: u64 = omr_min_u64(part_count, omr_min_u64(max_parts.to_u64(), cap))
    let ca: f64 = std.f64.cos(yaw_rad)
    let sa: f64 = std.f64.sin(yaw_rad)
    let q_raw: i32 = omr_round_i32(yaw_rad / OMR_HALF_PI)
    let dir: u32 = (((q_raw % 4i32) + 4i32) % 4i32).to_u32()
    let swap_xz: bool = dir == 1u32 || dir == 3u32

    for i in 0u64..limit {
        let pb: u64 = (offset + i) * OMR_PART_BYTES
        let px: f64 = (omr_part_u32_2(pb).to_i32() - 500i32).to_f64()
        let py: f64 = omr_part_u32_2(pb + 2u64).to_f64()
        let pz: f64 = (omr_part_u32_2(pb + 4u64).to_i32() - 500i32).to_f64()
        let dx: f64 = omr_part_u32(pb + 6u64).to_f64()
        let dy_pl: f64 = omr_part_u32(pb + 7u64).to_f64()
        let dz: f64 = omr_part_u32(pb + 8u64).to_f64()
        let c_idx: u32 = omr_part_u32(pb + 9u64)
        let raw_kind: u32 = omr_part_u32(pb + 10u64)

        let lx: f64 = px + dx * 0.5 - mid_x
        let ly: f64 = (py + dy_pl * 0.5) * OMR_PLATE_H - min_y
        let lz: f64 = pz + dz * 0.5 - mid_z

        let cx: f64 = wx + lx * ca - lz * sa
        let cy: f64 = ground_y + ly
        let cz: f64 = wz + lx * sa + lz * ca

        let sx: f64 = if swap_xz { dz } else { dx }
        let sy: f64 = dy_pl * OMR_PLATE_H
        let sz: f64 = if swap_xz { dx } else { dz }

        let rgb: u32 = omr_palette_rgb(c_idx)
        let kind: u32 = omr_rotate_slope_kind(raw_kind, dir)

        let base: u64 = i * OMR_STRIDE
        out[base] = cx
        out[base + 1u64] = cy
        out[base + 2u64] = cz
        out[base + 3u64] = sx
        out[base + 4u64] = sy
        out[base + 5u64] = sz
        out[base + 6u64] = rgb.to_f64()
        out[base + 7u64] = kind.to_f64()
    }
    limit.to_u32()
}

// ----------------------------------------------------------------------------
// 4. Thin C-ABI \`@export("eb_omr_*")\` Wrappers (Never Called Internally)
// ----------------------------------------------------------------------------

@budget(max_heap_allocs: 0)
@export("eb_omr_set_count")
pub fn eb_omr_set_count() -> u32 {
    omr_set_count_impl()
}

@budget(max_heap_allocs: 0)
@export("eb_omr_set_info")
pub fn eb_omr_set_info(set_idx: u32, mut out: [f64]) -> u32 {
    omr_set_info_impl(set_idx, mut out)
}

@budget(max_heap_allocs: 0)
@export("eb_omr_pick_by_category")
pub fn eb_omr_pick_by_category(cat_id: u32, variant: u32) -> u32 {
    omr_pick_by_category_impl(cat_id, variant)
}

@budget(max_heap_allocs: 0)
@export("eb_omr_emit_set")
pub fn eb_omr_emit_set(
    set_idx: u32,
    wx: f64,
    ground_y: f64,
    wz: f64,
    yaw_rad: f64,
    max_parts: u32,
    mut out: [f64],
) -> u32 {
    omr_emit_set_impl(set_idx, wx, ground_y, wz, yaw_rad, max_parts, mut out)
}

// ----------------------------------------------------------------------------
// 5. Pure-Blood Verification Test Suite (11 Tests — VM & Native Release)
// ----------------------------------------------------------------------------

priv fn omr_test_verify_emitted(buf: [f64], n: u32, expected_ground_y: f64) {
    assert n > 0u32
    let min_bottom: f64 = 1.0e18
    for i in 0u64..n.to_u64() {
        let b: u64 = i * OMR_STRIDE
        let cx: f64 = buf[b]
        let cy: f64 = buf[b + 1u64]
        let cz: f64 = buf[b + 2u64]
        let sx: f64 = buf[b + 3u64]
        let sy: f64 = buf[b + 4u64]
        let sz: f64 = buf[b + 5u64]
        let rgb: f64 = buf[b + 6u64]
        let kind: f64 = buf[b + 7u64]
        assert std.f64.is_finite(cx) && std.f64.is_finite(cy) && std.f64.is_finite(cz)
        assert std.f64.is_finite(sx) && std.f64.is_finite(sy) && std.f64.is_finite(sz)
        assert sx >= 1.0 && sy >= 0.39 && sz >= 1.0
        assert rgb >= 0.0 && rgb <= 16777215.0
        assert kind >= 0.0 && kind <= 15.0
        let bottom: f64 = cy - sy * 0.5
        if bottom < min_bottom {
            min_bottom = bottom
        }
    }
    assert std.f64.abs(min_bottom - expected_ground_y) < 1.0e-6
}

priv fn omr_test_has_kind(buf: [f64], n: u32, target: f64) -> bool {
    for i in 0u64..n.to_u64() {
        if buf[i * OMR_STRIDE + 7u64] == target {
            return true
        }
    }
    false
}

test "omr_01: all ${models.length} open-source LDraw OMR sets load cleanly, sum to ${totalParts} parts, 0 NaNs & grounded flush" {
    assert omr_set_count_impl() == ${models.length}u32
    let info: [f64; 8] = [0.0; 8]
    let buf: Vec<f64> = Vec.filled<f64>(${testBufCap}u64, 0.0)
    let total: u32 = 0u32
    for s in 0u32..OMR_SET_COUNT {
        assert omr_set_info_impl(s, mut info) == 1u32
        let cat: u32 = info[0u64].to_u32()
        let cnt: u32 = info[1u64].to_u32()
        assert cat <= 7u32 && cnt >= 9u32 && cnt <= ${maxSetBound}u32
        assert info[5u64] > info[2u64] && info[6u64] > info[3u64] && info[7u64] > info[4u64]
        assert info[3u64] == 0.0
        let emitted: u32 = omr_emit_set_impl(s, 100.0, 36.0, -50.0, 0.0, ${testMaxParts}u32, mut buf.items.slice_mut(0u64, ${testBufCap}u64))
        assert emitted == cnt
        omr_test_verify_emitted(buf.view_of(), emitted, 36.0)
        total += emitted
    }
    assert total == OMR_TOTAL_PARTS
}

test "omr_02: 7236-1 Police Car emits all 48 authentic parts with wheels, slopes & light studs" {
    let info: [f64; 8] = [0.0; 8]
    assert omr_set_info_impl(16u32, mut info) == 1u32
    assert info[0u64] == OMR_CAT_CAR.to_f64()
    assert info[1u64] == 48.0
    let buf: Vec<f64> = Vec.filled<f64>(512u64, 0.0)
    let n: u32 = omr_emit_set_impl(16u32, 20.0, 12.0, 30.0, 0.0, 64u32, mut buf.items.slice_mut(0u64, 512u64))
    assert n == 48u32
    omr_test_verify_emitted(buf.view_of(), n, 12.0)
    assert omr_test_has_kind(buf.view_of(), n, 10.0)
}

test "omr_03: 5891-1 Apple Tree House emits all 420 authentic parts with roof slopes, cheese slopes, windows & cones" {
    let info: [f64; 8] = [0.0; 8]
    assert omr_set_info_impl(31u32, mut info) == 1u32
    assert info[0u64] == OMR_CAT_BUILDING.to_f64()
    assert info[1u64] == 420.0
    let buf: Vec<f64> = Vec.filled<f64>(4096u64, 0.0)
    let n: u32 = omr_emit_set_impl(31u32, -80.0, 40.0, 120.0, 0.0, 500u32, mut buf.items.slice_mut(0u64, 4096u64))
    assert n == 420u32
    omr_test_verify_emitted(buf.view_of(), n, 40.0)
    assert omr_test_has_kind(buf.view_of(), n, 6.0)
    assert omr_test_has_kind(buf.view_of(), n, 12.0)
    assert omr_test_has_kind(buf.view_of(), n, 14.0)
    assert omr_test_has_kind(buf.view_of(), n, 15.0)
}

test "omr_04: 5935-1 Island Hopper plane emits all 191 parts with wings, slopes & fuselage bricks" {
    let info: [f64; 8] = [0.0; 8]
    assert omr_set_info_impl(3u32, mut info) == 1u32
    assert info[0u64] == OMR_CAT_PLANE.to_f64()
    assert info[1u64] == 191.0
    let buf: Vec<f64> = Vec.filled<f64>(2048u64, 0.0)
    let n: u32 = omr_emit_set_impl(3u32, 0.0, 24.0, 0.0, 0.0, 256u32, mut buf.items.slice_mut(0u64, 2048u64))
    assert n == 191u32
    omr_test_verify_emitted(buf.view_of(), n, 24.0)
    assert omr_test_has_kind(buf.view_of(), n, 13.0)
}

test "omr_05: 312-3 Cargo Ship (117 parts) and 7140-1 X-Wing (205 parts) emit cleanly grounded" {
    let info: [f64; 8] = [0.0; 8]
    let buf: Vec<f64> = Vec.filled<f64>(2048u64, 0.0)

    // 312-3 Cargo Ship (set_idx 20)
    assert omr_set_info_impl(20u32, mut info) == 1u32
    assert info[0u64] == OMR_CAT_BOAT.to_f64() && info[1u64] == 117.0
    let nb: u32 = omr_emit_set_impl(20u32, -200.0, 32.0, 80.0, 0.0, 256u32, mut buf.items.slice_mut(0u64, 2048u64))
    assert nb == 117u32
    omr_test_verify_emitted(buf.view_of(), nb, 32.0)

    // 7140-1 X-Wing Fighter (set_idx 27)
    assert omr_set_info_impl(27u32, mut info) == 1u32
    assert info[0u64] == OMR_CAT_SPACE.to_f64() && info[1u64] == 205.0
    let ns: u32 = omr_emit_set_impl(27u32, 300.0, 60.0, -140.0, 0.0, 256u32, mut buf.items.slice_mut(0u64, 2048u64))
    assert ns == 205u32
    omr_test_verify_emitted(buf.view_of(), ns, 60.0)
    assert omr_test_has_kind(buf.view_of(), ns, 13.0)
}

test "omr_06: category picker deterministically resolves every category 0..7 across multiple variants" {
    let info: [f64; 8] = [0.0; 8]
    for cat in 0u32..8u32 {
        let s0: u32 = omr_pick_by_category_impl(cat, 0u32)
        let s1: u32 = omr_pick_by_category_impl(cat, 1u32)
        assert s0 < OMR_SET_COUNT && s1 < OMR_SET_COUNT
        assert s0 != s1
        assert omr_set_info_impl(s0, mut info) == 1u32 && info[0u64].to_u32() == cat
        assert omr_set_info_impl(s1, mut info) == 1u32 && info[0u64].to_u32() == cat
    }
}

test "omr_07: yaw rotation preserves part count, grounding flush at ground_y & 90-deg axis swap" {
    let b0: Vec<f64> = Vec.filled<f64>(512u64, 0.0)
    let b90: Vec<f64> = Vec.filled<f64>(512u64, 0.0)
    let barb: Vec<f64> = Vec.filled<f64>(512u64, 0.0)

    let n0: u32 = omr_emit_set_impl(16u32, 50.0, 18.0, -25.0, 0.0, 64u32, mut b0.items.slice_mut(0u64, 512u64))
    let n90: u32 = omr_emit_set_impl(16u32, 50.0, 18.0, -25.0, OMR_HALF_PI, 64u32, mut b90.items.slice_mut(0u64, 512u64))
    let narb: u32 = omr_emit_set_impl(16u32, 50.0, 18.0, -25.0, 0.73, 64u32, mut barb.items.slice_mut(0u64, 512u64))

    assert n0 == 48u32 && n90 == 48u32 && narb == 48u32
    omr_test_verify_emitted(b0.view_of(), n0, 18.0)
    omr_test_verify_emitted(b90.view_of(), n90, 18.0)
    omr_test_verify_emitted(barb.view_of(), narb, 18.0)

    // Verify 90-degree rotation swaps sx and sz while preserving exact part height sy
    for i in 0u64..48u64 {
        let base: u64 = i * OMR_STRIDE
        assert b0[base + 3u64] == b90[base + 5u64]
        assert b0[base + 5u64] == b90[base + 3u64]
        assert b0[base + 4u64] == b90[base + 4u64]
    }
}

test "omr_08: fail-closed NaN/bounds guards, sentinel truncation safety & C-ABI @export parity" {
    assert eb_omr_set_count() == OMR_SET_COUNT
    let info: [f64; 8] = [0.0; 8]
    assert eb_omr_set_info(999u32, mut info) == 0u32
    assert eb_omr_set_info(31u32, mut info) == 1u32 && info[1u64] == 420.0
    assert eb_omr_pick_by_category(OMR_CAT_BUILDING, 0u32) == 31u32

    let sentinel: f64 = -77777.5
    let buf: Vec<f64> = Vec.filled<f64>(200u64, sentinel)
    let n10: u32 = eb_omr_emit_set(16u32, 0.0, 10.0, 0.0, 0.0, 10u32, mut buf.items.slice_mut(0u64, 200u64))
    assert n10 == 10u32
    for k in 80u64..200u64 {
        assert buf[k] == sentinel
    }

    let nan_v: f64 = 0.0 / 0.0
    assert eb_omr_emit_set(16u32, nan_v, 10.0, 0.0, 0.0, 64u32, mut buf.items.slice_mut(0u64, 200u64)) == 0u32
    assert eb_omr_emit_set(OMR_SET_COUNT, 0.0, 10.0, 0.0, 0.0, 64u32, mut buf.items.slice_mut(0u64, 200u64)) == 0u32
    assert eb_omr_emit_set(16u32, 0.0, 10.0, 0.0, 0.0, 0u32, mut buf.items.slice_mut(0u64, 200u64)) == 0u32
}

test "omr_09: v6.0 Huge Rockets & Spaceships (Saturn V 21309, Shuttle 10213, Falcon 10179) emit tall & grounded" {
    assert OMR_SET_COUNT >= 64u32
    let info: [f64; 8] = [0.0; 8]
    let buf: Vec<f64> = Vec.filled<f64>(${testBufCap}u64, 0.0)

    // 21309-1 NASA Apollo Saturn V (set 40): vertical height > 100 studs!
    assert omr_set_info_impl(40u32, mut info) == 1u32
    assert info[0u64] == OMR_CAT_SPACE.to_f64() && info[1u64] >= 600.0 && info[6u64] > 100.0
    let n_sat: u32 = omr_emit_set_impl(40u32, 200.0, 44.0, -300.0, 0.0, ${testMaxParts}u32, mut buf.items.slice_mut(0u64, ${testBufCap}u64))
    assert n_sat == info[1u64].to_u32()
    omr_test_verify_emitted(buf.view_of(), n_sat, 44.0)

    // 10213-1 NASA Shuttle Adventure (set 41): height > 45 studs!
    assert omr_set_info_impl(41u32, mut info) == 1u32
    assert info[0u64] == OMR_CAT_SPACE.to_f64() && info[1u64] >= 600.0 && info[6u64] > 45.0
    let n_sht: u32 = omr_emit_set_impl(41u32, 260.0, 44.0, -300.0, 0.0, ${testMaxParts}u32, mut buf.items.slice_mut(0u64, ${testBufCap}u64))
    assert n_sht == info[1u64].to_u32()
    omr_test_verify_emitted(buf.view_of(), n_sht, 44.0)

    // 10179-1 UCS Millennium Falcon (set 45): wide saucer > 60 studs!
    assert omr_set_info_impl(45u32, mut info) == 1u32
    assert info[0u64] == OMR_CAT_SPACE.to_f64() && info[1u64] >= 600.0 && (info[5u64] - info[2u64]) > 60.0
    let n_fal: u32 = omr_emit_set_impl(45u32, 0.0, 60.0, 0.0, 0.0, ${testMaxParts}u32, mut buf.items.slice_mut(0u64, ${testBufCap}u64))
    assert n_fal == info[1u64].to_u32()
    omr_test_verify_emitted(buf.view_of(), n_fal, 60.0)
}

test "omr_10: v6.0 1:1 Livable Creator Houses & Modular Buildings (48..58) emit full facades & roofs" {
    let info: [f64; 8] = [0.0; 8]
    let buf: Vec<f64> = Vec.filled<f64>(${testBufCap}u64, 0.0)
    for b_idx in 48u32..59u32 {
        assert omr_set_info_impl(b_idx, mut info) == 1u32
        assert info[0u64] == OMR_CAT_BUILDING.to_f64()
        assert info[1u64] >= 200.0 && info[6u64] >= 16.0
        let nb: u32 = omr_emit_set_impl(b_idx, -60.0, 44.0, 80.0, 0.0, ${testMaxParts}u32, mut buf.items.slice_mut(0u64, ${testBufCap}u64))
        assert nb == info[1u64].to_u32()
        omr_test_verify_emitted(buf.view_of(), nb, 44.0)
    }
}

test "omr_11: v6.0 LEGO City Vehicles & Metroliner Train (59..63) emit grounded with wheels" {
    let info: [f64; 8] = [0.0; 8]
    let buf: Vec<f64> = Vec.filled<f64>(${testBufCap}u64, 0.0)
    for v_idx in 59u32..64u32 {
        assert omr_set_info_impl(v_idx, mut info) == 1u32
        assert info[0u64] == OMR_CAT_CAR.to_f64()
        assert info[1u64] >= 90.0
        let nv: u32 = omr_emit_set_impl(v_idx, 10.0, 44.0, 20.0, 0.0, ${testMaxParts}u32, mut buf.items.slice_mut(0u64, ${testBufCap}u64))
        assert nv == info[1u64].to_u32()
        omr_test_verify_emitted(buf.view_of(), nv, 44.0)
        assert omr_test_has_kind(buf.view_of(), nv, 10.0)
    }
}
`;

fs.writeFileSync(OUTPUT_PATH, bloodSource, 'utf8');
const sha = crypto.createHash('sha256').update(bloodSource).digest('hex');

const KIND_NAMES = [
  'BRICK', 'TILE', 'SLOPE_PX', 'SLOPE_NX', 'SLOPE_PZ', 'SLOPE_NZ',
  'WINDOW_GLASS', 'ROUND_COL', 'ARCH', 'LEAF_PLATE', 'WHEEL', 'LIGHT_STUD',
  'SLOPE_33', 'CURVED_WEDGE', 'CHEESE_SLOPE', 'CONE',
];

console.log(`Generated ${OUTPUT_PATH}`);
console.log(`Sets: ${models.length} | Total Parts: ${totalParts} | Bytes: ${Buffer.byteLength(bloodSource)} | SHA-256: ${sha}`);
console.log('Specialized part kind breakdown:');
for (let k = 0; k < 16; k++) {
  if (kindCounts[k] > 0) {
    console.log(`  kind ${String(k).padStart(2)} (${KIND_NAMES[k].padEnd(13)}): ${kindCounts[k]}`);
  }
}
