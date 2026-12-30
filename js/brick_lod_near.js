// Everbrick v4.6 — Live Playable Real-Time 1:1 LEGO Brick LOD-0 Promoter
// Automatically promotes every nearby Mega-World skyscraper, townhouse, classical
// monument (Colosseum, Parthenon, Pantheon, Aqueduct), Suspension Bridge bay, tree,
// and vehicle into real 1:1 individual LEGO bricks (strictly sx <= 4, sz <= 4, sy <= 1.2)
// with micro-parting seams, real 3D cylindrical exposed studs, 45° slopes, translucent
// glass panes, round columns/wheels, and 1x4 arches in strictly 7 GPU InstancedMesh
// draw calls for 60-120 FPS on desktop, iPad, and phone.
//
// Integrates directly with native WASM (`engine.eb_bd_*`) when exported, with an exact
// 1:1 deterministic JS decomposer fallback for instant boot and headless tests.
import * as THREE from 'three';
import { H, PL, clamp, lerp, hash } from './util.js';
import { engine, wasmReady, wasmBuf } from './kernel.js';
import { getMegaWorldCatalog, sampleMegaTerrainJS } from './mega_world.js';

// ============================================================================
// 1. STRICT 1:1 LEGO BRICK CONSTANTS & BOUNDS VERIFIER
// ============================================================================

export const BRICK_H = H;     // 1.2 studs (standard LEGO brick height)
export const PLATE_H = PL;    // 0.4 studs (standard LEGO plate height = 1/3 brick)
export const MAX_BRICK_XZ = 4.0;
export const MAX_BRICK_Y = 1.2;
export const SEAM_SCALE = 0.985; // Crisp LEGO micro-parting seam between adjacent bricks

export const BD_KIND_BRICK        = 0;
export const BD_KIND_PLATE        = 0; // Studded plate = BD_KIND_BRICK with sy = 0.4
export const BD_KIND_TILE         = 1;
export const BD_KIND_SLOPE_PX     = 2;
export const BD_KIND_SLOPE_NX     = 3;
export const BD_KIND_SLOPE_PZ     = 4;
export const BD_KIND_SLOPE_NZ     = 5;
export const BD_KIND_WINDOW_GLASS = 6;
export const BD_KIND_ROUND_COL    = 7;
export const BD_KIND_ARCH         = 8;
export const BD_KIND_LEAF_PLATE   = 9;
export const BD_KIND_WHEEL        = 10;
export const BD_KIND_LIGHT_STUD   = 11;

export const DEVICE_LOD_PROFILES = {
  desktop: {
    lodRadius: 110,
    demoteRadius: 126,
    maxBricks: 18000,
    pools: { body: 14500, stud: 26000, tile: 4500, slope: 4200, glass: 4800, round: 4200, arch: 2600 },
  },
  ipad: {
    lodRadius: 78,
    demoteRadius: 92,
    maxBricks: 10000,
    pools: { body: 8200, stud: 14000, tile: 2600, slope: 2400, glass: 2600, round: 2400, arch: 1600 },
  },
  mobile: {
    lodRadius: 78,
    demoteRadius: 92,
    maxBricks: 10000,
    pools: { body: 8200, stud: 14000, tile: 2600, slope: 2400, glass: 2600, round: 2400, arch: 1600 },
  },
  phone: {
    lodRadius: 56,
    demoteRadius: 68,
    maxBricks: 5500,
    pools: { body: 4600, stud: 7500, tile: 1600, slope: 1400, glass: 1600, round: 1400, arch: 1000 },
  },
};

export function verify1to1BrickBounds(sx, sy, sz) {
  if (!Number.isFinite(sx) || !Number.isFinite(sy) || !Number.isFinite(sz)) return false;
  if (sx <= 0 || sy <= 0 || sz <= 0) return false;
  if (sx > 4.01 || sz > 4.01 || sy > 1.25) return false;
  if (sx > 2.01 && sz > 2.01) return false;
  return true;
}

function verifyWasmBrickBatch(wasmCtx, ptr, len, count) {
  if (wasmCtx?.wasmReady && typeof wasmCtx.engine?.eb_bd_verify_1to1_bounds === 'function') {
    try {
      return wasmCtx.engine.eb_bd_verify_1to1_bounds(ptr, len, count) === 1;
    } catch {}
  }
  return true;
}

// ============================================================================
// 2. PROCEDURAL 1:1 LEGO GEOMETRIES (7 DRAW CALLS TOTAL, MOCK-SAFE NON-INDEXED)
// ============================================================================

function pushTri(out, ax, ay, az, bx, by, bz, cx, cy, cz) {
  out.push(ax, ay, az, bx, by, bz, cx, cy, cz);
}

function pushQuad(out, ax, ay, az, bx, by, bz, cx, cy, cz, dx, dy, dz) {
  pushTri(out, ax, ay, az, bx, by, bz, cx, cy, cz);
  pushTri(out, ax, ay, az, cx, cy, cz, dx, dy, dz);
}

function pushSubBox(out, x0, y0, z0, x1, y1, z1) {
  // +Y top
  pushQuad(out, x0, y1, z1, x1, y1, z1, x1, y1, z0, x0, y1, z0);
  // -Y bottom
  pushQuad(out, x0, y0, z0, x1, y0, z0, x1, y0, z1, x0, y0, z1);
  // +Z front
  pushQuad(out, x0, y0, z1, x1, y0, z1, x1, y1, z1, x0, y1, z1);
  // -Z back
  pushQuad(out, x1, y0, z0, x0, y0, z0, x0, y1, z0, x1, y1, z0);
  // +X right
  pushQuad(out, x1, y0, z1, x1, y0, z0, x1, y1, z0, x1, y1, z1);
  // -X left
  pushQuad(out, x0, y0, z0, x0, y0, z1, x0, y1, z1, x0, y1, z0);
}

// Authentic 45-degree LEGO slope (part 3039/3040): flat top lip + 45 deg incline + front toe
function createLegoSlopeGeometry() {
  const v = [];
  const x0 = -0.5, xLip = -0.28, x1 = 0.5;
  const y0 = -0.5, yToe = -0.32, y1 = 0.5;
  const z0 = -0.5, z1 = 0.5;

  // Bottom face (-Y)
  pushQuad(v, x0, y0, z0, x1, y0, z0, x1, y0, z1, x0, y0, z1);
  // Back vertical face (-X)
  pushQuad(v, x0, y0, z0, x0, y0, z1, x0, y1, z1, x0, y1, z0);
  // Flat top lip (+Y)
  pushQuad(v, x0, y1, z1, xLip, y1, z1, xLip, y1, z0, x0, y1, z0);
  // 45-degree sloped ramp facing +X/+Y
  pushQuad(v, xLip, y1, z1, x1, yToe, z1, x1, yToe, z0, xLip, y1, z0);
  // Front vertical toe (+X)
  pushQuad(v, x1, y0, z1, x1, y0, z0, x1, yToe, z0, x1, yToe, z1);
  // +Z side face (pentagon split into 3 triangles)
  pushTri(v, x0, y0, z1, x1, y0, z1, x1, yToe, z1);
  pushTri(v, x0, y0, z1, x1, yToe, z1, xLip, y1, z1);
  pushTri(v, x0, y0, z1, xLip, y1, z1, x0, y1, z1);
  // -Z side face
  pushTri(v, x0, y0, z0, x1, yToe, z0, x1, y0, z0);
  pushTri(v, x0, y0, z0, xLip, y1, z0, x1, yToe, z0);
  pushTri(v, x0, y0, z0, x0, y1, z0, xLip, y1, z0);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
  geo.computeVertexNormals();
  return geo;
}

// Authentic 1x4 LEGO arch brick with real open arched span underneath!
function createLegoArchGeometry() {
  const v = [];
  // Left & right full-height pillars
  pushSubBox(v, -0.50, -0.50, -0.50, -0.32, 0.50, 0.50);
  pushSubBox(v,  0.32, -0.50, -0.50,  0.50, 0.50, 0.50);
  // Left & right arched shoulder haunches
  pushSubBox(v, -0.32,  0.06, -0.50, -0.16, 0.50, 0.50);
  pushSubBox(v,  0.16,  0.06, -0.50,  0.32, 0.50, 0.50);
  // Central arch crown keystone
  pushSubBox(v, -0.16,  0.22, -0.50,  0.16, 0.50, 0.50);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
  geo.computeVertexNormals();
  return geo;
}

// ============================================================================
// 3. COLOR HELPERS & RUNNING-BOND DECOMPOSER HELPERS
// ============================================================================

function shadeHex(hex, factor) {
  const r = clamp(Math.round(((hex >> 16) & 255) * factor), 0, 255);
  const g = clamp(Math.round(((hex >> 8) & 255) * factor), 0, 255);
  const b = clamp(Math.round((hex & 255) * factor), 0, 255);
  return (r << 16) | (g << 8) | b;
}

// Choose standard 1..4 stud LEGO brick lengths in authentic running-bond stagger
function chooseBondLen(remaining, course, stepIdx) {
  if (remaining <= 1) return 1;
  if (remaining === 2) return 2;
  if (remaining === 3) return 3;
  // Stagger first brick on odd courses so vertical seams never stack!
  if (stepIdx === 0 && (course & 1) === 1) return remaining >= 5 ? 2 : 3;
  if (remaining === 5) return (course & 1) ? 3 : 2;
  return 4;
}

function pointToAabbDistSq(px, py, pz, minX, maxX, minY, maxY, minZ, maxZ) {
  const dx = px < minX ? minX - px : (px > maxX ? px - maxX : 0);
  const dy = py < minY ? minY - py : (py > maxY ? py - maxY : 0);
  const dz = pz < minZ ? minZ - pz : (pz > maxZ ? pz - maxZ : 0);
  return dx * dx + dy * dy + dz * dz;
}

function makeBrickKey(structId, x, y, z) {
  const qx = Math.round(x * 2);
  const qy = Math.round(y * 5);
  const qz = Math.round(z * 2);
  return `${structId}:${qx},${qy},${qz}`;
}

// Pack integer stud-column key for fast O(1) exposed-stud occlusion lookup
function packStudCell(ix, iyPlate, iz) {
  return (ix + 2048) + (iz + 2048) * 4096 + (iyPlate + 256) * 16777216;
}

// ============================================================================
// 4. DETERMINISTIC STREETSCAPE CATALOG (1:1 TREES & VEHICLES ACROSS ALL CITIES)
// ============================================================================

const CAR_COLORS = [0xd83b28, 0x1e66c8, 0xf2c22e, 0x2f9e44, 0xf4f7fa, 0xf07822, 0x252d36, 0x149a9c];

