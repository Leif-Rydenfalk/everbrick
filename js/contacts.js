// OBB constraints in studs, seconds, and world-space angular velocities.
// The single-threaded solver owns its scratch. No per-pair arrays, Maps, clones,
// temporary quaternions or closures in the broad phase, clipper or PGS sweeps.
import { Vector3, Quaternion, Matrix4 } from 'three';
import { engineStats } from './kernel.js';
import { H } from './util.js';
import { ramp } from './terrain.js';

const V = () => new Vector3();
const basis = [V().setX(1), V().setY(1), V().setZ(1)];
const delta = V(), cross = V(), normal = V(), tmp = V(), dv = V(), torque = V();
const startA = V(), startB = V(), edgeA = V(), edgeB = V();
const polygon = Array.from({length: 10}, V), scratch = Array.from({length: 10}, V);
const SLACK = 0.00015, SKIN = 0.0004;
const bodies = new WeakMap(), order = [], active = [], constraints = [];
let count = 0, pairs = 0, hits = 0, feature, depth, serial = 0, frame = 0;

function prepare(item, group = 0) {
  const b = item.body || item.b || item;
  let s = bodies.get(b);
  if (!s) {
    s = { b, axes: [V(), V(), V()], c: V(), h: [0,0,0], ii: [0,0,0], offset: V(),
      bounds: V(), shift: V(), old: V(), rotation: new Quaternion(),
      target: new Quaternion(), travel: V(), velocity: V(), serial: ++serial,
      hasPose: false, resting: 0 };
    bodies.set(b, s);
  }
  s.item = item;
  s.group = group;
  s.inv = item.kin || item.isStatic || item.mounted || b.isStatic || b.static ||
    !(b.m > 0) || !Number.isFinite(b.m) ? 0 : 1 / b.m;
  const h = s.h;
  if (item.lo && item.hi) {
    // Rig.p is the centre of mass, often NOT the centre of the hull.
    s.offset.addVectors(item.lo, item.hi).multiplyScalar(.5);
    h[0] = (item.hi.x - item.lo.x)*.5;
    h[1] = (item.hi.y - item.lo.y)*.5;
    h[2] = (item.hi.z - item.lo.z)*.5;
  } else {
    s.offset.setScalar(0);
    h[0] = b.half[0]; h[1] = b.half[1]; h[2] = b.half[2];
    if (item.off?.length) {
      // A collapsed tower has a mass-weighted origin and asymmetric limits.
      if (s.off !== item.off) {
        s.off = item.off;
        s.towerCenter = V();
        startA.setScalar(Infinity); startB.setScalar(-Infinity);
        for (let i=0; i<item.off.length; ++i) {
          startA.min(item.off[i]); startB.max(item.off[i]);
        }
        s.towerCenter.addVectors(startA, startB).multiplyScalar(.5);
      }
      s.offset.copy(s.towerCenter);
    }
  }
  for (let i = 0; i < 3; i++) {
    s.ii[i] = s.inv ? b.ii?.[i] ?? 3*s.inv/(h[(i+1)%3]**2+h[(i+2)%3]**2) : 0;
  }
  if (b.asleep && (b.v.lengthSq() > .5 || b.w.lengthSq() > .8) && s.inv) b.asleep = false;
  return s;
}

function radius(s, n) {
  const a = s.axes, h = s.h;
  return Math.abs(a[0].dot(n))*h[0] + Math.abs(a[1].dot(n))*h[1] + Math.abs(a[2].dot(n))*h[2];
}

function orient(s) {
  const {b, axes} = s;
  for (let k=0; k<3; k++) axes[k].copy(basis[k]).applyQuaternion(b.q);
  s.c.copy(s.offset).applyQuaternion(b.q).add(b.p);
  s.bounds.set(radius(s,basis[0]), radius(s,basis[1]), radius(s,basis[2]));
  s.min = s.c.x - s.bounds.x;
  s.shift.setScalar(0);
  s.touching = false;
  s.support = !s.inv;
  s.onTop = false;
  s.onRamp = false;
  s.base = null;
  s.loaded = false;
}

