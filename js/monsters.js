// Everbrick — 100% Real LEGO Brick-Built Monsters & Enemy Hordes Everywhere!
// Ultra-fast shared-geometry brick creatures (60-120 FPS on iPad & Desktop):
//   1. Brick Rex (Giant LEGO Dinosaur)
//   2. Lava Stone Golem (Obsidian & Molten-Core Giant)
//   3. Mega-Mech Enforcer (Armored Blaster Walker)
//   4. Brick Arachnid (Fast 6-Legged Jumping Spider)
//   5. Shadow Raider (Agile Blaster Bandit)
//   6. Sky Attack Drone (Hovering Winged Gunship — spirals & crashes in flames when shot down!)
import * as THREE from 'three';
import { H, clamp } from './util.js';
import { makeStudGeo } from './parts.js';

const _V1 = new THREE.Vector3(), _V2 = new THREE.Vector3(), _V3 = new THREE.Vector3();

// Shared low-poly studio LEGO geometries (0 redundant allocations per monster!)
const GEO_BOX = new THREE.BoxGeometry(1, 1, 1);
const GEO_STUD = makeStudGeo(8);

function makeMat(hex, emissive = 0x000000, rough = 0.28) {
  return new THREE.MeshStandardMaterial({ color: hex, roughness: rough, metalness: 0.06, emissive, emissiveIntensity: emissive ? 1.4 : 0 });
}

function addPart(parent, w, h, d, x, y, z, mat, studs = false) {
  const m = new THREE.Mesh(GEO_BOX, mat);
  m.scale.set(w, h, d);
  m.position.set(x, y, z);
  parent.add(m);
  if (studs) {
    const st = new THREE.Mesh(GEO_STUD, mat);
    st.scale.set(Math.min(w, 0.9), 0.7, Math.min(d, 0.9));
    st.position.set(x, y + h * 0.5, z);
    parent.add(st);
  }
  return m;
}

const ARCHETYPES = {
  rex:    { name: 'Brick Rex',       icon: '🦖', hp: 220, spd: 8.8,  rad: 2.8, h: 6.4, dmg: 18, ranged: false, fly: false, cols: [0x2f8f3b, 0x62b838, 0xf2cd37, 0xe84828] },
  golem:  { name: 'Lava Golem',      icon: '🗿', hp: 180, spd: 6.6,  rad: 2.5, h: 5.8, dmg: 20, ranged: false, fly: false, cols: [0x282b30, 0x454a52, 0xff5a14, 0xffb833] },
  mech:   { name: 'Mega-Mech',       icon: '🤖', hp: 150, spd: 7.4,  rad: 2.2, h: 5.4, dmg: 14, ranged: true,  fly: false, cols: [0x333c48, 0x7e8894, 0xd82828, 0x5fe9ff] },
  spider: { name: 'Brick Arachnid',  icon: '🕷️', hp: 70,  spd: 12.2, rad: 1.6, h: 2.2, dmg: 11, ranged: false, fly: false, cols: [0x1c1f24, 0x3a3f47, 0x9bff2f, 0xd82828] },
  raider: { name: 'Shadow Raider',   icon: '💀', hp: 55,  spd: 9.8,  rad: 1.2, h: 4.5, dmg: 9,  ranged: true,  fly: false, cols: [0x22262e, 0x8f221b, 0xf6b91c, 0xff3b30] },
  drone:  { name: 'Attack Drone',    icon: '🛸', hp: 45,  spd: 13.5, rad: 1.7, h: 2.2, dmg: 8,  ranged: true,  fly: true,  cols: [0x2f3640, 0x0055bf, 0xff3b30, 0x5fe9ff] },
};
const ARCH_KEYS = ['raider', 'spider', 'drone', 'mech', 'golem', 'rex'];