function buildStreetscapeCatalog() {
  const trees = [];
  const cars = [];

  const addTree = (id, x, z, height = 7.2, canopyR = 3, style = 'oak', yOverride = null) => {
    const y = yOverride !== null ? yOverride : sampleMegaTerrainJS(x, z).groundY;
    trees.push({ id, x, y, z, height, canopyR, style });
  };
  const addCar = (id, x, z, yaw = 0, colorHex = 0xd83b28, style = 'sedan', yOverride = null) => {
    const y = yOverride !== null ? yOverride : sampleMegaTerrainJS(x, z).groundY;
    cars.push({ id, x, y, z, yaw, colorHex, style });
  };

  // --- City 0: Neo-Brick Mega-Metropolis (-40, 20) Boulevard Trees & City Traffic ---
  for (let i = 0; i < 16; i++) {
    const t = -160 + i * 22;
    if (Math.hypot(t - 16, 8 - 22) > 20) addTree(`metro_tree_ew_${i}`, t, 8, 7.2, 3, 'oak', 44);
    if (Math.hypot(-28 - 16, t - 22) > 20) addTree(`metro_tree_ns_${i}`, -28, t + 20, 7.2, 3, 'oak', 44);
  }
  // Central sunken park grove
  for (let a = 0; a < 8; a++) {
    const ang = (a / 8) * Math.PI * 2;
    addTree(`metro_park_tree_${a}`, Math.round(16 + Math.cos(ang) * 30), Math.round(22 + Math.sin(ang) * 30), 8.4, 3, 'oak', 42);
  }
  // Cars cruising Metropolis grand boulevards (z = 20 and x = -40)
  for (let i = 0; i < 12; i++) {
    const cx = -150 + i * 26;
    if (Math.hypot(cx - 16, 20 - 22) > 28) {
      addCar(`metro_car_ew_${i}`, cx, i % 2 === 0 ? 17 : 23, i % 2 === 0 ? 0 : Math.PI, CAR_COLORS[i % CAR_COLORS.length], i % 3 === 0 ? 'taxi' : 'sedan', 44);
    }
    const cz = -110 + i * 24;
    if (Math.abs(cz - 20) > 12) {
      addCar(`metro_car_ns_${i}`, i % 2 === 0 ? -43 : -37, cz, i % 2 === 0 ? Math.PI * 0.5 : -Math.PI * 0.5, CAR_COLORS[(i + 3) % CAR_COLORS.length], 'sedan', 44);
    }
  }

  // --- City 1: Vitruvian Old Town (480, 40) Cypress Trees & Plaza Carts ---
  const vitTrees = [
    [452, 22], [468, 22], [488, 24], [512, 24], [460, 4], [500, 4],
    [440, 82], [456, 98], [520, 80], [425, 118], [508, -12], [470, -12],
  ];
  for (let i = 0; i < vitTrees.length; i++) {
    addTree(`vit_tree_${i}`, vitTrees[i][0], vitTrees[i][1], 8.4, 2, 'cypress', 40);
  }
  addCar('vit_car_0', 442, 40, 0, 0xd83b28, 'coupe', 40);
  addCar('vit_car_1', 515, 36, Math.PI, 0xf2c22e, 'coupe', 40);

  // --- City 2: Harbor Megaport & Golden-Gate Suspension Bridge (-480, 120) ---
  // Real 1:1 LEGO vehicles crossing the 320-stud Suspension Bridge deck (y = 66.1, z = 120)!
  const bridgeCarXs = [-605, -568, -530, -504, -482, -460, -432, -395, -356];
  for (let i = 0; i < bridgeCarXs.length; i++) {
    const eastbound = i % 2 === 0;
    addCar(
      `bridge_car_${i}`,
      bridgeCarXs[i],
      eastbound ? 116.5 : 123.5,
      eastbound ? 0 : Math.PI,
      CAR_COLORS[i % CAR_COLORS.length],
      i % 4 === 0 ? 'truck' : 'sedan',
      66.2
    );
  }
  // Coastal 1:1 LEGO trees along Harbor North & South Quays (within 56..90 studs of (-480, 56, 120)!)
  const harborTrees = [
    [-535, 68], [-512, 68], [-488, 68], [-464, 68], [-440, 68], [-416, 68],
    [-520, 52], [-480, 52], [-440, 52],
    [-648, 102], [-648, 138], [-312, 102], [-312, 138],
  ];
  for (let i = 0; i < harborTrees.length; i++) {
    addTree(`harbor_tree_${i}`, harborTrees[i][0], harborTrees[i][1], 7.2, 3, 'pine', 40);
  }

  // --- City 3: Airport & Spaceport Service Vehicles & Trees ---
  for (let i = 0; i < 6; i++) {
    addCar(`airport_car_${i}`, -520 + i * 30, -415, 0, i % 2 === 0 ? 0xf2c22e : 0xf4f7fa, 'truck', 44);
    addTree(`airport_tree_${i}`, -530 + i * 32, -356, 7.2, 3, 'oak', 44);
  }

  // --- City 4: Alpine Pine Trees ---
  for (let i = 0; i < 12; i++) {
    const tx = 20 + i * 28;
    const tz = -490 - (i % 3) * 26;
    addTree(`alpine_tree_${i}`, tx, tz, 9.6, 3, 'pine');
  }

  // --- City 5: Giza Oasis Palms ---
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    addTree(`oasis_palm_${i}`, Math.round(405 + Math.cos(a) * 28), Math.round(555 + Math.sin(a) * 28), 9.6, 3, 'palm', 40);
  }

  return { trees, cars };
}

// ============================================================================
// 5. EXACT 1:1 LEGO BRICK DECOMPOSERS (WASM `eb_bd_*` + DETERMINISTIC FALLBACK)
// ============================================================================

const BLD_STYLE_IDS = {
  skyscraper: 0, townhouse: 1, campanile: 2, warehouse: 3,
  container_stack: 4, spaceport_bld: 5, chalet: 6, bazaar: 7, minaret: 8,
};
const ROOF_STYLE_IDS = {
  flat: 0, spire: 1, helipad: 2, crown: 3, terracotta: 4, snow_gable: 5, dome: 6, courtyard: 7,
};

// Emit a single running-bond wall span along X at fixed Z
function emitWallSpanX(emit, structId, xStart, lengthX, yCenter, zPos, wallColor, glassColor, course, hasWindows, sy = BRICK_H) {
  let cursor = 0;
  let step = 0;
  const total = Math.max(1, Math.round(lengthX));
  while (cursor < total) {
    const rem = total - cursor;
    // Alternate crisp 1x2 glass windows & masonry pilasters on window courses
    if (hasWindows && cursor >= 1 && rem >= 3 && ((cursor + course) % 4 === 1)) {
      const gw = Math.min(2, rem - 1);
      emit(structId, xStart + cursor + gw * 0.5, yCenter, zPos, gw, sy, 1, glassColor, BD_KIND_WINDOW_GLASS);
      cursor += gw;
      step++;
      continue;
    }
    const len = chooseBondLen(rem, course, step);
    const shade = ((course + step) & 1) ? 1.0 : 0.96;
    emit(structId, xStart + cursor + len * 0.5, yCenter, zPos, len, sy, 1, shadeHex(wallColor, shade), BD_KIND_BRICK);
    cursor += len;
    step++;
  }
}

// Emit a single running-bond wall span along Z at fixed X
function emitWallSpanZ(emit, structId, xPos, zStart, lengthZ, yCenter, wallColor, glassColor, course, hasWindows, sy = BRICK_H) {
  let cursor = 0;
  let step = 0;
  const total = Math.max(1, Math.round(lengthZ));
  while (cursor < total) {
    const rem = total - cursor;
    if (hasWindows && cursor >= 1 && rem >= 3 && ((cursor + course) % 4 === 1)) {
      const gd = Math.min(2, rem - 1);
      emit(structId, xPos, yCenter, zStart + cursor + gd * 0.5, 1, sy, gd, glassColor, BD_KIND_WINDOW_GLASS);
      cursor += gd;
      step++;
      continue;
    }
    const len = chooseBondLen(rem, course, step);
    const shade = ((course + step) & 1) ? 0.98 : 0.94;
    emit(structId, xPos, yCenter, zStart + cursor + len * 0.5, 1, sy, len, shadeHex(wallColor, shade), BD_KIND_BRICK);
    cursor += len;
    step++;
  }
}

// Emit a tiled / plated horizontal deck (roof, floor slab, helipad, stylobate) using 2x4 / 2x2 / 1x4 pieces
function emitHorizontalDeck(emit, structId, cx, yCenter, cz, w, d, colorHex, kind = BD_KIND_PLATE, sy = PLATE_H) {
  const iw = Math.max(1, Math.round(w));
  const id = Math.max(1, Math.round(d));
  const x0 = cx - iw * 0.5;
  const z0 = cz - id * 0.5;
  let z = 0;
  while (z < id) {
    const dz = Math.min(2, id - z);
    let x = 0;
    while (x < iw) {
      const dx = Math.min(4, iw - x);
      emit(structId, x0 + x + dx * 0.5, yCenter, z0 + z + dz * 0.5, dx, sy, dz, colorHex, kind);
      x += dx;
    }
    z += dz;
  }
}

// Decompose a rectangular hollow LEGO shell tier (running-bond 1x4 walls + glass windows + ledge)
function emitHollowBoxTier(emit, structId, cx, baseY, cz, w, h, d, wallHex, accentHex, windowMode, startCourse = 0) {
  const iw = Math.max(4, Math.round(w));
  const id = Math.max(4, Math.round(d));
  const courses = Math.max(2, Math.round(h / BRICK_H));
  const x0 = cx - iw * 0.5;
  const z0 = cz - id * 0.5;
  const x1 = x0 + iw;
  const z1 = z0 + id;
  const glassHex = windowMode === 'warm' ? 0xffe290 : (windowMode === 'cyan' ? accentHex : 0x8cd8f5);

  for (let c = 0; c < courses; c++) {
    const yc = baseY + c * BRICK_H + BRICK_H * 0.5;
    const isWindowCourse = windowMode !== 'none' && c > 0 && c < courses - 1 && ((c % 2) === 1);
    const col = (c === 0) ? shadeHex(wallHex, 0.88) : wallHex;

    // North & South walls (full width along X)
    emitWallSpanX(emit, structId, x0, iw, yc, z0 + 0.5, col, glassHex, startCourse + c, isWindowCourse);
    emitWallSpanX(emit, structId, x0, iw, yc, z1 - 0.5, col, glassHex, startCourse + c + 1, isWindowCourse);
    // West & East walls (interior span between north & south corners so zero corner Z-fighting!)
    if (id > 2) {
      emitWallSpanZ(emit, structId, x0 + 0.5, z0 + 1, id - 2, yc, col, glassHex, startCourse + c, isWindowCourse);
      emitWallSpanZ(emit, structId, x1 - 0.5, z0 + 1, id - 2, yc, col, glassHex, startCourse + c + 1, isWindowCourse);
    }
  }

  return baseY + courses * BRICK_H;
}

// Emit pitched 45-degree LEGO slope roof (for Venetian terracotta townhouses & Alpine snow chalets!)
function emitGableSlopeRoof(emit, structId, cx, baseY, cz, w, d, roofHex, wallHex) {
  const iw = Math.max(4, Math.round(w) + 2);
  const id = Math.max(4, Math.round(d) + 2);
  const halfSpan = Math.min(4, Math.max(2, Math.floor(Math.min(iw, id) * 0.35)));
  const alongZ = iw <= id; // Pitch along narrower axis!

  for (let step = 0; step < halfSpan; step++) {
    const yc = baseY + step * BRICK_H + BRICK_H * 0.5;
    if (alongZ) {
      const spanW = iw - step * 2;
      if (spanW < 2) break;
      const xLeft = cx - spanW * 0.5 + 0.5;
      const xRight = cx + spanW * 0.5 - 0.5;
      const z0 = cz - id * 0.5;
      let z = 0;
      while (z < id) {
        const dz = Math.min(4, id - z);
        emit(structId, xLeft, yc, z0 + z + dz * 0.5, 1, BRICK_H, dz, roofHex, BD_KIND_SLOPE_NX);
        emit(structId, xRight, yc, z0 + z + dz * 0.5, 1, BRICK_H, dz, roofHex, BD_KIND_SLOPE_PX);
        z += dz;
      }
      // Gable end triangles filled with wall bricks
      if (spanW > 2) {
        const innerW = spanW - 2;
        emitWallSpanX(emit, structId, cx - innerW * 0.5, innerW, yc, cz - id * 0.5 + 0.5, wallHex, wallHex, step, false);
        emitWallSpanX(emit, structId, cx - innerW * 0.5, innerW, yc, cz + id * 0.5 - 0.5, wallHex, wallHex, step + 1, false);
      }
    } else {
      const spanD = id - step * 2;
      if (spanD < 2) break;
      const zFront = cz - spanD * 0.5 + 0.5;
      const zBack = cz + spanD * 0.5 - 0.5;
      const x0 = cx - iw * 0.5;
      let x = 0;
      while (x < iw) {
        const dx = Math.min(4, iw - x);
        emit(structId, x0 + x + dx * 0.5, yc, zFront, dx, BRICK_H, 1, roofHex, BD_KIND_SLOPE_NZ);
        emit(structId, x0 + x + dx * 0.5, yc, zBack, dx, BRICK_H, 1, roofHex, BD_KIND_SLOPE_PZ);
        x += dx;
      }
      if (spanD > 2) {
        const innerD = spanD - 2;
        emitWallSpanZ(emit, structId, cx - iw * 0.5 + 0.5, cz - innerD * 0.5, innerD, yc, wallHex, wallHex, step, false);
        emitWallSpanZ(emit, structId, cx + iw * 0.5 - 0.5, cz - innerD * 0.5, innerD, yc, wallHex, wallHex, step + 1, false);
      }
    }
  }
  // Ridge cap plates with exposed top studs
  const ridgeY = baseY + halfSpan * BRICK_H + PLATE_H * 0.5;
  if (alongZ) {
    emitHorizontalDeck(emit, structId, cx, ridgeY, cz, 2, id, shadeHex(roofHex, 0.92), BD_KIND_PLATE, PLATE_H);
  } else {
    emitHorizontalDeck(emit, structId, cx, ridgeY, cz, iw, 2, shadeHex(roofHex, 0.92), BD_KIND_PLATE, PLATE_H);
  }
}