// Return the minimum translation feature. The nine edge cross products must
// be normalized before comparing depths, even for nearly parallel edges.
function sat(a, b) {
  delta.subVectors(b.c, a.c);
  depth = Infinity;
  for (let k=0; k<15; k++) {
    const n = k<3 ? a.axes[k] : k<6 ? b.axes[k-3] :
      cross.crossVectors(a.axes[((k-6)/3)|0], b.axes[k%3]);
    if (k >= 6) {
      const len2 = n.lengthSq();
      if (len2 < 1e-20) continue;
      n.multiplyScalar(1/Math.sqrt(len2));
    }
    const d = delta.dot(n), overlap = radius(a,n) + radius(b,n) - Math.abs(d);
    if (overlap < -SKIN) return false;
    if (overlap < depth - 1e-10) {
      normal.copy(n).multiplyScalar(d < 0 ? -1 : 1);
      depth = overlap;
      feature = k;
    }
  }
  return true;
}

// Clip an incident polygon against one of the four side planes.
function clip(src, dst, size, origin, n, sign, half) {
  let prev = src[size-1], out = 0;
  let d0 = sign*tmp.subVectors(prev,origin).dot(n)-half;
  for (let i=0; i<size; ++i) {
    const v = src[i], d1 = sign*tmp.subVectors(v,origin).dot(n)-half;
    if ((d0 < 0 && d1 > 0) || (d0 > 0 && d1 < 0))
      dst[out++].lerpVectors(prev, v, d0/(d0-d1));
    if (d1 <= 0) dst[out++].copy(v);
    prev = v; d0 = d1;
  }
  return out;
}

function supportEdge(s, skip, sign, out) {
  out.copy(s.c);
  for (let i=0;i<3;i++) if (i !== skip)
    out.addScaledVector(s.axes[i], s.axes[i].dot(normal)*sign < 0 ? -s.h[i] : s.h[i]);
}

function edgePoint(a,b) {
  const i = ((feature-6)/3)|0, j = feature%3;
  const u = a.axes[i], v = b.axes[j];
  supportEdge(a,i,1,edgeA); supportEdge(b,j,-1,edgeB);
  delta.subVectors(edgeA,edgeB);
  const c = u.dot(v), x = delta.dot(u), y = delta.dot(v);
  let t = Math.max(-a.h[i], Math.min(a.h[i], (c*y-x)/Math.max(1e-20,1-c*c)));
  const r = Math.max(-b.h[j], Math.min(b.h[j], y+c*t));
  t = Math.max(-a.h[i], Math.min(a.h[i], c*r-x));
  polygon[0].lerpVectors(edgeA.addScaledVector(u,t), edgeB.addScaledVector(v,r), .5);
  return 1;
}

