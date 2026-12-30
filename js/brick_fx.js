// The simulation keeps sub-stud momentum. Only the 15 Hz exposures reach the GPU.
import * as THREE from 'three';
import { H, PL } from './util.js';
import { makeStudGeo } from './parts.js';
import { finishWorldContacts } from './contacts.js';

const STEP_HZ = 15, DT = 1 / STEP_HZ, TURN = Math.PI / 2;
const FLAME = 1, SPARK = 2, SOOT = 3, FRONT = 5, DUST = 6, LAVA = 7, RAIN = 8;
const YELLOW = 0, ORANGE = 1, RED = 2, DARK = 3, LIGHT = 4, WHITE = 5, CLEAR = 6, BLUE = 7;
const palette = [0xffda28, 0xff8200, 0xf23716, 0x565b60, 0xa0a5a9, 0xfcfcfa, 0xe7f5ff, 0x68c3ef]
  .map(hex => new THREE.Color(hex));
const fragments = [0xc91a09, 0xf2cd37, 0x0055bf, 0x6c6e68, 0xa0a5a9, 0x1b2a34];
const unitColor = new THREE.Color();
const cos = [1, 0, -1, 0], sin = [0, 1, 0, -1];

function mergeBufferGeos(geos) {
  let vTot = 0, iTot = 0;
  for (const g of geos) {
    vTot += g.attributes.position.count;
    iTot += g.index ? g.index.count : g.attributes.position.count;
  }
  const pos = new Float32Array(vTot * 3), nrm = new Float32Array(vTot * 3), idx = new Uint32Array(iTot);
  let vo = 0, io = 0;
  for (const g of geos) {
    const p = g.attributes.position.array, n = g.attributes.normal.array, vc = g.attributes.position.count;
    pos.set(p, vo * 3); nrm.set(n, vo * 3);
    if (g.index) { const ix = g.index.array; for (let k = 0; k < ix.length; k++) idx[io++] = ix[k] + vo; }
    else { for (let k = 0; k < vc; k++) idx[io++] = k + vo; }
    vo += vc;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
  out.setIndex(new THREE.BufferAttribute(idx, 1));
  return out;
}

// Each puff remembers its own explosion. Evaluate the distance to the core
// across the surface in view space, so overlapping plumes light independently.
// Keep standard shadows, fog and tone mapping without adding point lights.
function shadeSmoke(shader) {
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', `#include <common>
      attribute vec4 blastCore;
      varying vec4 vBlastCore;`)
    .replace('#include <begin_vertex>', `#include <begin_vertex>
      vec3 smokePos = (instanceMatrix * vec4(position, 1.0)).xyz;
      vBlastCore = vec4(mat3(modelViewMatrix) * (blastCore.xyz - smokePos), blastCore.w);`);
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', '#include <common>\nvarying vec4 vBlastCore;')
    .replace('#include <opaque_fragment>', `
      float dCore2 = dot(vBlastCore.xyz, vBlastCore.xyz);
      vec3 toCore = vBlastCore.xyz * inversesqrt(dCore2 + 0.01);
      float smokeWrap = 0.55 + 0.45 * dot(normal, toCore);
      float smokeRim = 1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0);
      smokeRim *= smokeRim;
      float smokeRadiance = vBlastCore.w * (smokeWrap + 0.45 * smokeRim) / (1.0 + 0.045 * dCore2);
      outgoingLight += vec3(2.6, 0.42, 0.035) * smokeRadiance
                     + vec3(0.11, 0.13, 0.15) * smokeRim * (0.25 + diffuseColor.g);
      #include <opaque_fragment>`);
}

function instances(geo, mat, cap) {
  const mesh = new THREE.InstancedMesh(geo, mat, cap);
  mesh.frustumCulled = false;
  mesh.count = 0;
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  // setColorAt would allocate the entire attribute on the first frame.
  mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(3 * cap), 3)
    .setUsage(THREE.DynamicDrawUsage);
  return mesh;
}

// Probe one leading slab of the swept box. Bounds are inclusive voxel indices.
function occupied(world, x0, x1, y0, y1, z0, z1, face = 0) {
  for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++)
    for (let x = x0; x <= x1; x++)
      if (world.solid(x, y, z) && (!face || !world.solid(x, y + face, z))) return true;
  return false;
}

// Sample near the impact, avoiding distant rooftops above an indoor blast.
// No supporting voxels within reach means the shock front is airborne.
function ground(world, x, y, z, reach) {
  if (!world?.solid) return y;
  const cx = Math.floor(x), cz = Math.floor(z);
  const bottom = Math.floor((y - reach) / H);
  for (let cy = Math.floor(y / H) + 1; cy >= bottom; cy--) {
    if (world.solid(cx, cy, cz)) return world.surface ? world.surface(x, cy, z) : (cy + 1) * H;
  }
  return -Infinity;
}