export function decomposeBuilding1to1(b, buildingIdx, emit, wasmCtx = null) {
  const structId = `bld_${buildingIdx}`;

  // Try native WASM `eb_bd_decompose_building` first when available
  // Exact ABI: (cx, base_y, cz, w, h, d, style, base_rgb, accent_rgb, win_rgb, max_bricks, out_ptr, out_len) -> u32
  if (wasmCtx?.wasmReady && typeof wasmCtx.engine?.eb_bd_decompose_building === 'function' && typeof wasmCtx.wasmBuf === 'function') {
    try {
      const cap = 4096;
      const outLen = cap * 8;
      const slot = wasmCtx.wasmBuf('bd_out', Float64Array, outLen);
      const styleId = BLD_STYLE_IDS[b.style] ?? 0;
      const winHex = b.style === 'townhouse' || b.style === 'chalet' ? 0xffe290 : (b.accentHex >>> 0);
      const n = wasmCtx.engine.eb_bd_decompose_building(
        b.x, b.y, b.z, b.w, b.h, b.d,
        styleId, b.colorHex >>> 0, b.accentHex >>> 0, winHex, cap,
        slot.ptr, outLen
      ) >>> 0;
      if (n > 0 && n <= cap) {
        const refreshed = wasmCtx.wasmBuf('bd_out', Float64Array, outLen);
        verifyWasmBrickBatch(wasmCtx, refreshed.ptr, outLen, n);
        const v = refreshed.view;
        let accepted = 0;
        for (let i = 0; i < n; i++) {
          const o = i * 8;
          const x = v[o], y = v[o + 1], z = v[o + 2];
          const sx = v[o + 3], sy = v[o + 4], sz = v[o + 5];
          const rgb = (v[o + 6] >>> 0) || b.colorHex;
          const kind = v[o + 7] | 0;
          if (verify1to1BrickBounds(sx, sy, sz)) {
            emit(structId, x, y, z, sx, sy, sz, rgb, kind);
            accepted++;
          }
        }
        if (accepted > 0) return { usedWasm: true, count: accepted };
      }
    } catch {}
  }

  // Exact 1:1 Deterministic JS LEGO Brick Decomposer
  let emitted = 0;
  const wrapEmit = (sid, x, y, z, sx, sy, sz, rgb, kind) => {
    if (emit(sid, x, y, z, sx, sy, sz, rgb, kind)) emitted++;
  };

  if (b.style === 'skyscraper') {
    const mainH = b.tiers >= 2 ? b.h * 0.66 : b.h;
    let topY = emitHollowBoxTier(wrapEmit, structId, b.x, b.y, b.z, b.w, mainH, b.d, b.colorHex, b.accentHex, 'cyan', 0);
    // Exposed studded setback ledge plate around tier 1 roof!
    emitHorizontalDeck(wrapEmit, structId, b.x, topY + PLATE_H * 0.5, b.z, b.w, b.d, shadeHex(b.colorHex, 0.9), BD_KIND_PLATE, PLATE_H);
    topY += PLATE_H;

    let topW = b.w, topD = b.d;
    if (b.tiers >= 2) {
      const t2W = Math.max(4, Math.round(b.w * 0.78));
      const t2D = Math.max(4, Math.round(b.d * 0.78));
      const t2H = b.tiers >= 3 ? b.h * 0.22 : b.h * 0.34;
      topY = emitHollowBoxTier(wrapEmit, structId, b.x, topY, b.z, t2W, t2H, t2D, b.colorHex, b.accentHex, 'cyan', 40);
      emitHorizontalDeck(wrapEmit, structId, b.x, topY + PLATE_H * 0.5, b.z, t2W, t2D, shadeHex(b.colorHex, 0.92), BD_KIND_PLATE, PLATE_H);
      topY += PLATE_H;
      topW = t2W; topD = t2D;

      if (b.tiers >= 3) {
        const t3W = Math.max(4, Math.round(b.w * 0.54));
        const t3D = Math.max(4, Math.round(b.d * 0.54));
        const t3H = Math.max(6, b.h - mainH - t2H);
        topY = emitHollowBoxTier(wrapEmit, structId, b.x, topY, b.z, t3W, t3H, t3D, b.colorHex, b.accentHex, 'cyan', 70);
        emitHorizontalDeck(wrapEmit, structId, b.x, topY + PLATE_H * 0.5, b.z, t3W, t3D, shadeHex(b.colorHex, 0.92), BD_KIND_PLATE, PLATE_H);
        topY += PLATE_H;
        topW = t3W; topD = t3D;
      }
    }

    // Rooftop crown, helipad tiles, or stacked 1:1 round spire + glowing beacon stud
    if (b.roofKind === 'spire') {
      const spireCourses = Math.min(12, Math.max(5, Math.round((b.h * 0.16) / BRICK_H)));
      for (let s = 0; s < spireCourses; s++) {
        const r = s < 3 ? 2 : 1;
        wrapEmit(structId, b.x, topY + s * BRICK_H + BRICK_H * 0.5, b.z, r, BRICK_H, r, 0xe8f0f6, BD_KIND_ROUND_COL);
      }
      wrapEmit(structId, b.x, topY + spireCourses * BRICK_H + PLATE_H * 0.5, b.z, 1, PLATE_H, 1, 0xff3b28, BD_KIND_LIGHT_STUD);
    } else if (b.roofKind === 'helipad') {
      const padS = Math.min(8, Math.max(4, Math.min(topW, topD) - 2));
      emitHorizontalDeck(wrapEmit, structId, b.x, topY + PLATE_H * 0.5, b.z, padS, padS, 0x3b444e, BD_KIND_TILE, PLATE_H);
      wrapEmit(structId, b.x - 1, topY + PLATE_H * 1.5, b.z, 1, PLATE_H, 3, 0xffe07a, BD_KIND_LIGHT_STUD);
      wrapEmit(structId, b.x + 1, topY + PLATE_H * 1.5, b.z, 1, PLATE_H, 3, 0xffe07a, BD_KIND_LIGHT_STUD);
      wrapEmit(structId, b.x, topY + PLATE_H * 1.5, b.z, 1, PLATE_H, 1, 0xffe07a, BD_KIND_LIGHT_STUD);
    } else if (b.roofKind === 'crown') {
      emitWallSpanX(wrapEmit, structId, b.x - topW * 0.5, topW, topY + BRICK_H * 0.5, b.z - topD * 0.5 + 0.5, b.accentHex, b.accentHex, 0, false);
      emitWallSpanX(wrapEmit, structId, b.x - topW * 0.5, topW, topY + BRICK_H * 0.5, b.z + topD * 0.5 - 0.5, b.accentHex, b.accentHex, 1, false);
    }
  } else if (b.style === 'townhouse') {
    const topY = emitHollowBoxTier(wrapEmit, structId, b.x, b.y, b.z, b.w, b.h, b.d, b.colorHex, b.accentHex, 'warm', 0);
    // Terracotta 45-degree LEGO slope roof!
    emitGableSlopeRoof(wrapEmit, structId, b.x, topY, b.z, b.w, b.d, b.accentHex, b.colorHex);
  } else if (b.style === 'chalet') {
    const topY = emitHollowBoxTier(wrapEmit, structId, b.x, b.y, b.z, b.w, b.h, b.d, b.colorHex, 0xffd274, 'warm', 0);
    // Crisp white snow-covered 45-degree LEGO slope roof!
    emitGableSlopeRoof(wrapEmit, structId, b.x, topY, b.z, b.w, b.d, 0xf4f9fc, b.colorHex);
  } else if (b.style === 'campanile' || b.style === 'minaret') {
    const topY = emitHollowBoxTier(wrapEmit, structId, b.x, b.y, b.z, b.w, b.h, b.d, b.colorHex, 0xffe484, 'warm', 0);
    // Belfry arches + stepped spire/dome
    wrapEmit(structId, b.x, topY + BRICK_H * 0.5, b.z - b.d * 0.5 + 0.5, 4, BRICK_H, 1, b.colorHex, BD_KIND_ARCH);
    wrapEmit(structId, b.x, topY + BRICK_H * 0.5, b.z + b.d * 0.5 - 0.5, 4, BRICK_H, 1, b.colorHex, BD_KIND_ARCH);
    for (let s = 0; s < 5; s++) {
      const r = s < 3 ? 2 : 1;
      wrapEmit(structId, b.x, topY + (s + 1) * BRICK_H + BRICK_H * 0.5, b.z, r, BRICK_H, r, b.accentHex, BD_KIND_ROUND_COL);
    }
  } else if (b.style === 'container_stack') {
    const halfH = b.h * 0.5;
    const midY = emitHollowBoxTier(wrapEmit, structId, b.x, b.y, b.z, b.w, halfH, b.d, b.colorHex, b.colorHex, 'none', 0);
    const topY = emitHollowBoxTier(wrapEmit, structId, b.x, midY, b.z, Math.max(4, b.w - 2), halfH, b.d, b.accentHex, b.accentHex, 'none', 10);
    emitHorizontalDeck(wrapEmit, structId, b.x, topY + PLATE_H * 0.5, b.z, Math.max(4, b.w - 2), b.d, b.accentHex, BD_KIND_PLATE, PLATE_H);
  } else {
    // Warehouses, spaceport buildings, desert bazaars
    const topY = emitHollowBoxTier(wrapEmit, structId, b.x, b.y, b.z, b.w, b.h, b.d, b.colorHex, b.accentHex, 'cyan', 0);
    emitHorizontalDeck(wrapEmit, structId, b.x, topY + PLATE_H * 0.5, b.z, b.w, b.d, shadeHex(b.colorHex, 0.92), BD_KIND_PLATE, PLATE_H);
    if (b.roofKind === 'courtyard') {
      emitWallSpanX(wrapEmit, structId, b.x - b.w * 0.5, b.w, topY + PLATE_H + BRICK_H * 0.5, b.z - b.d * 0.5 + 0.5, b.colorHex, b.accentHex, 0, false);
      emitWallSpanX(wrapEmit, structId, b.x - b.w * 0.5, b.w, topY + PLATE_H + BRICK_H * 0.5, b.z + b.d * 0.5 - 0.5, b.colorHex, b.accentHex, 1, false);
    }
  }

  return { usedWasm: false, count: emitted };
}

// ============================================================================
// 6. 1:1 TREE, VEHICLE, BRIDGE BAY & COLOSSEUM / CLASSICAL LANDMARK DECOMPOSERS
// ============================================================================