const distances = new Float64Array(10);
function manifold(a,b) {
  if (feature >= 6) return edgePoint(a,b);
  const ref = feature<3 ? a : b, inc = feature<3 ? b : a, k = feature%3;
  const dir = ref === a ? 1 : -1;
  const n = startA.copy(normal).multiplyScalar(dir);
  let side = 0;
  for (let i=1;i<3;i++) if (Math.abs(n.dot(inc.axes[i])) > Math.abs(n.dot(inc.axes[side]))) side=i;
  const centre = startB.copy(inc.c).addScaledVector(inc.axes[side],
    n.dot(inc.axes[side]) < 0 ? inc.h[side] : -inc.h[side]);
  const u = (side+1)%3, v = (side+2)%3;
  for (let i=0;i<4;i++) polygon[i].copy(centre)
    .addScaledVector(inc.axes[u], (i===1 || i===2) ? inc.h[u] : -inc.h[u])
    .addScaledVector(inc.axes[v], i>=2 ? inc.h[v] : -inc.h[v]);
  let size = 4;
  for (let j=1;j<=2;j++) {
    const i = (k+j)%3;
    size = clip(polygon,scratch,size,ref.c,ref.axes[i],1,ref.h[i]);
    if (!size) return 0;
    size = clip(scratch,polygon,size,ref.c,ref.axes[i],-1,ref.h[i]);
    if (!size) return 0;
  }
  let kept = 0;
  for (let i=0;i<size;i++) {
    const d = ref.h[k]-tmp.subVectors(polygon[i],ref.c).dot(n);
    if (d < -SKIN) continue;
    polygon[kept].copy(polygon[i]).addScaledVector(n,d*.5);
    distances[kept++] = d;
  }
  // An oblique contact can have eight vertices. Keep the deepest, then
  // maximize coverage using the distance to the closest selected vertex.
  if (kept>4) {
    for (let i=0;i<4;i++) {
      let best = i, score = -Infinity;
      for (let j=i;j<kept;j++) {
        let d = i ? Infinity : distances[j];
        for (let l=0;l<i;l++) d = Math.min(d,polygon[j].distanceToSquared(polygon[l]));
        if (d>score) { best=j; score=d; }
      }
      tmp.copy(polygon[i]); polygon[i].copy(polygon[best]); polygon[best].copy(tmp);
    }
  }
  return Math.min(4,kept);
}

// Inverse inertia in world coordinates, I^-1 = R diag(ii) R^T.
function inverse(s, t) {
  const x = t.dot(s.axes[0])*s.ii[0], y = t.dot(s.axes[1])*s.ii[1], z = t.dot(s.axes[2])*s.ii[2];
  return t.copy(s.axes[0]).multiplyScalar(x).addScaledVector(s.axes[1],y).addScaledVector(s.axes[2],z);
}

function effective(s,r,n) {
  if (!s.inv) return 0;
  torque.crossVectors(r,n);
  return s.inv + inverse(s,tmp.copy(torque)).dot(torque);
}

function kick(s,r,j,sign) {
  if (!s.inv) return;
  s.b.v.addScaledVector(j, sign*s.inv);
  s.b.w.addScaledVector(inverse(s,torque.crossVectors(r,j)),sign);
}

function relative(c,p) {
  return dv.crossVectors(c.b.b.w,p.rb).add(c.b.b.v)
    .sub(tmp.crossVectors(c.a.b.w,p.ra)).sub(c.a.b.v);
}

function reserve(n) {
  while (constraints.length < n) {
    const points = [];
    for (let i=0;i<4;i++) points.push({ra:V(), rb:V(), j:0, x:0, y:0, kn:0, kt:0, ku:0, bounce:0});
    constraints.push({n:V(), t:V(), u:V(), centre:V(), ra:V(), rb:V(), points});
  }
}
reserve(256);

function bind(a,b,c,size) {
  const n = c.n, t = c.t, u = c.u;
  // The cache holds IDs, never old bodies. Reuse normal support only for
  // a persistent, nearly parallel face patch. No recycled impact impulses.
  const warm = c.idA===a.serial && c.idB===b.serial && c.size===size && size===4 &&
    c.speed<1 && n.dot(normal)>.999 && b!==wall;
  c.idA = a.serial; c.idB = b.serial;
  c.sleepA = a.inv && a.b.canSleep ? a.slot : -1;
  c.sleepB = b.inv && b.b.canSleep ? b.slot : -1;
  c.a = a; c.b = b; c.size = size; c.depth = depth;
  n.copy(normal);
  t.crossVectors(n,Math.abs(n.y)<.8 ? basis[1] : basis[0]).normalize();
  u.crossVectors(n,t);
  c.mu = Math.sqrt(Math.max(0,(a.b.mu ?? .6)*(b.b.mu ?? .6)));
  const restitution = Math.min(a.b.e ?? .22,b.b.e ?? .22);
  c.centre.setScalar(0);
  c.speed = 0;
  for (let i=0;i<size;i++) {
    const p = c.points[i], pos = polygon[i];
    c.centre.add(pos);
    p.ra.subVectors(pos,a.b.p); p.rb.subVectors(pos,b.b.p);
    p.kn = 1/(effective(a,p.ra,n)+effective(b,p.rb,n));
    p.kt = 1/(effective(a,p.ra,t)+effective(b,p.rb,t));
    p.ku = 1/(effective(a,p.ra,u)+effective(b,p.rb,u));
    const closing = -relative(c,p).dot(n);
    c.speed = Math.max(c.speed,closing);
    p.bounce = closing>2 ? restitution*closing : 0;
    p.x = p.y = 0;
    p.j = 0;
  }
  c.centre.multiplyScalar(1/size);
  c.ra.subVectors(c.centre,a.b.p); c.rb.subVectors(c.centre,b.b.p);
  c.kn = 1/(effective(a,c.ra,n)+effective(b,c.rb,n));
  c.seed = warm && c.speed<1 ? c.total*.93 : 0;
  a.touching = b.touching = true;
  if (n.y<-.4) a.onTop=true;
  if (n.y>.4) b.onTop=true;
  if (c.speed>.1 || depth>.002) {
    if (a.inv && a.b.asleep) { a.b.asleep = false; a.resting = 0; }
    if (b.inv && b.b.asleep) { b.b.asleep = false; b.resting = 0; }
  }
}