// Rotate one cached helix per exposure instead of evaluating trigonometry
// for every stud. Two prototypes preserve the mobile and desktop silhouettes.
function helix(spokes) {
  const x = new Float64Array(49*spokes), z = new Float64Array(49*spokes);
  const bendX = new Float64Array(49), bendZ = new Float64Array(49);
  for (let layer=0; layer<49; layer++) {
    bendX[layer] = Math.sin(-layer*.12)*layer/22;
    bendZ[layer] = Math.cos(-layer*.12)*layer/22;
    for (let k=0; k<spokes; k++) {
      const angle = k*Math.PI*2/spokes - layer*.24;
      x[layer*spokes+k] = Math.cos(angle);
      z[layer*spokes+k] = Math.sin(angle);
    }
  }
  return {x,z,bendX,bendZ,spokes};
}
const narrowHelix = helix(5), wideHelix = helix(8);

// Fixed parts with bottom-centre origins. The cone and plate share a draw,
// selecting one of two complete sets of vertices, never deforming either.
function stud() {
  return mergeBufferGeos([new THREE.CylinderGeometry(.485, .485, PL, 12).translate(0, PL / 2, 0),
    makeStudGeo(10).translate(0, PL, 0)]);
}
function square(h) {
  return mergeBufferGeos([new THREE.BoxGeometry(.98, h, .98).translate(0, h / 2, 0),
    makeStudGeo(8).translate(0, h, 0)]);
}
function flameParts() {
  const cone = mergeBufferGeos([new THREE.CylinderGeometry(.305, .485, H, 10).translate(0, H / 2, 0),
    makeStudGeo(10).translate(0, H, 0)]);
  const geo = mergeBufferGeos([cone, square(PL)]);
  const part = new Float32Array(geo.attributes.position.count);
  part.fill(1, cone.attributes.position.count);
  geo.setAttribute('part', new THREE.BufferAttribute(part, 1));
  return geo;
}

function writePose(m, i, x, y, z, q) {
  const a = i * 16;
  m[a] = m[a + 10] = cos[q];
  m[a + 2] = -sin[q]; m[a + 8] = sin[q];
  m[a + 12] = x; m[a + 13] = y; m[a + 14] = z;
}

// Dense output batches are independent of particle lifetime. A part/colour
// swap never loses the age, velocity or remaining travel of the original stud.
class Batch {
  constructor(scene, geo, mat, cap, name) {
    this.cap = cap;
    this.mesh = instances(geo, mat, cap);
    this.ranges = [{start:0,count:0},{start:0,count:0},{start:0,count:0},{start:0,count:0}];
    this.mesh.name = name;
    this.mesh.visible = false;
    scene.add(this.mesh);
    this.activeCount = this.used = 0;
    for (const key of ['px','py','pz','rx','ry','rz','vx','vy','vz']) this[key] = new Float64Array(cap);
    this.stage = new Uint8Array(cap);
    this.variant = new THREE.InstancedBufferAttribute(new Float32Array(cap), 1).setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('variant', this.variant);
    this.core = null;
  }

  put(x, p, z, q, stage, variant, heat, cx, cy, cz) {
    const i = this.used++;
    const y = p * PL, c = palette[stage], col = this.mesh.instanceColor.array;
    this.px[i] = x; this.py[i] = y; this.pz[i] = z; this.ry[i] = q * TURN;
    this.stage[i] = stage;
    this.variant.array[i] = variant;
    writePose(this.mesh.instanceMatrix.array, i, x, y, z, q);
    const gain = stage <= RED ? 1.65 : 1;
    col[3*i] = c.r * gain; col[3*i+1] = c.g * gain; col[3*i+2] = c.b * gain;
    if (this.core) {
      const core = this.core.array, j = 4*i;
      core[j] = cx; core[j+1] = cy; core[j+2] = cz; core[j+3] = heat;
    }
  }

  upload(attr,index) {
    const range = this.ranges[index];
    range.count = this.used * attr.itemSize;
    attr.updateRanges[0] = range;
    attr.needsUpdate = true;
  }

  commit() {
    this.mesh.visible = !!this.used;
    this.mesh.count = this.activeCount = this.used;
    if (this.used) {
      this.upload(this.mesh.instanceMatrix,0);
      this.upload(this.mesh.instanceColor,1);
      if (this.core) this.upload(this.core,2);
      else this.upload(this.variant,3);
    }
  }
}

class Debris {
  constructor(scene, cap) {
    this.cap = cap;
    this.mesh = instances(square(H), new THREE.MeshStandardMaterial({ roughness: .27 }), cap);
    this.mesh.name = '3005';
    this.mesh.visible = false;
    scene.add(this.mesh);
    this.frame = this.activeCount = this.used = 0;
    this.alive = new Uint8Array(cap);
    this.asleep = new Uint8Array(cap);
    for (const key of ['px','py','pz','rx','ry','rz','vx','vy','vz','wy']) this[key] = new Float64Array(cap);
  }

  add(x, y, z, vx, vy, vz, color) {
    if (this.used === this.cap) this.growDebris();
    const i = this.used++;
    this.alive[i] = 1;
    this.px[i] = x; this.py[i] = y; this.pz[i] = z;
    this.vx[i] = vx; this.vy[i] = vy; this.vz[i] = vz;
    this.wy[i] = Math.random() * 14 - 7;
    this.mesh.setColorAt(i, unitColor.setHex(color));
    this.mesh.instanceColor.needsUpdate = true;
  }