export function decomposeTree1to1(tree, emit, wasmCtx = null) {
  const structId = tree.id;

  if (wasmCtx?.wasmReady && typeof wasmCtx.engine?.eb_bd_decompose_tree === 'function' && typeof wasmCtx.wasmBuf === 'function') {
    try {
      const cap = 256;
      const outLen = cap * 8;
      const slot = wasmCtx.wasmBuf('bd_tree', Float64Array, outLen);
      const stId = tree.style === 'pine' ? 1 : (tree.style === 'cypress' ? 2 : (tree.style === 'palm' ? 3 : 0));
      const seed = (Math.abs(Math.round(tree.x * 31 + tree.z * 17)) >>> 0) || 1;
      const n = wasmCtx.engine.eb_bd_decompose_tree(tree.x, tree.y, tree.z, stId, seed, slot.ptr, outLen) >>> 0;
      if (n > 0 && n <= cap) {
        const refreshed = wasmCtx.wasmBuf('bd_tree', Float64Array, outLen);
        verifyWasmBrickBatch(wasmCtx, refreshed.ptr, outLen, n);
        const v = refreshed.view;
        let accepted = 0;
        for (let i = 0; i < n; i++) {
          const o = i * 8;
          if (verify1to1BrickBounds(v[o + 3], v[o + 4], v[o + 5])) {
            emit(structId, v[o], v[o + 1], v[o + 2], v[o + 3], v[o + 4], v[o + 5], (v[o + 6] >>> 0) || 0x3b8e36, v[o + 7] | 0);
            accepted++;
          }
        }
        if (accepted > 0) return { usedWasm: true, count: accepted };
      }
    } catch {}
  }

  let emitted = 0;
  const wrapEmit = (sid, x, y, z, sx, sy, sz, rgb, kind) => {
    if (emit(sid, x, y, z, sx, sy, sz, rgb, kind)) emitted++;
  };

  // Stacked 1:1 round brown trunk bricks (ZERO stretched cones!)
  const trunkCourses = Math.max(3, Math.round((tree.height * 0.55) / BRICK_H));
  const trunkCol = 0x6f4726;
  const trunkW = tree.style === 'oak' ? 2 : 1;
  for (let c = 0; c < trunkCourses; c++) {
    wrapEmit(structId, tree.x, tree.y + c * BRICK_H + BRICK_H * 0.5, tree.z, trunkW, BRICK_H, trunkW, c === 0 ? 0x5c3a1e : trunkCol, BD_KIND_ROUND_COL);
  }

  // Stepped 1:1 green foliage leaf plates (2x2 & 2x4, sy = 0.4, exposed top studs!)
  const canopyBaseY = tree.y + trunkCourses * BRICK_H;
  const leafDark = tree.style === 'pine' || tree.style === 'cypress' ? 0x266a34 : 0x2f8f3b;
  const leafMid  = tree.style === 'pine' || tree.style === 'cypress' ? 0x348242 : 0x45ab46;
  const leafTop  = 0x5ec24e;

  const layers = tree.style === 'pine' ? 5 : 4;
  for (let ly = 0; ly < layers; ly++) {
    const yc = canopyBaseY + ly * (PLATE_H * 2) + PLATE_H * 0.5;
    const col = ly === 0 ? leafDark : (ly === layers - 1 ? leafTop : leafMid);
    const span = Math.max(2, Math.round((tree.canopyR * 2) - ly * (tree.style === 'cypress' ? 0.8 : 1.3)));
    if (span >= 4) {
      // Cross-layered 2x4 + 2x2 leaf plates for authentic lush LEGO tree foliage
      wrapEmit(structId, tree.x, yc, tree.z, 4, PLATE_H, 2, col, BD_KIND_LEAF_PLATE);
      wrapEmit(structId, tree.x, yc + PLATE_H, tree.z, 2, PLATE_H, 4, shadeHex(col, 1.05), BD_KIND_LEAF_PLATE);
      if (span >= 6) {
        wrapEmit(structId, tree.x - 2, yc, tree.z, 2, PLATE_H, 2, leafDark, BD_KIND_LEAF_PLATE);
        wrapEmit(structId, tree.x + 2, yc, tree.z, 2, PLATE_H, 2, leafDark, BD_KIND_LEAF_PLATE);
        wrapEmit(structId, tree.x, yc, tree.z - 2, 2, PLATE_H, 2, leafDark, BD_KIND_LEAF_PLATE);
        wrapEmit(structId, tree.x, yc, tree.z + 2, 2, PLATE_H, 2, leafDark, BD_KIND_LEAF_PLATE);
      }
    } else {
      wrapEmit(structId, tree.x, yc, tree.z, 2, PLATE_H, 2, col, BD_KIND_LEAF_PLATE);
    }
  }
  return { usedWasm: false, count: emitted };
}

export function decomposeCar1to1(car, emit, wasmCtx = null) {
  const structId = car.id;

  if (wasmCtx?.wasmReady && typeof wasmCtx.engine?.eb_bd_decompose_car === 'function' && typeof wasmCtx.wasmBuf === 'function') {
    try {
      const cap = 128;
      const outLen = cap * 8;
      const slot = wasmCtx.wasmBuf('bd_car', Float64Array, outLen);
      const stId = car.style === 'truck' ? 2 : (car.style === 'taxi' ? 1 : 0);
      const n = wasmCtx.engine.eb_bd_decompose_car(car.x, car.y, car.z, car.yaw || 0, car.colorHex >>> 0, stId, slot.ptr, outLen) >>> 0;
      if (n > 0 && n <= cap) {
        const refreshed = wasmCtx.wasmBuf('bd_car', Float64Array, outLen);
        verifyWasmBrickBatch(wasmCtx, refreshed.ptr, outLen, n);
        const v = refreshed.view;
        let accepted = 0;
        for (let i = 0; i < n; i++) {
          const o = i * 8;
          if (verify1to1BrickBounds(v[o + 3], v[o + 4], v[o + 5])) {
            emit(structId, v[o], v[o + 1], v[o + 2], v[o + 3], v[o + 4], v[o + 5], (v[o + 6] >>> 0) || car.colorHex, v[o + 7] | 0);
            accepted++;
          }
        }
        if (accepted > 0) return { usedWasm: true, count: accepted };
      }
    } catch {}
  }

  let emitted = 0;
  const yaw = car.yaw || 0;
  const cosY = Math.cos(yaw);
  const sinY = Math.sin(yaw);
  const alongZ = Math.abs(sinY) > 0.7;

  // Local-to-world placement helper keeping brick axes world-aligned & strictly <= 4x1.2x4
  const placeLocal = (lx, ly, lz, lsx, lsy, lsz, rgb, kind) => {
    const wx = car.x + lx * cosY - lz * sinY;
    const wz = car.z + lx * sinY + lz * cosY;
    const sx = alongZ ? lsz : lsx;
    const sz = alongZ ? lsx : lsz;
    if (emit(structId, wx, car.y + ly, wz, sx, lsy, sz, rgb, kind)) emitted++;
  };

  // 4 Real 1:1 Round Rubber Tires (BD_KIND_WHEEL)
  const tireHex = 0x1e2228;
  placeLocal(-1.6, 0.5, -1.25, 1.0, 1.0, 0.6, tireHex, BD_KIND_WHEEL);
  placeLocal( 1.6, 0.5, -1.25, 1.0, 1.0, 0.6, tireHex, BD_KIND_WHEEL);
  placeLocal(-1.6, 0.5,  1.25, 1.0, 1.0, 0.6, tireHex, BD_KIND_WHEEL);
  placeLocal( 1.6, 0.5,  1.25, 1.0, 1.0, 0.6, tireHex, BD_KIND_WHEEL);

  // Chassis baseplate (2x0.4x4 split into two 2x0.4x3 plates)
  placeLocal(-1.5, 0.6, 0, 3, PLATE_H, 2, 0x3b444e, BD_KIND_PLATE);
  placeLocal( 1.5, 0.6, 0, 3, PLATE_H, 2, 0x3b444e, BD_KIND_PLATE);

  // Lower body bricks
  placeLocal(0, 0.8 + BRICK_H * 0.5, 0, 4, BRICK_H, 2, car.colorHex, BD_KIND_BRICK);

  // Sloped 45-degree hood (+X local) & rear trunk (-X local)
  const hoodSlope = alongZ ? (sinY > 0 ? BD_KIND_SLOPE_PZ : BD_KIND_SLOPE_NZ) : (cosY >= 0 ? BD_KIND_SLOPE_PX : BD_KIND_SLOPE_NX);
  const rearSlope = alongZ ? (sinY > 0 ? BD_KIND_SLOPE_NZ : BD_KIND_SLOPE_PZ) : (cosY >= 0 ? BD_KIND_SLOPE_NX : BD_KIND_SLOPE_PX);
  placeLocal( 2.5, 0.8 + BRICK_H * 0.5, 0, 1, BRICK_H, 2, car.colorHex, hoodSlope);
  placeLocal(-2.5, 0.8 + BRICK_H * 0.5, 0, 1, BRICK_H, 2, car.colorHex, rearSlope);

  // Translucent glossy windshield & cabin windows
  placeLocal(0.2, 2.0 + BRICK_H * 0.5, 0, 3, BRICK_H, 2, 0x9ce8ff, BD_KIND_WINDOW_GLASS);

  // Smooth roof tile (or taxi beacon stud!)
  placeLocal(0, 3.2 + PLATE_H * 0.5, 0, 3, PLATE_H, 2, car.style === 'taxi' ? 0xf2c22e : shadeHex(car.colorHex, 1.06), BD_KIND_TILE);
  if (car.style === 'taxi') {
    placeLocal(0, 3.6 + PLATE_H * 0.5, 0, 1, PLATE_H, 1, 0xffe484, BD_KIND_LIGHT_STUD);
  }

  // Glowing 1x1 headlights (warm white) & taillights (ruby red)
  placeLocal( 3.1, 1.1, -0.6, 0.6, PLATE_H, 0.6, 0xfff4b0, BD_KIND_LIGHT_STUD);
  placeLocal( 3.1, 1.1,  0.6, 0.6, PLATE_H, 0.6, 0xfff4b0, BD_KIND_LIGHT_STUD);
  placeLocal(-3.1, 1.1, -0.6, 0.6, PLATE_H, 0.6, 0xff3030, BD_KIND_LIGHT_STUD);
  placeLocal(-3.1, 1.1,  0.6, 0.6, PLATE_H, 0.6, 0xff3030, BD_KIND_LIGHT_STUD);

  return { usedWasm: false, count: emitted };
}

