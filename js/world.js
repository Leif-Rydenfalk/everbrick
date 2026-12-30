// The live world: streaming, editing, rays. The recipe for what it contains is in worldgen.js.
import * as THREE from 'three';
import {engine, engineStats} from './kernel.js';
import {ramp, directions, footprint} from './terrain.js';
import { H } from './util.js';
import { makeStudGeo } from './parts.js';
import { FL, C, WH, SEA, ID, THEMES, colorOf, heightAt, regionAt, lotOf, genChunk, meshChunk, tops } from './worldgen.js';
export * from './worldgen.js';

export class World {
  static device() {
    const nav = globalThis.navigator, ua = nav?.userAgent || '';
    const touch = (nav?.maxTouchPoints || 0) > 0;
    const edge = Math.min(globalThis.innerWidth || Infinity, globalThis.innerHeight || Infinity);
    const phone = edge < 520 || (touch && edge < 600) || /iPhone|iPod|Android.*Mobile/i.test(ua);
    const mobile = phone || /iPad|Android|Mobile/i.test(ua) || (touch && (edge <= 1024 || /Macintosh/i.test(ua)));
    return { phone, mobile, radius: phone ? 4 : mobile ? 5 : Infinity, uploads: phone ? 1 : mobile ? 2 : Infinity };
  }
  constructor(scene) {
    this.scene = scene;
    this.chunks = new Map(); this.edits = new Map(); this.dirty = new Set();
    this.group = new THREE.Group(); scene?.add(this.group);
    this.lots = new Map(); this.mat = null; this.studMat = null;
    this.device = scene?.userData?.device || World.device();
    this._uploads = this.device.uploads;
    this._uploadFrame = scene?.userData?.renderFrame;
    this._studDistSq = 20;
    this._prune = (c, key) => {
      const dx = c.cx - this._cx, dz = c.cz - this._cz;
      if (dx*dx + dz*dz <= this._keepSq) return;
      if (c.mesh) { this.group.remove(c.mesh); c.mesh.geometry.dispose(); }
      this.dropStuds(c);
      this.dirty.delete(c);
      this.chunks.delete(key);
      this._x = NaN;
    };
  }
  // The quality menu and game startup both write this property.
  get studDistSq() { return this.device.phone ? 4 : this.device.mobile ? 9 : this._studDistSq; }
  set studDistSq(value) { this._studDistSq = value; }
  startWorkers(seed, n = Math.min(4, Math.max(2, (typeof navigator !== 'undefined' ? navigator.hardwareConcurrency : 4) || 4))) {
    this.workers?.forEach(w => w.terminate());
    this.jobs = new Map(); this.done = [];
    const ws = this.workers = [];
    // A partial startup or failed transfer must leave update() free to
    // generate missing chunks synchronously, including on low-memory tablets.
    const fail = () => {
      if (this.workers !== ws) return;
      this.workers = null;
      this.jobs.clear();
      for (const w of ws) w.terminate();
    };
    if (n <= 0) return fail();
    try {
      for (let i = 0; i < n; i++) {
        const w = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
        ws.push(w);
        w.load = 0;
        w.onmessageerror = w.onerror = fail;
        w.onmessage = ({ data }) => {
          if (this.workers !== ws) return;
          const key = data.cx * 65536 + data.cz;
          if (this.jobs.get(key) !== w) return;
          w.load--;
          this.jobs.delete(key);
          this.done.push(data);
        };
        w.postMessage({ seed });
      }
    } catch { fail(); }
  }
  ask(cx, cz) {
    const k = cx * 65536 + cz; if (this.jobs.has(k) || this.done.length >= this.workers.length * 4) return;
    for (let i=0; i<this.done.length; i++) if (this.done[i].cx === cx && this.done[i].cz === cz) return;
    const w = this.workers[(((cx >> 2) * 7 + (cz >> 2) * 3) % this.workers.length + this.workers.length) % this.workers.length]; if (w.load > 3) return;
    let edits = null; for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { const e = this.edits.get((cx + i) + ',' + (cz + j)); if (e && e.size) { edits ||= {}; const a = new Int32Array(e.size * 2); let q = 0; for (const [x, v] of e) { a[q++] = x; a[q++] = v; } edits[i + ',' + j] = a; } }
    this.jobs.set(k, w);
    w.load++;
    try { w.postMessage({ cx, cz, edits }); } catch { w.onerror(); }
  }
  take(budget) {
    const start = performance.now(), done = this.done;
    while (done?.length && this._uploads > 0 && performance.now() - start < budget) {
      // Prefer nearby completions after a rapid pan. Discard out-of-view
      // responses before allocating GPU resources for them.
      let nearest = 0, distance = Infinity;
      for (let i=0; i<done.length; i++) {
        const d = (done[i].cx-this._cx)**2 + (done[i].cz-this._cz)**2;
        if (d < distance) { distance = d; nearest = i; }
      }
      const o = done[nearest];
      done[nearest] = done[done.length-1];
      done.pop();
      const t = o.telemetry;
      if (t) {
        engineStats.chunksGen += t.genCount; engineStats.genMsTotal += t.genMs;
        engineStats.chunksMeshed += t.meshCount; engineStats.meshMsTotal += t.meshMs;
      }
      if (this.chunk(o.cx,o.cz)?.mesh || (this._r !== undefined && distance > this._r*this._r)) continue;
      const g = o.g;
      o.g = null;
      const previous = this.chunk(o.cx,o.cz);
      if (previous) this.dirty.delete(previous);
      const c = this.adopt(o), edits = this.edits.get(o.cx + ',' + o.cz);
      let changed = false;
      if (edits) for (const [i,v] of edits) if (c.d[i] !== v) { c.d[i] = v; changed = true; }
      if (changed) c.top = tops(c.d);
      this.buildMesh(c, changed ? null : g);
    }
  }
  lot(lx, lz) { return lotOf(lx, lz); }
  adopt(o) { const k = o.cx * 65536 + o.cz, c = { mesh: null, studs: null, ...o }; this.chunks.set(k, c); this._x = NaN; return c; }
  gen(cx, cz) { const c = genChunk(cx, cz), e = this.edits.get(cx + ',' + cz); if (e) { for (const [i, v] of e) c.d[i] = v; c.top = tops(c.d); } return c; }
  chunk(cx, cz) { return this.chunks.get(cx * 65536 + cz); }
  ensure(cx, cz) { const k = cx * 65536 + cz; let c = this.chunks.get(k); if (!c) { this.chunks.set(k, c = this.gen(cx, cz)); this._x=NaN; } return c; }
  get(x, y, z) { if (y < 0) return ID.bedrock; if (y >= WH) return 0; const cx = x >> 4, cz = z >> 4, c = cx === this._x && cz === this._z ? this._c : (this._c = this.chunk(this._x = cx, this._z = cz)); return c ? c.d[(y * C + (z & 15)) * C + (x & 15)] : y < 34 ? ID.stone : 0; }
  solid(x, y, z) { return this.get(x, y, z) !== 0; }
  footprint(x,y,z) { return footprint(this.chunk(x>>4,z>>4),x,y,z,FL); }
  surface(x,y,z) {
    const cx=Math.floor(x),cz=Math.floor(z),id=this.get(cx,y,cz);
    if (!id) return -Infinity;
    if (typeof engine.eb_surface_height === 'function') return engine.eb_surface_height(id, y, x-cx, z-cz);
    return y*H+engine.profile(ramp[id]||0,x-cx,z-cz);
  }
  solidAt(x,y,z) { return y < this.surface(x,Math.floor(y/H),z); }
  topAt(x, z) { const c = this.chunk(Math.floor(x) >> 4, Math.floor(z) >> 4); return c ? c.top[(Math.floor(z) & 15) * C + (Math.floor(x) & 15)] : heightAt(x, z); }
  themeAt(x, z) { const c = this.chunk(Math.floor(x) >> 4, Math.floor(z) >> 4); return THEMES[c ? c.th[(Math.floor(z) & 15) * C + (Math.floor(x) & 15)] : regionAt(x, z).a.t]; }
  water(x, y, z) { if (y > SEA * H - .3 + 1) return false; const c = this.chunk(Math.floor(x) >> 4, Math.floor(z) >> 4); return !!c && c.hm[(Math.floor(z) & 15) * C + (Math.floor(x) & 15)] < SEA && y > (c.hm[(Math.floor(z) & 15) * C + (Math.floor(x) & 15)] - 1) * H; }
  set(x, y, z, id, remote=false) {
    if (y < 1 || y >= WH) return false; const cx = x >> 4, cz = z >> 4, c = this.chunk(cx, cz); if (!c) return false; const lx = x & 15, lz = z & 15, i = (y * C + lz) * C + lx; if (c.d[i] === id) return false; c.d[i] = id; c.bond=null;
    const k = cx + ',' + cz; let e = this.edits.get(k); if (!e) this.edits.set(k, e = new Map()); e.set(i, id); if(!remote) this.onEdit?.(x,y,z,id);
    const t = lz * C + lx; if (id && y > c.top[t]) c.top[t] = y; else if (!id && y === c.top[t]) { let q = y; while (q > 0 && !c.d[q * C * C + t]) q--; c.top[t] = q; }
    this.dirty.add(c); if (lx === 0) this.mark(cx - 1, cz); if (lx === 15) this.mark(cx + 1, cz); if (lz === 0) this.mark(cx, cz - 1); if (lz === 15) this.mark(cx, cz + 1); return true;
  }
  mark(cx, cz) { const c = this.chunk(cx, cz); if (c && c.mesh) this.dirty.add(c); }