function normalBlock(c,amount) {
  const share = amount/c.size;
  for (let i=0;i<c.size;i++) c.points[i].j += share;
  tmp.copy(c.n).multiplyScalar(amount);
  kick(c.a,c.ra,tmp,-1); kick(c.b,c.rb,tmp,1);
}

function sweep(c) {
  const {a,b,n,t,u,size,points} = c;
  // Solve the uniform pressure mode first. A square, centred landing
  // shouldn't start tipping just because one corner was visited first.
  if (size===4) {
    let lower = Infinity, bounce = 0;
    for (let i=0;i<size;i++) {
      lower = Math.min(lower,points[i].j); bounce += points[i].bounce;
    }
    const j = Math.max(-size*lower,(bounce/size-relative(c,c).dot(n))*c.kn);
    if (j) normalBlock(c,j);
  }
  for (let i=0;i<size;i++) {
    const p = points[i];
    const j = Math.max(-p.j,(p.bounce-relative(c,p).dot(n))*p.kn);
    if (j) {
      p.j += j;
      tmp.copy(n).multiplyScalar(j);
      kick(a,p.ra,tmp,-1); kick(b,p.rb,tmp,1);
    }
    if (!p.j && !p.x && !p.y) continue;
    relative(c,p);
    let x = p.x-dv.dot(t)*p.kt, y = p.y-dv.dot(u)*p.ku;
    const limit = c.mu*p.j, mag2 = x*x + y*y;
    if (mag2>limit*limit) {
      const k = limit/Math.sqrt(mag2);
      x*=k; y*=k;
    }
    tmp.copy(t).multiplyScalar(x-p.x).addScaledVector(u,y-p.y);
    kick(a,p.ra,tmp,-1); kick(b,p.rb,tmp,1);
    p.x = x; p.y = y;
  }
}

// Split projection: pseudo-displacements never feed kinetic velocity. Once
// a lower body has support, propagate corrections up instead of sinking it
// into the next layer. Free pairs retain their mass-weighted centre.
function project(c) {
  const {a,b,n} = c;
  let ia = a.inv, ib = b.inv;
  if (n.y>.85 && a.support && ib) { ia=0; b.support=true; }
  if (n.y<-.85 && b.support && ia) { ib=0; a.support=true; }
  const gap = c.depth - SLACK - n.dot(b.shift) + n.dot(a.shift);
  if (gap<=0 || !(ia+ib)) return;
  const amount = gap/(ia+ib);
  a.shift.addScaledVector(n,-amount*ia);
  b.shift.addScaledVector(n, amount*ib);
}