  // Only actual detachments can grow storage. Preserve the rendered transforms
  // of sleepers and retire the old instance buffers outside the step loop.
  growDebris() {
    const cap = this.cap * 2;
    for (const key of Object.keys(this)) {
      const old = this[key];
      if (!ArrayBuffer.isView(old)) continue;
      this[key] = new old.constructor(cap);
      this[key].set(old);
    }
    const old = this.mesh, mesh = instances(old.geometry, old.material, cap);
    mesh.instanceMatrix.array.set(old.instanceMatrix.array);
    mesh.instanceColor.array.set(old.instanceColor.array);
    mesh.count = old.count;
    old.parent?.add(mesh);
    old.removeFromParent();
    old.dispose();
    this.mesh = mesh;
    this.cap = cap;
  }

  // Swept slabs stop fast fragments tunnelling through floors and walls.
  // Physics uses centre coordinates. Only the displayed base is quantized.
  stepDebris(dt, world, wind) {
    const solid = world?.solid, half = H / 2, eps = .0001;
    const drag = Math.exp(-.15 * dt);
    this.frame = (this.frame + 1) & 7;
    let moved = false;
    for (let i = 0; i < this.used; i++) {
      let x = this.px[i], y = this.py[i], z = this.pz[i];
      const dx = x - wind.x, dz = z - wind.z;
      const lift = wind.left > 0 && y < wind.y + 21 && y > wind.y - 3 &&
        dx*dx + dz*dz < wind.radius * wind.radius;
      if (this.asleep[i] && !lift) {
        if (!solid || (i & 7) !== this.frame) continue;
        const cy = Math.floor((y - half - .002) / H);
        if (occupied(world, Math.floor(x - .49), Math.floor(x + .49), cy, cy,
          Math.floor(z - .49), Math.floor(z + .49), 1)) continue;
      }
      this.asleep[i] = 0;
      moved = true;
      let vx = this.vx[i] * drag, vy = (this.vy[i] - 24 * dt) * drag, vz = this.vz[i] * drag;
      if (lift) {
        vx += (-dz * 2 - dx - vx) * .32;
        vz += (dx * 2 - dz - vz) * .32;
        vy = Math.min(13, Math.max(4, vy + 3));
        this.wy[i] = 10;
      }
      const steps = Math.max(1, Math.ceil(Math.max(Math.abs(vx), Math.abs(vy), Math.abs(vz)) * dt / .45));
      const h = dt / steps;
      for (let k = 0; k < steps; k++) {
        this.ry[i] += this.wy[i] * h;
        y += vy * h;
        if (!solid) { x += vx * h; z += vz * h; continue; }

        const x0 = Math.floor(x - .49), x1 = Math.floor(x + .49);
        const z0 = Math.floor(z - .49), z1 = Math.floor(z + .49);
        const low = Math.floor((y - half) / H), high = Math.floor((y + half + .212) / H);
        if (vy > 0 && occupied(world, x0, x1, high, high, z0, z1, -1)) {
          y = high * H - half - .212 - eps;
          vy *= -.32;
        } else if (occupied(world, x0, x1, low, low, z0, z1, 1)) {
          y = (low + 1) * H + half;
          if (vy <= 0) {
            const impact = -vy;
            vy = impact < 2 ? 0 : impact * .38;
            const speed = Math.sqrt(vx*vx + vz*vz);
            const friction = Math.max(0, 1 - .55 * (impact + vy) / Math.max(.001, speed));
            vx *= friction; vz *= friction;
            this.wy[i] *= .62;
            if (vy === 0 && speed * friction < .12) {
              vx = vz = this.wy[i] = 0;
              this.asleep[i] = 1;
              break;
            }
          }
        }
        const y0 = Math.floor((y - half + eps) / H), y1 = Math.floor((y + half + .212 - eps) / H);
        x += vx * h;
        const cx = Math.floor(x + (vx > 0 ? .49 : -.49));
        if (vx && occupied(world, cx, cx, y0, y1, z0, z1)) {
          x = vx > 0 ? cx - .49 - eps : cx + 1.49 + eps;
          vx *= -.35;
        }
        z += vz * h;
        const cz = Math.floor(z + (vz > 0 ? .49 : -.49));
        if (vz && occupied(world, Math.floor(x - .49), Math.floor(x + .49), y0, y1, cz, cz)) {
          z = vz > 0 ? cz - .49 - eps : cz + 1.49 + eps;
          vz *= -.35;
        }
      }
      this.px[i] = x; this.py[i] = y; this.pz[i] = z;
      this.vx[i] = vx; this.vy[i] = vy; this.vz[i] = vz;
      writePose(this.mesh.instanceMatrix.array, i, Math.round(x), Math.round((y - half) / PL) * PL,
        Math.round(z), Math.round(this.ry[i] / TURN) & 3);
    }
    this.mesh.visible = !!this.used;
    this.mesh.count = this.activeCount = this.used;
    if (moved) this.mesh.instanceMatrix.needsUpdate = true;
  }
}

