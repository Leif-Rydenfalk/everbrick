import {LooseBatches} from './batches.js';
// Everbrick: the running world. Loose bricks, shots, explosions, residents, traffic, raiders, wardens.
import {solveLoose} from './contacts.js';
import * as THREE from 'three';
import { H, PL, clamp } from './util.js';
import { hash, hashi, rng, lerp, angDiff } from './util.js';
import { World, ID, SEA, LOT, isTerrain, hardness, colorOf, THEMES, heightAt, vaultOf, regionAt } from './world.js';
import { View, worldMat, studMat, partMat, U } from './render.js';
import { Body, boxPts, walk, blocked, depenetrate, supportAt } from './physics.js';
import { PARTS, COLORS, dims, volume, centre, buildGeometry, makeLooseBrickGeo, makeParticleStudGeo } from './parts.js';
import { engine, wasmReady, wasmBuf } from './kernel.js';
import { makeKit, kitIds, KITS } from './kits.js';
import { stats, judge, train } from './rules.js';
import { imagineBuild, weaponProjectileSpec, CTX_GROUND, CTX_CREATIVE } from './imagination.js';
import { Rig } from './rig.js';
import { person, animate, face, lookOf } from './people.js';
import { Story, resident, nameOf } from './story.js';
import { shapes } from './terrain.js';
import { spatial, soundscape, impactMixer } from './foley.js';
import { MechanismWorld } from './mechanisms.js';
import { DestructionSystem } from './destruction.js';
import { BrickFxEngine } from './brick_fx.js';
import { createSpaceOrbitSystem } from './space_flight.js';
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), M4 = new THREE.Matrix4(), Q = new THREE.Quaternion(), tmp = V(), tm2 = V(), Z0 = new THREE.Matrix4().makeScale(0, 0, 0), UP = V(0, 1, 0);

