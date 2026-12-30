// Brickfolk: glossy ABS brick-built minifigures with studded cylindrical heads,
// trapezoidal torsos, C-claw brick hands, hinged brick legs, and 15fps tabletop stop-motion animation.
import * as THREE from 'three';
import { Soup, makeStudGeo } from './parts.js';
import { partMat } from './render.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { rng, angDiff } from './util.js';

const I = new THREE.Matrix4(), T = (x, y, z) => new THREE.Matrix4().makeTranslation(x, y, z), C = h => new THREE.Color(h), cache = new Map();
const SKIN = [0xf7c92a, 0xf2b72a, 0xf0a35a, 0xe89c58, 0xd88848, 0xf5d442, 0xc98f5c, 0xefe6d2];
const CLOTH = [0xd8402b, 0x2358b8, 0x149a9c, 0xf1eee6, 0x7a3f98, 0x3f9d46, 0xf0801f, 0x4d565d, 0xd9bd87, 0xec7fae];
const sph = (r, a = 14, b = 10) => new THREE.SphereGeometry(r, a, b);
const cy = (a, b, h, s = 16) => new THREE.CylinderGeometry(a, b, h, s);
const rb = (w, h, d, r = .08) => new RoundedBoxGeometry(w, h, d, 2, r);
const headStud = makeStudGeo(14); headStud.scale(0.82, 0.92, 0.82);

// Tapered classic minifigure torso geometry
function torsoGeo() {
  const g = new RoundedBoxGeometry(0.98, 0.94, 0.56, 2, 0.07);
  const pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    const t = (y + 0.47) / 0.94; // 0 at waist, 1 at shoulders
    pos.setX(i, pos.getX(i) * (1.0 - t * 0.22));
  }
  g.computeVertexNormals();
  return g;
}
const TORSO = torsoGeo();

export function lookOf(seed, job) {
  const r = rng(seed);
  return {
    skin: r.pick(SKIN), top: r.pick(CLOTH), low: r.pick(CLOTH),
    hat: r.int(0, 7), hatC: r.pick(CLOTH), brow: r() * .42 - .16,
    eye: .068 + r() * .025, wide: .95 + r() * .12, tall: .94 + r() * .12, foe: job === 'foe'
  };
}

