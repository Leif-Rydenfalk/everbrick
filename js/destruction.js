// Everbrick Multi-Scale Planetary/Asteroid LOD Destruction Engine & Vitruvian Citadel Renderer.
// Integrates with Blood WASM exports (`eb_vitruvian_city_lot`, `eb_lod_spawn_celestial`,
// `eb_lod_impact_fracture`, `eb_lod_step_world`) via zero-alloc linear-memory arenas,
// with bit-compatible JS fallback when running before WASM rebuild or in Node tests.
import * as THREE from 'three';
import { H, clamp } from './util.js';
import { ID, SEA, colorOf } from './worldgen.js';
import { makeStudGeo } from './parts.js';
import { U } from './render.js';
import { engine, wasmReady, wasmBuf } from './kernel.js';

export const LOD_NODE_STRIDE = 24;
export const LOD_EVENT_STRIDE = 8;
export const LOD_MAX_NODES = 1024;
export const LOD_MAX_EVENTS = 256;

export const CITADEL_STYLES = {
  1: 'Pantheon Rotunda',
  2: 'Colonnade Citadel',
  3: 'Stepped Skybridge Tower',
  4: 'Triumphal Aqueduct',
};

const VB_W = 32;
const VB_H = 48;
const VB_D = 32;
const VB_CELLS = VB_W * VB_H * VB_D;

const M4 = new THREE.Matrix4();
const Q = new THREE.Quaternion();
const V3 = new THREE.Vector3();
const S3 = new THREE.Vector3();
const COL = new THREE.Color();
const Z0 = new THREE.Matrix4().makeScale(0, 0, 0);

/**
 * Format huge virtual brick counts cleanly for HUD badges and telemetry.
 * Examples: 1.42e12 -> "1.42T", 268e9 -> "268B", 48.2e9 -> "48.2B", 14.5e6 -> "14.5M", 320e3 -> "320K"
 */
export function formatBrickCount(n) {
  if (!Number.isFinite(n) || n <= 0) return '0';
  const units = [
    [1e15, 'Q'],
    [1e12, 'T'],
    [1e9, 'B'],
    [1e6, 'M'],
    [1e3, 'K'],
  ];
  for (const [threshold, suffix] of units) {
    if (n >= threshold) {
      const val = n / threshold;
      if (val >= 100) return `${Math.round(val)}${suffix}`;
      if (val >= 10) return `${val.toFixed(1).replace(/\.0$/, '')}${suffix}`;
      return `${val.toFixed(2)}${suffix}`;
    }
  }
  return String(Math.round(n));
}

// ============================================================================
// Glossy Studded ABS LEGO Geometry & Brick-Seam Physical Shader Builders
// ============================================================================