function buildMonsterMesh(kind) {
  const a = ARCHETYPES[kind];
  const root = new THREE.Group();
  const c0 = makeMat(a.cols[0]), c1 = makeMat(a.cols[1]), c2 = makeMat(a.cols[2], kind === 'golem' || kind === 'spider' ? a.cols[2] : 0), cEye = makeMat(a.cols[3], a.cols[3], 0.15);
  const parts = {};

  if (kind === 'rex') {
    parts.legL = addPart(root, 1.3, 2.4, 1.4,  1.1, 1.2, 0, c0, true);
    parts.legR = addPart(root, 1.3, 2.4, 1.4, -1.1, 1.2, 0, c0, true);
    parts.body = addPart(root, 2.8, 2.4, 4.2, 0, 3.3, 0, c0, true);
    addPart(root, 2.2, 0.8, 3.4, 0, 2.2, 0.2, c1);
    parts.head = new THREE.Group();
    parts.head.position.set(0, 5.2, 2.4);
    addPart(parts.head, 2.2, 1.5, 2.8, 0, 0.4, 0.6, c0, true);
    parts.jaw = addPart(parts.head, 1.9, 0.6, 2.3, 0, -0.5, 0.5, c1);
    addPart(parts.head, 0.45, 0.45, 0.3,  0.9, 0.7, 1.3, cEye);
    addPart(parts.head, 0.45, 0.45, 0.3, -0.9, 0.7, 1.3, cEye);
    root.add(parts.head);
    parts.tail = addPart(root, 1.4, 1.2, 3.6, 0, 3.2, -3.5, c0, true);
    addPart(root, 0.6, 1.1, 0.9,  1.5, 3.2, 1.5, c1);
    addPart(root, 0.6, 1.1, 0.9, -1.5, 3.2, 1.5, c1);
  } else if (kind === 'golem') {
    parts.legL = addPart(root, 1.5, 2.2, 1.5,  1.0, 1.1, 0, c0, true);
    parts.legR = addPart(root, 1.5, 2.2, 1.5, -1.0, 1.1, 0, c0, true);
    parts.body = addPart(root, 3.4, 2.8, 2.2, 0, 3.5, 0, c0, true);
    addPart(root, 1.6, 1.4, 2.35, 0, 3.5, 0.05, c2); // glowing molten lava core!
    parts.head = addPart(root, 1.8, 1.5, 1.6, 0, 5.4, 0.2, c1, true);
    addPart(root, 0.45, 0.3, 0.3,  0.45, 5.5, 1.0, cEye);
    addPart(root, 0.45, 0.3, 0.3, -0.45, 5.5, 1.0, cEye);
    parts.armL = addPart(root, 1.3, 3.2, 1.3,  2.3, 3.3, 0.3, c1, true);
    parts.armR = addPart(root, 1.3, 3.2, 1.3, -2.3, 3.3, 0.3, c1, true);
  } else if (kind === 'mech') {
    parts.legL = addPart(root, 1.1, 2.4, 1.3,  0.95, 1.2, 0, c1, true);
    parts.legR = addPart(root, 1.1, 2.4, 1.3, -0.95, 1.2, 0, c1, true);
    parts.body = addPart(root, 2.8, 2.4, 2.2, 0, 3.6, 0, c0, true);
    addPart(root, 1.6, 0.8, 0.4, 0, 4.1, 1.15, cEye);
    parts.armL = addPart(root, 0.9, 1.1, 2.6,  1.9, 3.7, 0.9, c2, true);
    parts.armR = addPart(root, 0.9, 1.1, 2.6, -1.9, 3.7, 0.9, c2, true);
    parts.head = addPart(root, 1.6, 0.9, 1.4, 0, 5.2, 0, c2, true);
  } else if (kind === 'spider') {
    parts.body = addPart(root, 2.0, 1.1, 2.8, 0, 1.2, -0.2, c0, true);
    addPart(root, 1.4, 0.8, 1.2, 0, 1.3, 1.4, c1, true);
    addPart(root, 0.35, 0.35, 0.25,  0.4, 1.45, 2.0, cEye);
    addPart(root, 0.35, 0.35, 0.25, -0.4, 1.45, 2.0, cEye);
    addPart(root, 0.8, 0.35, 1.4, 0, 1.85, -0.3, c2);
    parts.legs = [];
    for (let i = 0; i < 6; i++) {
      const side = i < 3 ? 1 : -1, idx = i % 3;
      const leg = addPart(root, 1.8, 0.35, 0.35, side * 1.6, 0.8, (idx - 1) * 0.95, c1);
      leg.rotation.z = -side * 0.42;
      parts.legs.push(leg);
    }
  } else if (kind === 'drone') {
    parts.body = addPart(root, 2.2, 0.9, 2.2, 0, 0, 0, c0, true);
    addPart(root, 4.6, 0.32, 1.2, 0, 0.15, -0.2, c1, true);
    addPart(root, 0.9, 0.55, 0.4, 0, 0, 1.15, cEye);
    parts.wingL = addPart(root, 0.6, 0.3, 1.6,  1.8, -0.2, 0.4, c2);
    parts.wingR = addPart(root, 0.6, 0.3, 1.6, -1.8, -0.2, 0.4, c2);
  } else {
    // Shadow Raider Minifig
    parts.legL = addPart(root, 0.72, 1.7, 0.8,  0.42, 0.85, 0, c0);
    parts.legR = addPart(root, 0.72, 1.7, 0.8, -0.42, 0.85, 0, c0);
    parts.body = addPart(root, 1.5, 1.6, 0.9, 0, 2.5, 0, c1, true);
    parts.head = addPart(root, 1.1, 1.1, 1.1, 0, 3.85, 0, c2, true);
    addPart(root, 0.85, 0.3, 0.25, 0, 3.9, 0.56, cEye);
    parts.armL = addPart(root, 0.45, 1.3, 0.45,  0.98, 2.55, 0.2, c0);
    parts.armR = addPart(root, 0.45, 1.3, 1.25, -0.98, 2.65, 0.55, c0);
  }
  return { root, parts, mats: [c0, c1, c2, cEye] };
}

