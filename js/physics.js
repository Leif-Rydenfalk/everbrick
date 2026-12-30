// Rigid-body solver & upright character mover powered by the Blood WASM engine.
import * as THREE from 'three';
import {ramp, directions} from './terrain.js';
import {engine, wasmReady, wasmBuf} from './kernel.js';
import { H } from './util.js';
const V = () => new THREE.Vector3(), r = V(), n = V(), v = V(), t = V(), a = V(), b = V(), dq = new THREE.Quaternion(), iq = new THREE.Quaternion();
export class Body {
  constructor(pos, mass, half, pts) {
    this.p = pos.clone(); this.q = new THREE.Quaternion(); this.v = V(); this.w = V(); this.m = mass; this.pts = pts; this.e = .22; this.mu = .6; this.hit = 0; this.touch = 0; this.still = 0; this.asleep = false; this.setBox(half);
  }
  setBox(h) { this.half = [...h]; const k = 3 / this.m; this.ii = [k / (h[1] ** 2 + h[2] ** 2), k / (h[0] ** 2 + h[2] ** 2), k / (h[0] ** 2 + h[1] ** 2)]; this.rad = Math.hypot(...h); }
  invI(x) { iq.copy(this.q).conjugate(); x.applyQuaternion(iq); x.x *= this.ii[0]; x.y *= this.ii[1]; x.z *= this.ii[2]; return x.applyQuaternion(this.q); }
  impulse(j, at) { this.v.addScaledVector(j, 1 / this.m); r.copy(at).sub(this.p).cross(j); this.w.add(this.invI(r)); this.asleep = false; this.still = 0; }
  step(dt, world, g) {
    if (this.asleep) return; this.hit = 0; const k = Math.min(6, Math.max(1, Math.ceil(this.v.length() * dt / .45))), h = dt / k;
    const useBlood = wasmReady && typeof engine.eb_integrate_body === 'function';
    const bSlot = useBlood ? wasmBuf('step_body', Float64Array, 24) : null;
    for (let i = 0; i < k; i++) {
      if (useBlood) {
        const buf = bSlot.view;
        buf[0] = this.p.x; buf[1] = this.p.y; buf[2] = this.p.z;
        buf[3] = this.q.x; buf[4] = this.q.y; buf[5] = this.q.z; buf[6] = this.q.w;
        buf[7] = this.v.x; buf[8] = this.v.y; buf[9] = this.v.z;
        buf[10] = this.w.x; buf[11] = this.w.y; buf[12] = this.w.z;
        buf[20] = 0;
        engine.eb_integrate_body(bSlot.ptr, 24, 0, h, g);
        const out = wasmBuf('step_body', Float64Array, 24).view;
        this.p.set(out[0], out[1], out[2]);
        this.q.set(out[3], out[4], out[5], out[6]);
        this.v.set(out[7], out[8], out[9]);
        this.w.set(out[10], out[11], out[12]);
      } else {
        this.v.y -= g * h; this.p.addScaledVector(this.v, h); const w = this.w.length(); if (w > 14) this.w.multiplyScalar(14 / w);
        dq.set(this.w.x * h / 2, this.w.y * h / 2, this.w.z * h / 2, 0).multiply(this.q); this.q.set(this.q.x + dq.x, this.q.y + dq.y, this.q.z + dq.z, this.q.w + dq.w).normalize();
      }
      this.contact(world);
    }
    if (this.touch && this.v.lengthSq() < .5 && this.w.lengthSq() < .8) { this.still += dt; if (this.still > .5 && this.canSleep) this.asleep = true; } else this.still = 0;
  }
  contact(world) {
    let px = 0, py = 0, pz = 0; this.touch = 0;
    for (const l of this.pts) {
      a.copy(l).applyQuaternion(this.q); const x = a.x + this.p.x, y = a.y + this.p.y, z = a.z + this.p.z, cx = Math.floor(x), cy = Math.floor(y / H), cz = Math.floor(z); if (!world.solid(cx, cy, cz)) continue;
      const fx = x - cx, fy = y - cy * H, fz = z - cz; let d = 1e9; n.set(0, 1, 0);
      const dir = ramp[world.get?.(cx,cy,cz)];
      if (dir) {
        const height = engine.profile(dir,fx,fz);
        if (fy >= height) continue;
        const [dx,dz] = directions[dir];
        d = (height-fy)/Math.hypot(H,1);
        n.set(-dx*H,1,-dz*H).normalize();
      }
      if (H - fy < d && !world.solid(cx, cy + 1, cz)) { d = H - fy; n.set(0, 1, 0); } if (fx < d && !world.solid(cx - 1, cy, cz)) { d = fx; n.set(-1, 0, 0); } if (1 - fx < d && !world.solid(cx + 1, cy, cz)) { d = 1 - fx; n.set(1, 0, 0); }
      if (fz < d && !world.solid(cx, cy, cz - 1)) { d = fz; n.set(0, 0, -1); } if (1 - fz < d && !world.solid(cx, cy, cz + 1)) { d = 1 - fz; n.set(0, 0, 1); } if (fy < d && !world.solid(cx, cy - 1, cz)) { d = fy; n.set(0, -1, 0); } if (d > 2) d = .4;
      this.touch++; px = Math.abs(n.x * d) > Math.abs(px) ? n.x * d : px; py = Math.abs(n.y * d) > Math.abs(py) ? n.y * d : py; pz = Math.abs(n.z * d) > Math.abs(pz) ? n.z * d : pz;
      v.copy(this.w).cross(a).add(this.v); const vn = v.dot(n); if (vn >= 0) continue; if (-vn > this.hit) { this.hit = -vn; (this.hitAt ||= V()).set(x, y, z); }
      b.copy(a).cross(n); this.invI(b); const kn = 1 / this.m + b.cross(a).dot(n), j = engine.impulse(vn, kn, this.e, 1e8); r.copy(n).multiplyScalar(j);
      t.copy(v).addScaledVector(n, -vn); const s = t.length(); if (s > 1e-4) { t.multiplyScalar(1 / s); b.copy(a).cross(t); this.invI(b); const kt = 1 / this.m + b.cross(a).dot(t); r.addScaledVector(t, -engine.impulse(-s, kt, 0, this.mu * j)); }
      this.v.addScaledVector(r, 1 / this.m); b.copy(a).cross(r); this.w.add(this.invI(b));
    }
    if (this.touch) { this.p.x += px * .6; this.p.y += py * .6; this.p.z += pz * .6; this.w.multiplyScalar(.985); }
  }
}
export const boxPts = (x, y, z) => [[1,1,1],[1,1,-1],[1,-1,1],[1,-1,-1],[-1,1,1],[-1,1,-1],[-1,-1,1],[-1,-1,-1]].map(q => new THREE.Vector3(q[0] * x, q[1] * y, q[2] * z));