function decomposeSuspensionBridgeNear(lm, playerPos, lodRadius, emit, wasmCtx = null) {
  const structId = lm.id;
  const deckY = lm.y + 28; // y = 64
  const p1x = lm.x - 84, p2x = lm.x + 84;
  const bayLen = 16;
  const xMin = lm.x - lm.sx * 0.5;
  const xMax = lm.x + lm.sx * 0.5;
  let usedWasm = false;
  let emitted = 0;

  // Promote bridge bays within lodRadius of player!
  for (let bx = xMin; bx < xMax; bx += bayLen) {
    const bayCenterX = bx + bayLen * 0.5;
    if (Math.hypot(bayCenterX - playerPos.x, lm.z - playerPos.z) > lodRadius + bayLen) continue;

    // Try WASM `eb_bd_decompose_bridge_bay` first
    // Exact ABI: (bx, by, bz, span, tower_h, out_ptr, out_len) -> u32
    let bayFromWasm = false;
    if (wasmCtx?.wasmReady && typeof wasmCtx.engine?.eb_bd_decompose_bridge_bay === 'function' && typeof wasmCtx.wasmBuf === 'function') {
      try {
        const cap = 512;
        const outLen = cap * 8;
        const slot = wasmCtx.wasmBuf('bd_bridge', Float64Array, outLen);
        const n = wasmCtx.engine.eb_bd_decompose_bridge_bay(bayCenterX, lm.y, lm.z, bayLen, lm.sy, slot.ptr, outLen) >>> 0;
        if (n > 0 && n <= cap) {
          const refreshed = wasmCtx.wasmBuf('bd_bridge', Float64Array, outLen);
          verifyWasmBrickBatch(wasmCtx, refreshed.ptr, outLen, n);
          const v = refreshed.view;
          for (let i = 0; i < n; i++) {
            const o = i * 8;
            if (verify1to1BrickBounds(v[o + 3], v[o + 4], v[o + 5])) {
              if (emit(structId, v[o], v[o + 1], v[o + 2], v[o + 3], v[o + 4], v[o + 5], (v[o + 6] >>> 0) || lm.colorHex, v[o + 7] | 0)) emitted++;
            }
          }
          usedWasm = true;
          bayFromWasm = true;
        }
      } catch {}
    }
    if (bayFromWasm) continue;

    // 1) Smooth dark asphalt roadway tiles (4x0.4x2) + glowing yellow centerline tiles
    for (let dx = 0; dx < bayLen; dx += 4) {
      const wx = bx + dx + 2;
      for (let dz = -8; dz <= 8; dz += 2) {
        if (emit(structId, wx, deckY + 2.0, lm.z + dz, 4, PLATE_H, 2, lm.accentHex, BD_KIND_TILE)) emitted++;
      }
      // Yellow center stripe tile
      if (emit(structId, wx, deckY + 2.4, lm.z, 3, PLATE_H, 1, 0xffe07a, BD_KIND_TILE)) emitted++;
      // Red 1:1 LEGO steel girder railing bricks & under-deck 1x4 arch trusses on both sides!
      for (const side of [-10, 10]) {
        if (emit(structId, wx, deckY + 1.2, lm.z + side, 4, BRICK_H, 1, lm.colorHex, BD_KIND_BRICK)) emitted++;
        if (emit(structId, wx, deckY + 2.4, lm.z + side, 4, BRICK_H, 1, shadeHex(lm.colorHex, 1.06), BD_KIND_BRICK)) emitted++;
        if (emit(structId, wx, deckY - 0.6, lm.z + side, 4, BRICK_H, 1, shadeHex(lm.colorHex, 0.88), BD_KIND_ARCH)) emitted++;
      }
    }

    // 2) Catenary cable bricks & vertical suspender rods
    let cableY;
    if (bayCenterX < p1x) {
      const t = clamp((bayCenterX - xMin) / (p1x - xMin), 0, 1);
      cableY = lerp(deckY + 4, lm.y + lm.sy - 4, t * t);
    } else if (bayCenterX > p2x) {
      const t = clamp((xMax - bayCenterX) / (xMax - p2x), 0, 1);
      cableY = lerp(deckY + 4, lm.y + lm.sy - 4, t * t);
    } else {
      const t = (bayCenterX - lm.x) / 84;
      cableY = lerp(deckY + 7, lm.y + lm.sy - 4, t * t);
    }
    for (const side of [-9.5, 9.5]) {
      for (let dx = 0; dx < bayLen; dx += 4) {
        if (emit(structId, bx + dx + 2, cableY, lm.z + side, 4, BRICK_H, 2, lm.colorHex, BD_KIND_BRICK)) emitted++;
      }
      // Vertical 1x1 round cable suspender stacked in 1.2-stud courses
      const stayCourses = Math.min(18, Math.max(2, Math.round((cableY - deckY - 3) / BRICK_H)));
      for (let s = 0; s < stayCourses; s++) {
        if (emit(structId, bayCenterX, deckY + 3 + s * BRICK_H + BRICK_H * 0.5, lm.z + side, 1, BRICK_H, 1, 0xe87a64, BD_KIND_ROUND_COL)) emitted++;
      }
    }
  }

  // 3) Twin Red Art-Deco Suspension Pylons (promoted when within lodRadius!)
  for (const px of [p1x, p2x]) {
    if (Math.hypot(px - playerPos.x, lm.z - playerPos.z) > lodRadius + 16) continue;
    const pylonCourses = Math.min(42, Math.round(lm.sy / BRICK_H));
    for (let c = 0; c < pylonCourses; c++) {
      const yc = lm.y + c * BRICK_H + BRICK_H * 0.5;
      const col = (c & 1) ? lm.colorHex : shadeHex(lm.colorHex, 0.94);
      for (const sz of [-9.5, 9.5]) {
        if (emit(structId, px - 2, yc, lm.z + sz, 4, BRICK_H, 2, col, BD_KIND_BRICK)) emitted++;
        if (emit(structId, px + 2, yc, lm.z + sz, 4, BRICK_H, 2, col, BD_KIND_BRICK)) emitted++;
      }
    }
    // Portal cross-brace 1x4 LEGO arches at 3 iconic Art-Deco heights!
    for (const braceY of [deckY - 12, lm.y + lm.sy * 0.72, lm.y + lm.sy - 6]) {
      for (let oz = -6; oz <= 6; oz += 4) {
        if (emit(structId, px, braceY, lm.z + oz, 2, BRICK_H, 4, lm.colorHex, BD_KIND_ARCH)) emitted++;
      }
    }
    // Glowing aviation beacon stud on top of pylon
    if (emit(structId, px, lm.y + pylonCourses * BRICK_H + PLATE_H * 0.5, lm.z, 1, PLATE_H, 1, 0xffd236, BD_KIND_LIGHT_STUD)) emitted++;
  }

  return { usedWasm, count: emitted };
}

function decomposeColosseumNear(lm, playerPos, lodRadius, emit, wasmCtx = null) {
  const structId = lm.id;
  const rx = lm.sx * 0.5, rz = lm.sz * 0.5;
  const bays = 28;
  let usedWasm = false;
  let emitted = 0;

  for (let b = 0; b < bays; b++) {
    const a = (b / bays) * Math.PI * 2;
    const bx = lm.x + Math.cos(a) * rx;
    const bz = lm.z + Math.sin(a) * rz;
    if (Math.hypot(bx - playerPos.x, bz - playerPos.z) > lodRadius + 14) continue;

    // Try WASM `eb_bd_decompose_colosseum_bay` first
    // Exact ABI: (cx, by, cz, angle_rad, radius, tiers, out_ptr, out_len) -> u32
    let bayFromWasm = false;
    if (wasmCtx?.wasmReady && typeof wasmCtx.engine?.eb_bd_decompose_colosseum_bay === 'function' && typeof wasmCtx.wasmBuf === 'function') {
      try {
        const cap = 256;
        const outLen = cap * 8;
        const slot = wasmCtx.wasmBuf('bd_col', Float64Array, outLen);
        const tiers = (Math.sin(a) < 0.25) ? 4 : 3;
        const n = wasmCtx.engine.eb_bd_decompose_colosseum_bay(lm.x, lm.y, lm.z, a, (rx + rz) * 0.5, tiers, slot.ptr, outLen) >>> 0;
        if (n > 0 && n <= cap) {
          const refreshed = wasmCtx.wasmBuf('bd_col', Float64Array, outLen);
          verifyWasmBrickBatch(wasmCtx, refreshed.ptr, outLen, n);
          const v = refreshed.view;
          for (let i = 0; i < n; i++) {
            const o = i * 8;
            if (verify1to1BrickBounds(v[o + 3], v[o + 4], v[o + 5])) {
              if (emit(structId, v[o], v[o + 1], v[o + 2], v[o + 3], v[o + 4], v[o + 5], (v[o + 6] >>> 0) || lm.colorHex, v[o + 7] | 0)) emitted++;
            }
          }
          usedWasm = true;
          bayFromWasm = true;
        }
      } catch {}
    }
    if (bayFromWasm) continue;

    // 3 stacked Roman arcade tiers: 2x2 round travertine columns + 1x4 LEGO arches + entablature!
    const tiers = (Math.sin(a) < 0.25) ? 4 : 3;
    for (let t = 0; t < tiers; t++) {
      const ty = lm.y + t * (BRICK_H * 4);
      // Stacked 2x2 round column pilaster (3 courses tall per tier)
      for (let c = 0; c < 3; c++) {
        if (emit(structId, bx, ty + c * BRICK_H + BRICK_H * 0.5, bz, 2, BRICK_H, 2, lm.colorHex, BD_KIND_ROUND_COL)) emitted++;
      }
      // Roman 1x4 LEGO Arch spanning to next bay!
      const nextA = ((b + 0.5) / bays) * Math.PI * 2;
      const mx = lm.x + Math.cos(nextA) * rx;
      const mz = lm.z + Math.sin(nextA) * rz;
      if (emit(structId, mx, ty + 2 * BRICK_H + BRICK_H * 0.5, mz, 4, BRICK_H, 2, lm.colorHex, BD_KIND_ARCH)) emitted++;
      // Cornice band brick
      if (emit(structId, mx, ty + 3 * BRICK_H + BRICK_H * 0.5, mz, 4, BRICK_H, 2, lm.accentHex, BD_KIND_BRICK)) emitted++;
    }
  }
  return { usedWasm, count: emitted };
}