// A stack of centred face patches has a simple initial guess for PGS.
// Accumulate the impulse needed to arrest each load onto its supporting
// face, from the highest box down. Restrict this to grounded, unambiguous
// load paths. Oblique, sliding and off-centre hits use the full Jacobian.
const loads = [];
function seedSupports() {
  let length=0;
  for (let i=0;i<hits;i++) {
    const c=constraints[i];
    if (Math.abs(c.n.y)<.999999 || c.size!==4 || c.speed>2) continue;
    const above=c.n.y>0 ? c.b : c.a, below=c.n.y>0 ? c.a : c.b;
    if (!above.inv || above.base || above.b.v.y>1e-8 || below.b.v.y>1e-8 ||
        Math.abs(c.centre.x-above.b.p.x)+Math.abs(c.centre.z-above.b.p.z)>1e-6 ||
        (below.inv && Math.abs(c.centre.x-below.b.p.x)+Math.abs(c.centre.z-below.b.p.z)>1e-6)) continue;
    above.base=c;
    let j=length++;
    while (j>0 && loads[j-1].c.y>above.c.y) { loads[j]=loads[j-1]; j--; }
    loads[j]=above;
  }
  for (let i=0;i<length;i++) {
    const s=loads[i], c=s.base, below=c.a===s ? c.b : c.a;
    s.loaded=below.loaded || (!below.inv && below.b.v.y===0);
    if (s.loaded) c.seed=0;
  }
  for (let i=length-1;i>=0;i--) {
    const s=loads[i];
    if (s.loaded) normalBlock(s.base,Math.max(0,-s.b.v.y/s.inv));
    loads[i]=null;
  }
}

function solve(onImpact) {
  seedSupports();
  for (let i=0;i<hits;i++) {
    const c = constraints[i];
    if (c.seed) normalBlock(c,c.seed);
  }
  for (let iter=0;iter<6;iter++) {
    for (let i=0;i<hits;i++) {
      const c = constraints[i];
      sweep(c);
      project(c);
    }
    for (let i=hits-1;i>=0;i--) project(constraints[i]);
  }
  for (let i=0;i<count;i++) {
    const s = active[i];
    if (s.inv) s.b.p.add(s.shift);
  }
  for (let i=0;i<hits;i++) {
    const c = constraints[i];
    c.total = 0;
    for (let j=0;j<c.size;j++) c.total += c.points[j].j;
    if (onImpact && c.speed>1.6 && c.total>0) onImpact(c.centre,c.speed,c.total);
    c.a = c.b = null;
  }
}

// The static voxel is reused. Each constraint saves its own contact arms,
// so a later voxel can move the proxy without moving earlier constraints.
const wall = prepare({p:V(), v:V(), w:V(), q:new Quaternion(), m:0, half:[.5,H*.5,.5], mu:.65, e:.2});
orient(wall);
function voxelContacts(a, world) {
  const centre = a.c, r = a.bounds;
  const x1 = Math.floor(centre.x + r.x + SKIN), z1 = Math.floor(centre.z + r.z + SKIN);
  const y1 = Math.floor((centre.y + r.y + SKIN)/H);
  const x0 = Math.floor(centre.x - r.x - SKIN), z0 = Math.floor(centre.z - r.z - SKIN);
  let y0 = Math.floor((centre.y - r.y - SKIN)/H);
  // Wheels already use suspension and a 1-brick curb allowance in Rig.update.
  if (a.item.vehicleMode==='ground' && a.item.grounded)
    y0 = Math.max(y0, Math.floor((a.b.p.y + a.item.lo.y + .1)/H));
  for (let y=y0;y<=y1;y++) for (let z=z0;z<=z1;z++) for (let x=x0;x<=x1;x++) {
    if (!world.solid(x,y,z)) continue;
    if (world.get && ramp[world.get(x,y,z)]) { a.onRamp=true; continue; }
    wall.c.set(x+.5,(y+.5)*H,z+.5);
    wall.b.p.copy(wall.c);
    if (!sat(a,wall)) continue;
    // Internal voxel faces are not walls (e.g. a floor tile seam).
    const nx = Math.round(normal.x), ny = Math.round(normal.y), nz = Math.round(normal.z);
    if (world.solid(x-nx,y-ny,z-nz)) continue;
    const size = manifold(a,wall);
    if (!size) continue;
    if (hits===constraints.length) return false;
    bind(a,wall,constraints[hits++],size);
  }
  return true;
}