function mergePosNorm(geos) {
  let totalVerts = 0;
  for (const g of geos) totalVerts += g.attributes.position.count;
  const pos = new Float32Array(totalVerts * 3);
  const nrm = new Float32Array(totalVerts * 3);
  let off = 0;
  for (const g of geos) {
    const p = g.attributes.position.array;
    const n = g.attributes.normal.array;
    pos.set(p, off);
    nrm.set(n, off);
    off += p.length;
    g.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
  out.computeBoundingSphere();
  return out;
}

/**
 * Build a centered unit-extent (`-1..+1` half-extent = 1) glossy LEGO brick shell cluster
 * crowned with real chamfered 3D LEGO studs on the +Y top face.
 */
function makeStuddedChunkGeo(studsX = 2, studsZ = 2) {
  const parts = [];
  const body = new THREE.BoxGeometry(2.0, 2.0, 2.0).toNonIndexed();
  body.computeVertexNormals();
  parts.push(body);

  const baseStud = makeStudGeo(10).toNonIndexed();
  baseStud.computeVertexNormals();
  const sx = 2.0 / studsX;
  const sz = 2.0 / studsZ;
  const studScaleXZ = Math.min(sx, sz) * 0.92;
  const studScaleY = Math.min(0.42, studScaleXZ * 0.55);

  for (let ix = 0; ix < studsX; ix++) {
    for (let iz = 0; iz < studsZ; iz++) {
      const s = baseStud.clone();
      s.scale(studScaleXZ, studScaleY, studScaleXZ);
      s.translate(
        -1.0 + (ix + 0.5) * sx,
        1.0,
        -1.0 + (iz + 0.5) * sz
      );
      parts.push(s);
    }
  }
  baseStud.dispose();
  return mergePosNorm(parts);
}

/**
 * Injection-molded ABS MeshPhysicalMaterial enhanced with crisp running-bond LEGO brick
 * seam shading, edge specular glints, and glowing volcanic/crystalline fracture seams.
 */
function makeBrickChunkMaterial(brickDensity = 4.0) {
  const mat = new THREE.MeshPhysicalMaterial({
    roughness: 0.22,
    metalness: 0.0,
    clearcoat: 0.86,
    clearcoatRoughness: 0.12,
    reflectivity: 0.72,
    envMapIntensity: 1.25,
  });

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = U.time;
    shader.uniforms.uNight = U.night;
    shader.uniforms.uSunDir = U.sunDir;
    shader.uniforms.uBrickDensity = { value: brickDensity };

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        '#include <common>\nvarying vec3 vLocalP;\nvarying vec3 vLocalN;\nvarying vec3 vWorldP;'
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
         vLocalP = position;
         vLocalN = normal;
         vec4 wp = vec4(position, 1.0);
         #ifdef USE_INSTANCING
           wp = instanceMatrix * wp;
         #endif
         vWorldP = (modelMatrix * wp).xyz;`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
         varying vec3 vLocalP;
         varying vec3 vLocalN;
         varying vec3 vWorldP;
         uniform float uTime;
         uniform float uNight;
         uniform vec3 uSunDir;
         uniform float uBrickDensity;
         float ebHash31(vec3 p) {
           p = fract(p * vec3(0.1031, 0.1030, 0.0973));
           p += dot(p, p.yxz + 33.33);
           return fract((p.x + p.y) * p.z);
         }`
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
         {
           vec3 q = (vLocalP + 1.0) * 0.5 * uBrickDensity;
           float ly = floor(q.y);
           bool odd = mod(ly, 2.0) > 0.5;
           vec2 xz = odd ? q.zx : q.xz;
           xz.x += odd ? 0.5 : 0.0;
           vec2 cell = floor(xz);
           vec2 f = fract(xz);
           float fy = fract(q.y);
           vec3 e = vec3(min(f.x, 1.0 - f.x), min(fy, 1.0 - fy), min(f.y, 1.0 - f.y));
           vec3 an = odd ? abs(vLocalN.zyx) : abs(vLocalN);
           vec3 seamVec = (1.0 - an) * (1.0 - smoothstep(0.0, 0.075, e));
           float seam = max(seamVec.x, max(seamVec.y, seamVec.z));
           float tileRand = ebHash31(vec3(cell, ly));
           diffuseColor.rgb *= 1.0 + (tileRand - 0.5) * 0.12;
           diffuseColor.rgb *= 1.0 - seam * 0.42;
         }`
      )
      .replace(
        '#include <emissivemap_fragment>',
        `vec3 viewW = normalize(cameraPosition - vWorldP);
         float rim = pow(1.0 - abs(dot(normalize(vNormal), viewW)), 2.8);
         float sss = pow(clamp(dot(-viewW, uSunDir), 0.0, 1.0), 3.0) * (1.0 - uNight * 0.8);
         float lum = dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114));
         float hotMask = smoothstep(0.68, 0.96, max(diffuseColor.r, diffuseColor.b)) * step(0.15, abs(diffuseColor.r - diffuseColor.g) + abs(diffuseColor.b - diffuseColor.g));
         float pulse = 0.75 + 0.25 * sin(uTime * 3.8 + vWorldP.x * 0.2 + vWorldP.z * 0.2);
         totalEmissiveRadiance += diffuseColor.rgb * (sss * 0.14 + rim * 0.07 + hotMask * 1.15 * pulse);`
      );
  };
  return mat;
}

// ============================================================================
// Pure-JS Parity Fallback (used only if WASM hasn't yet exported the new ABI)
// ============================================================================

function jsPackSeedMat(seed, matId) {
  return ((seed & 0xffff) | ((matId & 0xff) << 16)) >>> 0;
}

function jsUnpackMat(sm) {
  return ((sm >>> 0) >> 16) & 0xff;
}

function jsUnpackSeed(sm) {
  return (sm >>> 0) & 0xffff;
}

function jsSpawnCelestial(cx, cy, cz, r, seed, matId, nodes, meta) {
  const rad = Math.max(4, r);
  const totalN = 22;
  const crustN = 20;
  const coreN = 2;
  const totalVb = (4 / 3) * Math.PI * rad * rad * rad;
  const golden = 2.3999632297286533;
  let s = (seed ^ 0x51a7e29d) >>> 0;
  const next = () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const vols = new Float64Array(crustN);
  let vSum = 0;
  for (let i = 0; i < crustN; i++) {
    const yu = 1 - (2 * (i + 0.5)) / crustN;
    const rr = Math.sqrt(Math.max(0, 1 - yu * yu));
    const th = golden * i + (next() - 0.5) * 0.22;
    const nx = Math.cos(th) * rr, ny = yu, nz = Math.sin(th) * rr;
    const sr = rad * (0.71 + (next() - 0.5) * 0.05);
    const hx = rad * (0.41 + next() * 0.09);
    const hy = rad * (0.26 + next() * 0.06);
    const hz = rad * (0.41 + next() * 0.09);
    const b = i * LOD_NODE_STRIDE;
    nodes[b] = cx + nx * sr; nodes[b + 1] = cy + ny * sr; nodes[b + 2] = cz + nz * sr;
    Q.setFromUnitVectors(V3.set(0, 1, 0), S3.set(nx, ny, nz));
    nodes[b + 3] = Q.x; nodes[b + 4] = Q.y; nodes[b + 5] = Q.z; nodes[b + 6] = Q.w;
    const om = 0.06;
    nodes[b + 7] = om * (nodes[b + 2] - cz); nodes[b + 8] = 0; nodes[b + 9] = -om * (nodes[b] - cx);
    nodes[b + 10] = 0; nodes[b + 11] = om; nodes[b + 12] = 0;
    nodes[b + 13] = hx; nodes[b + 14] = hy; nodes[b + 15] = hz;
    nodes[b + 18] = 3; nodes[b + 19] = 0;
    const pm = i % 5 === 0 ? ID.slate : i % 7 === 0 ? ID.stone : matId;
    nodes[b + 20] = jsPackSeedMat((seed + i * 131) & 0xffff, pm);
    nodes[b + 21] = 5; nodes[b + 22] = 0; nodes[b + 23] = rad;
    vols[i] = hx * hy * hz;
    vSum += vols[i];
  }
  const crustVb = totalVb * 0.82;
  for (let i = 0; i < crustN; i++) {
    const vb = crustVb * (vols[i] / Math.max(1e-9, vSum));
    nodes[i * LOD_NODE_STRIDE + 16] = vb;
    nodes[i * LOD_NODE_STRIDE + 17] = vb;
  }
  const coreVb = (totalVb * 0.18) / coreN;
  for (let j = 0; j < coreN; j++) {
    const b = (crustN + j) * LOD_NODE_STRIDE;
    const cr = rad * 0.44;
    nodes[b] = cx + (j === 0 ? -1 : 1) * rad * 0.14; nodes[b + 1] = cy; nodes[b + 2] = cz;
    nodes[b + 3] = 0; nodes[b + 4] = 0; nodes[b + 5] = 0; nodes[b + 6] = 1;
    nodes[b + 7] = 0; nodes[b + 8] = 0; nodes[b + 9] = 0;
    nodes[b + 10] = 0; nodes[b + 11] = 0.08; nodes[b + 12] = 0;
    nodes[b + 13] = cr * 0.72; nodes[b + 14] = cr; nodes[b + 15] = cr;
    nodes[b + 16] = coreVb; nodes[b + 17] = coreVb;
    nodes[b + 18] = 3; nodes[b + 19] = 0;
    nodes[b + 20] = jsPackSeedMat((seed + 9001 + j) & 0xffff, j === 0 ? ID.lava : ID.glowCrystal);
    nodes[b + 21] = 5; nodes[b + 22] = 0; nodes[b + 23] = rad;
  }
  meta[0] = totalN; meta[1] = totalVb; meta[2] = totalVb;
  return totalN;
}

function jsImpactFracture(ix, iy, iz, blastR, energy, camX, camY, camZ, nodes, nodeCount, maxNodes, outEvents, outCounts) {
  let cur = Math.min(nodeCount, maxNodes);
  let fractured = 0;
  let t0 = 0;
  const maxEv = (outEvents.length / LOD_EVENT_STRIDE) | 0;
  const rad = Math.max(1, blastR);
  for (let i = 0; i < cur; i++) {
    const b = i * LOD_NODE_STRIDE;
    const fl = nodes[b + 21] | 0;
    if (!(fl & 1)) continue;
    nodes[b + 21] = fl & ~8;
    const dx = nodes[b] - ix, dy = nodes[b + 1] - iy, dz = nodes[b + 2] - iz;
    const dist = Math.hypot(dx, dy, dz);
    const nr = Math.hypot(nodes[b + 13], nodes[b + 14], nodes[b + 15]);
    const ds = Math.max(0, dist - nr);
    if (ds < rad) {
      const att = 1 - ds / rad;
      const nx = dist > 1e-5 ? dx / dist : 0, ny = dist > 1e-5 ? dy / dist : 1, nz = dist > 1e-5 ? dz / dist : 0;
      const dv = clamp((energy * att) / (1 + 0.08 * nr), 0.6, 75);
      nodes[b + 7] += nx * dv; nodes[b + 8] += ny * dv; nodes[b + 9] += nz * dv;
      nodes[b + 10] += (Math.random() - 0.5) * dv * 0.14;
      nodes[b + 11] += (Math.random() - 0.5) * dv * 0.14;
      nodes[b + 12] += (Math.random() - 0.5) * dv * 0.14;
      nodes[b + 21] = (fl & ~10);
      nodes[b + 19] += (energy / Math.max(2, 10 + nr * 0.12)) * (0.45 + 1.15 * att);
    }
  }
  const scan = cur;
  for (let i = 0; i < scan; i++) {
    const b = i * LOD_NODE_STRIDE;
    const fl = nodes[b + 21] | 0;
    const tier = nodes[b + 18] | 0;
    if (!(fl & 1) || tier <= 0 || nodes[b + 19] < 1) continue;
    fractured++;
    const matId = jsUnpackMat(nodes[b + 20]);
    const seed = jsUnpackSeed(nodes[b + 20]);
    const pMass = nodes[b + 16], pVb = nodes[b + 17];
    const hx = nodes[b + 13], hy = nodes[b + 14], hz = nodes[b + 15];
    if (tier === 1) {
      const nEmit = Math.min(8, Math.max(1, Math.floor(pVb)));
      for (let k = 0; k < nEmit && t0 < maxEv; k++) {
        const eo = t0 * LOD_EVENT_STRIDE;
        outEvents[eo] = nodes[b] + (Math.random() - 0.5) * hx;
        outEvents[eo + 1] = nodes[b + 1] + (Math.random() - 0.5) * hy;
        outEvents[eo + 2] = nodes[b + 2] + (Math.random() - 0.5) * hz;
        outEvents[eo + 3] = nodes[b + 7] + (Math.random() - 0.5) * 9;
        outEvents[eo + 4] = nodes[b + 8] + 2 + Math.random() * 6;
        outEvents[eo + 5] = nodes[b + 9] + (Math.random() - 0.5) * 9;
        outEvents[eo + 6] = matId;
        outEvents[eo + 7] = 1;
        t0++;
      }
      nodes[b + 17] = Math.max(0, pVb - nEmit);
      if (nodes[b + 17] < 1) nodes[b + 21] = 8;
      else { nodes[b + 18] = 0; nodes[b + 19] = 0; nodes[b + 21] = (fl & ~6) | 9; }
      continue;
    }
    const want = Math.min(6, 1 + Math.max(0, maxNodes - cur));
    if (want < 2) { nodes[b + 18] = tier - 1; nodes[b + 19] = 0; continue; }
    const sc = Math.pow(1 / want, 1 / 3) * 0.96;
    const ppx = nodes[b], ppy = nodes[b + 1], ppz = nodes[b + 2];
    const pvx = nodes[b + 7], pvy = nodes[b + 8], pvz = nodes[b + 9];
    const pwx = nodes[b + 10], pwy = nodes[b + 11], pwz = nodes[b + 12];
    const pqx = nodes[b + 3], pqy = nodes[b + 4], pqz = nodes[b + 5], pqw = nodes[b + 6];
    const pRad = nodes[b + 23];
    for (let c = 0; c < want; c++) {
      const slot = c === 0 ? i : cur++;
      const cb = slot * LOD_NODE_STRIDE;
      const sx = c & 1 ? 0.5 : -0.5, sy = (c >> 1) & 1 ? 0.42 : -0.42, sz = c < 4 ? -0.45 : 0.45;
      const ox = sx * hx, oy = sy * hy, oz = sz * hz;
      const cpx = ppx + ox, cpy = ppy + oy, cpz = ppz + oz;
      nodes[cb] = cpx; nodes[cb + 1] = cpy; nodes[cb + 2] = cpz;
      nodes[cb + 3] = pqx; nodes[cb + 4] = pqy; nodes[cb + 5] = pqz; nodes[cb + 6] = pqw;
      nodes[cb + 7] = pvx + ox * 0.65; nodes[cb + 8] = pvy + oy * 0.65; nodes[cb + 9] = pvz + oz * 0.65;
      nodes[cb + 10] = pwx + (Math.random() - 0.5) * 1.4;
      nodes[cb + 11] = pwy + (Math.random() - 0.5) * 1.4;
      nodes[cb + 12] = pwz + (Math.random() - 0.5) * 1.4;
      nodes[cb + 13] = Math.max(0.5, hx * sc);
      nodes[cb + 14] = Math.max(0.6, hy * sc);
      nodes[cb + 15] = Math.max(0.5, hz * sc);
      nodes[cb + 16] = pMass / want;
      nodes[cb + 17] = pVb / want;
      const cd = Math.hypot(cpx - camX, cpy - camY, cpz - camZ);
      nodes[cb + 18] = cd < 64 && tier - 1 >= 2 ? 1 : tier - 1;
      nodes[cb + 19] = 0;
      nodes[cb + 20] = jsPackSeedMat((seed + c * 97) & 0xffff, tier === 3 && c === want - 1 ? ID.glowCrystal : matId);
      nodes[cb + 21] = (fl & 4) | 9;
      nodes[cb + 22] = 0;
      nodes[cb + 23] = pRad;
    }
  }
  outCounts[0] = cur; outCounts[1] = fractured; outCounts[2] = t0;
  return cur;
}

function jsStepWorld(nodes, nodeCount, maxNodes, dt, gx, gy, gz, gStr, floorY, camX, camY, camZ, outTier0, outStats) {
  const stepDt = clamp(dt, 0, 0.05);
  const cur = Math.min(nodeCount, maxNodes);
  let t0 = 0;
  const maxEv = (outTier0.length / LOD_EVENT_STRIDE) | 0;
  for (let i = 0; i < cur; i++) {
    const b = i * LOD_NODE_STRIDE;
    let fl = nodes[b + 21] | 0;
    if (!(fl & 1)) continue;
    fl &= ~8;
    nodes[b + 21] = fl;
    nodes[b + 22] += stepDt;
    if (fl & 2) continue;
    const tier = nodes[b + 18] | 0;
    const pRad = Math.max(4, nodes[b + 23]);
    if (fl & 4) {
      const dx = gx - nodes[b], dy = gy - nodes[b + 1], dz = gz - nodes[b + 2];
      const gd = Math.hypot(dx, dy, dz);
      if (tier <= 2 && (gd > pRad * 2.15 || nodes[b + 1] < floorY + 95)) {
        fl &= ~4; nodes[b + 21] = fl; nodes[b + 8] -= 24 * stepDt;
      } else if (gd > 0.5) {
        const rat = pRad / Math.max(pRad, gd);
        const acc = Math.min(gStr * rat * rat, Math.max(12, gStr * 2));
        nodes[b + 7] += (dx / gd) * acc * stepDt;
        nodes[b + 8] += (dy / gd) * acc * stepDt;
        nodes[b + 9] += (dz / gd) * acc * stepDt;
      }
    } else {
      nodes[b + 8] -= 24 * stepDt;
    }
    const ld = fl & 4 ? 1 - 0.015 * stepDt : 1 - 0.06 * stepDt;
    const ad = 1 - 0.22 * stepDt;
    nodes[b + 7] *= ld; nodes[b + 8] *= ld; nodes[b + 9] *= ld;
    nodes[b + 10] *= ad; nodes[b + 11] *= ad; nodes[b + 12] *= ad;
    nodes[b] += nodes[b + 7] * stepDt;
    nodes[b + 1] += nodes[b + 8] * stepDt;
    nodes[b + 2] += nodes[b + 9] * stepDt;
    const hdt = 0.5 * stepDt;
    const qx = nodes[b + 3], qy = nodes[b + 4], qz = nodes[b + 5], qw = nodes[b + 6];
    const wx = nodes[b + 10], wy = nodes[b + 11], wz = nodes[b + 12];
    const nqx = qx + hdt * (wx * qw + wy * qz - wz * qy);
    const nqy = qy + hdt * (wy * qw + wz * qx - wx * qz);
    const nqz = qz + hdt * (wz * qw + wx * qy - wy * qx);
    const nqw = qw + hdt * (-wx * qx - wy * qy - wz * qz);
    const ql = Math.hypot(nqx, nqy, nqz, nqw) || 1;
    nodes[b + 3] = nqx / ql; nodes[b + 4] = nqy / ql; nodes[b + 5] = nqz / ql; nodes[b + 6] = nqw / ql;

    const hyw = Math.max(nodes[b + 13], nodes[b + 14], nodes[b + 15]) * 0.85;
    if (nodes[b + 1] - hyw < floorY) {
      nodes[b + 1] = floorY + hyw;
      if (nodes[b + 8] < 0) {
        const iv = -nodes[b + 8];
        if (iv > 6.5) nodes[b + 19] += (iv - 5.5) * 0.12;
        nodes[b + 8] = iv > 1.2 ? iv * 0.3 : 0;
        nodes[b + 7] *= 0.72; nodes[b + 9] *= 0.72;
        nodes[b + 10] *= 0.72; nodes[b + 11] *= 0.72; nodes[b + 12] *= 0.72;
      }
    }
    if ((tier === 1 || tier === 2) && nodes[b + 17] >= 1 && t0 < maxEv) {
      const cd = Math.hypot(nodes[b] - camX, nodes[b + 1] - camY, nodes[b + 2] - camZ);
      if (cd < 42) {
        const eo = t0 * LOD_EVENT_STRIDE;
        outTier0[eo] = nodes[b] + (Math.random() - 0.5) * nodes[b + 13];
        outTier0[eo + 1] = nodes[b + 1] + 0.5;
        outTier0[eo + 2] = nodes[b + 2] + (Math.random() - 0.5) * nodes[b + 15];
        outTier0[eo + 3] = nodes[b + 7] + (Math.random() - 0.5) * 4;
        outTier0[eo + 4] = nodes[b + 8] + 2.5;
        outTier0[eo + 5] = nodes[b + 9] + (Math.random() - 0.5) * 4;
        outTier0[eo + 6] = jsUnpackMat(nodes[b + 20]);
        outTier0[eo + 7] = 1;
        t0++;
        nodes[b + 17] = Math.max(0, nodes[b + 17] - 1);
      }
    }
  }
  let active = 0, vbSum = 0, t3c = 0, t2c = 0, t1c = 0;
  for (let i = 0; i < cur; i++) {
    const b = i * LOD_NODE_STRIDE;
    if (!((nodes[b + 21] | 0) & 1)) continue;
    active++;
    vbSum += nodes[b + 17];
    const t = nodes[b + 18] | 0;
    if (t >= 3) t3c++; else if (t === 2) t2c++; else if (t === 1) t1c++;
  }
  outStats[0] = active; outStats[1] = vbSum;
  outStats[2] = t3c; outStats[3] = t2c; outStats[4] = t1c; outStats[5] = t0;
  return cur;
}

function jsVitruvianFallback(style, outVox, outStats) {
  outVox.fill(0);
  let solid = 0, arch = 0, win = 0, topY = 0;
  const st = style >= 1 && style <= 4 ? style : 1;
  for (let y = 0; y < VB_H; y++) {
    for (let z = 0; z < VB_D; z++) {
      for (let x = 0; x < VB_W; x++) {
        const cx = x - 15.5, cz = z - 15.5, r = Math.hypot(cx, cz);
        let id = 0;
        if (y < 3 && Math.max(Math.abs(cx), Math.abs(cz)) <= 14.5 - y * 0.5) id = ID.stone;
        else if (st === 1) {
          if (y >= 3 && y < 20 && r >= 9.2 && r <= 11.6) id = (y & 1) ? ID.chalk : ID.dune;
          else if (y >= 20 && y < 34) {
            const d3 = Math.hypot(r, y - 20);
            if (r >= 2.8 && d3 <= 11.4 && d3 >= 9.4) { id = ID.slate; arch++; }
          } else if (y >= 34 && y < 37 && r <= 2.6 && r >= 1.8) { id = ID.lamp; win++; }
        } else {
          const m = Math.max(Math.abs(cx), Math.abs(cz));
          if (y >= 3 && y < 28 && m >= 8.5 && m <= 10.5) {
            const inArch = Math.abs(Math.min(Math.abs(cx), Math.abs(cz))) < 2.2 && y < 12;
            if (!inArch) id = (y % 5 === 0) ? ID.stone : ((x + z) & 1) ? ID.chalk : ID.window;
            if (id === ID.window) win++;
          } else if (y >= 28 && y < 36 && m <= 10.5 - (y - 28)) { id = ID.sunflower; arch++; }
        }
        if (id) {
          outVox[(y * VB_D + z) * VB_W + x] = id;
          solid++;
          if (y + 1 > topY) topY = y + 1;
        }
      }
    }
  }
  outStats[0] = solid; outStats[1] = arch; outStats[2] = win; outStats[3] = topY;
  return 1;
}

// ============================================================================
// DestructionSystem — Multi-Scale Brick Moon/Asteroid + Vitruvian Citadel Manager
// ============================================================================

export class DestructionSystem {
  constructor(game, opts = {}) {
    this.game = game;
    this.scene = game?.view?.scene || null;
    this.maxNodes = Math.min(LOD_MAX_NODES, opts.maxNodes || LOD_MAX_NODES);
    this.nodeCount = 0;
    this.activeNodes = 0;
    this.virtualBricks = 0;
    this.virtualBricksFormatted = '0 bricks';
    this.tierCounts = { t3: 0, t2: 0, t1: 0, t0Spawned: 0 };
    this.celestial = null;
    this.citadels = [];
    this.streamedLots = new Set(['0,0', '1,1']);
    this.shockwaves = [];
    this._foleyCooldown = 0;

    // Fallback JS typed arrays (used seamlessly if Blood WASM doesn't yet expose new symbols)
    this._jsNodes = new Float64Array(this.maxNodes * LOD_NODE_STRIDE);
    this._jsEvents = new Float64Array(LOD_MAX_EVENTS * LOD_EVENT_STRIDE);
    this._jsMeta = new Float64Array(3);
    this._jsStats = new Float64Array(6);
    this._jsCounts = new Uint32Array(3);
    this._jsVox = new Uint8Array(VB_CELLS);
    this._jsLotStats = new Uint32Array(4);

    if (this.scene) {
      this._initMeshes();
      if (opts.autoSpawnMoon !== false) {
        this.spawnMoon(opts.moon || {});
      }
    }
  }

  _hasWasmLod() {
    return (
      wasmReady &&
      typeof engine.eb_lod_spawn_celestial === 'function' &&
      typeof engine.eb_lod_impact_fracture === 'function' &&
      typeof engine.eb_lod_step_world === 'function'
    );
  }

  _hasWasmVitruvian() {
    return wasmReady && typeof engine.eb_vitruvian_city_lot === 'function';
  }

  _nodesBuffer() {
    if (this._hasWasmLod()) {
      return wasmBuf('lod_nodes', Float64Array, this.maxNodes * LOD_NODE_STRIDE);
    }
    return { ptr: 0, view: this._jsNodes };
  }

  _initMeshes() {
    this.group = new THREE.Group();
    this.group.name = 'EverbrickDestructionLOD';
    this.scene.add(this.group);

    // Tier 3: Tectonic Planetary/Lunar Macro-Plates (4x4 studded brick slabs with seam shader)
    this.geoT3 = makeStuddedChunkGeo(4, 4);
    this.matT3 = makeBrickChunkMaterial(6.0);
    this.meshT3 = new THREE.InstancedMesh(this.geoT3, this.matT3, 128);
    this.meshT3.frustumCulled = false;
    this.meshT3.castShadow = true;
    this.meshT3.receiveShadow = true;
    for (let i = 0; i < 128; i++) {
      this.meshT3.setMatrixAt(i, Z0);
      this.meshT3.setColorAt(i, COL.set(0xffffff));
    }
    this.group.add(this.meshT3);

    // Tier 2: Spinning Megablock Boulders / Citadel Chunks (3x3 studded interlocking blocks)
    this.geoT2 = makeStuddedChunkGeo(3, 3);
    this.matT2 = makeBrickChunkMaterial(4.0);
    this.meshT2 = new THREE.InstancedMesh(this.geoT2, this.matT2, 384);
    this.meshT2.frustumCulled = false;
    this.meshT2.castShadow = true;
    this.meshT2.receiveShadow = true;
    for (let i = 0; i < 384; i++) {
      this.meshT2.setMatrixAt(i, Z0);
      this.meshT2.setColorAt(i, COL.set(0xffffff));
    }
    this.group.add(this.meshT2);

    // Tier 1: Structural Brick Clusters (2x2 studded ABS bricks)
    this.geoT1 = makeStuddedChunkGeo(2, 2);
    this.matT1 = makeBrickChunkMaterial(2.0);
    this.meshT1 = new THREE.InstancedMesh(this.geoT1, this.matT1, this.maxNodes);
    this.meshT1.frustumCulled = false;
    this.meshT1.castShadow = true;
    this.meshT1.receiveShadow = true;
    for (let i = 0; i < this.maxNodes; i++) {
      this.meshT1.setMatrixAt(i, Z0);
      this.meshT1.setColorAt(i, COL.set(0xffffff));
    }
    this.group.add(this.meshT1);

    // Glowing Inner Magma/Crystal Brick Core (illuminates cracks between lunar plates!)
    this.coreGeo = new THREE.IcosahedronGeometry(1.0, 2);
    this.coreMat = new THREE.MeshBasicMaterial({
      color: 0xff8b2e,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
    });
    this.coreMesh = new THREE.Mesh(this.coreGeo, this.coreMat);
    this.coreMesh.visible = false;
    this.group.add(this.coreMesh);

    // Expanding incandescent shockwave ring geometry (reused across blasts)
    this.ringGeo = new THREE.RingGeometry(0.76, 1.0, 48);
    this.ringMat = new THREE.MeshBasicMaterial({
      color: 0xffd166,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
    });
  }

  /**
   * Spawn an orbiting LEGO Brick Moon or Brick Asteroid high above Clatterford.
   * Defaults to a dramatic 1.40-trillion virtual brick moon hanging in the sky!
   */
  spawnMoon(opts = {}) {
    const px = this.game?.player?.pos?.x ?? 20;
    const pz = this.game?.player?.pos?.z ?? 20;
    const cx = opts.x ?? px + 52;
    const cy = opts.y ?? 148;
    const cz = opts.z ?? pz - 68;
    const visualRadius = opts.visualRadius ?? 24;
    const targetVirtualBricks = opts.virtualBricks ?? 1.40e12; // 1.40 Trillion LEGO bricks!
    const seed = (opts.seed ?? ((this.game?.seed || 1337) + 409)) >>> 0;
    const matId = (opts.matId ?? ID.moonDust) >>> 0;

    const nSlot = this._nodesBuffer();
    let count = 0;
    let baseVb = 0;

    if (this._hasWasmLod()) {
      const mSlot = wasmBuf('lod_meta', Float64Array, 3);
      count = engine.eb_lod_spawn_celestial(
        cx, cy, cz, visualRadius, seed, matId,
        nSlot.ptr, nSlot.view.length,
        mSlot.ptr, mSlot.view.length
      ) >>> 0;
      baseVb = mSlot.view[1];
    } else {
      count = jsSpawnCelestial(cx, cy, cz, visualRadius, seed, matId, nSlot.view, this._jsMeta);
      baseVb = this._jsMeta[1];
    }

    // Scale each plate's virtual_bricks & mass cleanly to represent the colossal target count
    // (Blood preserves and subdivides these exact virtual_bricks totals through all 4 LOD tiers!)
    if (targetVirtualBricks > baseVb && baseVb > 0) {
      const mul = targetVirtualBricks / baseVb;
      const buf = nSlot.view;
      for (let i = 0; i < count; i++) {
        const o = i * LOD_NODE_STRIDE;
        buf[o + 16] *= mul;
        buf[o + 17] *= mul;
      }
      baseVb = targetVirtualBricks;
    }

    this.nodeCount = count;
    this.activeNodes = count;
    this.virtualBricks = baseVb;
    this.virtualBricksFormatted = `${formatBrickCount(baseVb)} bricks`;
    this.celestial = {
      center: new THREE.Vector3(cx, cy, cz),
      visualRadius,
      gravStrength: opts.gravStrength ?? 14.0,
      shattered: false,
      corePulse: 0,
      kind: opts.kind || 'moon',
    };

    if (this.coreMesh) {
      this.coreMesh.visible = true;
      this.coreMesh.position.set(cx, cy, cz);
      this.coreMesh.scale.setScalar(visualRadius * 0.56);
    }
    this._syncInstances();
    return { nodeCount: count, virtualBricks: baseVb, formatted: this.virtualBricksFormatted };
  }

  /**
   * Convenience wrapper to spawn a closer fast-shattering Brick Asteroid (~48.2B or 268K bricks).
   */
  spawnAsteroid(opts = {}) {
    const px = this.game?.player?.pos?.x ?? 20;
    const pz = this.game?.player?.pos?.z ?? 20;
    return this.spawnMoon({
      x: opts.x ?? px + 26,
      y: opts.y ?? 108,
      z: opts.z ?? pz - 32,
      visualRadius: opts.visualRadius ?? 13,
      virtualBricks: opts.virtualBricks ?? 48.2e9,
      matId: opts.matId ?? ID.redRock,
      gravStrength: opts.gravStrength ?? 9.5,
      kind: 'asteroid',
      ...opts,
    });
  }

  /**
   * Plan whether a Clatterford city lot `(lotX, lotZ)` hosts a Vitruvian Classical Landmark
   * using Blood WASM `eb_vitruvian_district_plan` (with deterministic JS fallback).
   */
  planVitruvianDistrict(lotX, lotZ, seed = this.game?.seed ?? 1337) {
    if (wasmReady && typeof engine.eb_vitruvian_district_plan === 'function') {
      const pSlot = wasmBuf('vb_plan', Int32Array, 6);
      const isLandmark = engine.eb_vitruvian_district_plan(lotX | 0, lotZ | 0, seed | 0, pSlot.ptr, 6) >>> 0;
      const p = wasmBuf('vb_plan', Int32Array, 6).view;
      return {
        isLandmark: isLandmark === 1,
        style: p[1] | 0,
        originX: p[2] | 0,
        originZ: p[3] | 0,
        groundY: p[4] | 0,
        lotSeed: p[5] >>> 0,
      };
    }
    if ((lotX === 0 && lotZ === 0) || (lotX === 1 && lotZ === 1)) {
      return { isLandmark: false, style: 0, originX: lotX * VB_W, originZ: lotZ * VB_D, groundY: SEA + 4, lotSeed: 0 };
    }
    const world = this.game?.world;
    const L = world?.lot ? world.lot(lotX, lotZ) : null;
    if (L && L.kind !== 'city') {
      return { isLandmark: false, style: 0, originX: lotX * VB_W, originZ: lotZ * VB_D, groundY: L.h || SEA + 4, lotSeed: 0 };
    }
    const isRing = (lotX === -1 && lotZ === 1) || (lotX === 1 && lotZ === -1) || (lotX === -2 && lotZ === 0) || (lotX === 0 && lotZ === 2);
    const h = (Math.imul(lotX ^ 0x9e3779b1, 0x85ebca6b) ^ Math.imul(lotZ ^ 0xc2b2ae35, 0x27d4eb2f) ^ (seed | 0)) >>> 0;
    const eligible = isRing || (((lotX + lotZ) & 1) === 0 && (h % 5) < 2);
    if (!eligible) {
      return { isLandmark: false, style: 0, originX: lotX * VB_W, originZ: lotZ * VB_D, groundY: L?.h || SEA + 4, lotSeed: h };
    }
    const style = (lotX === -1 && lotZ === 1) ? 2 : (lotX === 1 && lotZ === -1) ? 3 : (lotX === -2 && lotZ === 0) ? 4 : (lotX === 0 && lotZ === 2) ? 1 : ((Math.abs(lotX * 3 + lotZ * 5 + (h % 4)) % 4) + 1);
    return { isLandmark: true, style, originX: lotX * VB_W, originZ: lotZ * VB_D, groundY: L?.h || SEA + 4, lotSeed: h };
  }

  /**
   * Stream Vitruvian Classical Landmarks (Pantheon Rotundas, Colonnade Citadels,
   * Stepped Skybridge Towers, Triumphal Aqueducts) automatically into loaded outer city districts
   * as the player explores beyond the starting plaza. Stamps at most 1 new lot per call.
   */
  streamVitruvianDistricts(playerX, playerZ, radiusLots = 3) {
    const world = this.game?.world;
    if (!world) return null;
    const plx = Math.floor(playerX / VB_W);
    const plz = Math.floor(playerZ / VB_D);
    const seed = this.game?.seed ?? 1337;
    for (let dx = -radiusLots; dx <= radiusLots; dx++) {
      for (let dz = -radiusLots; dz <= radiusLots; dz++) {
        const lx = plx + dx;
        const lz = plz + dz;
        const key = `${lx},${lz}`;
        if (this.streamedLots.has(key)) continue;
        const plan = this.planVitruvianDistrict(lx, lz, seed);
        if (!plan.isLandmark) {
          this.streamedLots.add(key);
          continue;
        }
        // Wait until all 4 chunks covering this 32x32 city lot have been generated
        const cx0 = lx * 2, cz0 = lz * 2;
        if (
          !world.chunk(cx0, cz0)?.mesh ||
          !world.chunk(cx0 + 1, cz0)?.mesh ||
          !world.chunk(cx0, cz0 + 1)?.mesh ||
          !world.chunk(cx0 + 1, cz0 + 1)?.mesh
        ) {
          continue;
        }
        this.streamedLots.add(key);
        return this.spawnVitruvianCitadel(plan.originX, plan.originZ, plan.style, seed, { quiet: true });
      }
    }
    return null;
  }

  /**
   * Generate a monumental 32 x 48 x 32 Vitruvian Architectural Citadel via Blood
   * `eb_vitruvian_city_lot` and stamp its interlocking LEGO bricks directly into the world!
   * Styles: 0=Auto, 1=Pantheon Rotunda & Dome, 2=Colonnade Citadel & Vaults,
   *         3=Stepped Skybridge Tower, 4=Aqueduct & Triumphal Arch Plaza.
   */
  spawnVitruvianCitadel(originX, originZ, style = 0, seed = this.game?.seed ?? 1337, opts = {}) {
    const gx = Math.floor(originX ?? ((this.game?.player?.pos?.x ?? 20) + 18));
    const gz = Math.floor(originZ ?? ((this.game?.player?.pos?.z ?? 20) + 18));
    const lotX = gx >> 5;
    const lotZ = gz >> 5;

    let voxView;
    let statsView;

    if (this._hasWasmVitruvian()) {
      const vSlot = wasmBuf('vb_voxels', Uint8Array, VB_CELLS);
      const sSlot = wasmBuf('vb_stats', Uint32Array, 4);
      engine.eb_vitruvian_city_lot(
        lotX, lotZ, seed | 0, style >>> 0,
        vSlot.ptr, vSlot.view.length,
        sSlot.ptr, sSlot.view.length
      );
      voxView = vSlot.view;
      statsView = sSlot.view;
    } else {
      jsVitruvianFallback(style, this._jsVox, this._jsLotStats);
      voxView = this._jsVox;
      statsView = this._jsLotStats;
    }

    const world = this.game?.world;
    let baseY = SEA + 2;
    if (world) {
      // Sample ground level at citadel center and ensure target chunks exist
      for (let cx = gx >> 4; cx <= (gx + VB_W - 1) >> 4; cx++) {
        for (let cz = gz >> 4; cz <= (gz + VB_D - 1) >> 4; cz++) {
          world.ensure(cx, cz);
        }
      }
      baseY = Math.max(SEA + 1, Math.min(48, world.topAt(gx + 16, gz + 16)));
      // Stamp foundation leveling + full 32x48x32 Vitruvian LEGO Citadel into live chunks
      for (let y = 0; y < VB_H + 8; y++) {
        const wy = baseY + y;
        if (wy >= 98) break;
        const inVox = y < VB_H;
        const yOff = y * VB_D * VB_W;
        for (let z = 0; z < VB_D; z++) {
          const zOff = yOff + z * VB_W;
          for (let x = 0; x < VB_W; x++) {
            const id = inVox ? voxView[zOff + x] : 0;
            if (id) {
              world.set(gx + x, wy, gz + z, id);
            } else if (y > 0) {
              // Carve clear architectural interior arches, colonnades & skyline above replaced towers
              if (world.get(gx + x, wy, gz + z)) world.set(gx + x, wy, gz + z, 0);
            }
          }
        }
      }
      // Also reinforce plinth underside to natural ground so the temple never floats
      for (let z = 0; z < VB_D; z++) {
        for (let x = 0; x < VB_W; x++) {
          if (voxView[z * VB_W + x]) {
            for (let sy = baseY - 1; sy >= Math.max(SEA - 2, baseY - 10); sy--) {
              if (world.get(gx + x, sy, gz + z)) break;
              world.set(gx + x, sy, gz + z, ID.deepstone);
            }
          }
        }
      }
    }

    const citadel = {
      originX: gx,
      originY: baseY,
      originZ: gz,
      style,
      styleName: CITADEL_STYLES[style] || 'Vitruvian Citadel',
      stats: {
        solidBricks: statsView[0] >>> 0,
        archCells: statsView[1] >>> 0,
        windowCells: statsView[2] >>> 0,
        heightLayers: statsView[3] >>> 0,
      },
    };
    this.citadels.push(citadel);
    if (!opts.quiet && this.game?.fx && this.scene) {
      const center = new THREE.Vector3(gx + 16, (baseY + 8) * H, gz + 16);
      this.game.fx.burst(center, 28, 0xf6b91c, 9, 0.9, 1, 0.7, 4);
      this.game.sfx?.('win', center);
    }
    return citadel;
  }

  /**
   * Trigger a massive planetary/lunar shatter on the active orbiting Brick Moon or Asteroid!
   * Cracks the celestial body across all 4 LOD tiers with dramatic brick-seam shockwaves
   * and cascades real tumbling megablocks & studded LEGO bricks down toward Clatterford.
   */
  shatterMoon(energy = 210) {
    if (!this.celestial || this.nodeCount === 0) {
      this.spawnMoon();
    }
    const c = this.celestial.center;
    const r = this.celestial.visualRadius;
    this.celestial.shattered = true;
    this.celestial.corePulse = 1.0;

    // Primary epicenter shockwave + off-center tectonic fault-line blast
    const res1 = this.blastAt(c, r * 2.25, energy);
    const fault = new THREE.Vector3(c.x - r * 0.35, c.y - r * 0.25, c.z + r * 0.3);
    const res2 = this.blastAt(fault, r * 1.6, energy * 0.85);

    if (this.game) {
      this.game.shake = Math.max(this.game.shake || 0, 0.92);
      this.game.toast?.(
        'Celestial Shatter!',
        `${this.virtualBricksFormatted} fracturing across 4 LOD tiers`
      );
    }
    return {
      nodeCount: res2.nodeCount,
      fractured: res1.fractured + res2.fractured,
      tier0Spawns: res1.tier0Spawns + res2.tier0Spawns,
      virtualBricksFormatted: this.virtualBricksFormatted,
    };
  }

  /**
   * Apply a multi-scale blast shockwave at `pos` (`THREE.Vector3` or `{x, y, z}`),
   * fracturing LOD plates/megablocks via Blood `eb_lod_impact_fracture`, spawning shockwave rings,
   * and emitting hyper-realistic studded ABS LEGO bricks via `game.brickAt()`.
   */
  blastAt(pos, radius = 34, energy = 150) {
    const ix = pos.x ?? pos[0] ?? 0;
    const iy = pos.y ?? pos[1] ?? 0;
    const iz = pos.z ?? pos[2] ?? 0;
    const cam = this.game?.view?.cam?.position || this.game?.player?.pos || { x: 0, y: 40, z: 0 };

    if (this.celestial && !this.celestial.shattered) {
      const c = this.celestial.center;
      const d = Math.hypot(ix - c.x, iy - c.y, iz - c.z);
      if (d <= this.celestial.visualRadius + radius + 4) {
        this.celestial.shattered = true;
        this.celestial.corePulse = 1.0;
      } else {
        return { nodeCount: this.nodeCount, fractured: 0, tier0Spawns: 0 };
      }
    }
    const nSlot = this._nodesBuffer();
    let newCount = this.nodeCount;
    let fractured = 0;
    let tier0Spawns = 0;
    let evView;

    if (this._hasWasmLod()) {
      wasmBuf('lod_events', Float64Array, LOD_MAX_EVENTS * LOD_EVENT_STRIDE);
      wasmBuf('lod_counts', Uint32Array, 3);
      const nCur = this._nodesBuffer();
      const eSlot = wasmBuf('lod_events', Float64Array, LOD_MAX_EVENTS * LOD_EVENT_STRIDE);
      const cSlot = wasmBuf('lod_counts', Uint32Array, 3);
      newCount = engine.eb_lod_impact_fracture(
        ix, iy, iz, radius, energy,
        cam.x, cam.y, cam.z,
        nCur.ptr, nCur.view.length,
        this.nodeCount, this.maxNodes,
        eSlot.ptr, eSlot.view.length,
        cSlot.ptr, cSlot.view.length
      ) >>> 0;
      const cOut = wasmBuf('lod_counts', Uint32Array, 3).view;
      fractured = cOut[1] >>> 0;
      tier0Spawns = cOut[2] >>> 0;
      evView = wasmBuf('lod_events', Float64Array, LOD_MAX_EVENTS * LOD_EVENT_STRIDE).view;
    } else {
      newCount = jsImpactFracture(
        ix, iy, iz, radius, energy,
        cam.x, cam.y, cam.z,
        nSlot.view, this.nodeCount, this.maxNodes,
        this._jsEvents, this._jsCounts
      );
      fractured = this._jsCounts[1];
      tier0Spawns = this._jsCounts[2];
      evView = this._jsEvents;
    }

    this.nodeCount = newCount;
    this._emitTier0Bricks(evView, tier0Spawns);
    this._spawnShockwave(ix, iy, iz, Math.max(8, radius * 0.95));

    if (this.game) {
      const pVec = new THREE.Vector3(ix, iy, iz);
      this.game.fx?.boom(pVec, Math.min(14, Math.max(4, radius * 0.25)));
      this.game.sfx?.('boom', pVec, 1.0);
    }

    this._syncInstances();
    return { nodeCount: newCount, fractured, tier0Spawns };
  }

  /**
   * Step the multi-scale destruction world via Blood `eb_lod_step_world`,
   * update all Tier-3/2/1 instanced brick meshes, emit promoted close-up Tier-0
   * studded ABS LEGO bricks into `game.brickAt()`, and update live HUD counts.
   */
  step(dt) {
    if (!Number.isFinite(dt) || dt <= 0) return;
    this._foleyCooldown = Math.max(0, this._foleyCooldown - dt);
    this._updateShockwaves(dt);

    if (this.nodeCount === 0) return;

    // While an intact Brick Moon/Asteroid hasn't been shattered yet, gently revolve it in orbit
    // around its own center so it hovers majestically overhead until the player shatters it (`G` or blast)!
    if (this.celestial && !this.celestial.shattered) {
      const buf = this._nodesBuffer().view;
      const c = this.celestial.center;
      const dAng = dt * 0.16;
      const cs = Math.cos(dAng), sn = Math.sin(dAng);
      const qRot = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), dAng);
      for (let i = 0; i < this.nodeCount; i++) {
        const b = i * LOD_NODE_STRIDE;
        if (!(buf[b + 21] & 1)) continue;
        const rx = buf[b] - c.x, rz = buf[b + 2] - c.z;
        buf[b] = c.x + rx * cs + rz * sn;
        buf[b + 2] = c.z - rx * sn + rz * cs;
        Q.set(buf[b + 3], buf[b + 4], buf[b + 5], buf[b + 6]).premultiply(qRot).normalize();
        buf[b + 3] = Q.x; buf[b + 4] = Q.y; buf[b + 5] = Q.z; buf[b + 6] = Q.w;
      }
      if (this.coreMesh) {
        const beat = 1.0 + Math.sin((this.game?.time || 0) * 2.4) * 0.04;
        this.coreMesh.scale.setScalar(this.celestial.visualRadius * 0.58 * beat);
        this.coreMesh.rotation.y += dt * 0.24;
      }
      this.activeNodes = this.nodeCount;
      this.tierCounts.t3 = this.nodeCount;
      this._syncInstances();
      return;
    }

    const cam = this.game?.view?.cam?.position || this.game?.player?.pos || { x: 0, y: 40, z: 0 };
    const gx = this.celestial ? this.celestial.center.x : 0;
    const gy = this.celestial ? this.celestial.center.y : 140;
    const gz = this.celestial ? this.celestial.center.z : 0;
    const gStr = this.celestial ? this.celestial.gravStrength : 12.0;

    // Use live terrain floor height near player so falling brick chunks slam onto Clatterford!
    const px = this.game?.player?.pos?.x ?? 20;
    const pz = this.game?.player?.pos?.z ?? 20;
    const floorY = this.game?.world ? (this.game.world.topAt(px, pz) + 0.5) * H : SEA * H;

    const nSlot = this._nodesBuffer();
    let statsView;
    let evView;

    if (this._hasWasmLod()) {
      wasmBuf('lod_tier0', Float64Array, LOD_MAX_EVENTS * LOD_EVENT_STRIDE);
      wasmBuf('lod_stats', Float64Array, 6);
      const nCur = this._nodesBuffer();
      const eSlot = wasmBuf('lod_tier0', Float64Array, LOD_MAX_EVENTS * LOD_EVENT_STRIDE);
      const sSlot = wasmBuf('lod_stats', Float64Array, 6);
      this.nodeCount = engine.eb_lod_step_world(
        nCur.ptr, nCur.view.length,
        this.nodeCount, this.maxNodes, dt,
        gx, gy, gz, gStr, floorY,
        cam.x, cam.y, cam.z,
        eSlot.ptr, eSlot.view.length,
        sSlot.ptr, sSlot.view.length
      ) >>> 0;
      evView = wasmBuf('lod_tier0', Float64Array, LOD_MAX_EVENTS * LOD_EVENT_STRIDE).view;
      statsView = wasmBuf('lod_stats', Float64Array, 6).view;
    } else {
      this.nodeCount = jsStepWorld(
        nSlot.view, this.nodeCount, this.maxNodes, dt,
        gx, gy, gz, gStr, floorY,
        cam.x, cam.y, cam.z,
        this._jsEvents, this._jsStats
      );
      evView = this._jsEvents;
      statsView = this._jsStats;
    }

    this.activeNodes = Math.round(statsView[0]);
    this.virtualBricks = statsView[1];
    this.virtualBricksFormatted = `${formatBrickCount(this.virtualBricks)} bricks`;
    this.tierCounts.t3 = Math.round(statsView[2]);
    this.tierCounts.t2 = Math.round(statsView[3]);
    this.tierCounts.t1 = Math.round(statsView[4]);

    const t0Emitted = Math.round(statsView[5]);
    if (t0Emitted > 0) {
      this._emitTier0Bricks(evView, t0Emitted);
    }

    // Animate glowing inner core of the brick moon
    if (this.coreMesh && this.celestial) {
      if (this.celestial.shattered) {
        this.celestial.corePulse = Math.max(0, this.celestial.corePulse - dt * 0.45);
        const s = this.celestial.visualRadius * (0.48 + this.celestial.corePulse * 0.65);
        this.coreMesh.scale.setScalar(s);
        this.coreMat.opacity = Math.min(0.95, 0.25 + this.celestial.corePulse * 0.7);
        this.coreMesh.visible = this.tierCounts.t3 > 0 || this.celestial.corePulse > 0.05;
      } else {
        const beat = 1.0 + Math.sin((this.game?.time || 0) * 2.4) * 0.04;
        this.coreMesh.scale.setScalar(this.celestial.visualRadius * 0.56 * beat);
        this.coreMesh.rotation.y += dt * 0.18;
      }
    }

    this._syncInstances();
  }

  _emitTier0Bricks(evView, count) {
    if (!count || !this.game || typeof this.game.brickAt !== 'function') return;
    const cap = Math.min(count, (evView.length / LOD_EVENT_STRIDE) | 0, 64);
    for (let i = 0; i < cap; i++) {
      const o = i * LOD_EVENT_STRIDE;
      const p = new THREE.Vector3(evView[o], evView[o + 1], evView[o + 2]);
      const v = new THREE.Vector3(evView[o + 3], evView[o + 4], evView[o + 5]);
      const matId = Math.max(1, Math.min(43, Math.round(evView[o + 6])));
      const sz = clamp(evView[o + 7] || 1.0, 0.6, 2.0);
      const col = colorOf(matId);
      const kind = matId === ID.glowCrystal ? 'crystal' : matId === ID.metalOre ? 'metal' : 'bricks';
      this.game.brickAt(p, col, [sz * 0.96, H * 0.92, sz * 0.96], v, 1, kind);
      this.tierCounts.t0Spawned++;
    }
    if (cap > 0 && this._foleyCooldown <= 0) {
      const firstPos = new THREE.Vector3(evView[0], evView[1], evView[2]);
      this.game.sfx?.(cap >= 6 ? 'boom' : 'snap', firstPos, Math.min(1, 0.35 + cap * 0.08));
      this._foleyCooldown = 0.09;
    }
  }

  _syncInstances() {
    if (!this.scene || !this.meshT3) return;
    const buf = this._nodesBuffer().view;
    let c3 = 0, c2 = 0, c1 = 0;
    const max3 = this.meshT3.instanceMatrix.count;
    const max2 = this.meshT2.instanceMatrix.count;
    const max1 = this.meshT1.instanceMatrix.count;

    for (let i = 0; i < this.nodeCount; i++) {
      const b = i * LOD_NODE_STRIDE;
      const fl = buf[b + 21] | 0;
      if (!(fl & 1)) continue;

      const tier = buf[b + 18] | 0;
      const matId = Math.max(1, Math.min(43, jsUnpackMat(buf[b + 20])));
      const stress = clamp(buf[b + 19], 0, 1);
      const qCol = colorOf(matId);
      // Warm fracture-stress ember tint as tectonic plates approach shattering
      COL.setRGB(
        Math.min(1, qCol.r + stress * 0.45),
        Math.min(1, qCol.g + stress * 0.14),
        Math.max(0, qCol.b * (1 - stress * 0.3))
      );

      V3.set(buf[b], buf[b + 1], buf[b + 2]);
      Q.set(buf[b + 3], buf[b + 4], buf[b + 5], buf[b + 6]);
      S3.set(buf[b + 13], buf[b + 14], buf[b + 15]);
      M4.compose(V3, Q, S3);

      if (tier >= 3 && c3 < max3) {
        this.meshT3.setMatrixAt(c3, M4);
        this.meshT3.setColorAt(c3, COL);
        c3++;
      } else if (tier === 2 && c2 < max2) {
        this.meshT2.setMatrixAt(c2, M4);
        this.meshT2.setColorAt(c2, COL);
        c2++;
      } else if (c1 < max1) {
        this.meshT1.setMatrixAt(c1, M4);
        this.meshT1.setColorAt(c1, COL);
        c1++;
      }
    }

    this.meshT3.count = c3;
    this.meshT2.count = c2;
    this.meshT1.count = c1;
    this.meshT3.instanceMatrix.needsUpdate = true;
    this.meshT2.instanceMatrix.needsUpdate = true;
    this.meshT1.instanceMatrix.needsUpdate = true;
    if (this.meshT3.instanceColor) this.meshT3.instanceColor.needsUpdate = true;
    if (this.meshT2.instanceColor) this.meshT2.instanceColor.needsUpdate = true;
    if (this.meshT1.instanceColor) this.meshT1.instanceColor.needsUpdate = true;
  }

  _spawnShockwave(x, y, z, maxRadius) {
    if (!this.scene || !this.ringGeo) return;
    const mesh = new THREE.Mesh(this.ringGeo, this.ringMat.clone());
    mesh.position.set(x, y, z);
    mesh.rotation.x = Math.PI * 0.5 + (Math.random() - 0.5) * 0.55;
    mesh.rotation.y = Math.random() * Math.PI;
    mesh.scale.setScalar(1.0);
    this.group.add(mesh);
    this.shockwaves.push({ mesh, t: 0, dur: 0.72, maxR: maxRadius });
  }

  _updateShockwaves(dt) {
    for (let i = this.shockwaves.length - 1; i >= 0; i--) {
      const sw = this.shockwaves[i];
      sw.t += dt;
      const u = sw.t / sw.dur;
      if (u >= 1) {
        this.group.remove(sw.mesh);
        sw.mesh.material.dispose();
        this.shockwaves.splice(i, 1);
        continue;
      }
      const ease = 1 - Math.pow(1 - u, 3);
      sw.mesh.scale.setScalar(1.0 + sw.maxR * ease);
      sw.mesh.material.opacity = (1 - u) * 0.85;
    }
  }

  dispose() {
    for (const sw of this.shockwaves) {
      this.group?.remove(sw.mesh);
      sw.mesh.material.dispose();
    }
    this.shockwaves.length = 0;
    if (this.group && this.scene) {
      this.scene.remove(this.group);
    }
    for (const m of [this.meshT3, this.meshT2, this.meshT1]) m?.dispose();
    for (const g of [this.geoT3, this.geoT2, this.geoT1, this.coreGeo, this.ringGeo]) g?.dispose();
    for (const m of [this.matT3, this.matT2, this.matT1, this.coreMat, this.ringMat]) m?.dispose();
  }
}