  buildMesh(c, o) {
    if (this._uploads <= 0) {
      // The city stamper can request meshes outside update(). An unmeshed
      // chunk will be picked up by the nearest-first stream on approach.
      if (c.mesh) this.dirty.add(c);
      return;
    }
    this._uploads--;
    o ||= meshChunk(c, (i, j) => this.chunk(c.cx + i, c.cz + j)); const g = new THREE.BufferGeometry(), A = (n, a, k) => g.setAttribute(n, new THREE.BufferAttribute(a, k));
    A('aBond', o.B, 1); A('position', o.P, 3); g.setAttribute('normal',new THREE.BufferAttribute(o.N,3,true)); A('color', o.K, 3); A('aX', o.X, 2); g.setIndex(new THREE.BufferAttribute(o.I, 1)); g.computeBoundingSphere();
    if (c.mesh) { c.mesh.geometry.dispose(); c.mesh.geometry = g; } else { c.mesh = new THREE.Mesh(g, this.mat); c.mesh.position.set(c.cx * C, 0, c.cz * C); c.mesh.castShadow = c.mesh.receiveShadow = true; c.mesh.matrixAutoUpdate = false; c.mesh.updateMatrix(); this.group.add(c.mesh); }
    c.st = o.S; this.dropStuds(c);
  }
  dropStuds(c) { if (c.studs) { this.group.remove(c.studs); c.studs.dispose(); c.studs = null; } }
  makeStuds(c) {
    if (this._uploads <= 0 || c.studs || !c.st?.length) return;
    this._uploads--;
    const n = c.st.length / 5;
    const s = new THREE.InstancedMesh(World.studGeo ||= makeStudGeo(8), this.studMat, n), a = s.instanceMatrix.array, col = this._studColor ||= new THREE.Color();
    for (let i = 0; i < n; i++) { const k = i * 5, m = i * 16; a[m] = a[m + 5] = a[m + 10] = a[m + 15] = 1; a[m + 12] = c.st[k]; a[m + 13] = c.st[k + 1]; a[m + 14] = c.st[k + 2]; const q = colorOf(c.st[k + 3]), v = c.st[k + 4]; s.setColorAt(i, col.setRGB(q.r * v, q.g * v, q.b * v)); }
    s.position.set(c.cx * C, 0, c.cz * C); s.receiveShadow = true; s.frustumCulled = true; s.computeBoundingSphere(); this.group.add(s); c.studs = s;
  }
  update(px, pz, rad, budget) {
    const t0 = performance.now();
    const cx = this._cx = Math.floor(px / C), cz = this._cz = Math.floor(pz / C);
    rad = Math.min(rad, this.device.radius);
    const frame = this.scene?.userData?.renderFrame;
    if (frame === undefined || frame !== this._uploadFrame) {
      this._uploads = this.device.uploads;
      this._uploadFrame = frame;
    }
    if (this._r !== rad) {
      this._r = rad;
      const order = this._o = [];
      for (let i=-rad; i<=rad; i++) for (let j=-rad; j<=rad; j++) {
        const d2 = i*i + j*j;
        if (d2 <= rad*rad) order.push({i,j,d2});
      }
      order.sort((a,b) => a.d2 - b.d2);
    }
    const order = this._o, studDistSq = this.studDistSq;
    let left = 0;
    // Dirty rebuilds, worker uploads and the synchronous fallback share a
    // budget. Keep deferred edits dirty until their mesh can be rebuilt.
    if (this.dirty.size) {
      for (const c of this.dirty) {
        if (c.mesh) {
          if (this._uploads <= 0 || performance.now()-t0 >= budget) break;
          this.buildMesh(c);
        }
        this.dirty.delete(c);
      }
    }
    this.take(budget - (performance.now()-t0));
    for (let k=0; k<order.length; k++) {
      const {i,j,d2} = order[k];
      const x = cx+i, z = cz+j, c = this.chunk(x,z);
      if (c?.mesh) {
        if (!c.studs && d2 <= studDistSq && this._uploads > 0 && engine.batch(d2, rad) >= 2)
          this.makeStuds(c);
        else if (c.studs && d2 > studDistSq + (this.device.mobile ? 1 : 6)) this.dropStuds(c);
        continue;
      }
      left++;
      if (this.workers) { this.ask(x,z); continue; }
      if (!this._uploads || performance.now()-t0 >= budget) continue;
      this.ensure(x-1,z); this.ensure(x+1,z); this.ensure(x,z-1); this.ensure(x,z+1);
      const next = this.ensure(x,z);
      this.buildMesh(next);
      if (d2 <= studDistSq && engine.batch(d2,rad) >= 2) this.makeStuds(next);
    }
    if (this.chunks.size > order.length*1.7 && (!left || this.device.mobile)) {
      this._keepSq = (rad + (this.device.mobile ? 2 : 3))**2;
      if (cx !== this._prunedX || cz !== this._prunedZ || this._prunedSize !== this.chunks.size) {
        this._prunedX = cx; this._prunedZ = cz;
        this.chunks.forEach(this._prune);
        this._prunedSize = this.chunks.size;
      }
    }
    return left;
  }
  ray(o, d, max, cb) {                     // step through cells along a ray
    let x = Math.floor(o.x), y = Math.floor(o.y / H), z = Math.floor(o.z); const sx = Math.sign(d.x), sy = Math.sign(d.y), sz = Math.sign(d.z), dx = Math.abs(1 / d.x), dy = Math.abs(H / d.y), dz = Math.abs(1 / d.z);
    let tx = sx > 0 ? (x + 1 - o.x) * dx : (o.x - x) * dx, ty = sy > 0 ? (y + 1 - o.y / H) * dy : (o.y / H - y) * dy, tz = sz > 0 ? (z + 1 - o.z) * dz : (o.z - z) * dz, t = 0, n = [0, 0, 0]; if (!sx) tx = 1e9; if (!sy) ty = 1e9; if (!sz) tz = 1e9;
    for (let i = 0; i < 600 && t < max; i++) { const id = this.get(x, y, z); if (id && i) {
        const dir=ramp[id];
        if (!dir) return {x,y,z,id,t,n};
        const [a,b]=directions[dir];
        const gap=o.y+d.y*t-y*H-engine.profile(dir,o.x+d.x*t-x,o.z+d.z*t-z);
        if(gap<=1e-7) return {x,y,z,id,t,n};
        const closing=H*(a*d.x+b*d.z)-d.y, hit=t+gap/closing;
        if(closing>0 && hit<=Math.min(tx,ty,tz,max)) return {x,y,z,id,t:hit,n:[0,1,0]};
      } if (tx < ty && tx < tz) { x += sx; t = tx; tx += dx; n = [-sx, 0, 0]; } else if (ty < tz) { y += sy; t = ty; ty += dy; n = [0, -sy, 0]; } else { z += sz; t = tz; tz += dz; n = [0, 0, -sz]; } }
    return null;
  }
}