function detect(world) {
  hits = pairs = 0;
  // Stable sweep and prune, with no transient bins or pair tuples.
  for (let i=0;i<count;i++) {
    const s = active[i];
    orient(s);
    let j=i;
    while (j>0 && order[j-1].min>s.min) { order[j]=order[j-1]; j--; }
    order[j]=s;
  }
  for (let i=0;i<count;i++) {
    const a=order[i];
    if (world?.solid && a.inv && (!a.b.asleep || a.probe) && a.group!==3 && !voxelContacts(a,world)) return false;
    for (let j=i+1;j<count;j++) {
      const b=order[j];
      if (b.min>a.c.x+a.bounds.x+SKIN) break;
      // The rotating pitch nip has its own tooth contact solver. A rotating
      // bounding square would eject the very obstacle that should jam it.
      if ((!a.inv && !b.inv) || (a.group===3 && b.group===3) ||
          (a.item.mounted && b.group===0) || (b.item.mounted && a.group===0) ||
          (!a.probe && !b.probe && (a.b.asleep || !a.inv) && (b.b.asleep || !b.inv) &&
            !a.b.v.lengthSq() && !b.b.v.lengthSq())) continue;
      if (Math.abs(a.c.y-b.c.y)>a.bounds.y+b.bounds.y+SKIN ||
          Math.abs(a.c.z-b.c.z)>a.bounds.z+b.bounds.z+SKIN) continue;
      pairs++;
      if (!sat(a,b)) continue;
      const size=manifold(a,b);
      if (!size) continue;
      if (hits===constraints.length) return false;
      bind(a,b,constraints[hits++],size);
    }
  }
  return true;
}

const spin = new Quaternion();
function advance(b,h) {
  b.p.addScaledVector(b.v,h);
  const omega = b.w.length();
  if (omega>1e-10) {
    const theta = omega*h*.5, k = Math.sin(theta)/omega;
    spin.set(b.w.x*k,b.w.y*k,b.w.z*k,Math.cos(theta));
    b.q.premultiply(spin).normalize();
  }
}

function collect(items,group) {
  if (!items) return;
  for (let i=0;i<items.length;i++) {
    const item=items[i];
    if (item.got || item.gone || item.parts?.length===0) continue;
    active[count++]=prepare(item,group);
  }
}

function remember(s) {
  s.old.copy(s.b.p);
  s.rotation.copy(s.b.q);
  s.hasPose=true;
}

function island(s) {
  while (s.parent!==s) {
    s.parent=s.parent.parent;
    s=s.parent;
  }
  return s;
}

// Sleeping one layer early would remove its support constraints while its
// neighbours still receive gravity. Require the entire connected component
// to be quiet, without joining unrelated piles through the static world.
function sleepIsland(dt) {
  for (let i=0;i<count;i++) {
    const s=active[i];
    s.parent=s;
    s.quiet=Infinity;
    if (s.inv && s.b.canSleep) trackRest(s,dt);
  }
  for (let i=0;i<hits;i++) {
    const c=constraints[i];
    if (c.sleepA>=0 && c.sleepB>=0) {
      const a=island(active[c.sleepA]), b=island(active[c.sleepB]);
      if (a!==b) a.parent=b;
    }
  }
  for (let i=0;i<count;i++) {
    const s=active[i];
    if (!s.inv || !s.b.canSleep || s.b.asleep) continue;
    const root=island(s);
    root.quiet=Math.min(root.quiet,s.resting);
  }
  for (let i=0;i<count;i++) {
    const s=active[i], b=s.b;
    if (!s.inv || !b.canSleep) continue;
    if (island(s).quiet>=.45) {
      b.v.setScalar(0); b.w.setScalar(0);
      b.still=s.resting;
      b.asleep=true;
    } else if (b.asleep) {
      // Body.step can independently put a single layer to sleep. An awake
      // neighbour in this island still needs that layer to carry impulses.
      b.asleep=false;
      b.still=s.resting=0;
    }
  }
}