function decomposeLandmark1to1(lm, playerPos, lodRadius, emit, wasmCtx = null) {
  const structId = lm.id;
  if (lm.kind === 'suspension_bridge') {
    return decomposeSuspensionBridgeNear(lm, playerPos, lodRadius, emit, wasmCtx);
  }
  if (lm.kind === 'colosseum') {
    return decomposeColosseumNear(lm, playerPos, lodRadius, emit, wasmCtx);
  }

  let emitted = 0;
  const wrapEmit = (sid, x, y, z, sx, sy, sz, rgb, kind) => {
    if (emit(sid, x, y, z, sx, sy, sz, rgb, kind)) emitted++;
  };

  if (lm.kind === 'parthenon') {
    // 3-step marble stylobate plates + 16 stacked 2x2 fluted marble columns + entablature + 45° pediment slopes!
    emitHorizontalDeck(wrapEmit, structId, lm.x, lm.y + PLATE_H * 0.5, lm.z, lm.sx, lm.sz, 0xeee4cc, BD_KIND_PLATE, PLATE_H);
    const colCount = 8;
    const colBaseY = lm.y + PLATE_H;
    const colCourses = 12;
    for (let cx = 0; cx < colCount; cx++) {
      const px = lm.x - lm.sx * 0.44 + (cx / (colCount - 1)) * lm.sx * 0.88;
      for (const pz of [lm.z - lm.sz * 0.42, lm.z + lm.sz * 0.42]) {
        for (let c = 0; c < colCourses; c++) {
          wrapEmit(structId, px, colBaseY + c * BRICK_H + BRICK_H * 0.5, pz, 2, BRICK_H, 2, 0xfaf5e8, BD_KIND_ROUND_COL);
        }
      }
    }
    const entabY = colBaseY + colCourses * BRICK_H;
    emitWallSpanX(wrapEmit, structId, lm.x - lm.sx * 0.46, lm.sx * 0.92, entabY + BRICK_H * 0.5, lm.z - lm.sz * 0.42, 0xf4ecda, 0xf4ecda, 0, false);
    emitWallSpanX(wrapEmit, structId, lm.x - lm.sx * 0.46, lm.sx * 0.92, entabY + BRICK_H * 0.5, lm.z + lm.sz * 0.42, 0xf4ecda, 0xf4ecda, 1, false);
    emitGableSlopeRoof(wrapEmit, structId, lm.x, entabY + BRICK_H, lm.z, lm.sx * 0.92, lm.sz * 0.86, 0xe8d9bc, 0xf4ecda);
  } else if (lm.kind === 'pantheon') {
    // Portico colonnade (2x2 round columns) + octagonal/circular marble rotunda bricks + golden oculus dome
    const colCourses = 12;
    for (let k = -2; k <= 2; k++) {
      for (let c = 0; c < colCourses; c++) {
        wrapEmit(structId, lm.x + k * 6, lm.y + 3 + c * BRICK_H + BRICK_H * 0.5, lm.z + 24, 2, BRICK_H, 2, 0xf8f3e6, BD_KIND_ROUND_COL);
      }
    }
    const drumSegs = 20;
    const rad = 20;
    for (let s = 0; s < drumSegs; s++) {
      const a = (s / drumSegs) * Math.PI * 2;
      const px = lm.x + Math.cos(a) * rad;
      const pz = lm.z + Math.sin(a) * rad;
      for (let c = 0; c < 10; c++) {
        wrapEmit(structId, px, lm.y + 3 + c * BRICK_H + BRICK_H * 0.5, pz, 4, BRICK_H, 2, lm.colorHex, c === 9 ? BD_KIND_ARCH : BD_KIND_BRICK);
      }
      // Golden dome sloped ring
      wrapEmit(structId, lm.x + Math.cos(a) * 15, lm.y + 17, lm.z + Math.sin(a) * 15, 4, BRICK_H, 2, lm.accentHex, BD_KIND_SLOPE_PX);
    }
    wrapEmit(structId, lm.x, lm.y + 24, lm.z, 2, PLATE_H, 2, 0xfff0a8, BD_KIND_LIGHT_STUD);
  } else if (lm.kind === 'aqueduct') {
    // Multi-arch stone aqueduct segments within lodRadius
    for (let ax = lm.x - lm.sx * 0.5; ax <= lm.x + lm.sx * 0.5; ax += 12) {
      if (Math.hypot(ax - playerPos.x, lm.z - playerPos.z) > lodRadius + 16) continue;
      for (let c = 0; c < 14; c++) {
        wrapEmit(structId, ax, lm.y + c * BRICK_H + BRICK_H * 0.5, lm.z, 2, BRICK_H, 2, lm.colorHex, BD_KIND_BRICK);
      }
      wrapEmit(structId, ax + 6, lm.y + 13 * BRICK_H + BRICK_H * 0.5, lm.z, 4, BRICK_H, 2, lm.colorHex, BD_KIND_ARCH);
      wrapEmit(structId, ax + 6, lm.y + 14 * BRICK_H + PLATE_H * 0.5, lm.z, 4, PLATE_H, 2, lm.accentHex, BD_KIND_TILE);
    }
  } else if (lm.kind === 'canal_bridge') {
    // Arched Venetian marble bridge over the Grand Canal
    for (let dz = -10; dz <= 10; dz += 4) {
      const lift = Math.max(0, 3 - Math.abs(dz) * 0.25);
      wrapEmit(structId, lm.x - 4, lm.y + lift, lm.z + dz, 2, BRICK_H, 4, lm.colorHex, BD_KIND_ARCH);
      wrapEmit(structId, lm.x + 4, lm.y + lift, lm.z + dz, 2, BRICK_H, 4, lm.colorHex, BD_KIND_ARCH);
      wrapEmit(structId, lm.x, lm.y + lift + BRICK_H, lm.z + dz, 2, PLATE_H, 4, lm.colorHex, BD_KIND_TILE);
    }
  } else if (lm.kind === 'skybridge') {
    const alongX = lm.sx >= lm.sz;
    const len = alongX ? lm.sx : lm.sz;
    for (let t = -len * 0.5; t < len * 0.5; t += 4) {
      const x = alongX ? lm.x + t + 2 : lm.x;
      const z = alongX ? lm.z : lm.z + t + 2;
      wrapEmit(structId, x, lm.y - 1.2, z, 4, PLATE_H, 2, lm.colorHex, BD_KIND_PLATE);
      wrapEmit(structId, x, lm.y + 0.2, z, 4, BRICK_H, 2, lm.accentHex, BD_KIND_WINDOW_GLASS);
      wrapEmit(structId, x, lm.y + 1.4, z, 4, PLATE_H, 2, lm.colorHex, BD_KIND_TILE);
    }
  } else if (lm.kind === 'fountain') {
    // Emerald park tile apron + circular marble fountain basin + glowing turquoise water tiles
    for (let a = 0; a < 16; a++) {
      const ang = (a / 16) * Math.PI * 2;
      wrapEmit(structId, lm.x + Math.cos(ang) * 11, lm.y + 1.2, lm.z + Math.sin(ang) * 11, 2, BRICK_H, 2, 0xeef3f8, BD_KIND_BRICK);
    }
    emitHorizontalDeck(wrapEmit, structId, lm.x, lm.y + 1.8, lm.z, 16, 16, lm.colorHex, BD_KIND_TILE, PLATE_H);
    for (let c = 0; c < 5; c++) {
      wrapEmit(structId, lm.x, lm.y + 2 + c * BRICK_H + BRICK_H * 0.5, lm.z, 2, BRICK_H, 2, 0xf6f9fc, BD_KIND_ROUND_COL);
    }
    wrapEmit(structId, lm.x, lm.y + 8.5, lm.z, 2, BRICK_H, 2, 0x7ef6ff, BD_KIND_LIGHT_STUD);
  } else if (lm.kind === 'gantry_crane') {
    const dir = lm.rotY > 1 ? -1 : 1;
    for (let c = 0; c < 24; c++) {
      const yc = lm.y + c * BRICK_H + BRICK_H * 0.5;
      wrapEmit(structId, lm.x - 6, yc, lm.z, 2, BRICK_H, 2, lm.colorHex, BD_KIND_BRICK);
      wrapEmit(structId, lm.x + 6, yc, lm.z, 2, BRICK_H, 2, lm.colorHex, BD_KIND_BRICK);
    }
    for (let bz = -10; bz <= 24; bz += 4) {
      wrapEmit(structId, lm.x, lm.y + 30, lm.z + dir * bz, 2, BRICK_H, 4, lm.colorHex, BD_KIND_ARCH);
    }
  } else if (lm.kind === 'lighthouse') {
    for (let c = 0; c < 28; c++) {
      const col = (Math.floor(c / 6) % 2 === 0) ? 0xf6f8fa : lm.accentHex;
      wrapEmit(structId, lm.x, lm.y + c * BRICK_H + BRICK_H * 0.5, lm.z, 2, BRICK_H, 2, col, BD_KIND_ROUND_COL);
    }
    wrapEmit(structId, lm.x, lm.y + 35, lm.z, 2, BRICK_H, 2, 0xfff094, BD_KIND_LIGHT_STUD);
  } else if (lm.kind === 'pyramid') {
    // Nearest stepped 1:1 limestone courses along player-facing edge
    const steps = 16;
    for (let s = 0; s < steps; s++) {
      const half = Math.max(2, Math.round((lm.sx * 0.5) * (1 - s / steps)));
      const yc = lm.y + s * BRICK_H + BRICK_H * 0.5;
      const col = s === steps - 1 ? lm.accentHex : lm.colorHex;
      const xMin = lm.x - half, xMax = lm.x + half;
      for (let x = xMin; x < xMax; x += 4) {
        const dx = Math.min(4, xMax - x);
        if (Math.hypot(x - playerPos.x, (lm.z - half) - playerPos.z) <= lodRadius) {
          wrapEmit(structId, x + dx * 0.5, yc, lm.z - half, dx, BRICK_H, 2, col, BD_KIND_BRICK);
        }
        if (Math.hypot(x - playerPos.x, (lm.z + half) - playerPos.z) <= lodRadius) {
          wrapEmit(structId, x + dx * 0.5, yc, lm.z + half, dx, BRICK_H, 2, col, BD_KIND_BRICK);
        }
      }
    }
  }

  return { usedWasm: false, count: emitted };
}

// ============================================================================
// 7. BRICK LOD-0 NEAR PROMOTER SYSTEM (`BrickLodNearSystem`, <= 7 DRAW CALLS!)
// ============================================================================

function isValidCanonicalMegaWorld(mw) {
  if (!mw || !Array.isArray(mw.buildings) || mw.buildings.length < 10) return false;
  const sampleN = Math.min(20, mw.buildings.length);
  let grounded = 0;
  for (let i = 0; i < sampleN; i++) {
    const b = mw.buildings[i];
    if (Number.isFinite(b.y) && b.y >= 30 && b.y <= 220 && b.w > 0 && b.h > 0 && b.d > 0) grounded++;
  }
  if (grounded < Math.min(10, sampleN)) return false;
  if (Array.isArray(mw.cities) && mw.cities.length >= 2 && mw.cities[1].buildingCount === 0) return false;
  return true;
}

export class BrickLodNearSystem {
  constructor(scene, options = {}) {
    this.scene = scene || null;
    this.megaWorld = options.megaWorld || null;

    // Resolve device tier ('desktop' | 'ipad' | 'mobile' | 'phone')
    const rawDev = String(options.device || this.megaWorld?.tier || 'desktop').toLowerCase();
    this.device = DEVICE_LOD_PROFILES[rawDev] ? rawDev : 'desktop';
    this.profile = DEVICE_LOD_PROFILES[this.device];
    this.isMobile = this.device !== 'desktop';

    this.lodRadius = options.lodRadius || this.profile.lodRadius;
    this.demoteRadius = options.demoteRadius || this.profile.demoteRadius;
    this.maxBricks = options.maxBricks || this.profile.maxBricks;
    this.moveThreshold = options.moveThreshold || 12;

    this._wasmCtx = {
      engine: options.engine ?? engine,
      wasmReady: options.wasmReady ?? wasmReady,
      wasmBuf: options.wasmBuf ?? wasmBuf,
    };

    const catalog = isValidCanonicalMegaWorld(this.megaWorld) ? this.megaWorld : getMegaWorldCatalog();
    this.buildings = catalog.buildings || [];
    this.landmarks = catalog.landmarks || [];
    const street = buildStreetscapeCatalog();
    this.trees = street.trees;
    this.cars = street.cars;

    this.group = new THREE.Group();
    this.group.name = 'BrickLodNear1to1';

    // Persistent promotion, destruction & player-construction state
    this._promotedBuildings = new Set(); // indices into this.buildings
    this._promotedLandmarks = new Set(); // landmark IDs
    this._promotedTrees = new Set();
    this._promotedCars = new Set();
    this._destroyedKeys = new Set();
    this._placedBricks = [];
    this._activeBricks = [];

    this._lastEvalPos = new THREE.Vector3(NaN, NaN, NaN);
    this._dirty = true;
    this._source = 'js-1to1';
    this._verified1to1 = true;

    // Scratch math objects (ZERO per-frame heap allocation in steady-state update!)
    this._m4 = new THREE.Matrix4();
    this._pos = new THREE.Vector3();
    this._scl = new THREE.Vector3();
    this._eul = new THREE.Euler();
    this._quat = new THREE.Quaternion();
    this._col = new THREE.Color();

    this._countsByKind = {
      bricks: 0, plates: 0, tiles: 0, slopes: 0, glass: 0,
      lights: 0, columns: 0, wheels: 0, arches: 0, leafPlates: 0,
    };

    this._initSevenGpuPools();
    if (this.scene && typeof this.scene.add === 'function') {
      this.scene.add(this.group);
    }
  }