// Highest contact over a mover's footprint within one layer.
function support(world,x,z,rad,cy) {
  let top=-Infinity;
  for(let i=Math.floor(x-rad);i<=Math.floor(x+rad);i++)
    for(let j=Math.floor(z-rad);j<=Math.floor(z+rad);j++) {
      if(!world.solid(i,cy,j)) continue;
      const dir=ramp[world.get?.(i,cy,j)];
      if(!dir) return (cy+1)*H;
      const [a,b]=directions[dir];
      const u=Math.min(1,Math.max(0,x+a*rad-i)), v=Math.min(1,Math.max(0,z+b*rad-j));
      top=Math.max(top,cy*H+engine.profile(dir,u,v));
    }
  return top;
}
export function blocked(world, x, y, z, rad, h) {
  const y0 = y + 1e-4, y1 = y + Math.max(0.2, h) - 0.04;
  for (let cy = Math.floor(y0 / H); cy <= Math.floor(y1 / H); cy++) if (support(world, x, z, rad, cy) > y0 + 1e-5) return true;
  return false;
}
export function supportAt(world, x, z, rad, cy) { return support(world, x, z, rad, cy); }

// Guaranteed self-healing depenetration: a mover can NEVER stay wedged inside bricks, doorways, or slopes.
export function depenetrate(o, world, rad, h) {
  const p = o.pos;
  if (!blocked(world, p.x, p.y + 0.02, p.z, rad, h)) return false;
  // 1) Try tiny upward step onto floor layer (handles float drift & 1-2 brick lip overlaps)
  const baseLayer = Math.floor((p.y + 0.02) / H);
  for (let dy = 0; dy <= 2; dy++) {
    const fl = support(world, p.x, p.z, rad, baseLayer + dy);
    if (Number.isFinite(fl) && fl >= p.y - 0.05 && fl <= p.y + 2.2 * H + 0.08 && !blocked(world, p.x, fl + 0.02, p.z, rad, h)) {
      p.y = fl;
      return true;
    }
  }
  // 2) Try minimal horizontal push-out across 8 directions (slips free of corners/doorframes/rubble)
  const dirs = [[1,0],[-1,0],[0,1],[0,-1],[0.707,0.707],[-0.707,0.707],[0.707,-0.707],[-0.707,-0.707]];
  for (const dist of [0.16, 0.32, 0.52, 0.78, 1.1]) {
    for (const [dx, dz] of dirs) {
      if (!blocked(world, p.x + dx * dist, p.y + 0.02, p.z + dz * dist, rad, h)) {
        p.x += dx * dist; p.z += dz * dist;
        return true;
      }
    }
  }
  // 3) Try stepping slightly down if head clipped a low ceiling
  for (const drop of [0.4, 0.9, 1.5]) {
    if (!blocked(world, p.x, p.y - drop + 0.02, p.z, rad, h)) {
      p.y -= drop;
      return true;
    }
  }
  // 4) Last resort if buried in collapsed masonry: lift cleanly above local surface
  if (typeof world.topAt === 'function') {
    const safeY = (world.topAt(p.x, p.z) + 1) * H;
    if (safeY > p.y && !blocked(world, p.x, safeY + 0.02, p.z, rad, h)) {
      p.y = safeY;
      if (o.vel.y < 0) o.vel.y = 0;
      return true;
    }
  }
  return false;
}