function trackRest(s,dt) {
  const b=s.b;
  if (s.probe && !s.onTop && s.group!==3 && !s.onRamp) {
    b.asleep=false;
    b.still=s.resting=0;
    return;
  }
  if (!s.touching || b.v.lengthSq()>.0025 || b.w.lengthSq()>.005) {
    s.resting=0;
    return;
  }
  s.resting+=dt;
}

const matrix = new Matrix4(), scale = V();
function sync(s,game) {
  const item=s.item, b=s.b;
  if (!s.inv || !s.changed) return;
  if (item.sync) item.sync();
  else if (item.m?.position) {
    item.m.position.copy(b.p); item.m.quaternion.copy(b.q);
  } else if (item.m && game?.batches) game.batches.write(item.m,b);
  else if (item.i!==undefined && game?.lm) {
    scale.fromArray(item.s).multiplyScalar(.97);
    game.lm.setMatrixAt(item.i,matrix.compose(b.p,b.q,scale));
    game.lm.instanceMatrix.needsUpdate=true;
  } else if (item.mesh) {
    item.mesh.position.copy(b.p); item.mesh.quaternion.copy(b.q);
  }
}

// A standalone step integrates velocity. The live game has already integrated
// each body separately. Replay just its measured motion, including rotations,
// changing the remainder of the sweep by the velocity delta after each hit.
function run(dt,replay,game,onImpact) {
  let steps=1, total=0;
  const world = game?.world;
  frame++;
  for (let i=0;i<count;i++) {
    const s=active[i], b=s.b;
    s.slot=i;
    if (game?.building && s.group===1) s.inv=0;
    // Probe the entire stack together so a lost support wakes the top in
    // the same sweep. Individual staggered probes can leave floating layers.
    s.probe=b.asleep && (frame&7)===0;
    s.changed=false;
    s.target.copy(b.q);
    s.velocity.copy(b.v);
    let length=0;
    if (replay) {
      if (!s.hasPose || !s.inv) {
        remember(s);
        // A newly spawned rig reaches this hook after its first update.
        // Its previous centre is unavailable until the second frame.
        if (s.inv && s.group===1 && b.v.lengthSq()*dt*dt>.16)
          s.old.addScaledVector(b.v,-dt);
      }
      s.travel.subVectors(b.p,s.old);
      // A teleport or respawn has no physical path between the two poses.
      if (s.travel.lengthSq()>(b.v.length()*dt*2+2)**2 && game) {
        remember(s); s.travel.setScalar(0);
      }
      length=s.travel.length()+s.rotation.angleTo(b.q)*(b.rad ?? Math.hypot(s.h[0],s.h[1],s.h[2]));
    } else if (s.inv && !b.asleep) {
      length=(b.v.length()+b.w.length()*(b.rad ?? Math.hypot(s.h[0],s.h[1],s.h[2])))*dt;
    }
    const thickness=Math.min(s.h[0],s.h[1],s.h[2]);
    steps=Math.max(steps,Math.ceil(length/Math.max(.0001,Math.min(.4,thickness*.6))));
  }
  // Body.step bounds its own integration. Limit pathological spins and large
  // frame pauses here too, without sharing a tiny static wall's thickness.
  steps=Math.min(256,steps);
  const h=dt/steps;
  for (let step=1;step<=steps;step++) {
    for (let i=0;i<count;i++) {
      const s=active[i],b=s.b;
      if (!s.inv) continue;
      if (!replay) {
        if (!b.asleep) advance(b,h);
      } else if (steps>1) {
        if (step===1) b.p.copy(s.old);
        b.p.addScaledVector(s.travel,1/steps).addScaledVector(tmp.subVectors(b.v,s.velocity),h);
        b.q.slerpQuaternions(s.rotation,s.target,step/steps);
      }
    }
    // Grow only between passes if the high-water mark was exceeded.
    let previousHits=-1;
    for (let pass=0;pass<Math.min(32,count+1);pass++) {
      while (!detect(world)) reserve(2*constraints.length);
      if (hits) solve(onImpact);
      total+=hits;
      let displacement=0;
      for (let i=0;i<count;i++) {
        const s=active[i];
        if (s.touching) s.changed=true;
        displacement=Math.max(displacement,s.shift.lengthSq());
      }
      engineStats.loosePairs+=pairs;
      engineStats.looseContacts+=hits;
      // Projection can close a gap to a previously separated neighbour.
      // One newly closed gap per layer is possible on first landing.
      // Stop as soon as the active set stops growing in a dense pile.
      if (displacement<.002*.002 || (pass>=3 && hits<=previousHits)) break;
      previousHits=hits;
    }
  }
  sleepIsland(dt);
  for (let i=0;i<count;i++) {
    const s=active[i];
    s.parent=null;
    if (replay) remember(s);
    sync(s,game);
    order[i]=active[i]=null;
  }
  count=0;
  return total;
}