export function person(L) {
  const key = JSON.stringify(L);
  if (!cache.has(key)) {
    const m = f => { const s = new Soup(); f(s); return s.geometry(); };
    const sk = C(L.foe ? 0x262930 : L.skin), top = C(L.foe ? 0x8f221b : L.top), low = C(L.foe ? 0x1b1e24 : L.low), dk = C(0x14171c);
    cache.set(key, {
      body: m(s => {
        s.add(TORSO, I, top);
        // Waist hip block + belt stud detail
        s.add(rb(0.96, 0.22, 0.54, 0.05), T(0, -0.50, 0), low);
        s.add(rb(0.98, 0.10, 0.58, 0.03), T(0, -0.39, 0), dk);
        // Neck post + collar trim
        s.add(cy(0.24, 0.26, 0.18, 14), T(0, 0.52, 0), sk);
        // Glossy metallic lapel buttons / chest badge
        for (const y of [0.18, -0.06]) s.add(sph(0.055, 8, 6), T(0, y, 0.29), C(0xf6b91c), 0, 0.78);
        s.add(rb(0.24, 0.16, 0.06, 0.02), T(0.20, 0.15, 0.27), C(0xf1eee6), 0, 0.15);
      }),
      head: m(s => {
        // Iconic cylindrical minifigure head with beveled top/bottom and real LEGO top stud
        const hPts = [
          new THREE.Vector2(0.0, -0.38),
          new THREE.Vector2(0.32, -0.38),
          new THREE.Vector2(0.42, -0.28),
          new THREE.Vector2(0.42, 0.28),
          new THREE.Vector2(0.32, 0.38),
          new THREE.Vector2(0.0, 0.38),
        ];
        const hCyl = new THREE.LatheGeometry(hPts, 18); hCyl.computeVertexNormals();
        s.add(hCyl, I, sk);
        s.add(headStud, T(0, 0.36, 0), sk);
        // Crisp minifigure printed eyes + catchlights + brows + smile
        for (const e of [-1, 1]) {
          s.add(sph(L.eye * 1.15, 10, 8), T(e * 0.155, 0.04, 0.39), L.foe ? C(0xff6a2a) : dk, L.foe ? 2.8 : 0);
          if (!L.foe) s.add(sph(0.026, 6, 5), T(e * 0.155 + 0.026, 0.075, 0.455), C(0xffffff), 0.6);
          s.add(new THREE.BoxGeometry(0.17, 0.042, 0.05), T(e * 0.155, 0.18, 0.40).multiply(new THREE.Matrix4().makeRotationZ(e * (L.foe ? 0.42 : L.brow))), dk);
        }
        s.add(new THREE.TorusGeometry(0.105, 0.02, 6, 12, Math.PI), T(0, L.foe ? -0.19 : -0.12, 0.41).multiply(new THREE.Matrix4().makeRotationZ(L.foe ? 0 : Math.PI)), dk);
        // Brick-built headwear
        const h = C(L.foe ? 0xa3291e : L.hatC);
        switch (L.foe ? 9 : L.hat) {
          case 0: // Explorer hard-hat with top stud
            s.add(cy(0.34, 0.48, 0.24, 16), T(0, 0.44, 0), h);
            s.add(cy(0.56, 0.56, 0.06, 16), T(0, 0.33, 0), h);
            s.add(headStud, T(0, 0.55, 0), h);
            break;
          case 1: // Brick cap with brim & stud
            s.add(new THREE.SphereGeometry(0.45, 16, 8, 0, Math.PI * 2, 0, Math.PI * 0.5), T(0, 0.14, 0), h);
            s.add(rb(0.52, 0.06, 0.36, 0.02), T(0, 0.17, 0.42), h);
            break;
          case 2: // Studded brick mohawk / crest
            for (let i = 0; i < 4; i++) s.add(rb(0.16, 0.34 - Math.abs(i - 1.5) * 0.05, 0.20, 0.03), T(0, 0.46, -0.26 + i * 0.17), h);
            break;
          case 3: // Curly brick-stud hair
            for (let i = 0; i < 8; i++) s.add(sph(0.17, 8, 6), T(Math.cos(i * 0.785) * 0.32, 0.33 + (i % 2) * 0.08, Math.sin(i * 0.785) * 0.30), h);
            break;
          case 4: // Brick wizard cone + white stud pom
            s.add(new THREE.ConeGeometry(0.44, 0.84, 14), T(0, 0.72, 0), h);
            s.add(cy(0.54, 0.54, 0.06, 16), T(0, 0.32, 0), h);
            s.add(sph(0.10, 8, 6), T(0, 1.15, 0), C(0xffffff));
            break;
          case 5: // Classic top hat
            s.add(cy(0.35, 0.35, 0.48, 16), T(0, 0.56, 0), h);
            s.add(cy(0.56, 0.56, 0.06, 16), T(0, 0.33, 0), h);
            s.add(cy(0.365, 0.365, 0.09, 16), T(0, 0.39, 0), C(0xf6b91c));
            break;
          case 6: // Space helmet with translucent cyan visor
            s.add(new THREE.SphereGeometry(0.48, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.62), T(0, 0.06, -0.02), h);
            s.add(rb(0.58, 0.22, 0.14, 0.04), T(0, 0.08, 0.42), C(0x5fe9ff), 0.35, 0.2);
            break;
          case 9: // Raider horned brick helmet
            s.add(new THREE.SphereGeometry(0.46, 16, 8, 0, Math.PI * 2, 0, Math.PI * 0.55), T(0, 0.12, 0), h);
            for (const e of [-1, 1]) s.add(new THREE.ConeGeometry(0.11, 0.44, 8), T(e * 0.36, 0.48, 0).multiply(new THREE.Matrix4().makeRotationZ(-e * 0.55)), C(0xf1eee6));
            break;
          default: // Space antenna brick
            s.add(cy(0.05, 0.06, 0.34, 8), T(0, 0.52, 0), dk, 0, 0.6);
            s.add(sph(0.09, 8, 6), T(0, 0.72, 0), h, 0.9);
        }
      }),
      // Articulated brick arm + iconic C-claw hand
      hand: m(s => {
        s.add(rb(0.22, 0.46, 0.22, 0.06), T(0, 0.20, 0), top);
        s.add(cy(0.09, 0.09, 0.12, 10), T(0, -0.04, 0.04), sk);
        s.add(new THREE.TorusGeometry(0.13, 0.048, 8, 12, Math.PI * 1.45), T(0, -0.14, 0.08).multiply(new THREE.Matrix4().makeRotationY(Math.PI / 2)).multiply(new THREE.Matrix4().makeRotationZ(0.4)), sk);
      }),
      // Hinged classic minifigure block leg with crisp foot toe
      foot: m(s => {
        s.add(cy(0.15, 0.15, 0.34, 12).rotateZ(Math.PI / 2), T(0, 0.46, 0), low);
        s.add(rb(0.36, 0.56, 0.36, 0.045), T(0, 0.22, 0), low);
        s.add(rb(0.36, 0.16, 0.48, 0.04), T(0, 0.04, 0.06), low);
      }),
    });
  }
  const g = cache.get(key), o = new THREE.Group();
  const M = n => { const q = new THREE.Mesh(g[n], partMat); q.castShadow = q.receiveShadow = true; o.add(q); return q; };
  const p = { g: o, body: M('body'), head: M('head'), lh: M('hand'), rh: M('hand'), lf: M('foot'), rf: M('foot'), L, ph: Math.random() * 6, act: 0, t: 0, slot: new THREE.Group() };
  p.body.add(p.slot); p.slot.position.set(0, .1, -.45);
  o.scale.set(L.wide, L.tall, L.wide);
  return p;
}