export function walk(o, dt, world) {
  if (world.chunk && !world.chunk(Math.floor(o.pos.x) >> 4, Math.floor(o.pos.z) >> 4)) { o.vel.set(0, 0, 0); return; }
  const R = typeof o.r === 'number' ? o.r : .44, HT = o.h || 3;
  const maxStep = o.maxStep || (H * 1.15); // Player gets generous 2-brick auto-step; NPCs keep smooth step
  o.wall = 0; o.wallNx = 0; o.wallNz = 0; o.ceiling = false;
  // Self-heal any initial overlap BEFORE sweeping so a mover can NEVER freeze in place
  depenetrate(o, world, R, HT);

  for (const ax of ['x', 'z']) {
    const other = ax === 'x' ? 'z' : 'x';
    const d = o.vel[ax] * dt, steps = Math.ceil(Math.abs(d) / .35);
    for (let i = 0; i < steps; i++) {
      const p = o.pos, before = p[ax]; p[ax] += d / steps;
      const layer = Math.floor((p.y + .02) / H);
      // Check current layer and one layer above for smooth multi-brick auto-step
      let floor = support(world, p.x, p.z, R, layer);
      if (maxStep > H + 0.05) {
        const flUp = support(world, p.x, p.z, R, layer + 1);
        if (flUp > floor && flUp <= p.y + maxStep + 0.04) floor = flUp;
      }
      if ((o.ground || o.swim || o.autoStepAir) && floor > p.y + 0.01 && floor <= p.y + maxStep + .04 && !blocked(world, p.x, floor + .02, p.z, R, HT)) {
        const rise = floor - p.y;
        if (rise > .45) o.lift = (o.lift || 0) - rise * 0.72;
        p.y = floor;
      } else if (blocked(world, p.x, p.y + .02, p.z, R, HT)) {
        // Beveled Corner-Slide Assist: brushing a doorframe/pillar edge glides smoothly around it!
        let slid = false;
        const baseOther = p[other];
        for (const off of [0.16, -0.16, 0.32, -0.32]) {
          p[other] = baseOther + off;
          if (!blocked(world, p.x, p.y + .02, p.z, R, HT)) { slid = true; break; }
        }
        if (!slid) {
          p[other] = baseOther;
          p[ax] = before;
          o.vel[ax] = 0;
          o.wall = 1;
          if (ax === 'x') o.wallNx = d > 0 ? -1 : 1;
          else o.wallNz = d > 0 ? -1 : 1;
          break;
        }
      } else if (o.ground && o.vel.y <= 0) {
        const below = Math.max(floor, support(world, p.x, p.z, R, layer - 1));
        if (below <= p.y && p.y - below < .58) p.y = below;
      }
    }
  }
  let d = o.vel.y * dt; const n = Math.ceil(Math.abs(d) / .42) || 1; o.ground = false;
  for (let i = 0; i < n; i++) {
    const prevY = o.pos.y;
    o.pos.y += d / n;
    if (blocked(world, o.pos.x, o.pos.y, o.pos.z, R, HT)) {
      if (d <= 0) {
        // Distinguish feet hitting floor vs head grazing a ceiling so a ceiling NEVER glues feet!
        const feetLayer = Math.floor((o.pos.y + 0.02) / H);
        const floor = Math.max(
          support(world, o.pos.x, o.pos.z, R, feetLayer),
          support(world, o.pos.x, o.pos.z, R, feetLayer - 1)
        );
        if (Number.isFinite(floor) && floor <= prevY + 0.35 && !blocked(world, o.pos.x, floor + 0.02, o.pos.z, R, HT)) {
          o.pos.y = floor;
          o.ground = true;
          o.fell = -o.vel.y;
        } else {
          o.pos.y = prevY;
          o.ground = true;
          o.fell = -o.vel.y;
        }
      } else {
        o.pos.y = prevY;
        o.ceiling = true;
      }
      o.vel.y = 0;
      break;
    }
  }
  // Probe immediate floor contact within 0.06 studs when stationary so coyote/ground stay rock solid
  if (!o.ground && o.vel.y <= 0.1) {
    const fl = support(world, o.pos.x, o.pos.z, R, Math.floor((o.pos.y - 0.05) / H));
    if (Number.isFinite(fl) && Math.abs(fl - o.pos.y) < 0.07) {
      o.pos.y = fl;
      o.ground = true;
    }
  }
  o.lift = (o.lift || 0) * Math.exp(-dt * 14);
}