export class MonsterWorld {
  constructor(game) {
    this.game = game;
    this.list = [];
    this.kills = 0;
    this.spawnTimer = 1.2;
    this.maxActive = game.view?.isMobile ? 12 : 18;
  }

  spawnOne(kind, x, z, yOverride = null) {
    const W = this.game.world;
    const arch = ARCHETYPES[kind] || ARCHETYPES.raider;
    const gy = yOverride !== null ? yOverride : ((W.topAt(x, z) + 1) * H + (arch.fly ? 12 + Math.random() * 10 : 0.2));
    const vis = buildMonsterMesh(kind);
    vis.root.position.set(x, gy, z);
    this.game.view.scene.add(vis.root);
    const m = {
      kind, name: arch.name, icon: arch.icon,
      hp: arch.hp, maxHp: arch.hp, spd: arch.spd, rad: arch.rad, h: arch.h, dmg: arch.dmg,
      ranged: arch.ranged, fly: arch.fly, cols: arch.cols,
      pos: new THREE.Vector3(x, gy, z), vel: new THREE.Vector3(),
      yaw: Math.random() * 6.28, t: Math.random() * 10, cd: 1.0 + Math.random() * 1.5,
      hitFlash: 0, dying: 0, vis,
    };
    this.list.push(m);
    return m;
  }

  spawnHorde(centerPos, count = 8, includeBoss = true) {
    const spawned = [];
    for (let i = 0; i < count; i++) {
      const a = (i / count) * 6.283 + Math.random() * 0.4;
      const dist = 22 + Math.random() * 26;
      const x = centerPos.x + Math.cos(a) * dist;
      const z = centerPos.z + Math.sin(a) * dist;
      const kind = (i === 0 && includeBoss) ? (Math.random() < 0.5 ? 'rex' : 'golem') : ARCH_KEYS[(Math.random() * ARCH_KEYS.length) | 0];
      spawned.push(this.spawnOne(kind, x, z));
    }
    this.game.toast('👾 Monster Horde Incoming!', `${spawned.length} LEGO Monsters & Bosses spotted nearby — grab your Pistols & Guns!`);
    this.game.sfx('boom', centerPos, 0.7);
    return spawned;
  }