// Reuse a sparse occupancy table for all effects. A cone reserves three
// plates. Compare full coordinates so hash collisions never erase a stud.
class Grid {
  constructor() {
    this.x = new Int32Array(16384);
    this.y = new Int32Array(16384);
    this.z = new Int32Array(16384);
    this.busy = new Uint8Array(16384);
  }
  slot(x, y, z) {
    let i = (Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791)) & 16383;
    while (this.busy[i] && (this.x[i] !== x || this.y[i] !== y || this.z[i] !== z)) i = (i + 1) & 16383;
    return i;
  }
  mark(i, x, y, z) {
    this.x[i] = x; this.y[i] = y; this.z[i] = z; this.busy[i] = 1;
  }
  claim(x, y, z, tall) {
    const i = this.slot(x,y,z);
    if (this.busy[i]) return false;
    if (tall) {
      const j = this.slot(x,y+1,z), k = this.slot(x,y+2,z);
      if (this.busy[j] || this.busy[k]) return false;
      this.mark(j,x,y+1,z); this.mark(k,x,y+2,z);
    }
    this.mark(i,x,y,z);
    return true;
  }
}

class Particles {
  constructor(cap) {
    this.size = 0;
    this.cap = cap;
    this.free = new Uint16Array(cap);
    this.live = new Uint16Array(cap);
    for (let i=0; i<cap; i++) this.free[i] = i;
    for (const k of ['x','y','z','vx','vy','vz','cx','cy','cz','reach']) this[k] = new Float32Array(cap);
    this.age = new Int16Array(cap);
    this.life = new Uint16Array(cap);
    this.kind = new Uint8Array(cap);
  }
  add(kind, x, y, z, vx, vy, vz, life, delay = 0, reach = 0) {
    if (this.size === this.cap) return; // Finish existing trails before admitting new ones.
    const i = this.free[this.size];
    this.live[this.size++] = i;
    this.kind[i] = kind;
    this.cx[i] = this.x[i] = x; this.cy[i] = this.y[i] = y; this.cz[i] = this.z[i] = z;
    this.vx[i] = vx; this.vy[i] = vy; this.vz[i] = vz;
    this.age[i] = -delay; this.life[i] = life; this.reach[i] = reach;
  }
}

// Game constructs its two original particle batches immediately before
// BrickFxEngine. Keep them as input buffers for tools and NPCs that still
// use FX.add(), without drawing a second, continuously scaled plume.
function hostEffects(scene) {
  const list = scene.children;
  const hot = list?.[list.length-2], cold = list?.[list.length-1];
  if (!hot?.isInstancedMesh || !cold?.isInstancedMesh || hot.geometry !== cold.geometry ||
      !hot.material.isMeshBasicMaterial || !cold.material.isMeshPhysicalMaterial ||
      hot.geometry.type !== 'LatheGeometry' || hot.count !== 420 || cold.count !== 420) return null;
  hot.visible = cold.visible = false;
  const host = { hot, cold, surf: null, lava: null, loose: null,
    age: new Uint16Array(840), x: new Int32Array(840), y: new Int32Array(840), z: new Int32Array(840) };
  // Only accept the game's own disaster batches, which reuse the loose
  // brick geometry. Leave unrelated meshes, tools and gameplay bodies alone.
  scene.addEventListener('childadded', host.onChild = event => {
    const mesh = event.child;
    if (!mesh?.isInstancedMesh) return;
    const count = mesh.instanceMatrix.count;
    if (count === 620 && mesh.material.isMeshStandardMaterial) host.loose = mesh.geometry;
    if (mesh.geometry !== host.loose || !mesh.material.isMeshBasicMaterial) return;
    const color = mesh.material.color.getHex();
    if (count === 288 && color === 0x7de9ff) host.surf = mesh;
    else if (count === 16 && color === 0xff6214) host.lava = mesh;
    else return;
    mesh.visible = false;
  });
  return host;
}