class FX {                                  // fire, smoke and dust are 1x1 LEGO round studs too
  constructor(sc) { const studG = makeParticleStudGeo(); const mk = (n, m) => { const s = new THREE.InstancedMesh(studG, m, n); s.frustumCulled = false; for (let i = 0; i < n; i++) { s.setMatrixAt(i, Z0); s.setColorAt(i, new THREE.Color(1, 1, 1)); } sc.add(s); return { s, n, i: 0, a: Array(n).fill(null) }; }; this.hot = mk(420, new THREE.MeshBasicMaterial()); this.cold = mk(420, new THREE.MeshPhysicalMaterial({ roughness: .24, clearcoat: .75, clearcoatRoughness: .16 })); }
  add(hot, p, v, life, size, col, grow = 0, g = 0) { const k = hot ? this.hot : this.cold, i = k.i = (k.i + 1) % k.n; k.a[i] = { p: p.clone(), v, life, max: life, size, grow, g, r: Math.random() * 6 }; k.s.setColorAt(i, col); k.s.instanceColor.needsUpdate = true; }
  burst(p, n, hex, sp, life = .5, hot = 0, size = .4, g = 14) { for (let i = 0; i < n; i++) { const c = new THREE.Color(hex); if (hot) c.multiplyScalar(2.2); this.add(hot, p, V(Math.random() - .5, Math.random() * .9, Math.random() - .5).multiplyScalar(sp * 2 * (.4 + Math.random())), life * (.6 + Math.random() * .7), size * (.6 + Math.random() * .8), c, 0, g); } }
  boom(p, r) { const n = Math.min(60, 10 + r * 7) | 0; for (let i = 0; i < n; i++) { const d = V(Math.random() - .5, Math.random() - .3, Math.random() - .5).normalize(), q = Math.random(); this.add(1, p, d.clone().multiplyScalar(r * (2 + q * 5)), .3 + Math.random() * .4, .5 + r * .16, new THREE.Color(q < .3 ? 0xfff0b0 : q < .7 ? 0xffa42e : 0xf0451a).multiplyScalar(2.6), -.6, -3); if (i % 2) this.add(0, tmp.copy(p).addScaledVector(d, r * .4), d.multiplyScalar(r * 1.6).setY(2 + Math.random() * 4), 1 + Math.random() * 1.3, .7 + r * .16, new THREE.Color(q < .4 ? 0x8b9196 : 0xd4d6d4), .5, -1.5); } }
  update(dt) { for (const k of [this.hot, this.cold]) { for (let i = 0; i < k.n; i++) { const f = k.a[i]; if (!f) continue; f.life -= dt; if (f.life <= 0) { k.a[i] = null; k.s.setMatrixAt(i, Z0); continue; } f.v.y -= f.g * dt; f.v.multiplyScalar(Math.exp(-dt * 1.6)); f.p.addScaledVector(f.v, dt); const t = f.life / f.max, z = f.size * (1 + f.grow * (1 - t)) * Math.min(1, t * 2.4); M4.makeRotationY(f.r).scale(tmp.set(z, z, z)).setPosition(f.p); k.s.setMatrixAt(i, M4); } k.s.instanceMatrix.needsUpdate = true; } }
}
export class Game {
  constructor(canvas, seed) {
    this.seed = seed; train(); this.view = new View(canvas); this.world = new World(this.view.scene); this.world.mat = worldMat; this.world.studMat = studMat; this.world.studDistSq = this.view.isMobile ? 9 : 24; this.world.startWorkers(seed);
    this.updateRadius();
    this.fx = new FX(this.view.scene); this.brickFx = new BrickFxEngine(this.view.scene, this.view.isMobile); this.time = 0; this.day = .34; this.night = 0; this.count = { smash: 0, launch: 0, talk: 0, kills: 0 }; this.inv = { bricks: 260, pellets: 0, metal: 0, crystal: 0 }; this.giant = 0; this.custom = [];
    this.rigs = []; this.people = []; this.foes = []; this.bolts = []; this.loose = []; this.towers = []; this.pop = []; this.input = { x: 0, z: 0, jump: 0, down: 0, run: 0, fire: 0, alt: 0, dash: 0, grapple: 0 }; this.tool = 'hammer'; this.block = ID.tomato; this.story = new Story(this); this.listeners = {}; this.nextSpawn = 14; this.nextPop = 0;
    const P = this.player = {
      pos: V(20, 45, 20), vel: V(), yaw: 0, pitch: -.12, hp: 100, air: 100,
      man: person({ ...lookOf(12), skin: 0xf0a35a, top: 0x149a9c, low: 0x23303a, hat: 8, hatC: 0xf6b91c }),
      r: .42, h: 4.55, standH: 4.55, crouchH: 2.15, maxStep: H * 2.15,
      rig: null, gear: null, gs: null, fuel: 100, dead: 0,
      parkour: {
        state: 'idle', label: '', crouch: false, autoDuck: false, crouchAmt: 0,
        slideT: 0, slideDir: V(0, 0, 1), coyoteT: 0, jumpBufT: 0,
        airJumps: 1, maxAirJumps: 1, flipT: 0,
        wallRunT: 0, wallSide: 0, wallNx: 0, wallNz: 0, wallTilt: 0, wallKickCd: 0,
        mantleT: 0, mantleFrom: V(), mantleTo: V(),
        vaultT: 0, pound: false,
        dashT: 0, dashCd: 0, dashDir: V(0, 0, 1), lastRunTap: -9, wasRun: false, wasDash: false,
        grappleT: 0, grappleCd: 0, grappleAt: null, wasGrapple: false,
        flow: 0, stuckT: 0, lastSafePos: V(20, 45, 20),
      },
    }; this.view.scene.add(P.man.g);
    this.grappleLine = new THREE.Mesh(
      new THREE.CylinderGeometry(0.11, 0.11, 1, 8, 1),
      new THREE.MeshBasicMaterial({ color: 0xffd84d })
    );
    this.grappleLine.visible = false;
    this.view.scene.add(this.grappleLine);
    const bg = new THREE.CapsuleGeometry(.16, 1.3, 3, 8).rotateX(Math.PI / 2); this.bm = new THREE.InstancedMesh(bg, new THREE.MeshBasicMaterial(), 240); this.bm.frustumCulled = false; for (let i = 0; i < 240; i++) this.bm.setColorAt(i, new THREE.Color(1, 1, 1)); this.view.scene.add(this.bm);
    const lg = this.looseBrickGeo = makeLooseBrickGeo(); this.lm = new THREE.InstancedMesh(lg, new THREE.MeshStandardMaterial({ roughness: .22, metalness: .04 }), 620); this.lm.castShadow = !this.view.isMobile; this.lm.receiveShadow = true; this.lm.frustumCulled = false; for (let i = 0; i < 620; i++) { this.lm.setMatrixAt(i, Z0); this.lm.setColorAt(i, new THREE.Color(1, 1, 1)); } this.view.scene.add(this.lm); this.free = [...Array(620).keys()];
    this.crack = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(1.03, H * 1.03, 1.03)), new THREE.LineBasicMaterial({ color: 0xffd84d })); this.crack.visible = false; this.view.scene.add(this.crack); this.beacon = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.1, 260, 12, 1, true), new THREE.MeshBasicMaterial({ color: 0xffd34d, transparent: true, opacity: .2, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending, fog: false })); this.view.scene.add(this.beacon); this.shake = 0;
    this.gameMode = 'survival';
    this.creative = false;
    this.mechanisms = new MechanismWorld(this);
    this.destruction = new DestructionSystem(this);
    this.spaceFlight = createSpaceOrbitSystem(this);
    this._v3Spawned = false;
  }
  updateRadius() {
    const isMobile = this.view.isMobile;
    const isPhone = isMobile && Math.min(innerWidth, innerHeight) < 600;
    this.rad = isPhone ? 4 : isMobile ? 5 : 8;
  }

  // Forces change velocities only. Body.step, Rig.update and the contact solver
  // still own integration, terrain contacts and separation, including at the eye.
  applyDisasterField(field, dt) {
    if (!this.creative || !Number.isFinite(dt) || dt <= 0) return;
    const { pos, radius, kind, age } = field;
    const affect = (p, v, body, rig) => {
      const dx = p.x - pos.x, dz = p.z - pos.z, dy = p.y - pos.y;
      const d2 = dx * dx + dz * dz;
      if (!(d2 < radius * radius && Math.abs(dy) < 42)) return;
      const d = Math.sqrt(d2);
      const nx = d > .001 ? dx / d : 1, nz = d > .001 ? dz / d : 0;
      const target = body || v;
      if (field.released?.has(target)) return;
      if (kind === 'wave' && Math.abs(d - age * 16) > 3) return;
      if (rig?.kin) rig.kin = null;
      if (body) { body.asleep = false; body.still = 0; }
      if (!Number.isFinite(v.x) || !Number.isFinite(v.y) || !Number.isFinite(v.z)) v.set(0, 0, 0);

      if (kind === 'flip') {
        // Counter normal gravity and accelerate upwards for a short pulse.
        v.y = Math.min(20, v.y + 48 * dt);
      } else if (kind === 'wave') {
        const push = (1 - d / radius) * field.strength;
        v.x += nx * push;
        v.z += nz * push;
        v.y += push * .75;
        field.released.add(target);
      } else if (dy > 17 || field.life < .45) {
        v.set(nx * 25 - nz * 5, 10, nz * 25 + nx * 5);
        field.released.add(target);
      } else {
        const weight = 1 - d / radius;
        const blend = 1 - Math.exp(-(4 + 10 * weight) * dt);
        const radial = clamp((3 - d) * 2.5, -16, 8);
        const spin = 9 + weight * 7;
        v.x += (nx * radial - nz * spin - v.x) * blend;
        v.z += (nz * radial + nx * spin - v.z) * blend;
        v.y += (6 + weight * 15 - v.y) * blend;
      }
      v.clampLength(0, 48);
    };
    const player = this.player;
    if (kind === 'flip' && player && !player.rig && !player.dead && !this.building) {
      affect(player.pos, player.vel);
    }
    for (const o of this.loose) if (!o.got) affect(o.b.p, o.b.v, o.b);
    for (const rig of this.rigs) {
      if (rig.alive && rig.body && rig.vehicleMode !== 'structure') affect(rig.body.p, rig.body.v, rig.body, rig);
    }
    for (const m of this.monsters.list) if (m.hp > 0 && !m.dying) affect(m.pos, m.vel);
  }

  spawnV3Showcase() {
    if (this._v3Spawned) return;
    this._v3Spawned = true;
    try {
      // The showcase origin is offset from the gear train and its supports.
      const my = (Math.max(this.world.topAt(24, 28), this.world.topAt(26, 22), this.world.topAt(28, 22)) + 1) * H;
      this.mechanisms.spawnPlazaShowcase(24, Math.max(my, 35 * H), 28);
    } catch (e) { console.warn('Mechanism showcase skipped:', e); }
    try {
      this.destruction.spawnMoon({ x: 74, y: 118, z: -62, visualRadius: 28, virtualBricks: 1.44e12 });
    } catch (e) { console.warn('Brick moon spawn skipped:', e); }
    try {
      this.destruction.spawnVitruvianCitadel(44, 44, 1, this.seed);
    } catch (e) { console.warn('Vitruvian citadel spawn skipped:', e); }
  }
  on(n, f) { this.listeners[n] = f; } emit(n, ...a) { this.listeners[n]?.(...a); } toast(a, b) { this.emit('toast', a, b); }
  sfx(n, at, level) { spatial(this, n, at, level); }

  // ----- loose bricks -----
  brickAt(p, col, s, v, val = 1, kind = 'bricks') {
    if (!this.free.length) { const o = this.loose.find(l => l.i !== undefined); if (!o) return; this.dropLoose(o); } const i = this.free.pop(), b = new Body(p, s[0] * s[1] * s[2], [s[0] / 2, s[1] / 2, s[2] / 2], boxPts(s[0] / 2, s[1] / 2, s[2] / 2)); b.canSleep = true; b.v.copy(v); b.w.set(Math.random() - .5, Math.random() - .5, Math.random() - .5).multiplyScalar(12); b.e = .34; this.lm.setColorAt(i, this._bc ? this._bc.setRGB(col.r, col.g, col.b) : (this._bc = new THREE.Color(col.r, col.g, col.b))); this.lm.instanceColor.needsUpdate = true; this.loose.push({ b, i, s, t: 0, val, kind, life: 34 + Math.random() * 14 }); }
  loosePart(p, at, q, v) { const d = dims(p), s = [d[0], d[1] * PL, d[2]];
    this.batches ||= new LooseBatches(this.view.scene,partMat,90);
    const ms=this.loose.filter(l=>l.m);
    if(ms.length>=90) this.dropLoose(ms[0]);
    const b = new Body(at, Math.max(.5, volume(p) * .5), [s[0] / 2, s[1] / 2, s[2] / 2], boxPts(s[0] * .48, s[1] * .48, s[2] * .48)); b.q.copy(q); b.v.copy(v); b.w.set(Math.random() - .5, Math.random() - .5, Math.random() - .5).multiplyScalar(7); b.canSleep = true; this.loose.push({ b, m:this.batches.add(p,b), s, t: 0, val: p.terrain ? volume(p) : Math.max(1, Math.round(volume(p) * .8)), kind: 'bricks', life: 40, hot: p.fn === 'engine' || p.fn === 'fuel' || p.fn === 'power' }); }
  dropLoose(o) { const k = this.loose.indexOf(o); if (k >= 0) this.loose.splice(k, 1); if (o.m) { this.batches.remove(o.m); } else { this.lm.setMatrixAt(o.i, Z0); this.free.push(o.i); } }
  updateLoose(dt) {
    const impacts = this.impacts ||= impactMixer(this);
    solveLoose(this.loose, impacts.contact);
    impacts.flush();
    const falls = this.falls ||= impactMixer(this, 'fall');
    const P = this.player, me = P.rig ? P.rig.body.p : tmp.copy(P.pos).setY(P.pos.y + 1.2).clone(), pull = P.rig ? 5 + P.rig.rad + P.rig.s.cargo * .25 : 4.2 + (P.gs?.cargo || 0) * .3;
    for (const o of [...this.loose]) { o.t += dt; const b = o.b, d = b.p.distanceTo(me); if (o.hot && o.t < 2.5 && Math.random() < .3) this.fx.add(0, b.p, V(0, 3, 0), .9, .45, new THREE.Color(0x555a60), .8, -1);
      if (o.t > .8 && d < pull && !P.dead) { o.got = 1; } if (o.got) { b.asleep = true; b.p.lerp(me, 1 - Math.exp(-dt * 11)); b.q.multiply(Q.setFromAxisAngle(UP, dt * 9)); if (d < 1.3) { this.inv[o.kind] += o.val; this.sfx('pick', b.p); this.dropLoose(o); continue; } }
      else if (o.t > o.life || d > 150) { this.dropLoose(o); continue; } else b.step(dt, this.world, 24 * (this.th?.g || 1)); if (!o.got && !b.asleep && b.hit > 3) falls.offer(b.p, Math.min(1,b.hit/15)); if (o.m) { this.batches.write(o.m,b); } else { M4.compose(b.p, b.q, tmp.set(o.s[0] * .97, o.s[1] * .97, o.s[2] * .97)); this.lm.setMatrixAt(o.i, M4); } } this.lm.instanceMatrix.needsUpdate = true;
    falls.flush();
  }
  // ----- breaking the world -----
  liftBrick(hit,part) {
    const {x,y,z,id}=hit;
    if(!part) {
      if(this.breakCell(x,y,z)) { this.count.smash++; this.collapse([[x,y,z]]); }
      return;
    }
    const cells=Array.from({length:part.length},(_,i)=>[part.x+i*part.dx,y,part.z+i*part.dz]);
    if(cells.some(cell=>this.world.get(...cell)!==id)) return;
    for(const cell of cells) this.world.set(...cell,0);
    const brick={id:'brick',terrain:id,tint:colorOf(id),x:0,y:0,z:0,f:0,c:0,s:[part.w,3,part.l]};
    this.loosePart(brick,V(part.x+part.w/2,(y+.5)*H,part.z+part.l/2),new THREE.Quaternion(),V(0,4,0));
    this.count.smash+=part.length;
    this.collapse(cells);
  }
  breakCell(x, y, z, v, loot = 1) { const id = this.world.get(x, y, z); if (!id || !this.world.set(x, y, z, 0)) return 0; const p = V(x + .5, (y + .5) * H, z + .5), c = colorOf(id), vel = v || V((Math.random() - .5) * 4, 4 + Math.random() * 3, (Math.random() - .5) * 4); if (loot) { const k = id === ID.pelletOre ? 'pellets' : id === ID.metalOre ? 'metal' : id === ID.glowCrystal ? 'crystal' : 'bricks'; this.brickAt(p, c, k === 'bricks' ? [.96, H * .9, .96] : [.6, .6, .6], vel, k === 'bricks' ? 1 : 1 + (Math.random() * 2 | 0), k); } else if (this.brickFx) { const hex = ((Math.round(c.r * 255) & 255) << 16) | ((Math.round(c.g * 255) & 255) << 8) | (Math.round(c.b * 255) & 255); this.brickFx.emitDetachedBrick(p, vel, hex, 1.0); } return id; }
  carve(p, r, power, by, floor = -1e9) { let n = 0; const hit = []; for (let x = Math.floor(p.x - r); x <= p.x + r; x++) for (let z = Math.floor(p.z - r); z <= p.z + r; z++) for (let y = Math.floor((p.y - r) / H); y * H <= p.y + r; y++) { if ((y + .5) * H < floor || Math.hypot(x + .5 - p.x, (y + .5) * H - p.y, z + .5 - p.z) > r) continue; const id = this.world.get(x, y, z); if (!id || hardness(id) > power) continue; const ore = id === ID.metalOre || id === ID.pelletOre || id === ID.glowCrystal; if (this.breakCell(x, y, z, null, ore || n < 24)) { n++; hit.push([x, y, z]); } } if (n) { this.brickFx?.emitCrashSparks(p, 10, 0.7); this.sfx('snap', p); this.collapse(hit); if (by === this.player || by?.driver === this.player) this.count.smash += n; } return n; }
  explode(p, r, dmg, by) {
    this.sfx(r > 3 ? 'boom' : 'snap', p); this.fx.boom(p, r); this.brickFx?.emitLegoExplosion(p, r, Math.min(1.4, 0.75 + r * 0.1)); const d0 = p.distanceTo(this.view.cam.position); this.shake = Math.max(this.shake, Math.min(1, r * 5 / (d0 + 8))); const hit = []; let cnt = 0;
    for (let x = Math.floor(p.x - r); x <= p.x + r; x++) for (let z = Math.floor(p.z - r); z <= p.z + r; z++) for (let y = Math.floor((p.y - r) / H); y * H <= p.y + r; y++) { const q = tmp.set(x + .5 - p.x, (y + .5) * H - p.y, z + .5 - p.z), d = q.length(); if (d > r) continue; const id = this.world.get(x, y, z); if (!id || hardness(id) > 1 + dmg * .06) continue; const v = q.clone().normalize().multiplyScalar(6 + r * 2.4 * Math.random()).setY(5 + Math.random() * r * 2.4); if (this.breakCell(x, y, z, v, cnt < 48)) { hit.push([x, y, z]); cnt++; } }
    if (by === this.player || by?.driver === this.player) this.count.smash += cnt; if (hit.length) this.collapse(hit);
    for (const g of [...this.rigs]) { if (g === by) continue; const d = g.body.p.distanceTo(p) - g.rad; if (d < r) { if (g !== by) g.hurt(p, dmg * .6, r, by); if (g.kin) continue; g.body.v.addScaledVector(tmp.copy(g.body.p).sub(p).normalize(), dmg * 6 / g.s.mass); } }
    for (const m of [...this.people, ...this.foes]) { const d = m.pos.distanceTo(p); if (d < r + 1.5) this.knock(m, dmg, tmp.copy(m.pos).sub(p).normalize().clone(), by); } if (!this.player.rig && by !== this.player && this.player.pos.distanceTo(p) < r + 1.6) this.hurtMe(dmg * .4); for (const l of this.loose) { const d = l.b.p.distanceTo(p); if (d < r * 2 && !l.got) { l.b.asleep = false; l.b.v.addScaledVector(tmp.copy(l.b.p).sub(p).normalize(), (r * 2 - d) * 3); } }
    this.mechanisms?.impulseAt(p, r * 2.4, dmg * 0.9);
    if (this.destruction?.nodeCount > 0) this.destruction.blastAt(p, Math.max(12, r * 3.0), dmg * 2.2);
  }
  collapse(cells) {                        // anything no longer connected to the ground comes down
    const W = this.world, seen = new Set(), K = (x, y, z) => x + ',' + y + ',' + z, N = [[1,0,0],[-1,0,0],[0,1,0],[0,-1,0],[0,0,1],[0,0,-1]]; let budget = 14000;
    for (const [cx, cy, cz] of cells) for (const n of N) { const sx = cx + n[0], sy = cy + n[1], sz = cz + n[2], id = W.get(sx, sy, sz); if (!id || isTerrain(id) || seen.has(K(sx, sy, sz))) continue; const st = [[sx, sy, sz]], comp = []; let held = false; seen.add(K(sx, sy, sz));
      while (st.length) { const c = st.pop(); comp.push(c); if (--budget < 0) { held = true; break; } for (const m of N) { const x = c[0] + m[0], y = c[1] + m[1], z = c[2] + m[2], i = W.get(x, y, z); if (!i) continue; if (isTerrain(i)) { if (m[1] < 0) held = true; continue; } const k = K(x, y, z); if (!seen.has(k)) { seen.add(k); st.push([x, y, z]); } } }
      if (held) { if (budget < 0) return; continue; } this.topple(comp, cells[0]); }
  }
  topple(cs, from) {
    if (cs.length < 6) { for (const c of cs) this.breakCell(...c, V((Math.random() - .5) * 3, 0, (Math.random() - .5) * 3)); return; } const W = this.world; let com = V(), lo = V(1e9, 1e9, 1e9), hi = V(-1e9, -1e9, -1e9), ids = cs.map(c => W.get(...c)); for (const c of cs) { tmp.set(c[0] + .5, (c[1] + .5) * H, c[2] + .5); com.add(tmp); lo.min(tmp); hi.max(tmp); } com.multiplyScalar(1 / cs.length); for (const c of cs) W.set(...c, 0);
    const m = new THREE.InstancedMesh(this.looseBrickGeo || makeLooseBrickGeo(), new THREE.MeshStandardMaterial({ roughness: .24, metalness: .04 }), cs.length), off = []; const col = new THREE.Color(); cs.forEach((c, i) => { const o = V(c[0] + .5 - com.x, (c[1] + .5) * H - com.y, c[2] + .5 - com.z); off.push(o); m.setMatrixAt(i, M4.makeScale(1, H, 1).setPosition(o.x, o.y, o.z)); const q = colorOf(ids[i]); m.setColorAt(i, col.setRGB(q.r, q.g, q.b)); }); m.castShadow = !this.view.isMobile; m.receiveShadow = true; m.frustumCulled = false; this.view.scene.add(m);
    const h = [(hi.x - lo.x) / 2 + .5, (hi.y - lo.y) / 2 + .6, (hi.z - lo.z) / 2 + .5], b = new Body(com, cs.length, h, [...off].sort((p, q) => q.lengthSq() - p.lengthSq()).filter((_, i) => i < 24).concat(off.filter((_, i) => i % Math.ceil(off.length / 26) === 0))); b.e = .05; b.w.set((com.z - from[2]) * .02, 0, (from[0] - com.x) * .02).add(V((Math.random() - .5) * .3, 0, (Math.random() - .5) * .3)); this.towers.push({ b, m, off, ids, t: 0 }); if (cs.length > 60) this.sfx('boom', com);
  }
  updateTowers(dt) { for (const o of [...this.towers]) { o.t += dt; const pre = o.b.v.y; o.b.step(dt, this.world, 24 * (this.th?.g || 1)); o.m.position.copy(o.b.p); o.m.quaternion.copy(o.b.q); if ((o.b.hit > 5 && o.t > .12) || o.t > 9 || (o.t > .6 && o.b.touch)) { const n = o.off.length, heroCap = Math.min(80, n), at = o.b.hitAt?.clone() || o.b.p.clone(); for (let i = 0; i < n; i++) { const p = o.off[i].clone().applyQuaternion(o.b.q).add(o.b.p), q = colorOf(o.ids[i]); if (this.world.solidAt(p.x, p.y, p.z)) p.y += 1.5; const bv = V((Math.random() - .5) * 9, Math.abs(pre) * .25 * Math.random() + 1.5, (Math.random() - .5) * 9); if (i < heroCap) { this.brickAt(p, new THREE.Color(q.r, q.g, q.b), [.96, H * .9, .96], bv); } else if (this.brickFx) { const hex = ((Math.round(q.r * 255) & 255) << 16) | ((Math.round(q.g * 255) & 255) << 8) | (Math.round(q.b * 255) & 255); this.brickFx.emitDetachedBrick(p, bv, hex, 1.0); } } this.brickFx?.emitCrashSparks(at, Math.min(30, 8 + Math.abs(pre)), Math.min(1.6, n / 40)); this.sfx(n > 40 ? 'boom' : 'snap', at); this.shake = Math.max(this.shake, Math.min(.8, n / 300)); this.hitAround(at, 3 + Math.cbrt(n), Math.min(60, n * .2)); this.view.scene.remove(o.m); o.m.geometry.dispose(); o.m.dispose(); this.towers.splice(this.towers.indexOf(o), 1); } } }
  hitAround(p, r, dmg) { for (const g of [...this.rigs]) if (g.body.p.distanceTo(p) < r + g.rad) g.hurt(p, dmg, r); for (const m of [...this.people, ...this.foes]) if (m.pos.distanceTo(p) < r) this.knock(m, dmg, tmp.copy(m.pos).sub(p).normalize().clone()); if (!this.player.rig && this.player.pos.distanceTo(p) < r) this.hurtMe(dmg * .4); }
  crash(rig, at, speed, ram) { if (!at) return; const r = Math.min(3.4, .8 + (speed - 12) * .09 + (ram ? .8 : 0)); this.shake = Math.max(this.shake, rig.driver === this.player ? .3 : 0); this.sfx('big', at); const id = this.world.get(Math.floor(at.x), Math.floor(at.y / H), Math.floor(at.z)); if (id && (!isTerrain(id) || ram)) this.explode(at.clone(), r, 6 + ram * .4, rig); }
  // ----- shots -----
  bolt(p, d, dmg, sp, by, bv, spec = null) {
    if (this.bolts.length > 230) return;
    const subClassId = spec?.subClassId | 0;
    const blastMult = spec?.blastMult || 1;
    const grav = spec?.grav || 0;
    const pen = spec?.penetration || 0;
    const color = spec?.color ?? null;
    const trail = spec?.trail || null;
    const lodBlast = !!spec?.lodBlast;
    const sz = (.7 + Math.sqrt(dmg) * .13) * (spec?.sizeMult || 1);
    const maxT = grav > 0 ? 5.0 : 2.6;
    this.bolts.push({ p: p.clone(), v: d.clone().multiplyScalar(sp).addScaledVector(bv || V(), .6), dmg, by, t: 0, maxT, sz, team: by === this.player ? 'folk' : by.team, subClassId, blastMult, grav, pen, color, trail, lodBlast });
    this.sfx(spec?.sfx || (dmg > 30 ? 'big' : 'shot'), p);
    this.fx.burst(p, dmg > 30 || subClassId === 4 || subClassId === 5 || subClassId === 8 ? 9 : 3, spec?.muzzleColor ?? 0xffc46b, subClassId === 5 ? 9 : 5, .22, 1, .3 + dmg * .008, 0);
  }
  updateBolts(dt) {
    let i = 0; const col = new THREE.Color();
    for (const o of [...this.bolts]) {
      o.t += dt;
      if (o.grav > 0) o.v.y -= o.grav * dt;
      const spd = o.v.length();
      if (spd < 1e-4) { this.bolts.splice(this.bolts.indexOf(o), 1); continue; }
      const L = spd * dt, d = tmp.copy(o.v).multiplyScalar(1 / spd).clone();
      // Subclass in-flight exhaust & energy trails
      if (o.trail === 'ember') {
        this.fx.add(1, o.p, d.clone().multiplyScalar(-6).add(V((Math.random() - .5) * 2, (Math.random() - .5) * 2, (Math.random() - .5) * 2)), .24, .34, new THREE.Color(0xff7226).multiplyScalar(2.6), -.5, 0);
        if (Math.random() < .55) this.fx.add(0, o.p, V((Math.random() - .5) * 2, 1.5, (Math.random() - .5) * 2), .55, .42, new THREE.Color(0x9ca1a6), .7, -1.5);
      } else if (o.trail === 'cyan') {
        this.fx.add(1, o.p, d.clone().multiplyScalar(-4), .14, .24, new THREE.Color(0x5fe9ff).multiplyScalar(2.8), -.7, 0);
      } else if (o.trail === 'laser') {
        if (Math.random() < .75) this.fx.add(1, o.p, V(0, 0, 0), .11, .20, new THREE.Color(0x9bff4f).multiplyScalar(2.6), -.6, 0);
      } else if (o.trail === 'mortar') {
        this.fx.add(1, o.p, V((Math.random() - .5) * 3, 1.5, (Math.random() - .5) * 3), .26, .38, new THREE.Color(0xffb833).multiplyScalar(2.4), -.4, 2);
        this.fx.add(0, o.p, V((Math.random() - .5) * 2, 2.2, (Math.random() - .5) * 2), .7, .48, new THREE.Color(0x6c7278), .8, -1.2);
      } else if (o.trail === 'smoke' && Math.random() < .35) {
        this.fx.add(0, o.p, V((Math.random() - .5) * 1.5, 1, (Math.random() - .5) * 1.5), .35, .26, new THREE.Color(0xa6abb0), .4, -1);
      }
      const hitW = this.world.ray(o.p, d, L); let t = hitW ? hitW.t : L, obj = null; const mine = o.by === this.player || o.by.driver === this.player;
      for (const g of this.rigs) { if (g === o.by || !g.parts.length || (g.team === o.team && g.team !== 'folk') || (g.driver === this.player && mine)) continue; tm2.copy(g.body.p).sub(o.p); const k = clamp(tm2.dot(d), 0, t); if (tm2.addScaledVector(d, -k).length() < g.rad) { const e = this.rayRig(g, o.p, d, t); if (e < t) { t = e; obj = g; } } }
      for (const m of [...this.people, ...this.foes]) { if (m.team === o.team && !mine) continue; tm2.copy(m.pos).setY(m.pos.y + 1.4).sub(o.p); const k = clamp(tm2.dot(d), 0, t); if (tm2.addScaledVector(d, -k).length() < 1.1) { t = k; obj = m; } } const P = this.player; if (!P.rig && !mine && !P.dead) { tm2.copy(P.pos).setY(P.pos.y + 1.4).sub(o.p); const k = clamp(tm2.dot(d), 0, t); if (tm2.addScaledVector(d, -k).length() < .95) { t = k; obj = P; } }
      // Direct impact check against orbiting Brick Moon / Celestial LOD body for rockets, railguns & mortars
      let hitCelestial = false;
      if (o.lodBlast && this.destruction?.celestial && this.destruction.nodeCount > 0) {
        const c = this.destruction.celestial.center, cr = this.destruction.celestial.visualRadius + 2;
        tm2.copy(c).sub(o.p);
        const k = clamp(tm2.dot(d), 0, t);
        if (tm2.addScaledVector(d, -k).length() < cr) { t = k; hitCelestial = true; }
      }
      o.p.addScaledVector(d, t);
      if (hitW || obj || hitCelestial) {
        const r = (.7 + Math.pow(o.dmg, .55) * .2) * (o.blastMult || 1);
        const fxCol = o.subClassId === 5 || o.subClassId === 10 ? 0x5fe9ff : o.subClassId === 6 ? 0x9bff4f : 0xffb03a;
        if (obj instanceof Rig) { obj.hurt(o.p, o.dmg, r * .7, o.by); this.fx.burst(o.p, o.subClassId === 5 ? 12 : 6, fxCol, o.subClassId === 5 ? 11 : 7, .35, 1); }
        else if (obj === P) this.hurtMe(o.dmg * .55);
        else if (obj) this.knock(obj, o.dmg, d, o.by);
        // Hypervelocity Plasma Railgun / Orbital penetration: punch cleanly through targets before stopping
        if (o.pen > 0 && !hitCelestial) {
          o.pen--;
          this.fx.burst(o.p, 12, 0x5fe9ff, 12, .35, 1, .45, 2);
          this.sfx('snap', o.p);
          if (hitW) this.carve(o.p.clone(), Math.max(1.2, r * .55), 3 + o.dmg * .08, o.by);
          this.mechanisms?.impulseAt(o.p, r * 2.2, o.dmg);
          o.p.addScaledVector(d, 1.25);
          o.dmg *= .78;
        } else {
          this.bolts.splice(this.bolts.indexOf(o), 1);
          if (o.subClassId === 6) {
            this.fx.burst(o.p, 10, 0x9bff4f, 8, .28, 1, .34, 6);
            this.fx.burst(o.p, 6, 0x5fe9ff, 6, .22, 1, .28, 2);
          } else if (o.subClassId === 5 || o.subClassId === 10) {
            this.fx.burst(o.p, 16, 0x5fe9ff, 13, .42, 1, .48, 3);
          }
          if (hitCelestial) {
            this.destruction.blastAt(o.p, Math.max(24, r * 4.0), Math.max(120, o.dmg * 3.5));
          } else if (hitW || o.dmg > 20 || o.subClassId === 4 || o.subClassId === 8 || o.lodBlast) {
            this.explode(o.p.clone(), r, o.dmg * (obj ? .4 : 1), o.by);
          }
          continue;
        }
      }
      if (o.t > (o.maxT || 2.6)) { this.bolts.splice(this.bolts.indexOf(o), 1); continue; }
      if (i < 240) {
        Q.setFromUnitVectors(tm2.set(0, 0, 1), d);
        const lenScale = o.subClassId === 5 ? o.sz * 2.1 : o.subClassId === 6 ? o.sz * 1.8 : o.sz;
        M4.compose(o.p, Q, tmp.set(o.sz, o.sz, lenScale));
        this.bm.setMatrixAt(i, M4);
        this.bm.setColorAt(i, col.set(o.color != null ? o.color : (o.team === 'folk' ? 0x6ff0ff : 0xff6a3a)).multiplyScalar(3));
        i++;
      }
    }
    this.bm.count = i; this.bm.instanceMatrix.needsUpdate = true; if (this.bm.instanceColor) this.bm.instanceColor.needsUpdate = true;
  }
  rayRig(g, o, d, max) { const iq = Q.copy(g.body.q).conjugate(), p = tmp.copy(o).sub(g.body.p).applyQuaternion(iq).clone(), v = d.clone().applyQuaternion(iq); p.x += g.com[0]; p.y += g.com[1]; p.z += g.com[2]; let best = 1e9; for (const q of g.parts) { const e = dims(q), t = rayBox(p, v, q.x, q.y * PL, q.z, q.x + e[0], (q.y + e[1]) * PL, q.z + e[2]); if (t !== null && t[0] < best) best = t[0]; } return best < max ? best : 1e9; }
  // ----- people -----
  knock(m, dmg, d, by) { m.hp -= dmg; m.vel.addScaledVector(d, 9).setY(7); m.scare = 7; m.ground = false; this.sfx('hurt', m.pos); if (m.hp > 0) return; this.fx.burst(tmp.copy(m.pos).setY(m.pos.y + 1), 16, m.man.L.foe ? 0x8f2a20 : m.man.L.top, 7, .8); this.view.scene.remove(m.man.g); if (m.foe) { this.foes.splice(this.foes.indexOf(m), 1); this.brickAt(m.pos.clone().setY(m.pos.y + 1), new THREE.Color(0xf6b91c), [.6, .6, .6], V(0, 8, 0), 8); } else { m.out = 20; m.hidden = true; } }
  hurtMe(d) { const P = this.player; if (P.dead || P.rig) return; d = Math.min(d, 18); if (P.gsh > 0) { const k = Math.min(P.gsh, d); P.gsh -= k; d -= k; this.fx.burst(tmp.copy(P.pos).setY(P.pos.y + 1.4), 6, 0x66e0ff, 5, .35, 1); if (d <= 0) return; } if (this.time - (P.last || 0) < .25) return; P.last = this.time; P.hp -= d; this.hurtT = 1; this.sfx('hurt'); if (P.hp <= 0) this.fall('You came apart'); }
  fall(why) { const P = this.player; if (P.dead) return; if (P.rig) this.leave(); P.dead = 3.2; P.hp = 0; this.fx.burst(tmp.copy(P.pos).setY(P.pos.y + 1), 40, 0x149a9c, 9, 1.2); P.man.g.visible = false; this.emit('fall', why); this.story.note('you came apart and were put back together', P.pos.x, P.pos.z); }
  revive() { const P = this.player; P.dead = 0; P.hp = 100; P.air = 100; P.vel.set(0, 0, 0); P.man.g.visible = true; let bx = P.pos.x, bz = P.pos.z; if (P.air0) { bx = P.air0.x; bz = P.air0.z; } P.pos.set(bx, (this.world.topAt(bx, bz) + 2) * H, bz); this.emit('revive'); }
  onRigLost(g) { this.explode(g.body.p.clone(), 3, 12, g); if (g.driver === this.player) this.leave(true); else if (g.driver) { g.driver = null; } g.ctl.fire = false; if (g.team !== 'folk') { this.count.kills++; const t = g.thread; if (t && this.story.threads.includes(t)) this.story.finish(t); if (g.vault) { this.story.moulds.push(g.vault); this.inv.metal += 40; this.inv.pellets += 30; this.giant = this.story.moulds.length; this.toast('Master mould recovered', 'You can now cast giant parts at the workbench. +40 metal'); this.sfx('win'); this.boss = null; this.story.note('a Vault Warden has fallen', g.body.p.x, g.body.p.z); } } }
  scrap(g) { for (const p of g.parts) g.shed(p, 5); this.fx.boom(g.body.p, 3); this.sfx('boom', g.body.p); this.removeRig(g); }
  removeRig(g) { g.remove(); const i = this.rigs.indexOf(g); if (i >= 0) this.rigs.splice(i, 1); }
  addRig(kit, pos, yaw, team) { const g = new Rig(this, kit, pos, yaw, team); this.rigs.push(g); return g; }
  // Launch: loose bricks fly in and the build snaps together piece by piece
  assemble(kit, pos, yaw, done) { judge(kit.parts); const prevFn = kit.parts.map(p => p.fn); kit.imagination = imagineBuild(kit.parts, kit.imagineIntent || 0, CTX_GROUND | (this.creative ? CTX_CREATIVE : 0)); for (let i = 0; i < kit.parts.length; i++) if ((prevFn[i] === 'hover' || prevFn[i] === 'seat' || prevFn[i] === 'wheel') && kit.parts[i].fn !== prevFn[i] && !kit.parts[i].imagine?.isOverridden) kit.parts[i].fn = prevFn[i]; const s = stats(kit.parts), parts = [...kit.parts].sort((a, b) => a.y - b.y || a.z - b.z), m = new THREE.Mesh(buildGeometry([parts[0]], s.com), partMat); m.position.copy(pos); m.rotation.y = yaw; this.view.scene.add(m); this.pop.push({ kit, pos, yaw, parts, m, s, n: 1, t: 0, done }); }
  updatePop(dt) { for (const o of [...this.pop]) { o.t += dt; const want = Math.min(o.parts.length, 1 + Math.floor(o.t / Math.max(.02, 1.3 / o.parts.length))); if (want > o.n) { for (let i = o.n; i < want; i++) { const c = centre(o.parts[i]), at = tmp.set(c[0] - o.s.com[0], c[1] - o.s.com[1], c[2] - o.s.com[2]).applyAxisAngle(UP, o.yaw).add(o.pos).clone(); for (let k = 0; k < 5; k++) { const f = V(Math.random() - .5, Math.random() * .7, Math.random() - .5).multiplyScalar(18); this.fx.add(0, at.clone().add(f), f.multiplyScalar(-3.4), .34, .5, new THREE.Color(COLORS[o.parts[i].c][1]), 0, 0); } } o.n = want; o.m.geometry.dispose(); o.m.geometry = buildGeometry(o.parts.slice(0, want), o.s.com); this.sfx('click', o.pos); } if (o.n >= o.parts.length && o.t > 1.45) { this.view.scene.remove(o.m); this.pop.splice(this.pop.indexOf(o), 1); const g = this.addRig(o.kit, o.pos, o.yaw, 'folk'); g.mine = true; this.fx.burst(o.pos, 24, 0xffe9a8, 9, .5, 1); this.sfx('win'); o.done?.(g); } } }
  wear(kit) { const P = this.player; P.man.slot.clear(); P.gear = kit ? kit.parts : null; if (!kit) { P.gs = null; P.gim = null; return; } judge(kit.parts); const prevFn = kit.parts.map(p => p.fn); P.gim = imagineBuild(kit.parts, kit.imagineIntent || 0, CTX_GROUND | (this.creative ? CTX_CREATIVE : 0)); for (let i = 0; i < kit.parts.length; i++) if (prevFn[i] === 'hover' && kit.parts[i].fn !== 'hover' && !kit.parts[i].imagine?.isOverridden) kit.parts[i].fn = 'hover'; const s = P.gs = stats(kit.parts); P.gsh = s.shield; const m = new THREE.Mesh(buildGeometry(kit.parts, s.com), partMat); m.castShadow = true; m.scale.setScalar(.42); P.man.slot.add(m); this.tool = s.guns.length ? 'gear' : s.drill ? 'hammer' : this.tool; this.sfx('win'); }
  enter(g) {
    const P = this.player;
    if (!g || !g.body) return;
    // Anti-Blackout Sanitizer: guarantee finite vehicle pose, safe ground clearance, and clean camera reset!
    if (!Number.isFinite(g.body.p.x) || !Number.isFinite(g.body.p.y) || !Number.isFinite(g.body.p.z)) g.body.p.copy(P.pos).setY(P.pos.y + 3);
    if (!Number.isFinite(g.body.q.x) || !Number.isFinite(g.body.q.w)) g.body.q.identity();
    if (!Number.isFinite(g.body.v.x) || !Number.isFinite(g.body.v.y) || !Number.isFinite(g.body.v.z)) g.body.v.set(0, 0, 0);
    const minY = (this.world.topAt(g.body.p.x, g.body.p.z) + 1) * H + Math.max(0.8, -(g.lo?.y ?? -1.2));
    if (g.body.p.y < minY - 0.5 && g.vehicleMode !== 'submarine') g.body.p.y = minY + 0.4;
    if (g.driver && g.driver !== P) { const n = this.people.find(m => !m.hidden && m.pos.distanceTo(P.pos) < 14); if (n) { n.scare = 5; } this.toast('Borrowed', `${g.name}. They will get over it`); this.story.note('somebody borrowed ' + g.name + ' without asking', P.pos.x, P.pos.z); }
    g.kin = null; g.ai = null; g.driver = P; P.rig = g; g.team = 'folk';
    const rYaw = g.yaw();
    g.ctl.yaw = P.yaw = Number.isFinite(rYaw) ? rYaw : (P.yaw || 0);
    P.pitch = clamp(Number.isFinite(P.pitch) ? P.pitch : -0.14, -0.45, 0.25);
    this.dark = 0;
    this.fc = null;
    this.cl = Math.max((g.rad || 3) * 1.8 + 8, 10);
    this.sfx('click');
    this.emit('rig', g);
  }
  leave(hard) { const P = this.player, g = P.rig; if (!g) return; const p = g.seatPos(); const rEff = Math.min(P.r || 0.42, 0.42), hEff = P.h || 4.55; P.pos.copy(p).y += 2.6; for (let i = 0; i < 16 && blocked(this.world, P.pos.x, P.pos.y, P.pos.z, rEff, hEff); i++) P.pos.y += H; depenetrate(P, this.world, rEff, hEff); P.vel.copy(g.body.v).multiplyScalar(.5); P.vel.y += hard ? 15 : 8; g.driver = null; Object.assign(g.ctl, { thr: 0, steer: 0, lift: 0, fire: false, boost: false }); P.rig = null; P.man.g.visible = true; if (P.parkour) { P.parkour.airJumps = P.parkour.maxAirJumps; P.parkour.pound = false; P.parkour.grappleT = 0; } this.emit('rig', null); }
  ruin(x, z) { if (!this.world.chunk(Math.floor(x) >> 4, Math.floor(z) >> 4)) return; for (let i = 0; i < 4; i++) { const px = x + (Math.random() - .5) * 18, pz = z + (Math.random() - .5) * 18; this.explode(V(px, (this.world.topAt(px, pz) - 2) * H, pz), 5, 30, {}); } }
  populate(dt) {
    const P = this.player.pos, W = this.world, lx = Math.floor(P.x / LOT), lz = Math.floor(P.z / LOT); for (const m of [...this.people]) if (Math.hypot(m.pos.x - P.x, m.pos.z - P.z) > 105) { this.view.scene.remove(m.man.g); this.people.splice(this.people.indexOf(m), 1); }
    for (const g of [...this.rigs]) if (!g.mine && g !== this.player.rig && !g.vault && Math.hypot(g.body.p.x - P.x, g.body.p.z - P.z) > (g.thread ? 420 : 230)) this.removeRig(g); for (const m of [...this.foes]) if (Math.hypot(m.pos.x - P.x, m.pos.z - P.z) > 120) { this.view.scene.remove(m.man.g); this.foes.splice(this.foes.indexOf(m), 1); }
    for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) { const L = W.lot(lx + i, lz + j); if (!L.kind || L.kind === 'vaultcity' || !W.chunk(L.x >> 4, L.z >> 4)?.mesh) continue; const n = L.T.k === 'city' ? 2 : 3; for (let k = 0; k < n; k++) { if (this.people.length > 30) return; const r = resident(lx + i, lz + j, k); if (this.people.some(m => m.r.seed === r.seed)) continue; const a = hash(r.seed, 1) * 26 + 3, b = L.T.k === 'city' ? 9 : hash(r.seed, 2) * 26 + 3, x = L.lx * LOT + a, z = L.lz * LOT + b, y = W.topAt(x, z) + 1; if (y <= SEA || y > L.h + 9) continue; const m = { r, seed: r.seed, name: r.name, pos: V(x + .5, y * H, z + .5), vel: V(), hp: 30, man: person(lookOf(r.seed)), yaw: hash(r.seed, 3) * 6, t: 0, team: 'folk', r2: 0, home: V(x, y * H, z), st: 'idle' }; m.man.g.position.copy(m.pos); this.view.scene.add(m.man.g); this.people.push(m); } }
    this.destruction?.streamVitruvianDistricts(P.x, P.z, 3);
  }
  updatePeople(dt) {
    const P = this.player; for (const m of this.people) { if (m.pos.y < -4) { m.pos.copy(m.home); m.vel.set(0, 0, 0); } if (m.out > 0) { m.out -= dt; if (m.out <= 0) { m.hidden = false; m.hp = 30; m.pos.copy(m.home); m.vel.set(0, 0, 0); this.view.scene.add(m.man.g); } continue; } m.t -= dt; if (m.scare > 0) { m.scare -= dt; m.st = 'flee'; } else if (m.st === 'flee') m.st = 'idle'; const d = m.pos.distanceTo(P.pos); let sp = 0;
      if (this.talking === m) { m.st = 'talk'; m.yaw = Math.atan2(P.pos.x - m.pos.x, P.pos.z - m.pos.z); } else if (m.st === 'talk' && !m.pal) m.st = 'idle';
      if (m.st === 'flee') { sp = 9; m.yaw = Math.atan2(m.pos.x - P.pos.x, m.pos.z - P.pos.z) + Math.sin(m.t * 3) * .5; } else if (m.st === 'walk') { sp = 3.4; const dx = m.goal.x - m.pos.x, dz = m.goal.z - m.pos.z; m.yaw = Math.atan2(dx, dz); if (Math.hypot(dx, dz) < 1 || m.t < 0 || m.wall) { m.st = 'idle'; m.t = 1 + Math.random() * 4; } }
      else if (m.st === 'idle' && m.t < 0) { const pal = this.people.find(o => o !== m && !o.out && o.st === 'idle' && o.pos.distanceTo(m.pos) < 9); if (pal && Math.random() < .5) { for (const [a, b] of [[m, pal], [pal, m]]) { a.st = 'talk'; a.pal = b; a.t = 5; a.yaw = Math.atan2(b.pos.x - a.pos.x, b.pos.z - a.pos.z); } } else { m.st = 'walk'; m.t = 7; const a = Math.random() * 6.3, q = 3 + Math.random() * 9; m.goal = V(m.home.x + Math.cos(a) * q, 0, m.home.z + Math.sin(a) * q); if (this.world.lot(m.r.lx, m.r.lz).T.k === 'city') m.goal.z = m.home.z + (Math.random() - .5); } } else if (m.st === 'talk' && m.pal && m.t < 0) { m.st = 'idle'; m.pal = null; m.t = 2 + Math.random() * 5; }
      m.vel.x = Math.sin(m.yaw) * sp; m.vel.z = Math.cos(m.yaw) * sp; if (d < 80) { m.vel.y = Math.max(-40, m.vel.y - 24 * (this.th.g || 1) * dt); walk(m, dt, this.world); } else m.vel.y = 0; if (m.wall && m.ground && sp) m.vel.y = 9; this.pose(m, dt, sp, { talk: m.st === 'talk', wave: d < 9 && m.st === 'idle' && !P.rig }); }
    for (const m of [...this.foes]) { const tgt = P.rig ? P.rig.body.p : P.pos, dx = tgt.x - m.pos.x, dz = tgt.z - m.pos.z, d = Math.hypot(dx, dz); m.yaw = Math.atan2(dx, dz); const sp = P.dead ? 0 : d > 16 ? 6.5 : d < 8 ? -3 : 0; if (m.scare > 0) m.scare -= dt; else { m.vel.x = Math.sin(m.yaw) * sp + Math.cos(m.yaw) * Math.sin(this.time + m.r2) * 2.4; m.vel.z = Math.cos(m.yaw) * sp - Math.sin(m.yaw) * Math.sin(this.time + m.r2) * 2.4; } m.vel.y -= 24 * dt; walk(m, dt, this.world); if (m.wall && m.ground) m.vel.y = 10.5; m.cd -= dt; if (m.cd < 0 && d < 38 && !P.dead) { m.cd = 1.4 + Math.random() * 1.4; const o = tmp.copy(m.pos).setY(m.pos.y + 1.6).clone(), t = tm2.copy(tgt).setY(tgt.y + 1.2).clone(); t.x += (Math.random() - .5) * d * .1; t.y += (Math.random() - .5) * d * .06; const dir = t.sub(o).normalize(); if (!this.world.ray(o, dir, d - 2)) { this.bolt(o.addScaledVector(dir, 1.2), dir, 7, 62, { team: 'raider' }); m.man.act = 1; } } this.pose(m, dt, Math.abs(sp), { aim: true }); }
  }
  pose(m, dt, sp, o) { m.man.g.position.set(m.pos.x, m.pos.y + (m.lift || 0), m.pos.z); face(m.man, m.yaw, dt); animate(m.man, dt, { speed: sp, air: !m.ground, ...o }); }
  // ----- traffic and raiders -----
  spawnRigs(dt) {
    const P = this.player.pos, W = this.world, r = rng((Math.random() * 1e9) | 0), th = this.th, own = this.rigs.filter(g => g.team === 'folk' && !g.mine && g !== this.player.rig).length, bad = this.rigs.filter(g => g.team === 'raider').length;
    if (own < 9) { const a = r() * 6.28, q = 60 + r() * 55, x = P.x + Math.cos(a) * q, z = P.z + Math.sin(a) * q, L = W.lot(Math.floor(x / LOT), Math.floor(z / LOT)); if (W.chunk(Math.floor(x) >> 4, Math.floor(z) >> 4)?.mesh) { if ((L.kind === 'city' || L.kind === 'vaultcity') && r.chance(.75)) { const k = makeKit(r.pick(['runabout', 'runabout', 'hauler', 'dunebug', 'jaw']), (r() * 1e9) | 0), ax = r.chance(.5) ? 'x' : 'z', g = this.addRig(k, V(0, 0, 0), 0, 'folk'); const line = (ax === 'x' ? L.lz : L.lx), dir = ((line % 2) + 2) % 2 ? 1 : -1; g.kin = { ax, line, dir, u: ax === 'x' ? x : z, v: 0, max: 9 + r() * 6 }; g.driver = { npc: 1 }; this.drive(g, .01); } else if (th.k === 'isles' || heightAt(x, z) < SEA - 2) { if (heightAt(x, z) < SEA - 2) { const g = this.addRig(makeKit(r.pick(['dinghy', 'galleon', 'dinghy']), (r() * 1e9) | 0), V(x, SEA * H + 1, z), r() * 6, 'folk'); g.driver = { npc: 1 }; g.ai = { cruise: 1, t: 0 }; } } else { const g = this.addRig(makeKit(r.pick(['puffin', 'dart', 'whirl', 'shuttle', 'saucer', 'bastion']), (r() * 1e9) | 0), V(x, (W.topAt(x, z) + 22 + r() * 16) * H, z), r() * 6, 'folk'); g.driver = { npc: 1 }; g.ai = { cruise: 1, t: 0, alt: 24 + r() * 14 }; } } }
    this.nextSpawn -= dt; const far = Math.hypot(P.x, P.z), lvl = Math.min(3, far / 420 + this.story.moulds.length * .5 + this.night * .5); if (this.nextSpawn < 0 && this.count.launch > 0 && !this.building) { this.nextSpawn = 34 - lvl * 6 + r() * 16; const cap = 1 + Math.floor(lvl); if (bad < cap && far > 70) for (let i = 0; i < 1 + (lvl > 1.4 && r.chance(.5)); i++) this.raider(lvl, r); }
    for (const t of this.story.threads) if (t.type === 'raid' && !t.rig?.alive && Math.hypot(t.x - P.x, t.z - P.z) < 125 && W.chunk(Math.floor(t.x) >> 4, Math.floor(t.z) >> 4)?.mesh) { const g = this.raider(lvl + .6, r, t.x, t.z); g.name = t.foe + "'s " + g.name; g.thread = t; t.rig = g; }
  }
  raider(lvl, r, x, z) { const P = this.player.pos; if (x === undefined) { const a = r() * 6.28; x = P.x + Math.cos(a) * 105; z = P.z + Math.sin(a) * 105; } const wet = heightAt(x, z) < SEA - 2, id = wet ? (r.chance(.5) ? 'galleon' : 'dart') : r.pick(lvl < .7 ? ['dart', 'dunebug', 'saucer', 'whirl'] : lvl < 1.8 ? ['dart', 'jaw', 'brute', 'saucer', 'whirl', 'siege'] : ['bastion', 'brute', 'jaw', 'dart', 'bastion']), k = makeKit(id, (r() * 1e9) | 0, [0, 11, 15]), g = this.addRig(k, V(x, (Math.max(SEA, this.world.topAt(x, z)) + (k.kind === 'air' ? 20 : 3)) * H, z), r() * 6, 'raider'); g.driver = { npc: 1 }; g.ai = { hunt: 1, t: r() * 5, skill: .5 + lvl * .2 }; if (k.kind === 'land') for (let i = 0; i < 1 + (lvl > 1); i++) this.addFoe(x + 3 + i * 3, z + 4); return g; }
  addFoe(x, z, y) { const m = { foe: 1, team: 'raider', pos: V(x, y ?? (this.world.topAt(x, z) + 1) * H, z), vel: V(), hp: 24, man: person(lookOf(1, 'foe')), yaw: 0, cd: 2, r2: Math.random() * 6 }; this.view.scene.add(m.man.g); this.foes.push(m); return m; }
  drive(g, dt) {                           // city traffic keeps to its lanes
    const k = g.kin, W = this.world; let cap = k.max; const at = (u, l) => k.ax === 'x' ? V(u, 0, l * LOT + 4) : V(l * LOT + 4, 0, u), p = at(k.u, k.line); for (const o of [...this.rigs, { body: { p: this.player.rig ? this.player.rig.body.p : this.player.pos }, rad: 1, me: 1 }]) { if (o === g || (o.me && this.player.rig)) continue; const du = ((k.ax === 'x' ? o.body.p.x : o.body.p.z) - k.u) * k.dir, dl = Math.abs(k.ax === 'x' ? o.body.p.z - p.z : o.body.p.x - p.x); if (du > 0 && du < 7 + g.rad + o.rad && dl < 4 && Math.abs(o.body.p.y - g.body.p.y) < 5) cap = 0; } k.v += clamp(cap - k.v, -22 * dt, 7 * dt); const pu = k.u; k.u += k.v * k.dir * dt;
    const c = Math.floor((pu - 4) / LOT), c2 = Math.floor((k.u - 4) / LOT); if (c !== c2) { const cross = Math.max(c, c2), nx = k.ax === 'x' ? cross + k.dir : k.line, nz = k.ax === 'x' ? k.line : cross + k.dir, lot = W.lot(k.dir > 0 ? (k.ax === 'x' ? cross : k.line) : nx, k.dir > 0 ? (k.ax === 'x' ? k.line : cross) : nz), end = lot.T.k !== 'city' || !lot.kind; if (end || Math.random() < .35) { const ol = k.line; k.ax = k.ax === 'x' ? 'z' : 'x'; k.line = cross; k.dir = ((cross % 2) + 2) % 2 ? 1 : -1; k.u = ol * LOT + 4; const t = k.ax === 'x' ? W.lot(k.dir > 0 ? ol : ol - 1, cross) : W.lot(cross, k.dir > 0 ? ol : ol - 1); if (end && (t.T.k !== 'city' || !t.kind)) { g.kin = null; g.driver = null; return; } } }
    const q = at(k.u, k.line), want = k.ax === 'x' ? (k.dir > 0 ? Math.PI / 2 : -Math.PI / 2) : (k.dir > 0 ? 0 : Math.PI); k.yaw = k.yaw === undefined ? want : k.yaw + angDiff(k.yaw, want) * Math.min(1, dt * 5); const gy = 35 * H - g.lo.y; g.body.p.set(q.x, gy, q.z); g.body.q.setFromAxisAngle(UP, k.yaw); g.body.v.set(Math.sin(k.yaw) * k.v, 0, Math.cos(k.yaw) * k.v);
  }
  pilot(g, dt) {
    if (g.kin) { this.drive(g, dt); return; } const a = g.ai, t = g.ctl, p = g.body.p, P = this.player; if (!a || !g.driver) return; a.t -= dt; let tgt = null; if (g.team !== 'folk') { let bd = g.vault ? 60 : 150; for (const o of this.rigs) if (o.team === 'folk' && o.alive && o.driver) { const d = o.body.p.distanceTo(p) * (o.driver === P ? .55 : 1); if (d < bd) { bd = d; tgt = o.body.p; } } if (!P.rig && !P.dead) { const d = P.pos.distanceTo(p) * .7; if (d < bd) tgt = tmp.copy(P.pos).setY(P.pos.y + 1.3).clone(); } } else if (g.angry > 0 || (g.s.guns.length && !g.mine)) { let bd = 75; for (const o of this.rigs) if (o.team !== 'folk' && o.alive) { const d = o.body.p.distanceTo(p); if (d < bd) { bd = d; tgt = o.body.p; } } if (!tgt && g.angry > 0 && g.lastHit?.driver === P) tgt = P.rig?.body.p; }
    const ground = this.world.topAt(p.x, p.z) * H, f = g.fwd(tm2).clone(), ah = this.world.topAt(p.x + f.x * 22, p.z + f.z * 22) * H, base = Math.max(ground, ah, SEA * H); if (a.t < 0) { a.t = 3 + Math.random() * 4; a.off = (Math.random() - .5) * 2.4; a.wy = Math.random() * 6.28; }
    if (tgt) { const dx = tgt.x - p.x, dz = tgt.z - p.z, d = Math.hypot(dx, dz), want = Math.atan2(dx, dz), near = d < (g.flying ? 26 : 12); a.brk = near && g.flying ? 1.6 : (a.brk || 0) - dt; t.yaw = a.brk > 0 ? want + a.off : want; const err = angDiff(g.yaw(), t.yaw); t.steer = clamp(err * 2, -1, 1); t.thr = a.rev > 0 ? -1 : near && !g.flying && !g.s.blade ? (d < 9 ? -.6 : .1) : a.brk > 0 ? 1 : .75; t.pitch = clamp(Math.atan2(tgt.y - p.y, d), -.7, .5) * (a.brk > 0 ? 0 : 1); if (g.s.lift + g.s.wing > 0) t.lift = clamp((Math.max(tgt.y + 5 + (a.off || 0) * 3, base + 7) - p.y) * .14, -1, 1); g.aim = tgt.clone().addScaledVector(P.rig && tgt === P.rig.body.p ? P.rig.body.v : V(), d / 110).add(V((Math.random() - .5), (Math.random() - .5), (Math.random() - .5)).multiplyScalar(d * .07)); const e2 = angDiff(g.yaw(), want); a.burst = (a.burst || 0) - dt; if (a.burst < -1.3) a.burst = .8 + a.skill; t.fire = d < 85 && a.burst > 0 && (Math.abs(e2) < .55 || g.s.guns.some(q => q.d[0])); if (g.vault) t.fire = d < 55 && a.burst > 0; }
    else { t.fire = false; if (g.vault) { t.thr = 0; return; } t.yaw = a.wy || 0; t.steer = clamp(angDiff(g.yaw(), t.yaw) * 2, -1, 1); t.thr = .4; t.pitch = 0; t.lift = clamp((base + (a.alt || 26) - p.y) * .1, -1, 1); if (g.kind === 'sea' && heightAt(p.x + f.x * 16, p.z + f.z * 16) > SEA - 3) a.wy = g.yaw() + 2; }
    if (!g.flying && t.thr > 0 && g.body.v.length() < 1.2) { a.st = (a.st || 0) + dt; if (a.st > 1.4) { a.rev = 1.1; a.st = 0; } } if (a.rev > 0) a.rev -= dt;
  }
  bosses() { const m = this.story.main(); if (!m.v || this.boss?.alive) return; const P = this.player.pos; if (Math.hypot(P.x - m.v.x, P.z - m.v.z) < 32 && P.y < 32) { const g = this.addRig(makeKit('warden', hashi(m.v.x, m.v.z)), V(m.v.x - 5, (m.v.y + 5) * H, m.v.z), Math.PI / 2, 'boss'); g.name = 'Warden of ' + THEMES[m.R.t].n; g.vault = m.R.id; g.driver = { npc: 1 }; g.ai = { hunt: 1, t: 2, skill: 1.4 }; this.boss = g; for (let i = 0; i < 2; i++) this.addFoe(m.v.x - 8, m.v.z + 6 - i * 12, (m.v.y + 1) * H); this.toast(g.name, 'It has been down here a very long time. Aim for the seat'); this.sfx('boom'); } }
  // ----- you -----
  act(dt) {                                // hammer, place, shoot
    const P = this.player, I = this.input, o = this.eye, d = this.dir; P.cd = (P.cd || 0) - dt; this.crack.visible = false; if (P.dead || this.talking) return; if (P.rig) { const g = P.rig; g.ctl.fire = !!I.fire; g.aim = this.aimAt; return; }
    const from = tm2.copy(P.pos).setY(P.pos.y + 1.7).clone(), hit = this.aimHit, reach = hit && tmp.set(hit.x + .5, (hit.y + .5) * H, hit.z + .5).distanceTo(from) < 7.5;
    const part=reach && this.tool==='hammer' && !P.gs?.drill ? this.world.footprint(hit.x,hit.y,hit.z) : null;
    if (reach && this.tool !== 'gear') {
      this.crack.visible=true;
      this.crack.scale.set(part?.w??1,1,part?.l??1);
      this.crack.position.set(part?part.x+part.w/2:hit.x+.5,(hit.y+.5)*H,part?part.z+part.l/2:hit.z+.5);
    }
    if (P.gs) for (const g of P.gs.guns) g.cd -= dt;
    if (this.tool === 'gear' && P.gs?.guns.length) { if (I.fire) { P.aimT = .6; const imagMult = P.gim?.imaginationMultiplier || 1.0; for (const g of P.gs.guns) if (g.cd <= 0) { const subId = g.subClassId ?? g.parts?.[0]?.imagine?.subClassId ?? 0, spec = weaponProjectileSpec(subId, imagMult), dmg = g.dmg * spec.dmgMult, spd = g.speed * spec.speedMult; g.cd = g.every * 1.15 * spec.rateMult; const dir = this.aimAt.clone().sub(from).normalize(); if (spec.arcLift) { dir.y += spec.arcLift; dir.normalize(); } this.bolt(from.clone().addScaledVector(dir, 1.3), dir, dmg, spd, P, P.vel, spec); P.vel.addScaledVector(dir, -dmg * (subId === 6 ? .04 : .12)); this.shake = Math.max(this.shake, dmg * .003); } } }
    else if (this.tool === 'brick') { if (I.fire && P.cd < 0 && reach) { P.cd = .14; const x = hit.x + hit.n[0], y = hit.y + hit.n[1], z = hit.z + hit.n[2]; if (!this.creative && this.inv.bricks < 1) { this.sfx('no'); this.toast('Out of bricks', 'Smash something'); P.cd = .8; } else if (!this.world.get(x, y, z) && this.world.set(x, y, z, this.block)) { if (blocked(this.world, P.pos.x, P.pos.y + .02, P.pos.z, .5, 2.7)) { if (!blocked(this.world, P.pos.x, P.pos.y + H + .02, P.pos.z, .5, 2.7)) { P.pos.y += H; P.lift = -H; } else { this.world.set(x, y, z, 0); return; } } if (!this.creative) this.inv.bricks--; this.sfx('click'); P.man.act = .8; } } if (I.alt && P.cd < 0 && reach) { P.cd = .16; this.breakCell(hit.x, hit.y, hit.z); this.sfx('snap'); this.count.smash++; this.collapse([[hit.x, hit.y, hit.z]]); P.man.act = 1; } }
    else if (I.fire && P.cd < 0) { const dr = P.gs?.drill || 0; P.cd = dr ? .1 : .2; P.man.act = 1; const foe = [...this.foes, ...this.rigs].find(m => { const q = m.pos || m.body.p; return tmp.copy(q).sub(from).length() < 3.6 + (m.rad || 0) && tmp.normalize().dot(d) > .4; }); if (foe) { if (foe.pos) this.knock(foe, 12, d.clone().setY(.2)); else foe.hurt(tmp.copy(from).addScaledVector(d, 2.4).clone(), 7 + dr, 2.5, P); return; }
      if (reach) { const k = hit.x + ',' + hit.y + ',' + hit.z; if (P.mk !== k) { P.mk = k; P.mp = 0; } P.mp += 1 + dr * .7; const c = colorOf(hit.id); this.fx.burst(tmp.set(hit.x + .5 + hit.n[0] * .6, (hit.y + .5 + hit.n[1] * .6) * H, hit.z + .5 + hit.n[2] * .6), 3, new THREE.Color(c.r, c.g, c.b), 4, .4, 0, .24); const h = hardness(hit.id); if (h > 50) this.sfx('no'); else if (P.mp >= h * h * .9) { if (dr) this.carve(V(hit.x + .5, (hit.y + .5) * H, hit.z + .5), 1.3 + dr * .1, 5, P); else { this.liftBrick(hit,part); this.sfx('snap'); } P.mp = 0; } else this.sfx('click'); } }
  }
  move(dt) {
    const P = this.player, I = this.input, W = this.world, th = this.th, g = 24 * (th.g || 1); if (P.dead) { P.dead -= dt; if (P.dead <= 0) this.revive(); return; } const wet = P.rig ? P.rig.sub > .5 && W.water(P.rig.body.p.x, P.rig.body.p.y + 1.6, P.rig.body.p.z) : W.water(P.pos.x, P.pos.y + 1.9, P.pos.z), y = P.rig ? P.rig.body.p.y : P.pos.y, high = y > 155, noair = wet || high || (th.air === 0) || y < 18; this.wet = wet; this.noair = noair;
    const o2 = P.rig ? P.rig.s.o2 : P.gs?.o2 || 0; if (noair && o2 < 8) { P.air -= dt * (y < 18 && !wet ? 1.6 : 3.4) / (1 + o2 * .02); if (P.air <= 0) { P.air = 0; P.hp -= dt * 14; this.hurtT = Math.max(this.hurtT || 0, .5); if (P.hp <= 0) this.fall('You ran out of air. Add an oxygen tank'); } if (P.air < 60 && !P.told) { P.told = 1; this.toast('No air here', 'Your suit is running low. A canister near your seat, or worn on your back, fixes that'); } } else { P.air = Math.min(100, P.air + dt * 30); P.air0 = P.pos.clone(); if (P.air > 95) P.told = 0; } if (P.hp < 100) P.hp = Math.min(100, P.hp + dt * 3); if (P.gs?.shield) P.gsh = Math.min(P.gs.shield, (P.gsh || 0) + dt * 3);
    if (P.rig) {
      const R = P.rig, t = R.ctl;
      if (!R.alive) return;
      t.thr = I.z; t.steer = -I.x; t.lift = (I.jump ? 1 : 0) - (I.down ? 1 : 0); t.boost = !!I.run;
      if (R.flying) { t.yaw = P.yaw - I.x * .5; t.pitch = P.pitch; if (R.grounded > 2) t.steer = clamp(angDiff(R.yaw(), P.yaw) * 2, -1, 1) - I.x; }
      else if (R.vehicleMode === 'ground') {
        // Smooth chase-cam yaw alignment while driving + LEGO drift tire smoke when holding Space!
        const spd = Math.hypot(R.body.v.x, R.body.v.z);
        if (spd > 2.5 && Math.abs(I.z) > 0.05) {
          const rYaw = R.yaw();
          if (Number.isFinite(rYaw)) P.yaw += angDiff(P.yaw, rYaw) * Math.min(1, dt * 3.8);
        }
        if (I.jump && spd > 9 && Math.random() < 0.75) {
          this.brickFx?.emitCrashSparks(R.body.p.clone().add(V(0, -0.4, 0)), 10, 0.45);
        }
      }
      R.seatPos(P.pos);
      if (!Number.isFinite(P.pos.x) || !Number.isFinite(P.pos.y) || !Number.isFinite(P.pos.z)) P.pos.copy(R.body.p);
      P.vel.copy(R.body.v); P.man.g.visible = true; P.man.g.position.copy(P.pos); P.man.g.quaternion.copy(R.body.q); P.man.g.position.y -= .3;
      animate(P.man, dt, { speed: 0, sit: 1, pitch: P.pitch, lookYaw: clamp(angDiff(R.yaw(), P.yaw), -1, 1) });
      if (t.boost && R.boosting || Math.abs(t.thr) > .1) for (const e of R.s.engines) if (e.d[2] < 0 && Math.random() < .6) { const at = R.toWorld(e.rel); this.fx.add(1, at, R.fwd(V()).multiplyScalar(-14).add(R.body.v), .22, .45 + e.p.s[0] * .22, new THREE.Color(R.boosting ? 0x7fe8ff : 0xffa040).multiplyScalar(2.4), -.6, 0); }
      return;
    }
    const cs = Math.cos(P.yaw), sn = Math.sin(P.yaw);
    const pk = P.parkour || (P.parkour = { state: 'idle', label: '', crouch: false, autoDuck: false, crouchAmt: 0, slideT: 0, slideDir: V(0, 0, 1), coyoteT: 0, jumpBufT: 0, airJumps: 1, maxAirJumps: 1, flipT: 0, wallRunT: 0, wallSide: 0, wallNx: 0, wallNz: 0, wallTilt: 0, wallKickCd: 0, mantleT: 0, mantleFrom: V(), mantleTo: V(), vaultT: 0, pound: false, dashT: 0, dashCd: 0, dashDir: V(0, 0, 1), lastRunTap: -9, wasRun: false, wasDash: false, grappleT: 0, grappleCd: 0, grappleAt: null, wasGrapple: false, flow: 0, stuckT: 0, lastSafePos: P.pos.clone() });
    const STAND_H = P.standH || 4.55, CROUCH_H = P.crouchH || 2.15;
    P.r = pk.crouch ? 0.36 : 0.42; // Sleek real-clearance minifigure footprint — slips effortlessly through 1-stud gaps!
    P.maxStep = H * 2.15; // Automatic 2-brick step-up without ever catching knees!

    // Timers & edges
    pk.dashCd = Math.max(0, pk.dashCd - dt);
    pk.grappleCd = Math.max(0, pk.grappleCd - dt);
    pk.wallKickCd = Math.max(0, pk.wallKickCd - dt);
    pk.vaultT = Math.max(0, pk.vaultT - dt);
    pk.flipT = Math.max(0, pk.flipT - dt);
    const jumpPressed = !!I.jump && !P.held;
    if (jumpPressed) pk.jumpBufT = 0.18; else pk.jumpBufT = Math.max(0, pk.jumpBufT - dt);
    const runJustPressed = !!I.run && !pk.wasRun;
    const doubleTapRun = runJustPressed && (this.time - pk.lastRunTap) < 0.28;
    if (runJustPressed) pk.lastRunTap = this.time;
    pk.wasRun = !!I.run;
    const dashPressed = (!!I.dash && !pk.wasDash) || doubleTapRun;
    pk.wasDash = !!I.dash;
    const grapplePressed = !!I.grapple && !pk.wasGrapple;
    pk.wasGrapple = !!I.grapple;

    const L = Math.hypot(I.x, I.z) || 1, inputMag = Math.min(1, Math.hypot(I.x, I.z));
    const dirX = (sn * I.z - cs * I.x) / L, dirZ = (cs * I.z + sn * I.x) / L;
    const fwdX = sn, fwdZ = cs;

    // 1) Active Auto-Mantle interpolation (smoothly vaults up onto 2.6-5.8 stud roof lips!)
    if (pk.mantleT > 0) {
      pk.mantleT = Math.max(0, pk.mantleT - dt * 4.4);
      const t = 1 - pk.mantleT;
      const ease = t * t * (3 - 2 * t);
      P.pos.lerpVectors(pk.mantleFrom, pk.mantleTo, ease);
      P.pos.y += Math.sin(t * Math.PI) * 0.65;
      P.vel.set(fwdX * 6, 0, fwdZ * 6);
      P.ground = pk.mantleT <= 0.02;
      pk.state = 'mantle'; pk.label = 'MANTLE';
      if (pk.mantleT === 0) depenetrate(P, W, P.r, P.h);
      if (this.grappleLine) this.grappleLine.visible = false;
      P.held = I.jump;
      P.man.g.position.set(P.pos.x, P.pos.y + (P.lift || 0), P.pos.z);
      P.man.g.rotation.x = P.man.g.rotation.z = 0;
      animate(P.man, dt, { speed: 8, air: false, climb: true, crouch: 0.35, aim: false, pitch: 0, talk: false });
      return;
    }

    // 2) Master Builder Golden Stud-Chain Grapple-Zip (F key — Batman/Wyldstyle rooftop zip!)
    if (grapplePressed && pk.grappleCd <= 0 && this.dir) {
      const origin = tmp.copy(P.pos).setY(P.pos.y + (pk.crouch ? 1.5 : 3.2)).clone();
      const rayHit = W.ray(origin, this.dir, 88);
      let target = rayHit ? origin.clone().addScaledVector(this.dir, Math.max(2, rayHit.t - 0.5)) : null;
      if (!target) {
        // Also allow grappling onto any nearby flying plane or distant rig!
        let bestD = 88;
        for (const r of this.rigs) {
          if (!r.alive || r === P.rig) continue;
          const toR = tm2.copy(r.body.p).sub(origin);
          const proj = toR.dot(this.dir);
          if (proj > 4 && proj < bestD && toR.addScaledVector(this.dir, -proj).length() < r.rad + 4.5) {
            bestD = proj; target = r.body.p.clone().add(V(0, r.rad * 0.6 + 1.2, 0));
          }
        }
      }
      if (target) {
        pk.grappleAt = target;
        pk.grappleT = 1.15;
        pk.grappleCd = 0.7;
        pk.pound = false;
        pk.airJumps = pk.maxAirJumps;
        this.sfx('win', P.pos);
        this.fx.burst(target, 14, 0xffd84d, 9, 0.45, 1, 0.32, 6);
      }
    }
    if (pk.grappleT > 0 && pk.grappleAt) {
      pk.grappleT -= dt;
      const toT = tmp.copy(pk.grappleAt).sub(P.pos);
      const dist = toT.length();
      if (dist < 3.4 || pk.grappleT <= 0 || jumpPressed) {
        pk.grappleT = 0; pk.grappleAt = null;
        P.vel.y = Math.max(P.vel.y, 13.5); // Vault off top of grapple!
        if (this.grappleLine) this.grappleLine.visible = false;
      } else {
        toT.multiplyScalar(1 / dist);
        P.vel.copy(toT).multiplyScalar(38);
        P.vel.y += 4.5;
        P.ground = false;
        pk.state = 'grapple'; pk.label = 'GRAPPLE ZIP';
        if (this.grappleLine) {
          const hand = tm2.copy(P.pos).setY(P.pos.y + 2.8);
          const mid = hand.clone().lerp(pk.grappleAt, 0.5);
          this.grappleLine.visible = true;
          this.grappleLine.position.copy(mid);
          this.grappleLine.scale.set(1, dist, 1);
          this.grappleLine.quaternion.setFromUnitVectors(UP, pk.grappleAt.clone().sub(hand).normalize());
        }
      }
    } else if (this.grappleLine) {
      this.grappleLine.visible = false;
    }

    // 3) Smart Auto-Duck + Manual Crouch (C / Ctrl) — NEVER bonk your head on doorways or low roofs!
    const aheadX = P.pos.x + (inputMag > 0.05 ? dirX * 0.9 : fwdX * 0.65);
    const aheadZ = P.pos.z + (inputMag > 0.05 ? dirZ * 0.9 : fwdZ * 0.65);
    const tightAboveHere = blocked(W, P.pos.x, P.pos.y + 0.04, P.pos.z, 0.38, STAND_H) && !blocked(W, P.pos.x, P.pos.y + 0.04, P.pos.z, 0.38, CROUCH_H);
    const tightAhead = inputMag > 0.05 && blocked(W, aheadX, P.pos.y + 0.04, aheadZ, 0.38, STAND_H) && !blocked(W, aheadX, P.pos.y + 0.04, aheadZ, 0.38, CROUCH_H);
    pk.autoDuck = !!(tightAboveHere || tightAhead);
    const wantCrouch = !!(I.down || pk.autoDuck || pk.slideT > 0);
    if (wantCrouch) {
      pk.crouch = true;
      P.h = CROUCH_H;
      P.r = 0.36;
    } else if (!blocked(W, P.pos.x, P.pos.y + 0.04, P.pos.z, 0.42, STAND_H)) {
      pk.crouch = false;
      P.h = STAND_H;
      P.r = 0.42;
    } else {
      pk.crouch = true;
      pk.autoDuck = true;
      P.h = CROUCH_H;
      P.r = 0.36;
    }
    pk.crouchAmt += ((pk.crouch ? 1 : 0) - pk.crouchAmt) * Math.min(1, dt * 16);

    // 4) Power Slide (Sprint + C/Ctrl on ground) & Hero Ground-Pound (C/Ctrl while airborne!)
    const hSpeed = Math.hypot(P.vel.x, P.vel.z);
    if (I.down && P.ground && pk.slideT <= 0 && hSpeed > 11.5) {
      pk.slideT = 0.62;
      pk.slideDir.set(P.vel.x, 0, P.vel.z).normalize();
      P.vel.x = pk.slideDir.x * 29;
      P.vel.z = pk.slideDir.z * 29;
      this.sfx('click', P.pos);
      this.fx.burst(P.pos, 10, 0xffd84d, 7, 0.35, 0, 0.28, 12);
    }
    if (pk.slideT > 0) {
      pk.slideT = Math.max(0, pk.slideT - dt);
      if (!I.down && pk.slideT < 0.35 && !pk.autoDuck) pk.slideT = 0;
      if (Math.random() < 0.55) this.fx.add(0, P.pos.clone().add(V(0, 0.25, 0)), V((Math.random() - .5) * 4, 2.5, (Math.random() - .5) * 4), 0.32, 0.28, new THREE.Color(0xffd84d), 0, 8);
    }
    if (I.down && !P.ground && !P.swim && !pk.pound && pk.grappleT <= 0 && P.vel.y < 8) {
      // Only trigger Ground-Pound when meaningfully above floor (> 2.4 studs)
      const flUnder = W.topAt(P.pos.x, P.pos.z) * H;
      if (P.pos.y - flUnder > 2.4) {
        pk.pound = true;
        P.vel.x *= 0.35; P.vel.z *= 0.35;
        P.vel.y = -38;
        this.sfx('jump', P.pos);
      }
    }

    // 5) Master Builder Air-Dash / Blink Roll (V key or double-tap Shift — ground OR mid-air!)
    if (dashPressed && pk.dashCd <= 0 && pk.grappleT <= 0) {
      pk.dashT = 0.22;
      pk.dashCd = 0.82;
      pk.pound = false;
      if (inputMag > 0.1) pk.dashDir.set(dirX, 0, dirZ).normalize();
      else pk.dashDir.set(fwdX, 0, fwdZ).normalize();
      P.vel.x = pk.dashDir.x * 34;
      P.vel.z = pk.dashDir.z * 34;
      if (!P.ground) P.vel.y = Math.max(P.vel.y, 4.5);
      this.sfx('win', P.pos);
      this.fx.burst(tmp.copy(P.pos).setY(P.pos.y + 1.8), 16, 0x5fe9ff, 11, 0.4, 1, 0.34, 4);
      // Smash brittle loose/nearby bricks & push raiders during Master Builder Dash!
      for (const m of this.foes) if (m.pos.distanceTo(P.pos) < 4.5) this.knock(m, 18, pk.dashDir.clone().setY(0.35), P);
    }

    // 6) Master Builder Momentum Flow & Horizontal Movement
    if (I.run && inputMag > 0.4 && !pk.crouch && P.ground) pk.flow = Math.min(1, pk.flow + dt * 0.45);
    else if (inputMag < 0.2 || pk.crouch) pk.flow = Math.max(0, pk.flow - dt * 1.4);
    const baseSpeed = pk.crouch ? 7.4 : (I.run ? (18.5 + pk.flow * 6.5) : 11.4);
    const mx = dirX * inputMag * baseSpeed, mz = dirZ * inputMag * baseSpeed;

    if (pk.dashT > 0) {
      pk.dashT = Math.max(0, pk.dashT - dt);
      P.vel.x = pk.dashDir.x * 33;
      P.vel.z = pk.dashDir.z * 33;
      if (Math.random() < 0.8) this.fx.add(1, P.pos.clone().add(V(0, 1.8, 0)), V(0, 0.5, 0), 0.24, 0.36, new THREE.Color(0x5fe9ff).multiplyScalar(2.4), -0.5, 0);
    } else if (pk.slideT > 0) {
      const slideSpd = 18 + pk.slideT * 18;
      P.vel.x = lerp(P.vel.x, pk.slideDir.x * slideSpd + mx * 0.2, Math.min(1, dt * 8));
      P.vel.z = lerp(P.vel.z, pk.slideDir.z * slideSpd + mz * 0.2, Math.min(1, dt * 8));
    } else if (pk.grappleT <= 0) {
      const accel = P.ground ? 16 : 9.5; // Super-responsive LEGO Movie air control!
      const a = 1 - Math.exp(-dt * accel);
      P.vel.x += (mx - P.vel.x) * a;
      P.vel.z += (mz - P.vel.z) * a;
      if (pk.flow > 0.55 && P.ground && Math.random() < 0.35) {
        this.fx.add(1, P.pos.clone().add(V(0, 0.3, 0)), V(-P.vel.x * 0.15, 1.5, -P.vel.z * 0.15), 0.22, 0.22, new THREE.Color(0xffd84d).multiplyScalar(2.2), -0.4, 0);
      }
    }

    // 7) Gravity, Swim Hydro-Dash & Coyote Time
    if (pk.grappleT <= 0) P.vel.y -= (pk.pound ? g * 2.2 : g) * dt;
    P.swim = wet || W.water(P.pos.x, P.pos.y + .6, P.pos.z);
    if (P.swim) {
      pk.pound = false; pk.airJumps = pk.maxAirJumps;
      P.vel.y += g * dt * .94; P.vel.y *= Math.exp(-dt * 2.4);
      if (I.jump) P.vel.y += 34 * dt;
      if (I.down) P.vel.y -= 28 * dt;
      if (I.run) { P.vel.x *= 1.04; P.vel.z *= 1.04; }
      P.vel.x *= .975; P.vel.z *= .975;
    }

    if (P.ground) {
      pk.coyoteT = 0.18;
      pk.airJumps = pk.maxAirJumps;
      pk.wallRunT = 0;
      P.fuel = Math.min(100, P.fuel + dt * 55);
      pk.lastSafePos.copy(P.pos);
    } else {
      pk.coyoteT = Math.max(0, pk.coyoteT - dt);
    }

    // 8) Auto-Wall-Run Detection (Sprint along a vertical wall in mid-air -> Wyldstyle/Ninja Wall-Run!)
    let wallRunActive = false;
    if (!P.ground && !P.swim && pk.grappleT <= 0 && !pk.pound && pk.wallKickCd <= 0 && inputMag > 0.25 && hSpeed > 6.5) {
      const rx = -cs, rz = sn; // right vector of yaw
      const leftHit = blocked(W, P.pos.x - rx * 0.72, P.pos.y + 0.8, P.pos.z - rz * 0.72, 0.25, 2.0);
      const rightHit = blocked(W, P.pos.x + rx * 0.72, P.pos.y + 0.8, P.pos.z + rz * 0.72, 0.25, 2.0);
      if ((leftHit || rightHit) && pk.wallRunT < 1.35) {
        wallRunActive = true;
        pk.wallRunT += dt;
        pk.wallSide = rightHit ? 1 : -1;
        pk.wallNx = rightHit ? -rx : rx;
        pk.wallNz = rightHit ? -rz : rz;
        P.vel.y = Math.max(P.vel.y, -1.2); // Defy gravity along wall!
        pk.airJumps = pk.maxAirJumps; // Refreshes double-jump!
        if (Math.random() < 0.45) this.fx.add(1, P.pos.clone().add(V(pk.wallSide * rx * 0.5, 1.0, pk.wallSide * rz * 0.5)), V(0, 1.2, 0), 0.25, 0.24, new THREE.Color(0xffd84d).multiplyScalar(2.2), 0, 4);
      }
    }
    if (!wallRunActive) pk.wallSide = 0;
    pk.wallTilt += ((pk.wallSide * 0.34) - pk.wallTilt) * Math.min(1, dt * 12);

    // 9) Jumps: Ground/Coyote, Slide-Jump, Crouch Super-Jump, Wall-Kick, Master Builder Double-Jump & Jetpack!
    const jet = P.gs && P.gs.lift > 0;
    if (pk.jumpBufT > 0) {
      if (wallRunActive || (P.wall && !P.ground && pk.wallKickCd <= 0)) {
        // Explosive Wall-Kick!
        const wnx = wallRunActive ? pk.wallNx : (P.wallNx || -fwdX);
        const wnz = wallRunActive ? pk.wallNz : (P.wallNz || -fwdZ);
        P.vel.x = wnx * 16 + fwdX * 8;
        P.vel.z = wnz * 16 + fwdZ * 8;
        P.vel.y = 15.8;
        pk.wallKickCd = 0.24; pk.wallRunT = 0; pk.jumpBufT = 0; pk.flipT = 0.48;
        pk.state = 'wallkick'; pk.label = 'WALL-KICK!';
        this.sfx('jump', P.pos);
        this.fx.burst(P.pos, 12, 0xffd84d, 9, 0.38, 1, 0.3, 8);
      } else if (pk.coyoteT > 0) {
        if (pk.slideT > 0) {
          // Power Slide -> Long Super-Jump!
          P.vel.x = pk.slideDir.x * 26;
          P.vel.z = pk.slideDir.z * 26;
          P.vel.y = 16.5;
          pk.slideT = 0; pk.flipT = 0.52;
          pk.state = 'slidejump'; pk.label = 'SLIDE-JUMP!';
          this.fx.burst(P.pos, 14, 0xffd84d, 10, 0.4, 1, 0.32, 8);
        } else if (pk.crouch && !pk.autoDuck) {
          // Crouch + Space -> Batman/Emmet Super Charge-Jump (clears 3-story roofs!)
          P.vel.y = 20.5;
          pk.flipT = 0.56;
          pk.state = 'superjump'; pk.label = 'SUPER-JUMP!';
          this.fx.burst(P.pos, 18, 0x5fe9ff, 11, 0.45, 1, 0.36, 6);
        } else {
          // Crisp Hero Jump
          P.vel.y = 13.8;
        }
        P.ground = false; pk.coyoteT = 0; pk.jumpBufT = 0;
        this.sfx('jump', P.pos);
      } else if (pk.airJumps > 0 && !P.swim) {
        // Master Builder Double-Jump (with 360° somersault & gold stud ring!)
        pk.airJumps--;
        pk.pound = false;
        P.vel.y = 14.6;
        if (inputMag > 0.1) { P.vel.x = lerp(P.vel.x, mx * 1.15, 0.55); P.vel.z = lerp(P.vel.z, mz * 1.15, 0.55); }
        pk.flipT = 0.52; pk.jumpBufT = 0;
        pk.state = 'doublejump'; pk.label = 'DOUBLE-JUMP!';
        this.sfx('win', P.pos);
        for (let k = 0; k < 10; k++) {
          const ang = (k / 10) * Math.PI * 2;
          this.fx.add(1, P.pos.clone().add(V(Math.cos(ang) * 0.7, 0.2, Math.sin(ang) * 0.7)), V(Math.cos(ang) * 6, -1.5, Math.sin(ang) * 6), 0.36, 0.28, new THREE.Color(0xffd84d).multiplyScalar(2.4), -0.3, 4);
        }
      }
    } else if (I.jump && jet && P.fuel > 0 && !P.ground) {
      P.vel.y += (g + 16) * dt; P.vel.y = Math.min(P.vel.y, 15);
      P.fuel -= dt * 2600 / (60 + P.gs.fuel * 4 + P.gs.lift * .05) * .6;
      for (const e of P.gs.engines) if (Math.random() < .5) this.fx.add(1, tmp.copy(P.pos).setY(P.pos.y + .8).add(V(-sn * .6 + (Math.random() - .5) * .6, 0, -cs * .6)), V(0, -11, 0).add(P.vel), .3, .4, new THREE.Color(0xffa040).multiplyScalar(2.3), -.5, 0);
    }
    P.held = I.jump;

    // 10) Automatic Fast Wall-Climb + Sweep Physics (`walk`)
    P.climb = false;
    if (P.wall && I.z > 0 && !P.ground && !wallRunActive && pk.grappleT <= 0 && !pk.pound) {
      P.climb = true;
      P.vel.y = I.down ? -6.5 : 11.2;
      pk.airJumps = pk.maxAirJumps;
    }
    const wasAir = !P.ground;
    P.autoStepAir = pk.dashT > 0 || pk.vaultT > 0;
    walk(P, dt, W);

    // 11) Hero Ground-Pound Impact Shockwave (ZERO fall damage!)
    if (pk.pound && P.ground) {
      pk.pound = false;
      this.shake = Math.max(this.shake, 0.55);
      this.sfx('boom', P.pos);
      this.fx.burst(P.pos, 28, 0xffd84d, 14, 0.55, 1, 0.42, 16);
      this.fx.burst(P.pos, 20, 0x5fe9ff, 11, 0.45, 1, 0.34, 10);
      this.carve(P.pos.clone().add(V(0, 0.4, 0)), 3.2, 3, P, P.pos.y - H * 0.6);
      for (const m of [...this.foes, ...this.people]) {
        const d = m.pos.distanceTo(P.pos);
        if (d < 9.5) this.knock(m, m.foe ? 38 : 0, tmp.copy(m.pos).sub(P.pos).setY(0.55).normalize(), P);
      }
      this.monsters?.blast(P.pos, 10.5, 65);
      for (const l of this.loose) {
        const d = l.b.p.distanceTo(P.pos);
        if (d < 11) { l.b.asleep = false; l.b.v.addScaledVector(tmp.copy(l.b.p).sub(P.pos).setY(0.7).normalize(), (11 - d) * 2.8); }
      }
      pk.state = 'pound'; pk.label = 'HERO SLAM!';
    }

    // 12) AUTOMATIC Parkour Vault (1.2-2.6 studs) & Roof Ledge-Mantle (2.6-5.8 studs)!
    if (P.wall && inputMag > 0.2 && pk.grappleT <= 0 && !pk.pound) {
      const probeDist = 0.92;
      const px = P.pos.x + dirX * probeDist, pz = P.pos.z + dirZ * probeDist;
      let ledgeY = null;
      const baseL = Math.floor((P.pos.y + 0.05) / H);
      for (let dl = 1; dl <= 5; dl++) {
        const topY = supportAt(W, px, pz, 0.34, baseL + dl);
        if (Number.isFinite(topY) && topY > P.pos.y + 0.4 && topY <= P.pos.y + 5.8) {
          if (!blocked(W, px, topY + 0.04, pz, 0.36, CROUCH_H)) {
            ledgeY = topY;
          }
        }
      }
      if (ledgeY !== null) {
        const rise = ledgeY - P.pos.y;
        if (rise <= 2.65 && P.ground) {
          // Instant snappy Auto-Vault over fences, crates, cars & walls!
          P.pos.x = px; P.pos.z = pz; P.pos.y = ledgeY;
          P.vel.y = Math.max(P.vel.y, 7.5);
          pk.vaultT = 0.26;
          pk.state = 'vault'; pk.label = 'AUTO-VAULT';
          this.sfx('click', P.pos);
          this.fx.burst(P.pos, 8, 0xffd84d, 6, 0.3, 0, 0.25, 10);
        } else if (rise <= 5.8 && (I.z > 0.1 || !P.ground)) {
          // Smooth Automatic Ledge-Grab & Mantle onto roofs & ledges!
          pk.mantleFrom.copy(P.pos);
          pk.mantleTo.set(px, ledgeY + 0.02, pz);
          pk.mantleT = 1.0;
          pk.airJumps = pk.maxAirJumps;
          this.sfx('click', P.pos);
          this.fx.burst(pk.mantleTo, 10, 0xffd84d, 7, 0.34, 1, 0.28, 8);
        }
      } else if (P.ground && I.z > 0.25) {
        // Auto-hop boost when climbing steep terrain
        P.vel.y = Math.max(P.vel.y, 9.2);
      }
    }

    // 13) Zero-Stuck Watchdog: if player holds movement while wedged for > 0.45s, auto-free smoothly!
    const sp = Math.hypot(P.vel.x, P.vel.z);
    if (inputMag > 0.5 && sp < 0.35 && P.wall && !P.climb && pk.mantleT <= 0) {
      pk.stuckT += dt;
      if (pk.stuckT > 0.45) {
        pk.stuckT = 0;
        if (!depenetrate(P, W, 0.36, CROUCH_H)) {
          // Step cleanly upward & forward past snag
          P.pos.y += H;
          P.vel.y = 8.5;
        }
      }
    } else {
      pk.stuckT = 0;
    }

    if (P.pos.y < -5) P.pos.y = (W.topAt(P.pos.x, P.pos.z) + 2) * H;
    // Update active state label for HUD / animation
    if (pk.grappleT > 0) { pk.state = 'grapple'; pk.label = 'GRAPPLE ZIP'; }
    else if (pk.pound) { pk.state = 'pound'; pk.label = 'GROUND-POUND'; }
    else if (pk.dashT > 0) { pk.state = 'dash'; pk.label = 'AIR-DASH'; }
    else if (pk.slideT > 0) { pk.state = 'slide'; pk.label = 'POWER SLIDE'; }
    else if (wallRunActive) { pk.state = 'wallrun'; pk.label = 'WALL-RUN'; }
    else if (P.climb) { pk.state = 'climb'; pk.label = 'FREE-CLIMB'; }
    else if (pk.vaultT > 0) { pk.state = 'vault'; pk.label = 'AUTO-VAULT'; }
    else if (pk.flipT > 0) { pk.state = 'flip'; pk.label = pk.label || 'FLIP!'; }
    else if (pk.autoDuck && !I.down) { pk.state = 'autoduck'; pk.label = 'AUTO-DUCK'; }
    else if (pk.crouch) { pk.state = 'crouch'; pk.label = 'CROUCH'; }
    else if (pk.flow > 0.5 && I.run && sp > 16) { pk.state = 'flow'; pk.label = 'MASTER FLOW'; }
    else { pk.state = sp > 1.2 ? (I.run ? 'sprint' : 'walk') : 'idle'; pk.label = ''; }

    P.aimT = (P.aimT || 0) - dt; const act = P.aimT > 0 || I.fire;
    P.man.g.position.set(P.pos.x, P.pos.y + (P.lift || 0), P.pos.z);
    P.man.g.rotation.x = pk.flipT > 0 ? (1 - pk.flipT / 0.52) * Math.PI * 2 : (pk.slideT > 0 ? -0.52 : 0);
    P.man.g.rotation.z = pk.wallTilt || 0;
    if (act) face(P.man, P.yaw, dt, 16); else if (sp > .8) face(P.man, Math.atan2(P.vel.x, P.vel.z), dt, 11);
    animate(P.man, dt, { speed: sp, air: !P.ground && !P.climb && !P.swim, climb: P.climb, crouch: pk.crouchAmt, slide: pk.slideT > 0, pound: pk.pound, aim: P.aimT > 0, pitch: act ? P.pitch : 0, talk: false });
  }
  camera(dt) {
    const P = this.player, c = this.view.cam, R = P.rig, pk = P.parkour;
    const safeRad = R && Number.isFinite(R.rad) ? Math.max(1.5, R.rad) : 3.0;
    // Place vehicle camera focus cleanly ABOVE the roof so it NEVER clips inside opaque car/plane bricks (fixes blackout bug!)
    const eyeH = R ? (Math.max(R.hi?.y || 2.4, safeRad * 0.65) + 1.8) : (3.35 - (pk?.crouchAmt || 0) * 1.35 + (P.lift || 0));
    const baseDist = R ? safeRad * 1.85 + 8.5 : this.talking ? 5 : (pk?.slideT > 0 ? 7.6 : 8.6);
    const minDist = R ? Math.max(safeRad + 2.4, 5.2) : 1.0;
    const dist = clamp(baseDist + (P.camZoom || 0), minDist, R ? safeRad * 3.8 + 34 : 28);
    if (!Number.isFinite(P.yaw)) P.yaw = 0;
    if (!Number.isFinite(P.pitch)) P.pitch = -0.14;
    const d = this.dir = V(Math.sin(P.yaw) * Math.cos(P.pitch), Math.sin(P.pitch), Math.cos(P.yaw) * Math.cos(P.pitch)), side = V(-Math.cos(P.yaw), 0, Math.sin(P.yaw)), f = (R ? tmp.copy(R.body.p).setY(R.body.p.y + eyeH) : tmp.copy(P.pos).setY(P.pos.y + eyeH)).clone();
    if (!Number.isFinite(f.x) || !Number.isFinite(f.y) || !Number.isFinite(f.z)) f.set(20, 48, 20);
    if (!R) f.addScaledVector(side, 1.1); this.fc = this.fc && Number.isFinite(this.fc.x) ? this.fc.lerp(f, 1 - Math.exp(-dt * (R ? 14 : 22))) : f.clone(); if (this.fc.distanceTo(f) > 12) this.fc.copy(f);
    const back = d.clone().multiplyScalar(-1); let L = dist; const w = this.world.ray(this.fc, back, dist + .6); if (w) L = Math.max(minDist, w.t - .5);
    this.cl = (this.cl === undefined || !Number.isFinite(this.cl)) ? L : L < this.cl ? L : this.cl + (L - this.cl) * (1 - Math.exp(-dt * 5));
    c.position.copy(this.fc).addScaledVector(back, this.cl);
    if (R) {
      const camFloor = (this.world.topAt(c.position.x, c.position.z) + 1) * H + 1.2;
      if (c.position.y < camFloor) c.position.y = camFloor;
    } if (this.shake > 0) { this.shake = Math.max(0, this.shake - dt * 1.6); const s = this.shake ** 2 * 1.4; c.position.add(V((Math.random() - .5) * s, (Math.random() - .5) * s, (Math.random() - .5) * s)); } c.lookAt(tm2.copy(c.position).add(d)); P.man.g.visible = !P.dead && this.cl > 1.6; const fv = (c.aspect < 1 ? 78 : 62) + (R ? clamp(R.body.v.length() * .28, 0, 16) : (pk?.dashT > 0 || pk?.grappleT > 0 ? 11 : pk?.slideT > 0 ? 7 : P.vel.length() > 14 ? 5 + (pk?.flow || 0) * 4 : 0)); if (Math.abs(c.fov - fv) > .1) { c.fov += (fv - c.fov) * Math.min(1, dt * 5); c.updateProjectionMatrix(); }
    this.eye = c.position.clone(); const from = this.eye.clone().addScaledVector(d, this.cl * .9), h = this.aimHit = this.world.ray(from, d, 190); let t = h ? h.t : 190; this.onFoe = false; for (const g of this.rigs) if (g !== R && g.parts.length && tm2.copy(g.body.p).sub(from).cross(d).length() < g.rad + 1) { const e = this.rayRig(g, from, d, t); if (e < t) { t = e; this.onFoe = g.team !== 'folk'; } } for (const m of this.foes) { tm2.copy(m.pos).setY(m.pos.y + 1.4).sub(from); const k = tm2.dot(d); if (k > 0 && k < t && tm2.addScaledVector(d, -k).length() < 1.2) { t = k; this.onFoe = true; } } this.aimAt = from.addScaledVector(d, Math.max(6, t)); this.focus = this.cl + (R ? R.rad * .4 : 0);
  }
  rigPairs() { const L = this.rigs; for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) { const a = L[i], b = L[j]; if (!a.parts.length || !b.parts.length || (a.kin && b.kin)) continue; const d = tmp.copy(b.body.p).sub(a.body.p), l = d.length(), r = (a.rad + b.rad) * .72; if (l > r || l < .01) continue; d.multiplyScalar(1 / l); const rv = tm2.copy(a.body.v).sub(b.body.v).dot(d), m = a.s.mass + b.s.mass, ka = a.kin ? 0 : b.s.mass / m, kb = b.kin ? 0 : a.s.mass / m; a.body.asleep = b.body.asleep = false; a.body.p.addScaledVector(d, -(r - l) * ka * .5); b.body.p.addScaledVector(d, (r - l) * kb * .5); if (rv <= 0) continue; const at = a.body.p.clone().lerp(b.body.p, .5), n = d.clone(); a.body.v.addScaledVector(n, -rv * 1.2 * ka); b.body.v.addScaledVector(n, rv * 1.2 * kb); if (rv > 9 && !a.bump) { a.bump = 1; setTimeout(() => a.bump = 0, 400); this.sfx('big', at); b.hurt(at, rv * .8 * Math.min(2, a.s.mass / b.s.mass) + a.s.blade, 2.2, a); a.hurt(at, rv * .8 * Math.min(2, b.s.mass / a.s.mass) + b.s.blade, 2.2, b); } } }
  nearest() { const P = this.player; let best = null, bd = 5.2; for (const g of this.rigs) { if (!g.alive || g.team !== 'folk') continue; const d = g.body.p.distanceTo(P.pos) - g.rad; if (d < bd) { bd = d; best = { rig: g }; } } for (const m of this.people) { if (m.hidden) continue; const d = m.pos.distanceTo(P.pos); if (d < 5 && d - 1.5 < bd) { bd = d - 1.5; best = { man: m }; } } return best; }
  quests(dt) {
    const S = this.story, P = this.player, p = P.rig ? P.rig.body.p : P.pos; S.tick(); const m = S.main(); if (m.ok && S.step < 3) { S.step++; this.sfx('win'); const n = S.main(); this.toast(n.t, n.d); } else if (m.ok && S.moulds.length >= 5 && S.step < 9) { S.step = 9; this.toast('The First Forge is lit', 'Every brick in the world holds again'); this.sfx('win'); this.show = 8; this.giant = 8; this.inv.bricks += 5000; this.inv.metal += 500; this.inv.pellets += 500; S.note('the First Forge burns again, thanks to you', p.x, p.z); }
    if (this.show > 0) { this.show -= dt; if (Math.random() < .2) this.fx.boom(V(p.x + (Math.random() - .5) * 60, p.y + 20 + Math.random() * 20, p.z + (Math.random() - .5) * 60), 5); }
    for (const t of [...S.threads]) { const d = Math.hypot(t.x - p.x, t.z - p.z); if (t.type === 'build' && t.taken && P.rig && d < 26 && t.need.every(f => P.rig.s.n[f])) S.finish(t); if (t.type === 'lost' && d < 90 && t.dy === undefined) { const c = this.world.chunk(Math.floor(t.x) >> 4, Math.floor(t.z) >> 4); if (c) { t.dy = c.hm[(Math.floor(t.z) & 15) * 16 + (Math.floor(t.x) & 15)] - 4; } } if (t.type === 'lost' && t.dy !== undefined && d < 4 && Math.abs(p.y / H - t.dy) < 3.4) S.finish(t); if (t.type === 'rescue') { if (d < 90 && !t.man && this.world.chunk(Math.floor(t.x) >> 4, Math.floor(t.z) >> 4)?.mesh) { let bx = t.x, bz = t.z, by = 0; for (let i = -14; i < 15; i++) for (let j = -14; j < 15; j++) { const y = this.world.topAt(t.x + i, t.z + j); if (y > by) { by = y; bx = t.x + i; bz = t.z + j; } } t.man = person(lookOf(t.id * 977)); t.man.g.position.set(Math.floor(bx) + .5, (by + 1) * H, Math.floor(bz) + .5); this.view.scene.add(t.man.g); } if (t.man) { animate(t.man, dt, { speed: 0, wave: 1 }); if (t.man.g.position.distanceTo(P.pos) < 6) { this.view.scene.remove(t.man.g); S.finish(t); } } } }
    const tk = this.tracked(); this.beacon.visible = !!tk && tk.x !== undefined; if (this.beacon.visible) { this.beacon.position.set(tk.x, 150, tk.z); this.beacon.material.opacity = clamp(Math.hypot(tk.x - p.x, tk.z - p.z) / 200, .05, .26); this.beacon.scale.setScalar(clamp(Math.hypot(tk.x - p.x, tk.z - p.z) / 120, 1, 5)).setY(1); }
  }
  tracked() { const t = this.story.threads.find(t => t.id === this.pin); if (t) return { x: t.x, z: t.z, t: t.title, d: t.text, th: t }; return this.story.main(); }
  step(dt) {
    this.time += dt; this.day = (this.day + dt / 900) % 1; U.time.value = this.time; const P = this.player, p = P.pos; this.th = this.world.themeAt(p.x, p.z); const left = this.world.update(p.x, p.z, this.rad, 4); this.loading = left;
    if (!this._v3Spawned && this.world.chunk(1, 1)?.mesh) this.spawnV3Showcase();
    if (!this.building) { this.move(dt); if (this.fc) this.act(dt); this.nextPop -= dt; if (this.nextPop < 0) { this.nextPop = 1; this.populate(); this.spawnRigs(1); this.bosses(); } this.updatePeople(dt); for (const g of [...this.rigs]) { if (g !== P.rig && g.alive) this.pilot(g, dt); g.update(dt); } this.rigPairs(); this.updateBolts(dt); this.quests(dt); } this.mechanisms?.step(dt); this.destruction?.step(dt); this.spaceFlight?.update(dt); this.updateLoose(dt); this.updateTowers(dt); this.updatePop(dt); this.fx.update(dt); this.weatherStrike = this.brickFx?.step(dt, this.world); if (!this.building) this.camera(dt);
    const top = this.world.topAt(p.x, p.z) * H, rawDk = clamp((top - p.y - 5) / 14, 0, 1), dk = P.rig ? Math.min(0.18, rawDk) : rawDk; this.dark = this.dark === undefined ? dk : lerp(this.dark, dk, 1 - Math.exp(-dt * 3)); this.night = this.view.light(this.day, this.th, this.building ? this.building.at : p, this.dark, dt); const lamp = (P.rig ? P.rig.s.light : P.gs?.light || 0); this.view.head.position.copy(p).add(tmp.set(Math.sin(P.yaw) * 1.5, 3.4, Math.cos(P.yaw) * 1.5)); this.view.head.intensity = Math.max(this.dark, this.night * .8) * (9 + lamp * 30); this.view.head.distance = 26 + lamp * 14; this.view.updateFar(p.x, p.z, (this.rad - 1.2) * 16);
    soundscape(this, ID, SEA, H, shapes);
    const l = this.view.lens.uniforms; l.wet.value = this.wet ? this.time : 0; this.hurtT = Math.max(0, (this.hurtT || 0) - dt * 1.7); l.hurt.value = Math.max(this.hurtT * .6, P.hp < 30 && !P.dead ? .3 : 0);
  }
  draw() { this.view.draw(this.building ? this.building.dist : this.focus || 10); }
  save() { const P = this.player, e = []; for (const [k, m] of this.world.edits) e.push([k, [...m].flat()]); return { v: 1, seed: this.seed, p: P.pos.toArray(), yaw: P.yaw, inv: this.inv, day: this.day, count: this.count, giant: this.giant, custom: this.custom, step: this.story.step, moulds: this.story.moulds, done: this.story.done, gear: P.gear && P.gear.map(slim), rigs: this.rigs.filter(g => g.mine && g.alive && !g.omrZone).map(g => ({ n: g.name, k: g.kind, p: g.body.p.toArray(), y: g.yaw(), parts: g.parts.map(slim) })), e }; }
  load(s) { this.inv = s.inv; this.day = s.day; this.count = s.count; this.giant = s.giant; this.custom = s.custom || []; for (const c of this.custom) PARTS[c.id].sizes.push(c.s); Object.assign(this.story, { step: s.step, moulds: s.moulds, done: s.done }); this.player.pos.fromArray(s.p); this.player.yaw = s.yaw; for (const [k, a] of s.e) { const m = new Map(); for (let i = 0; i < a.length; i += 2) m.set(a[i], a[i + 1]); this.world.edits.set(k, m); } if (s.gear) this.wear({ parts: s.gear.map(p => ({ ...p })) }); this.saved = s.rigs; }
}
export const slim = p => {
  const o = { dat: p.dat, id: p.id, x: p.x, y: p.y, z: p.z, s: p.s, c: p.c, f: p.f, flip: p.flip || 0 };
  if (p.cat) o.cat = p.cat;
  if (typeof p.imagineRole === 'number') o.imagineRole = p.imagineRole;
  return o;
};
export function rayBox(o, d, x0, y0, z0, x1, y1, z1) {
  if (wasmReady && typeof engine.eb_ray_box === 'function') {
    const slot = wasmBuf('ray_box', Float64Array, 4);
    if (!engine.eb_ray_box(o.x, o.y, o.z, d.x, d.y, d.z, x0, y0, z0, x1, y1, z1, slot.ptr, 4)) return null;
    const out = wasmBuf('ray_box', Float64Array, 4).view;
    return [out[0], [out[1], out[2], out[3]]];
  }
  let a = -1e9, b = 1e9, n = [0, 0, 0]; for (const [k, l, h, i] of [['x', x0, x1, 0], ['y', y0, y1, 1], ['z', z0, z1, 2]]) { if (Math.abs(d[k]) < 1e-9) { if (o[k] < l || o[k] > h) return null; continue; } let t = (l - o[k]) / d[k], u = (h - o[k]) / d[k], s = -1; if (t > u) { [t, u] = [u, t]; s = 1; } if (t > a) { a = t; n = [0, 0, 0]; n[i] = s; } b = Math.min(b, u); if (a > b) return null; } return b < 0 ? null : [Math.max(0, a), n];
}