  damage(m, dmg, impulseDir = null) {
    if (!m || m.hp <= 0) return false;
    m.hp -= dmg;
    m.hitFlash = 0.14;
    if (impulseDir) {
      m.vel.addScaledVector(impulseDir, Math.min(18, 4 + dmg * 0.22));
      if (!m.fly) m.vel.y = Math.max(m.vel.y, 5.5);
    }
    // Real detaching LEGO bricks snap off the monster on EVERY shot!
    const popCount = Math.min(6, Math.max(2, Math.round(dmg / 14)));
    for (let k = 0; k < popCount; k++) {
      const hex = m.cols[k % m.cols.length];
      _V1.set(m.pos.x + (Math.random() - 0.5) * m.rad, m.pos.y + m.h * 0.55, m.pos.z + (Math.random() - 0.5) * m.rad);
      _V2.set((Math.random() - 0.5) * 14, 6 + Math.random() * 8, (Math.random() - 0.5) * 14);
      this.game.brickFx?.emitDetachedBrick(_V1, _V2, hex, 0.85);
    }
    this.game.sfx('snap', m.pos, 0.85);

    if (m.hp <= 0) {
      if (m.fly && !m.dying) {
        // Shot-down sky drone spirals down in flames trailing volumetric LEGO brick smoke!
        m.dying = 1.1;
        m.vel.y = -12;
        this.game.brickFx?.emitCrashSparks(m.pos, 18, 1.0);
        return true;
      }
      this._shatter(m);
      return true;
    }
    return true;
  }

  _shatter(m) {
    const idx = this.list.indexOf(m);
    if (idx >= 0) this.list.splice(idx, 1);
    this.game.view.scene.remove(m.vis.root);
    this.kills++;
    const center = m.pos.clone().add(new THREE.Vector3(0, m.h * 0.45, 0));
    this.game.brickFx?.emitLegoExplosion(center, Math.max(2.6, m.rad * 1.4), m.maxHp >= 150 ? 1.15 : 0.78, m.cols);
    // Drop collectible golden studs / bricks!
    const drops = m.maxHp >= 150 ? 6 : 3;
    for (let k = 0; k < drops; k++) {
      this.game.brickAt(
        center.clone().add(new THREE.Vector3((Math.random() - 0.5) * 2, 0.8, (Math.random() - 0.5) * 2)),
        new THREE.Color(0xf6b91c), [0.65, 0.65, 0.65],
        new THREE.Vector3((Math.random() - 0.5) * 9, 7 + Math.random() * 5, (Math.random() - 0.5) * 9),
        m.maxHp >= 150 ? 12 : 4, k === 0 && m.maxHp >= 150 ? 'metal' : 'bricks'
      );
    }
    this.game.sfx(m.maxHp >= 150 ? 'boom' : 'win', center, 0.9);
    if (m.maxHp >= 150) {
      this.game.toast(`${m.icon} ${m.name} Shattered!`, `Boss defeated! Total Monsters Shattered: ${this.kills}`);
    }
  }

  // Hit check for projectiles (Pistols, Shotgun, Minigun, Rockets, Flamethrower)
  hitPoint(pos, radius, dmg, dir) {
    for (const m of [...this.list]) {
      if (m.dying > 0) continue;
      const dy = Math.abs(pos.y - (m.pos.y + m.h * 0.5));
      const dh = Math.hypot(pos.x - m.pos.x, pos.z - m.pos.z);
      if (dh <= m.rad + radius + 0.5 && dy <= m.h * 0.65 + radius + 0.6) {
        this.damage(m, dmg, dir);
        return m;
      }
    }
    return null;
  }

  // Hit check for instant hitscan beams (Railgun, Sniper, Laser, Cryo)
  hitRay(origin, dir, maxDist, dmg) {
    let best = null, bestT = maxDist;
    for (const m of this.list) {
      if (m.dying > 0) continue;
      _V1.set(m.pos.x, m.pos.y + m.h * 0.5, m.pos.z).sub(origin);
      const t = _V1.dot(dir);
      if (t <= 0 || t > bestT) continue;
      const perp = _V1.addScaledVector(dir, -t).length();
      if (perp <= m.rad + 0.9) { bestT = t; best = m; }
    }
    if (best) {
      this.damage(best, dmg, dir);
      return { monster: best, t: bestT, point: origin.clone().addScaledVector(dir, bestT) };
    }
    return null;
  }