export class BrickFxEngine {
  constructor(scene, isMobile = false) {
    this.isMobile = isMobile;
    this.host = hostEffects(scene);
    this.time = this.acc = this.tick = 0;
    const cap = isMobile ? 960 : 1800;
    this.p = new Particles(cap);
    this.grid = new Grid();
    const solid = new THREE.MeshStandardMaterial({ roughness: .36 });
    solid.onBeforeCompile = shadeSmoke;
    this.smoke = new Batch(scene, stud(), solid, cap + 768, '4073 opaque');
    this.smoke.core = new THREE.InstancedBufferAttribute(new Float32Array(this.smoke.cap * 4), 4)
      .setUsage(THREE.DynamicDrawUsage);
    this.smoke.mesh.geometry.setAttribute('blastCore', this.smoke.core);
    const hot = new THREE.MeshStandardMaterial({ roughness: .25, toneMapped: false });
    hot.onBeforeCompile = shader => {
      shader.vertexShader = 'attribute float part, variant;\n' + shader.vertexShader.replace(
        '#include <project_vertex>', '#include <project_vertex>\nif (part != variant) gl_Position = vec4(2.,2.,2.,1.);');
      shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>',
        'outgoingLight += diffuseColor.rgb * 0.6;\n#include <opaque_fragment>');
    };
    this.fire = new Batch(scene, flameParts(), hot, cap + 192, '4589 / 3024');
    const glass = new THREE.MeshStandardMaterial({ transparent: true, depthWrite: false, roughness: .19 });
    glass.onBeforeCompile = shader => {
      shader.vertexShader = 'attribute float variant; varying float alphaStage;\n' +
        shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nalphaStage = variant;');
      shader.fragmentShader = 'varying float alphaStage;\n' + shader.fragmentShader.replace('#include <opaque_fragment>',
        'diffuseColor.a *= alphaStage; if (diffuseColor.r > 0.95 && diffuseColor.b < 0.1) outgoingLight += diffuseColor.rgb;\n#include <opaque_fragment>');
    };
    this.sparks = new Batch(scene, stud(), glass, cap + 384, '4073 translucent');
    this.decorativeLimit = isMobile ? 420 : 700;
    this.debris = new Debris(scene, this.decorativeLimit);
    this.wind = { left: 0, age: 0, radius: 0, x: 0, y: 0, z: 0, startX: 0 };
    this.storm = { left: 0, age: 0, x: 0, y: 0, z: 0, flash: 0, cloud: 0 };
    this.volcano = { left: 0, x: 0, y: 0, z: 0 };
    this.strike = new THREE.Vector3();
    this.stats = { active: 0, stepMs: 0, shockwaveStuds: 0, dustStuds: 0, drawCalls: 0 };
  }

  emitRocketPlume(pos, thrustDir, shipVel, groundDist, scale = 1.0, boosting = false) {
    for (let k = 0; k < (boosting ? 4 : 2); k++) {
      const speed = -(14 + 4*k) * scale;
      this.p.add(FLAME, pos.x, pos.y, pos.z, thrustDir.x * speed + (shipVel?.x || 0) * .25,
        thrustDir.y * speed + (shipVel?.y || 0) * .25, thrustDir.z * speed + (shipVel?.z || 0) * .25, 16 + k);
    }
    if (groundDist < 18) {
      const a = Math.random() * Math.PI * 2;
      for (let k = 0; k < 2; k++) {
        const speed = (k ? 1 : -1) * (18 - groundDist);
        this.p.add(SOOT, pos.x, pos.y - groundDist, pos.z, speed * Math.cos(a), 4, speed * Math.sin(a), 36 + k*6);
      }
    }
  }

  emitReentryPlasma(pos, vel, heat01, rad = 3.0) {
    for (let k = 0; k < (this.isMobile ? 2 : 4); k++) {
      const a = Math.random() * Math.PI * 2, dx = Math.cos(a)*rad, dz = Math.sin(a)*rad;
      this.p.add(k & 1 ? SPARK : FLAME, pos.x + dx, pos.y, pos.z + dz, dx*3 - vel.x*.45,
        6 - vel.y*.45, dz*3 - vel.z*.45, 10 + Math.round(heat01 * 12));
    }
  }

  emitDamageTrail(pos, vel, damage01 = .6) {
    this.p.add(SOOT, pos.x, pos.y, pos.z, (vel?.x || 0)*.15, 5, (vel?.z || 0)*.15, 46);
    if (damage01 > .35) this.p.add(FLAME, pos.x, pos.y, pos.z, 1, 7, -1, 13 + Math.round(damage01 * 18));
  }

  emitShockwave(pos, r, intensity) {
    if (intensity <= 0) return;
    const count = Math.round((16 + r*3) * (this.isMobile ? .65 : 1));
    for (let band = 0; band < 3; band++) {
      const speed = (12 + 3.2*r) * Math.min(1.5, intensity) * (1 - .24*band);
      for (let k = 0; k < count; k++) {
        const a = (k + band*.37) * Math.PI*2 / count;
        this.p.add(band ? DUST : FRONT, pos.x, pos.y, pos.z, Math.cos(a)*speed, band, Math.sin(a)*speed,
          band ? 14 : 8, band, r + H);
      }
    }
  }

  burst(pos, kind, n, speed, life) {
    for (let k = 0; k < n; k++) {
      const a = k * 2.399963, v = speed * (.2 + .8 * Math.random());
      this.p.add(kind, pos.x, pos.y, pos.z, Math.cos(a)*v, 3 + Math.random()*speed, Math.sin(a)*v,
        life + k % 9, Math.floor(k * 4 / n));
    }
  }

  emitCrashSparks(pos, impactSpeed, countScale = 1.0) {
    this.emitShockwave(pos, Math.min(6, 1 + impactSpeed*.1), countScale);
    const n = Math.min(36, Math.round((8 + impactSpeed*.8)*countScale*(this.isMobile ? .65 : 1)));
    this.burst(pos, SPARK, n, 8 + impactSpeed*.7, 10);
    this.burst(pos, SOOT, n >> 1, 7, 28);
  }

  emitLegoExplosion(pos, radius = 4.0, intensity = 1.0, colors = null) {
    const r = Math.max(1.5, Math.min(14, radius)), m = intensity * (this.isMobile ? .65 : 1);
    this.emitShockwave(pos, r, intensity);
    this.burst(pos, FLAME, Math.min(90, Math.round((22 + 7*r)*m)), (5 + 2.6*r)*intensity, 37);
    this.burst(pos, SOOT, Math.min(64, Math.round((18 + 5*r)*m)), 4 + 1.5*r, 52);
    const chips = colors?.length ? colors : fragments;
    const n = Math.min(this.decorativeLimit - this.debris.used, Math.round(Math.min(48,(12 + 4*r)*m)));
    for (let k=0; k<n; k++) {
      const a = k * 2.399963, v = (6 + Math.random()*r*3.6)*intensity;
      this.debris.add(pos.x, pos.y + .6 + Math.random()*r*.5, pos.z, Math.cos(a)*v,
        8 + Math.random()*(r*2.5+8), Math.sin(a)*v, chips[k % chips.length]);
    }
  }

  emitDetachedBrick(pos, vel, hexColor, scale = 1.0) {
    // The old size hint is accepted for callers. One detachment is one 3005.
    this.debris.add(pos.x, pos.y, pos.z, vel.x, vel.y, vel.z, hexColor);
  }

  triggerTornado(center, duration = 18, radius = 14) {
    const t = this.wind;
    t.x = t.startX = Math.round(center.x); t.y = Math.round((center.y ?? 0) / PL)*PL; t.z = Math.round(center.z);
    t.left = Math.round(duration * STEP_HZ); t.age = 0; t.radius = Math.max(2, radius);
  }

  triggerThunderstorm(center, duration = 22) {
    const s = this.storm;
    s.x = Math.round(center.x); s.y = Math.round((center.y ?? 0) / PL)*PL; s.z = Math.round(center.z);
    s.left = Math.round(duration * STEP_HZ); s.age = s.flash = 0; s.cloud = Math.round(s.y/PL) + 72;
  }

  triggerVolcano(center) {
    const v = this.volcano;
    v.x = Math.round(center.x); v.y = Math.round((center.y ?? 0) / PL)*PL; v.z = Math.round(center.z);
    v.left = 84;
  }

  // A displaced particle tries its four neighbours in a stable order.
  // Optional growth fills only empty cells, never pushes an existing stud.
  place(x, y, z, stage, q = 0, heat = 0, cx = 0, cy = 0, cz = 0, plate = false, spread = false) {
    const cone = stage === YELLOW && !plate;
    const batch = cone || plate ? this.fire :
      stage === ORANGE || stage === RED || stage >= CLEAR ? this.sparks : this.smoke;
    if (batch.used === batch.cap) return;
    if (!this.grid.claim(x,y,z,cone)) {
      if (!spread) return;
      let j = 0;
      for (; j < 4; j++) {
        const d = (j + q) & 3;
        if (this.grid.claim(x+cos[d],y,z+sin[d],cone)) {
          x += cos[d]; z += sin[d]; break;
        }
      }
      if (j === 4) return;
    }
    const variant = plate ? 1 : stage === CLEAR ? .24 : stage === BLUE ? .63 : cone ? 0 : .82;
    batch.put(x,y,z,q,stage,variant,heat,cx,cy,cz);
  }

  sampleHost(host) {
    for (let k=0; k<2; k++) {
      const source = k ? host.cold : host.hot;
      const m = source.instanceMatrix.array, c = source.instanceColor.array;
      for (let i=0; i<source.count; i++) {
        const j = i*16, slot = i + k*420;
        const age = host.age[slot];
        if (!m[j+5]) {
          if (age) {
            this.place(host.x[slot],host.y[slot]+1,host.z[slot],age === 65535 ? CLEAR : WHITE);
            host.age[slot] = age === 65535 ? 0 : 65535;
          }
          continue;
        }
        const x = host.x[slot] = Math.round(m[j+12]);
        const y = host.y[slot] = Math.round(m[j+13]/PL);
        const z = host.z[slot] = Math.round(m[j+14]);
        const t = host.age[slot] = (age+1)&65535;
        const r = c[i*3], g = c[i*3+1], b = c[i*3+2];
        if (!k && r>g && g>b) {
          this.place(x,y,z,t < 2 ? YELLOW : t < 4 ? ORANGE : t < 6 ? RED : DARK);
        } else if (k && Math.abs(r-b) < .16 && Math.abs(g-b) < .16) {
          this.place(x,y,z,t < 5 ? DARK : t < 14 ? LIGHT : WHITE);
        } else {
          // Keep the original team/pickup colours on non-combustion effects.
          const out = this.smoke, index = out.used;
          this.place(x,y,z,WHITE);
          if (out.used > index) out.mesh.instanceColor.setXYZ(index,r,g,b);
        }
      }
    }
    const lava = host.lava;
    if (lava) {
      const a = lava.instanceMatrix.array;
      for (let i=0; i<lava.count*16; i+=16)
        this.place(Math.round(a[i+12]),Math.round(a[i+13]/PL),Math.round(a[i+14]),ORANGE);
    }
    const surf = host.surf;
    if (!surf) return;
    // The local shock front supplies a column and crest per sample.
    // Rebuild its exposed face from unit studs instead of resizing a brick.
    const a = surf.instanceMatrix.array;
    for (let i=0; i+1<surf.count; i+=2) {
      const j = i*16, x = Math.round(a[j+12]), z = Math.round(a[j+14]);
      const low = Math.round((a[j+13] - a[j+5]/2 + .25)/PL);
      const high = Math.round((a[j+29] - .55)/PL);
      for (let y=low; y<high; y++) this.place(x,y,z,BLUE);
      this.place(x,high,z,WHITE);
    }
  }

  advance(world) {
    const a = this.p;
    for (let k=0; k<a.size;) {
      const i = a.live[k], age = a.age[i]++, life = a.life[i], kind = a.kind[i];
      if (age >= life) {
        a.live[k] = a.live[--a.size];
        a.free[a.size] = i;
        continue;
      }
      k++;
      if (age < 0) continue;
      const u = age / life, ring = kind === FRONT || kind === DUST;
      const drag = ring ? .9 : kind === RAIN ? 1 : kind === SPARK || kind === LAVA ? .97 : .91;
      a.x[i] += (a.vx[i] *= drag) * DT;
      a.z[i] += (a.vz[i] *= drag) * DT;
      const x = Math.round(a.x[i]), z = Math.round(a.z[i]), q = i & 3;
      let stage;
      if (ring) {
        const floor = ground(world,x,a.cy[i],z,a.reach[i]);
        if (kind === DUST) {
          if (floor === -Infinity) continue;
          a.y[i] = floor + 4*u*(1-u)*a.vy[i]*(.32 + .07*a.reach[i]);
          stage = u < .5 ? LIGHT : u < .8 ? WHITE : CLEAR;
          this.stats.dustStuds++;
        } else {
          a.y[i] = floor === -Infinity ? a.cy[i] : floor;
          stage = u < .5 ? ORANGE : u < .8 ? RED : CLEAR;
          this.stats.shockwaveStuds++;
        }
      } else if (kind === RAIN) {
        a.y[i] += a.vy[i] * DT;
        if (world?.solid?.(x,Math.floor(a.y[i] / H),z) || a.y[i] <= a.reach[i]) {
          a.y[i] = ground(world,x,a.y[i],z,2);
          if (!Number.isFinite(a.y[i])) a.y[i] = a.reach[i];
          a.age[i] = life;
          stage = CLEAR;
        } else stage = BLUE;
      } else {
        const falling = kind === SPARK || kind === LAVA;
        const gravity = falling ? -23 : 5;
        a.vy[i] = (a.vy[i] + gravity * DT) * drag;
        a.y[i] += a.vy[i] * DT;
        if (a.vy[i] < 0 && world?.solid?.(x,Math.floor(a.y[i]/H),z)) {
          a.y[i] = (Math.floor(a.y[i]/H)+1)*H;
          a.vy[i] = falling ? -a.vy[i]*.32 : 3;
        }
        if (kind === SOOT) stage = u < .35 ? DARK : u < .66 ? LIGHT : u < .85 ? WHITE : CLEAR;
        else if (kind === LAVA) stage = u < .46 ? ORANGE : u < .75 ? RED : u < .9 ? DARK : CLEAR;
        else stage = u < .08 ? YELLOW : u < .18 ? ORANGE : u < .28 ? RED :
          u < .52 ? DARK : u < .73 ? LIGHT : u < .88 ? WHITE : CLEAR;
      }
      const y = Math.round(a.y[i]/PL);
      const heat = kind === SOOT || kind === FLAME ? Math.max(0,1 - age/12) : 0;
      this.place(x,y,z,stage,q,heat,a.cx[i],a.cy[i],a.cz[i],false,kind !== RAIN);
      // A tongue grows sideways, then rolls out into a stack of lighter caps.
      if ((kind === FLAME || kind === SOOT) && age >= 2) {
        this.place(x+cos[q], y, z+sin[q], stage, q, heat, a.cx[i],a.cy[i],a.cz[i]);
        if (age >= 5 && stage !== YELLOW) this.place(x, y+1, z, stage, q, heat, a.cx[i],a.cy[i],a.cz[i]);
      }
    }
  }

  funnel() {
    const t = this.wind;
    const f = t.age++;
    t.x = t.startX + Math.round(f / 7);
    const open = Math.min(1, (f+1)/12, t.left/18);
    const shape = this.isMobile ? narrowHelix : wideHelix;
    const c = Math.cos(f*.19), s = Math.sin(f*.19);
    const bc = Math.cos(f*.095), bs = Math.sin(f*.095);
    const base = Math.round(t.y/PL), width = t.radius * open * .64 / (48*48);
    const fade = t.left <= 3 ? CLEAR : t.left <= 6 ? WHITE : 0;
    for (let layer=0, i=0; layer<49; layer++) {
      const p = base + layer, r = 1 + width*layer*layer;
      const x = t.x + Math.round(bc*shape.bendX[layer] + bs*shape.bendZ[layer]);
      const z = t.z + Math.round(bc*shape.bendZ[layer] - bs*shape.bendX[layer]);
      this.place(x,p,z,fade || DARK);
      for (let k=0; k<shape.spokes; k++,i++) {
        const dx = shape.x[i]*c - shape.z[i]*s, dz = shape.x[i]*s + shape.z[i]*c;
        const stage = layer > 44 ? (k&1 ? CLEAR : WHITE) : k%3 ? LIGHT : DARK;
        this.place(x+Math.round(dx*r),p,z+Math.round(dz*r),fade || stage,k&3);
        if (layer > 42) this.place(x+Math.round(dx*(r+2)),p,z+Math.round(dz*(r+2)),fade || WHITE);
      }
    }
    if (f % 9 === 0 && this.debris.used < this.decorativeLimit) {
      this.debris.add(t.x+3,t.y+1,t.z,0,8,7,fragments[(f/9)%fragments.length]);
    }
  }

  thunder(world) {
    const s = this.storm, f = s.age++;
    if (world?.topAt && f%15 === 0) {
      // Clouds clear the highest roof sampled along their path.
      for (let k=-10; k<=10; k+=5) {
        const roof = (world.topAt(s.x+Math.round(f/20)+k,s.z)+1)*H;
        if (Number.isFinite(roof)) s.cloud = Math.max(s.cloud,Math.round(roof/PL)+18);
      }
    }
    // Anchor a new bolt to an actual cloud, even if a tall building
    // rises between the regular roof samples.
    const strike = f%38 === 5;
    if (strike) {
      const cluster = Math.floor(f/38)%5;
      const x = s.x + Math.round(f/20) + (cluster-2)*5;
      const z = s.z + (cluster&1)*4;
      const height = world?.topAt ? (world.topAt(x,z)+1)*H :
        world?.solid ? ground(world,x,s.cloud*PL,z,34) : s.y;
      this.strike.set(x,Number.isFinite(height) ? Math.round(height/PL)*PL : s.y,z);
      s.cloud = Math.max(s.cloud, Math.round(this.strike.y/PL)+12);
      s.flash = 3;
    }
    const top = s.cloud;
    const fade = s.left < 10, drift = Math.round(f/20);
    const shade = fade ? CLEAR : DARK, cap = s.left <= 3 ? CLEAR : fade ? WHITE : LIGHT;
    for (let j=0; j<5; j++) {
      const x = s.x + (j-2)*5 + drift, z = s.z + (j&1)*4;
      for (let k=-3; k<=3; k++) for (let h=-3; h<=3; h++) {
        const d = k*k + h*h;
        if (d > 11) continue;
        const p = top + Math.floor(d/5);
        this.place(x+k,p,z+h,shade);
        if (d < 7) this.place(x+k,p+1,z+h,cap);
      }
      if (!fade) {
        const dx = (f*17 + j*3)%7 - 3, dz = (f*11 + j*3)%5 - 2;
        this.p.add(RAIN,x+dx,top*PL,z+dz,1,-22,0,Math.ceil((top*PL-s.y)/22*STEP_HZ)+2,0,s.y);
      }
    }
    if (s.flash > 0) {
      let x = this.strike.x, z = this.strike.z;
      const start = Math.round(this.strike.y/PL);
      const end = Math.max(start+12, top);
      for (let p=start; p<=end; p++) {
        const k = p-start;
        if (k && k%4 === 0) {
          this.place(x,p,z,YELLOW,0,0,0,0,0,true);
          // One horizontal stud per bend. Reverse direction in pairs so
          // the bolt remains connected to the cloud above its target.
          if (k%8) x += k%16 === 4 ? 1 : -1;
          else z += k%16 === 8 ? 1 : -1;
        }
        this.place(x,p,z,s.flash === 2 ? WHITE : YELLOW,0,0,0,0,0,true);
      }
      s.flash--;
    }
    return strike;
  }

  expose(world) {
    this.tick++;
    this.smoke.used = this.fire.used = this.sparks.used = 0;
    this.stats.shockwaveStuds = this.stats.dustStuds = 0;
    this.grid.busy.fill(0);
    const v = this.volcano;
    if (v.left > 0) {
      if (v.left % 3 === 0) {
        this.burst(v,LAVA,9,23,28);
        this.burst(v,SOOT,6,9,54);
      }
      v.left--;
    }
    const hit = this.storm.left > 0 && this.thunder(world);
    if (this.storm.left > 0) this.storm.left--;
    if (this.wind.left > 0) this.funnel();
    this.advance(world);
    if (this.host) this.sampleHost(this.host);
    this.debris.stepDebris(DT,world,this.wind);
    if (this.wind.left > 0) this.wind.left--;
    this.smoke.commit(); this.fire.commit(); this.sparks.commit();
    this.stats.active = this.smoke.used + this.fire.used + this.sparks.used + this.debris.used;
    this.stats.drawCalls = +!!this.smoke.used + !!this.fire.used + !!this.sparks.used + !!this.debris.used;
    return hit;
  }

  // Contacts still run every simulation step. A strike is returned once,
  // using a reusable vector. Copy its coordinates if retaining it.
  step(dt, world) {
    const start = performance.now();
    finishWorldContacts(world, dt);
    this.time += dt;
    this.acc += Math.min(.25, Math.max(0,dt));
    let hit = false;
    if (!this.tick && dt > 0 && this.acc < DT) this.acc = DT;
    while (this.acc + 1e-10 >= DT) {
      this.acc -= DT;
      if (this.expose(world)) hit = true;
    }
    this.stats.stepMs = performance.now() - start;
    return hit ? this.strike : null;
  }
}