// 15fps tabletop stop-motion minifigure animation
export function animate(p, dt, s) {
  p.t += dt; p.ph += dt * (2.2 + s.speed * 1.05) * (s.speed > .3 ? 1 : 0);
  if (p.act > 0) p.act = Math.max(0, p.act - dt * 3.4);
  p._k = (p._k || 0) + dt; if (p._k < 1 / 15) return; p._k = 0;
  const m = Math.min(1, s.speed / 6), a = p.ph, S = Math.sin(a), K = Math.cos(a), b = Math.abs(S) * .11 * m, idle = Math.sin(p.t * 1.8) * .02, air = s.air ? 1 : 0, sit = s.sit ? 1 : 0, sw = p.act > 0 ? Math.sin((1 - p.act) * Math.PI) : 0;
  p.lf.position.set(.21, .06 + Math.max(0, K) * .28 * m + air * .18, S * .42 * m + sit * .32);
  p.rf.position.set(-.21, .06 + Math.max(0, -K) * .28 * m + air * .05, -S * .42 * m + sit * .32);
  p.lf.rotation.x = -S * .65 * m + air * .45 - sit * 1.25;
  p.rf.rotation.x = S * .65 * m + air * .25 - sit * 1.25;
  p.body.position.set(0, 1.18 + b + idle, 0);
  p.body.rotation.set(m * .14 + (s.climb ? -.18 : 0), S * .10 * m, K * .04 * m);
  p.head.position.set(0, 2.08 + b * 1.15 + idle * 1.4, m * .08);
  p.head.rotation.set((s.pitch || 0) * -.55 + (s.talk ? Math.sin(p.t * 9) * .08 : 0), s.lookYaw || 0, s.talk ? Math.sin(p.t * 5) * .07 : -K * .04 * m);
  p.lh.position.set(.60, 1.18 + b + air * .35 + (s.talk ? Math.max(0, Math.sin(p.t * 6)) * .28 : 0), -S * .35 * m + .05 + sit * .35);
  p.rh.position.set(-.60, 1.18 + b + air * .35 + sw * .42 + (s.aim ? .24 : 0), S * .35 * m + .05 + sw * .52 + (s.aim ? .45 : 0) + sit * .35);
  p.lh.rotation.x = S * .55 * m - (s.wave ? 2.6 + Math.sin(p.t * 9) * .25 : sit ? 0.9 : 0);
  p.rh.rotation.x = -S * .55 * m - sw * 1.45 - (s.aim ? 1.25 : sit ? 0.9 : 0);
  if (s.climb) { p.lh.position.set(.52, 1.72 + S * .3, .38); p.rh.position.set(-.52, 1.72 - S * .3, .38); p.lh.rotation.x = -2.1; p.rh.rotation.x = -2.1; }
}
export const face = (p, yaw, dt, k = 9) => { p.g.rotation.y += angDiff(p.g.rotation.y, yaw) * (1 - Math.exp(-dt * k)); };