  _initSevenGpuPools() {
    const p = this.profile.pools;

    const brickGeo = new THREE.BoxGeometry(1, 1, 1);
    const studGeo  = new THREE.CylinderGeometry(0.30, 0.30, 0.18, this.isMobile ? 6 : 8);
    const tileGeo  = new THREE.BoxGeometry(1, 1, 1);
    const slopeGeo = createLegoSlopeGeometry();
    const glassGeo = new THREE.BoxGeometry(1, 1, 1);
    const roundGeo = new THREE.CylinderGeometry(0.49, 0.49, 1, this.isMobile ? 8 : 12);
    const archGeo  = createLegoArchGeometry();

    const brickMat = new THREE.MeshStandardMaterial({ roughness: 0.28, metalness: 0.06, fog: false });
    const studMat  = new THREE.MeshStandardMaterial({ roughness: 0.26, metalness: 0.06, fog: false });
    const tileMat  = new THREE.MeshStandardMaterial({ roughness: 0.16, metalness: 0.10, fog: false });
    const slopeMat = new THREE.MeshStandardMaterial({ roughness: 0.30, metalness: 0.06, fog: false });
    const glassMat = new THREE.MeshStandardMaterial({
      roughness: 0.10, metalness: 0.24, transparent: true, opacity: 0.84, fog: false,
    });
    const roundMat = new THREE.MeshStandardMaterial({ roughness: 0.32, metalness: 0.12, fog: false });
    const archMat  = new THREE.MeshStandardMaterial({ roughness: 0.30, metalness: 0.08, fog: false });

    const mkPool = (geo, mat, cap, name) => {
      const inst = new THREE.InstancedMesh(geo, mat, cap);
      inst.name = name;
      inst.count = 0;
      inst.frustumCulled = false;
      inst.userData = { capacity: cap };
      this.group.add(inst);
      return inst;
    };

    // Strictly 7 GPU InstancedMesh Draw Calls!
    this.brickBodyInst = mkPool(brickGeo, brickMat, p.body,  'BrickLod_Pool0_BrickBodies');
    this.studInst      = mkPool(studGeo,  studMat,  p.stud,  'BrickLod_Pool1_ExposedStuds');
    this.tileInst      = mkPool(tileGeo,  tileMat,  p.tile,  'BrickLod_Pool2_SmoothTiles');
    this.slopeInst     = mkPool(slopeGeo, slopeMat, p.slope, 'BrickLod_Pool3_Slopes45');
    this.glassInst     = mkPool(glassGeo, glassMat, p.glass, 'BrickLod_Pool4_WindowGlassAndLights');
    this.roundInst     = mkPool(roundGeo, roundMat, p.round, 'BrickLod_Pool5_ColumnsAndWheels');
    this.archInst      = mkPool(archGeo,  archMat,  p.arch,  'BrickLod_Pool6_LegoArches');

    this._pools = [
      this.brickBodyInst,
      this.studInst,
      this.tileInst,
      this.slopeInst,
      this.glassInst,
      this.roundInst,
      this.archInst,
    ];
  }

  _normalizePos(pos) {
    if (!pos) return { x: 0, y: 44, z: 0 };
    if (Array.isArray(pos)) return { x: +pos[0] || 0, y: +pos[1] || 0, z: +pos[2] || 0 };
    return { x: +pos.x || 0, y: +pos.y || 0, z: +pos.z || 0 };
  }

  // Called every frame. Fast O(1) no-op unless player moved > 12 studs or bricks were damaged/placed!
  update(_dt, playerPos) {
    const p = this._normalizePos(playerPos);
    if (!this._dirty && Number.isFinite(this._lastEvalPos.x)) {
      const dx = p.x - this._lastEvalPos.x;
      const dy = p.y - this._lastEvalPos.y;
      const dz = p.z - this._lastEvalPos.z;
      if (dx * dx + dy * dy + dz * dz <= this.moveThreshold * this.moveThreshold) {
        return;
      }
    }

    this._lastEvalPos.set(p.x, p.y, p.z);
    this._dirty = false;
    this._rebuildNearSet(p);
  }

  _rebuildNearSet(p) {
    const rEnterSq = this.lodRadius * this.lodRadius;
    const rExitSq = this.demoteRadius * this.demoteRadius;

    // Fast high-altitude orbital demotion: if player is way above all city roofs, clear cleanly!
    if (p.y > 290) {
      this._promotedBuildings.clear();
      this._promotedLandmarks.clear();
      this._promotedTrees.clear();
      this._promotedCars.clear();
      this._activeBricks.length = 0;
      this._resetCountsAndPools();
      return;
    }

    // 1) Collect candidate structures within lodRadius (with hysteresis for already-promoted items)
    const candBuildings = [];
    for (let i = 0; i < this.buildings.length; i++) {
      const b = this.buildings[i];
      const hw = b.w * 0.5, hd = b.d * 0.5;
      const dSq = pointToAabbDistSq(p.x, p.y, p.z, b.x - hw, b.x + hw, b.y, b.y + b.h + 12, b.z - hd, b.z + hd);
      const limitSq = this._promotedBuildings.has(i) ? rExitSq : rEnterSq;
      if (dSq <= limitSq) {
        candBuildings.push({ idx: i, b, dSq });
      }
    }
    candBuildings.sort((a, b) => a.dSq - b.dSq);

    const candLandmarks = [];
    for (let i = 0; i < this.landmarks.length; i++) {
      const lm = this.landmarks[i];
      const hw = lm.sx * 0.5, hd = lm.sz * 0.5;
      const dSq = pointToAabbDistSq(p.x, p.y, p.z, lm.x - hw, lm.x + hw, lm.y, lm.y + lm.sy, lm.z - hd, lm.z + hd);
      const limitSq = this._promotedLandmarks.has(lm.id) ? rExitSq : rEnterSq;
      if (dSq <= limitSq) {
        candLandmarks.push({ lm, dSq });
      }
    }
    candLandmarks.sort((a, b) => a.dSq - b.dSq);

    const candTrees = [];
    for (let i = 0; i < this.trees.length; i++) {
      const t = this.trees[i];
      const dSq = pointToAabbDistSq(p.x, p.y, p.z, t.x - 3, t.x + 3, t.y, t.y + t.height, t.z - 3, t.z + 3);
      const limitSq = this._promotedTrees.has(t.id) ? rExitSq : rEnterSq;
      if (dSq <= limitSq) candTrees.push({ t, dSq });
    }
    candTrees.sort((a, b) => a.dSq - b.dSq);

    const candCars = [];
    for (let i = 0; i < this.cars.length; i++) {
      const c = this.cars[i];
      const dSq = pointToAabbDistSq(p.x, p.y, p.z, c.x - 3, c.x + 3, c.y, c.y + 4, c.z - 3, c.z + 3);
      const limitSq = this._promotedCars.has(c.id) ? rExitSq : rEnterSq;
      if (dSq <= limitSq) candCars.push({ c, dSq });
    }
    candCars.sort((a, b) => a.dSq - b.dSq);

    // 2) Decompose candidates into strict 1:1 LEGO bricks within maxBricks budget!
    const nextBuildings = new Set();
    const nextLandmarks = new Set();
    const nextTrees = new Set();
    const nextCars = new Set();
    const bricks = [];
    let anyWasm = false;
    let verifiedAll = true;

    const pushBrick = (structId, x, y, z, sx, sy, sz, rgb, kind) => {
      if (bricks.length >= this.maxBricks) return false;
      if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) return false;
      if (!verify1to1BrickBounds(sx, sy, sz)) {
        verifiedAll = false;
        return false;
      }
      const key = makeBrickKey(structId, x, y, z);
      if (this._destroyedKeys.has(key)) return false;
      bricks.push({ key, structId, x, y, z, sx, sy, sz, rgb: rgb >>> 0, kind });
      return true;
    };

    // Priority A: Player-placed 1:1 bricks within demoteRadius
    for (let i = 0; i < this._placedBricks.length; i++) {
      const pb = this._placedBricks[i];
      const dx = pb.x - p.x, dy = pb.y - p.y, dz = pb.z - p.z;
      if (dx * dx + dy * dy + dz * dz <= rExitSq) {
        pushBrick('player', pb.x, pb.y, pb.z, pb.sx, pb.sy, pb.sz, pb.rgb, pb.kind);
      }
    }

    // Priority B: Nearby 1:1 streetscape cars & trees (guarantees zero stretched cones & real wheels!)
    const streetCap = Math.floor(this.maxBricks * 0.14);
    for (let i = 0; i < candCars.length && bricks.length < streetCap; i++) {
      const res = decomposeCar1to1(candCars[i].c, pushBrick, this._wasmCtx);
      if (res.usedWasm) anyWasm = true;
      if (res.count > 0) nextCars.add(candCars[i].c.id);
    }
    for (let i = 0; i < candTrees.length && bricks.length < streetCap; i++) {
      const res = decomposeTree1to1(candTrees[i].t, pushBrick, this._wasmCtx);
      if (res.usedWasm) anyWasm = true;
      if (res.count > 0) nextTrees.add(candTrees[i].t.id);
    }

    // Priority C: Nearby iconic landmarks (Colosseum, Parthenon, Pantheon, Suspension Bridge, Aqueduct...)
    const landmarkCap = Math.floor(this.maxBricks * 0.55);
    for (let i = 0; i < candLandmarks.length && bricks.length < landmarkCap; i++) {
      const lm = candLandmarks[i].lm;
      const beforeLen = bricks.length;
      const res = decomposeLandmark1to1(lm, p, this.lodRadius, pushBrick, this._wasmCtx);
      if (res.usedWasm) anyWasm = true;
      if (bricks.length > beforeLen) nextLandmarks.add(lm.id);
    }

    // Priority D: Nearby Mega-World buildings (closest first — only promote buildings that fit cleanly!)
    for (let i = 0; i < candBuildings.length && bricks.length < this.maxBricks - 32; i++) {
      const { idx, b } = candBuildings[i];
      const beforeLen = bricks.length;
      const res = decomposeBuilding1to1(b, idx, pushBrick, this._wasmCtx);
      if (res.usedWasm) anyWasm = true;
      if (bricks.length > beforeLen) {
        // If we hit budget right in the middle of a distant building, roll back partial shell
        // unless it's the very first building, so MegaWorld keeps its macro shell intact!
        if (bricks.length >= this.maxBricks && nextBuildings.size >= 1) {
          bricks.length = beforeLen;
          break;
        }
        nextBuildings.add(idx);
      }
    }

    this._promotedBuildings = nextBuildings;
    this._promotedLandmarks = nextLandmarks;
    this._promotedTrees = nextTrees;
    this._promotedCars = nextCars;
    this._activeBricks = bricks;
    this._source = anyWasm ? 'wasm' : 'js-1to1';
    this._verified1to1 = verifiedAll;