  // Radial explosion / Ground-Pound / Plasma-Blade sweep check!
  blast(center, radius, dmg) {
    let hits = 0;
    for (const m of [...this.list]) {
      if (m.dying > 0) continue;
      const d = _V1.set(m.pos.x - center.x, (m.pos.y + m.h * 0.4) - center.y, m.pos.z - center.z).length();
      if (d < radius + m.rad) {
        const falloff = 1 - clamp(d / (radius + m.rad + 1), 0, 0.75);
        this.damage(m, dmg * falloff, _V1.normalize().clone());
        hits++;
      }
    }
    return hits;
  }

  step(dt) {
    const P = this.game.player, W = this.game.world;
    const tgtPos = P.rig ? P.rig.body.p : P.pos;

    // Continuously populate monsters & enemies EVERYWHERE around the player!
    this.spawnTimer -= dt;
    if (this.spawnTimer <= 0 && !this.game.building && this.list.length < this.maxActive) {
      this.spawnTimer = this.list.length < 6 ? 1.4 : 3.2;
      const a = Math.random() * 6.283;
      const dist = 28 + Math.random() * 54;
      const sx = tgtPos.x + Math.cos(a) * dist;
      const sz = tgtPos.z + Math.sin(a) * dist;
      if (W.chunk(Math.floor(sx) >> 4, Math.floor(sz) >> 4)?.mesh) {
        const r = Math.random();
        const kind = r < 0.25 ? 'raider' : r < 0.48 ? 'spider' : r < 0.68 ? 'drone' : r < 0.82 ? 'mech' : r < 0.92 ? 'golem' : 'rex';
        this.spawnOne(kind, sx, sz);
      }
    }

    for (const m of [...this.list]) {
      m.t += dt;
      // Dying drone spiraling down in flames!
      if (m.dying > 0) {
        m.dying -= dt;
        m.vel.y -= 18 * dt;
        m.pos.addScaledVector(m.vel, dt);
        m.vis.root.position.copy(m.pos);
        m.vis.root.rotation.z += dt * 11;
        m.vis.root.rotation.x += dt * 7;
        this.game.brickFx?.emitDamageTrail(m.pos, m.vel, 1.0);
        const floorY = (W.topAt(m.pos.x, m.pos.z) + 1) * H;
        if (m.dying <= 0 || m.pos.y <= floorY + 0.5) this._shatter(m);
        continue;
      }

      // Despawn far-away monsters so active action always clusters around the player
      const dx = tgtPos.x - m.pos.x, dz = tgtPos.z - m.pos.z;
      const dist = Math.hypot(dx, dz);
      if (dist > 145) {
        this.game.view.scene.remove(m.vis.root);
        this.list.splice(this.list.indexOf(m), 1);
        continue;
      }

      // Hit flash visual feedback
      if (m.hitFlash > 0) {
        m.hitFlash = Math.max(0, m.hitFlash - dt);
        const flash = m.hitFlash > 0 ? 1.5 : 0;
        m.vis.mats[0].emissive.setHex(flash ? 0xffffff : 0x000000);
        m.vis.mats[0].emissiveIntensity = flash;
      }

      // AI chase, strafe, leap, and ranged firing
      const wantYaw = Math.atan2(dx, dz);
      m.yaw = wantYaw;
      const engageDist = m.ranged ? 22 : (m.rad + 1.8);
      const moveSpd = P.dead ? 0 : (dist > engageDist ? m.spd : (m.ranged && dist < 11 ? -m.spd * 0.45 : 0));
      const strafe = m.ranged ? Math.sin(m.t * 1.9) * 3.5 : 0;
      const desiredVx = Math.sin(m.yaw) * moveSpd + Math.cos(m.yaw) * strafe;
      const desiredVz = Math.cos(m.yaw) * moveSpd - Math.sin(m.yaw) * strafe;
      m.vel.x += (desiredVx - m.vel.x) * Math.min(1, dt * 6);
      m.vel.z += (desiredVz - m.vel.z) * Math.min(1, dt * 6);

      const groundY = (W.topAt(m.pos.x, m.pos.z) + 1) * H;
      if (m.fly) {
        const targetY = Math.max(groundY + 10, tgtPos.y + 8) + Math.sin(m.t * 2.6) * 2.2;
        m.vel.y += (clamp(targetY - m.pos.y, -12, 12) * 1.8 - m.vel.y) * Math.min(1, dt * 4);
      } else {
        m.vel.y -= 24 * dt;
        // Spider / Rex lunge leap!
        if ((m.kind === 'spider' || m.kind === 'rex') && dist < 18 && dist > 6 && m.pos.y <= groundY + 0.3 && Math.random() < dt * 0.65) {
          m.vel.y = m.kind === 'spider' ? 12 : 9.5;
          m.vel.x += Math.sin(m.yaw) * 8;
          m.vel.z += Math.cos(m.yaw) * 8;
        }
      }

      m.pos.addScaledVector(m.vel, dt);
      const newGroundY = (W.topAt(m.pos.x, m.pos.z) + 1) * H;
      if (!m.fly && m.pos.y < newGroundY) {
        m.pos.y = newGroundY;
        if (m.vel.y < 0) m.vel.y = 0;
      }

      // Lava Golem ambient glowing ember sparks!
      if (m.kind === 'golem' && Math.random() < 0.14) {
        this.game.brickFx?.emitDamageTrail(m.pos, m.vel, 0.35);
      }

      // Vehicle ramming crushes monsters!
      if (P.rig && P.rig.alive && dist < P.rig.rad + m.rad + 1.0 && P.rig.body.v.length() > 8) {
        this.damage(m, P.rig.body.v.length() * 3.2, P.rig.body.v.clone().normalize());
        continue;
      }

      // Combat attacks (Melee chomp/slam OR Ranged blaster bolts!)
      m.cd -= dt;
      if (m.cd <= 0 && !P.dead) {
        if (!m.ranged && dist < m.rad + 2.8 && Math.abs(tgtPos.y - m.pos.y) < m.h + 2) {
          m.cd = 1.25;
          if (P.rig) P.rig.hurt(m.pos, m.dmg, 2.0, null);
          else this.game.hurtMe(m.dmg * 0.55);
          this.game.sfx('snap', m.pos, 0.8);
        } else if (m.ranged && dist < 54) {
          m.cd = m.kind === 'mech' ? 1.5 : 1.9 + Math.random() * 0.8;
          const orig = m.pos.clone().add(new THREE.Vector3(0, m.h * 0.65, 0));
          const aimTgt = tgtPos.clone().add(new THREE.Vector3((Math.random() - 0.5) * 2.5, 1.8, (Math.random() - 0.5) * 2.5));
          const dir = aimTgt.sub(orig).normalize();
          this.game.bolt(orig.addScaledVector(dir, 1.4), dir, m.dmg, 58, { team: 'raider' });
        }
      }

      // Procedural LEGO animation (stomping legs, chomping jaw, swinging tail, scuttling spider legs, banking drone)
      m.vis.root.position.copy(m.pos);
      m.vis.root.rotation.set(0, m.yaw, 0);
      const sp = Math.hypot(m.vel.x, m.vel.z);
      const sw = Math.sin(m.t * (m.kind === 'spider' ? 14 : 7.5)) * Math.min(1, sp / 6);
      const p = m.vis.parts;
      if (p.legL) p.legL.rotation.x = sw * 0.55;
      if (p.legR) p.legR.rotation.x = -sw * 0.55;
      if (p.armL) p.armL.rotation.x = -sw * 0.45;
      if (p.armR && !m.ranged) p.armR.rotation.x = sw * 0.45;
      if (p.tail) p.tail.rotation.y = Math.sin(m.t * 4.5) * 0.35;
      if (p.jaw) p.jaw.rotation.x = 0.15 + Math.abs(Math.sin(m.t * 5.2)) * 0.35;
      if (p.legs) p.legs.forEach((lg, i) => { lg.rotation.y = Math.sin(m.t * 16 + i * 1.4) * 0.32; });
      if (m.fly) m.vis.root.rotation.z = Math.sin(m.t * 3.1) * 0.18;
    }
  }
}