export function collide(a,b,onImpact) {
  if (a===b || (a.asleep && b.asleep)) return;
  const sa=prepare(a), sb=prepare(b);
  if (!sa.inv && !sb.inv) return;
  orient(sa); orient(sb);
  if (!sat(sa,sb) || depth<0) return;
  const size=manifold(sa,sb);
  if (!size) return;
  active[0]=sa; active[1]=sb;
  count=2; hits=1;
  bind(sa,sb,constraints[0],size);
  solve(onImpact);
  active[0]=active[1]=null;
  count=0;
  return true;
}

export function resolveOBBContact(bodyA,bodyB) {
  return !!collide(bodyA,bodyB);
}

// Input: Body, {body,kin} or {b,isStatic}. Apply external forces first.
// This entry point owns integration, so callers must not also call Body.step.
export function solveRigVsRig(rigs,dt) {
  collect(rigs,0);
  return run(Math.max(0,dt||0),false,null,null);
}

// MechanismWorld runs after rig movement. BrickFxEngine runs after loose
// bricks and towers have moved. Join those two existing frame boundaries
// without replacing Game methods or double-integrating any body.
const frames=new WeakMap(), looseFrames=new WeakMap();
export function solveWorldContacts(game,dt) {
  if (!game) return;
  if (!game.world || !game.brickFx) {
    collect(game.rigs,1);
    if (count) run(dt,true,game,null);
    return;
  }
  let context=frames.get(game.world);
  if (!context || context.game!==game) {
    context={game,onImpact:null,pending:false};
    frames.set(game.world,context);
  }
  context.pending=true;
  context.onImpact=null;
  if (game.loose) looseFrames.set(game.loose,context);
  const towers=game.towers;
  if (towers) for (let i=0;i<towers.length;i++) remember(prepare(towers[i],2));
}

export function solveLoose(items,onImpact) {
  const context=looseFrames.get(items);
  if (context?.pending) {
    context.onImpact=onImpact;
    for (let i=0;i<items.length;i++) if (!items[i].got) remember(prepare(items[i]));
    return;
  }
  const start=performance.now();
  collect(items,0);
  run(1/60,true,null,onImpact);
  engineStats.looseSteps++;
  engineStats.looseMsTotal+=performance.now()-start;
}

export function finishWorldContacts(world,dt) {
  const context=frames.get(world);
  if (!context?.pending) return;
  context.pending=false;
  const game=context.game;
  const start=performance.now();
  collect(game.rigs,1);
  collect(game.towers,2);
  collect(game.loose,0);
  collect(game.mechanisms?.bricks,3);
  run(dt,true,game,context.onImpact);
  game.impacts?.flush();
  engineStats.looseSteps++;
  engineStats.looseMsTotal+=performance.now()-start;
}