    this._packActiveBricksToGpu();
  }

  _resetCountsAndPools() {
    for (const k of Object.keys(this._countsByKind)) this._countsByKind[k] = 0;
    for (let i = 0; i < this._pools.length; i++) {
      this._pools[i].count = 0;
      this._pools[i].instanceMatrix.needsUpdate = true;
    }
  }

  _packActiveBricksToGpu() {
    const M4 = this._m4;
    const P = this._pos;
    const S = this._scl;
    const E = this._eul;
    const Q = this._quat;
    const C = this._col;

    const counts = this._countsByKind;
    for (const k of Object.keys(counts)) counts[k] = 0;

    let nBody = 0, nStud = 0, nTile = 0, nSlope = 0, nGlass = 0, nRound = 0, nArch = 0;
    const capBody  = this.brickBodyInst.userData.capacity;
    const capStud  = this.studInst.userData.capacity;
    const capTile  = this.tileInst.userData.capacity;
    const capSlope = this.slopeInst.userData.capacity;
    const capGlass = this.glassInst.userData.capacity;
    const capRound = this.roundInst.userData.capacity;
    const capArch  = this.archInst.userData.capacity;

    // 1) Build O(1) occupied plate-cell grid for exposed top-stud culling!
    const occupied = new Set();
    const bricks = this._activeBricks;
    for (let i = 0; i < bricks.length; i++) {
      const b = bricks[i];
      const minX = Math.floor(b.x - b.sx * 0.5 + 0.01);
      const maxX = Math.floor(b.x + b.sx * 0.5 - 0.01);
      const minZ = Math.floor(b.z - b.sz * 0.5 + 0.01);
      const maxZ = Math.floor(b.z + b.sz * 0.5 - 0.01);
      const botPlate = Math.round((b.y - b.sy * 0.5) / PLATE_H);
      const topPlate = Math.round((b.y + b.sy * 0.5) / PLATE_H);
      // Mark bottom plate layer occupied (that's what occludes studs of the brick directly below!)
      for (let ix = minX; ix <= maxX; ix++) {
        for (let iz = minZ; iz <= maxZ; iz++) {
          occupied.add(packStudCell(ix, botPlate, iz));
          if (topPlate - botPlate >= 2) {
            occupied.add(packStudCell(ix, botPlate + 1, iz));
          }
        }
      }
    }

    // 2) Pack every active 1:1 brick into its GPU InstancedMesh pool + emit exposed 3D studs!
    for (let i = 0; i < bricks.length; i++) {
      const b = bricks[i];
      C.setHex(b.rgb);
      let hasTopStuds = false;

      if (b.kind === BD_KIND_BRICK || b.kind === BD_KIND_LEAF_PLATE) {
        if (nBody < capBody) {
          P.set(b.x, b.y, b.z);
          Q.setFromEuler(E.set(0, 0, 0));
          S.set(b.sx * SEAM_SCALE, b.sy * SEAM_SCALE, b.sz * SEAM_SCALE);
          M4.compose(P, Q, S);
          this.brickBodyInst.setMatrixAt(nBody, M4);
          this.brickBodyInst.setColorAt(nBody, C);
          nBody++;
        }
        hasTopStuds = true;
        if (b.kind === BD_KIND_LEAF_PLATE) counts.leafPlates++;
        else if (b.sy <= 0.6) counts.plates++;
        else counts.bricks++;
      } else if (b.kind === BD_KIND_TILE) {
        if (nTile < capTile) {
          P.set(b.x, b.y, b.z);
          Q.setFromEuler(E.set(0, 0, 0));
          S.set(b.sx * 0.988, b.sy * 0.96, b.sz * 0.988);
          M4.compose(P, Q, S);
          this.tileInst.setMatrixAt(nTile, M4);
          this.tileInst.setColorAt(nTile, C);
          nTile++;
        }
        counts.tiles++;
      } else if (
        b.kind === BD_KIND_SLOPE_PX || b.kind === BD_KIND_SLOPE_NX ||
        b.kind === BD_KIND_SLOPE_PZ || b.kind === BD_KIND_SLOPE_NZ
      ) {
        if (nSlope < capSlope) {
          let ry = 0;
          let sx = b.sx, sz = b.sz;
          if (b.kind === BD_KIND_SLOPE_NX) { ry = Math.PI; }
          else if (b.kind === BD_KIND_SLOPE_PZ) { ry = -Math.PI * 0.5; sx = b.sz; sz = b.sx; }
          else if (b.kind === BD_KIND_SLOPE_NZ) { ry = Math.PI * 0.5; sx = b.sz; sz = b.sx; }
          P.set(b.x, b.y, b.z);
          Q.setFromEuler(E.set(0, ry, 0));
          S.set(sx * SEAM_SCALE, b.sy * SEAM_SCALE, sz * SEAM_SCALE);
          M4.compose(P, Q, S);
          this.slopeInst.setMatrixAt(nSlope, M4);
          this.slopeInst.setColorAt(nSlope, C);
          nSlope++;
        }
        counts.slopes++;
      } else if (b.kind === BD_KIND_WINDOW_GLASS || b.kind === BD_KIND_LIGHT_STUD) {
        if (nGlass < capGlass) {
          P.set(b.x, b.y, b.z);
          Q.setFromEuler(E.set(0, 0, 0));
          S.set(b.sx * 0.96, b.sy * 0.96, b.sz * 0.96);
          M4.compose(P, Q, S);
          this.glassInst.setMatrixAt(nGlass, M4);
          this.glassInst.setColorAt(nGlass, C);
          nGlass++;
        }
        if (b.kind === BD_KIND_WINDOW_GLASS) counts.glass++;
        else counts.lights++;
      } else if (b.kind === BD_KIND_ROUND_COL || b.kind === BD_KIND_WHEEL) {
        if (nRound < capRound) {
          P.set(b.x, b.y, b.z);
          if (b.kind === BD_KIND_WHEEL) {
            // Rotate cylinder onto horizontal wheel axle
            const wheelAlongZ = b.sx < b.sz;
            Q.setFromEuler(E.set(wheelAlongZ ? 0 : Math.PI * 0.5, 0, wheelAlongZ ? Math.PI * 0.5 : 0));
            const dia = Math.max(b.sx, b.sy);
            const width = Math.min(b.sx, b.sz);
            S.set(dia * 0.98, width * 0.98, dia * 0.98);
          } else {
            Q.setFromEuler(E.set(0, 0, 0));
            S.set(b.sx * SEAM_SCALE, b.sy * SEAM_SCALE, b.sz * SEAM_SCALE);
            hasTopStuds = true;
          }
          M4.compose(P, Q, S);
          this.roundInst.setMatrixAt(nRound, M4);
          this.roundInst.setColorAt(nRound, C);
          nRound++;
        }
        if (b.kind === BD_KIND_ROUND_COL) counts.columns++;
        else counts.wheels++;
      } else if (b.kind === BD_KIND_ARCH) {
        if (nArch < capArch) {
          const rotY = b.sz > b.sx ? Math.PI * 0.5 : 0;
          const ax = rotY ? b.sz : b.sx;
          const az = rotY ? b.sx : b.sz;
          P.set(b.x, b.y, b.z);
          Q.setFromEuler(E.set(0, rotY, 0));
          S.set(ax * SEAM_SCALE, b.sy * SEAM_SCALE, az * SEAM_SCALE);
          M4.compose(P, Q, S);
          this.archInst.setMatrixAt(nArch, M4);
          this.archInst.setColorAt(nArch, C);
          nArch++;
        }
        hasTopStuds = true;
        counts.arches++;
      }

      // Emit real 3D cylindrical LEGO studs on every exposed top stud position!
      if (hasTopStuds && nStud < capStud) {
        const minX = Math.floor(b.x - b.sx * 0.5 + 0.01);
        const maxX = Math.floor(b.x + b.sx * 0.5 - 0.01);
        const minZ = Math.floor(b.z - b.sz * 0.5 + 0.01);
        const maxZ = Math.floor(b.z + b.sz * 0.5 - 0.01);
        const topPlate = Math.round((b.y + b.sy * 0.5) / PLATE_H);
        const studY = b.y + b.sy * 0.5 + 0.09;
        Q.setFromEuler(E.set(0, 0, 0));
        S.set(1, 1, 1);

        for (let ix = minX; ix <= maxX && nStud < capStud; ix++) {
          for (let iz = minZ; iz <= maxZ && nStud < capStud; iz++) {
            if (!occupied.has(packStudCell(ix, topPlate, iz))) {
              P.set(ix + 0.5, studY, iz + 0.5);
              M4.compose(P, Q, S);
              this.studInst.setMatrixAt(nStud, M4);
              this.studInst.setColorAt(nStud, C);
              nStud++;
            }
          }
        }
      }
    }

    this.brickBodyInst.count = nBody;
    this.studInst.count      = nStud;
    this.tileInst.count      = nTile;
    this.slopeInst.count     = nSlope;
    this.glassInst.count     = nGlass;
    this.roundInst.count     = nRound;
    this.archInst.count      = nArch;

    for (let i = 0; i < this._pools.length; i++) {
      const inst = this._pools[i];
      inst.instanceMatrix.needsUpdate = true;
      if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    }
  }

  // ============================================================================
  // 8. INDIVIDUAL-BRICK DESTRUCTION (`blastRadius`) & PLAYER BUILDING (`placeBrick`)
  // ============================================================================

  blastRadius(point, radius = 4.0) {
    const pt = this._normalizePos(point);
    const r = Math.max(0.25, Number.isFinite(radius) ? radius : 4.0);
    const rSq = r * r;
    const debris = [];
    const surviving = [];

    for (let i = 0; i < this._activeBricks.length; i++) {
      const b = this._activeBricks[i];
      const hx = b.sx * 0.5, hy = b.sy * 0.5, hz = b.sz * 0.5;
      const dSq = pointToAabbDistSq(pt.x, pt.y, pt.z, b.x - hx, b.x + hx, b.y - hy, b.y + hy, b.z - hz, b.z + hz);
      if (dSq <= rSq) {
        this._destroyedKeys.add(b.key);
        const dx = b.x - pt.x;
        const dy = b.y - pt.y;
        const dz = b.z - pt.z;
        const dist = Math.hypot(dx, dy, dz) || 0.5;
        const impulse = (1 - Math.min(0.85, dist / (r + 1))) * 16 + 4;
        const jx = (hash(Math.round(b.x * 10), Math.round(b.y * 10), 71) - 0.5) * 4;
        const jz = (hash(Math.round(b.z * 10), Math.round(b.y * 10), 73) - 0.5) * 4;
        debris.push({
          x: b.x, y: b.y, z: b.z,
          sx: b.sx, sy: b.sy, sz: b.sz,
          rgb: b.rgb, kind: b.kind,
          vx: (dx / dist) * impulse + jx,
          vy: Math.max(3.5, (dy / dist) * impulse + 5.5),
          vz: (dz / dist) * impulse + jz,
        });
      } else {
        surviving.push(b);
      }
    }

    if (debris.length > 0) {
      // Remove any blasted player-placed bricks too
      this._placedBricks = this._placedBricks.filter(pb => !this._destroyedKeys.has(makeBrickKey('player', pb.x, pb.y, pb.z)));
      this._activeBricks = surviving;
      this._packActiveBricksToGpu();
    }

    return debris;
  }

  placeBrick(x, y, z, sx = 2, sy = BRICK_H, sz = 2, rgb = 0xd83b28, kind = BD_KIND_BRICK) {
    // Snap cleanly onto the 1:1 LEGO grid & clamp strictly to 1:1 LEGO dimensions (max 2x4)!
    let safeSx = clamp(Math.round(sx) || 1, 1, 4);
    let safeSz = clamp(Math.round(sz) || 1, 1, 4);
    if (safeSx > 2 && safeSz > 2) {
      if (safeSx >= safeSz) safeSz = 2;
      else safeSx = 2;
    }
    const safeSy = sy <= 0.6 ? PLATE_H : BRICK_H;
    const snapX = Math.round(x * 2) * 0.5;
    const snapY = Math.round(y / PLATE_H) * PLATE_H;
    const snapZ = Math.round(z * 2) * 0.5;
    const key = makeBrickKey('player', snapX, snapY, snapZ);

    this._destroyedKeys.delete(key);
    const rec = {
      key,
      structId: 'player',
      x: snapX, y: snapY, z: snapZ,
      sx: safeSx, sy: safeSy, sz: safeSz,
      rgb: rgb >>> 0,
      kind: kind | 0,
    };
    this._placedBricks.push(rec);
    if (this._activeBricks.length < this.maxBricks) {
      this._activeBricks.push(rec);
      this._packActiveBricksToGpu();
    } else {
      this._dirty = true;
    }
    return rec;
  }

  // ============================================================================
  // 9. HANDOFF, STATS & CLEAN DISPOSAL
  // ============================================================================

  getPromotedBuildingIndices() {
    return this._promotedBuildings;
  }

  getPromotedLandmarkIds() {
    return this._promotedLandmarks;
  }

  getActiveBricks() {
    return this._activeBricks;
  }

  getStats() {
    return {
      activeBricks: this._activeBricks.length,
      activeStuds: this.studInst.count,
      promotedBuildings: this._promotedBuildings.size,
      promotedLandmarks: this._promotedLandmarks.size,
      promotedTrees: this._promotedTrees.size,
      promotedCars: this._promotedCars.size,
      drawCalls: this._pools.length, // Strictly 7 (<= 7)
      lodRadius: this.lodRadius,
      maxBricks: this.maxBricks,
      verified1to1: this._verified1to1,
      destroyedBricks: this._destroyedKeys.size,
      placedBricks: this._placedBricks.length,
      source: this._source,
      device: this.device,
      countsByKind: { ...this._countsByKind },
    };
  }

  dispose() {
    for (let i = 0; i < this._pools.length; i++) {
      const inst = this._pools[i];
      if (inst.geometry && typeof inst.geometry.dispose === 'function') inst.geometry.dispose();
      if (inst.material && typeof inst.material.dispose === 'function') inst.material.dispose();
    }
    if (this.scene && typeof this.scene.remove === 'function') {
      this.scene.remove(this.group);
    }
    this._promotedBuildings.clear();
    this._promotedLandmarks.clear();
    this._promotedTrees.clear();
    this._promotedCars.clear();
    this._activeBricks.length = 0;
  }
}
