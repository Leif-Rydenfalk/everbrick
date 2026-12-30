// The part catalogue: authentic injection-molded LEGO brick shapes, chamfered studs, and geometry.
// A part never says what it DOES here - rules.js + Blood engine work that out.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { designs } from './designs.js';
import { bakeCatalogIntoSoup } from './sdf_mesh.js';
import { PL, H } from './util.js';

// size = [width in studs, height in plates, length in studs]. Every part faces +z before it is turned.
export const PARTS = {
  brick:  { n: 'Brick',       sizes: [[2,3,2],[2,3,4],[1,3,1],[1,3,2],[2,3,6],[4,3,4],[3,3,1],[1,3,4],[1,3,6],[1,3,8],[1,3,10],[1,3,12],[1,3,16],[2,3,3],[2,3,8],[2,3,10],[2,3,12],[2,3,16],[1,6,2],[1,15,2]], studs: 1, den: .5, hp: 9 },
  plate:  { n: 'Plate',       sizes: [[2,1,4],[2,1,2],[4,1,4],[4,1,8],[6,1,10],[1,1,4],[3,1,1],[1,1,1],[1,1,2],[1,1,6],[1,1,8],[2,1,3],[2,1,6],[2,1,8],[2,1,10],[4,1,6],[6,1,6],[8,1,8],[16,1,16]], studs: 1, den: .5, hp: 9 },
  slope:  { n: 'Slope',       sizes: [[2,3,2],[4,3,2],[1,3,2],[2,6,3],[4,6,4],[3,3,1],[1,3,3],[1,3,4],[2,3,3],[2,3,4],[2,6,2],[1,2,1]], den: .4, hp: 9 },
  tile: {n:'Tile',sizes:[[1,1,1],[1,1,2],[3,1,1],[1,1,4],[1,1,6],[1,1,8],[2,1,2],[2,1,3],[2,1,4],[2,1,6],[4,1,4]],den:.45,hp:7},
  round: {n:'Round brick',sizes:[[1,3,1],[2,3,2],[4,3,4],[1,1,1],[2,1,2],[4,1,4]],den:.4,hp:8},
  arch: {n:'Arch',sizes:[[3,3,1],[4,3,1],[6,6,1],[8,9,1],[12,12,1]],studs:1,den:.29,hp:7},
  axle: {n:'Cross axle',sizes:[[1,2,2],[1,2,3],[1,2,4],[1,2,5],[1,2,6],[1,2,8],[1,2,10],[1,2,12]],dir:1,den:.24,hp:12},
  gear: {n:'Gear',sizes:[[1,3,1],[2,5,1],[3,8,1],[5,13,1]],dir:1,den:.5,hp:11},
  frame: {n:'Frame',sizes:[[2,6,1],[3,6,1],[4,9,1],[4,18,1],[6,9,1]],studs:1,den:.24,hp:7},
  armor:  { n: 'Smooth panel',sizes: [[2,3,1],[4,3,1],[4,1,4],[2,6,1],[6,6,1]], den: 1.1, hp: 26 },
  glass:  { n: 'Canopy',      sizes: [[2,4,3],[2,3,2],[4,5,4]], den: .25, hp: 6 },
  steer:  { n: 'Steering wheel', dat: '3829c01', sizes: [[1,3,2],[2,3,2]], dir: 1, den: .22, hp: 10 },
  seat:   { n: 'Driver seat', dat: '4079', sizes: [[2,4,2]], den: .3, hp: 14 },
  wheel:  { n: 'Wheel & tire',sizes: [[1,5,2],[2,8,3],[2,10,4]], den: .5, hp: 14 },
  engine: { n: 'Engine block',sizes: [[2,3,2],[2,3,3],[3,4,2]], studs: 1, dir: 1, den: .75, hp: 16 },
  prop:   { n: 'Propeller',   dat: '3480', sizes: [[3,8,1],[5,12,1],[2,6,1]], dir: 1, den: .18, hp: 11 },
  nozzle: { n: 'Jet nozzle',  sizes: [[1,3,1],[2,5,2],[3,8,3],[4,10,4]], dir: 1, den: .5, hp: 11 },
  rotor:  { n: 'Heli rotor',  sizes: [[5,1,5],[7,1,7],[3,1,3]], den: .2, hp: 10 },
  wing:   { n: 'Wing',        sizes: [[4,1,3],[6,1,4],[8,1,5]], den: .3, hp: 9 },
  sail:   { n: 'Sail',        sizes: [[6,15,1],[8,21,1]], den: .06, hp: 6 },
  hull:   { n: 'Boat hull',   sizes: [[4,3,8],[6,4,10],[4,3,6]], studs: 1, den: .14, hp: 18 },
  tube:   { n: 'Tube',        sizes: [[1,3,3],[1,3,5],[2,5,5],[3,8,8]], dir: 1, den: .5, hp: 9 },
  tank:   { n: 'Canister',    sizes: [[1,3,2],[2,5,3],[2,5,5],[3,8,5]], dir: 1, den: .4, hp: 8 },
  cone:   { n: 'Cone',        sizes: [[1,3,1],[2,5,2],[3,8,3]], dir: 1, den: .4, hp: 9 },
  screw:  { n: 'Spiral cone', sizes: [[2,5,3],[3,8,4],[4,10,5]], dir: 1, den: .8, hp: 22 },
  dish:   { n: 'Dish',        sizes: [[2,5,1],[3,8,1],[4,10,1]], dir: 1, den: .4, hp: 9 },
  orb:    { n: 'Orb',         sizes: [[1,3,1],[2,5,2],[3,8,3]], den: .5, hp: 9 },
  lamp:   { n: 'Lamp stud',   sizes: [[1,1,1],[1,3,1]], den: .2, hp: 4 },
  grille: { n: 'Grille',      sizes: [[2,3,1],[2,3,2],[4,3,2]], dir: 1, den: .6, hp: 11 },
  crate:  { n: 'Crate',       sizes: [[2,3,2],[3,5,3],[4,6,4]], den: .3, hp: 11 },
  rod:    { n: 'Rod',         sizes: [[1,3,2],[1,3,4]], dir: 1, den: .2, hp: 4 },
  blade:  { n: 'Blade',       sizes: [[1,3,3],[1,3,5]], dir: 1, den: .5, hp: 12 },
};

export const COLORS = [
  ['Tomato', 0xd8402b], ['Tangerine', 0xf0801f], ['Sunflower', 0xf6b91c], ['Meadow', 0x3f9d46], ['Lagoon', 0x149a9c], ['Cobalt', 0x2358b8],
  ['Plum', 0x7a3f98], ['Bubblegum', 0xec7fae], ['Chalk', 0xf1eee6], ['Fog', 0x9aa3a9], ['Slate', 0x4d565d], ['Coal', 0x1f2327],
  ['Timber', 0x8a5631], ['Dune', 0xd9bd87], ['Glow cyan', 0x5fe9ff, 1], ['Glow ember', 0xff6a2a, 1], ['Glow lime', 0xa8ff4f, 1], ['Glow white', 0xfff3cf, 1],
];
export const COLKIND = ['warm','warm','warm','earth','cool','cool','odd','odd','white','metal','metal','dark','earth','earth','glowcool','glowhot','glowlime','glowwhite'];

export const FQ = [[0,0],[0,Math.PI/2],[0,Math.PI],[0,-Math.PI/2],[-Math.PI/2,0],[Math.PI/2,0]].map(([x, y]) => new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, 0)));
export const FDIR = [[0,0,1],[1,0,0],[0,0,-1],[-1,0,0],[0,1,0],[0,-1,0]];
export function dims(p) {
  const [w, h, l] = p.s;
  return p.f === 1 || p.f === 3 ? [l, h, w] : p.f > 3 ? [w, l * 3, Math.max(1, Math.round(h / 3))] : [w, h, l];
}
export const volume = p => p.s[0] * p.s[1] * p.s[2] / 3;
export const centre = p => { const d = dims(p); return [p.x + d[0] / 2, (p.y + d[1] / 2) * PL, p.z + d[2] / 2]; };

const cache = new Map();
const flat = g => { g = g.index ? g.toNonIndexed() : g; return g; };
const cyl = (r1, r2, len, seg = 14, open = false) => flat(new THREE.CylinderGeometry(r1, r2, len, seg, 1, open).rotateX(Math.PI / 2));
const box = (w, h, d, b = .055) => flat(new RoundedBoxGeometry(w, h, d, 2, Math.min(b, w / 3, h / 3, d / 3)));
const at = (g, x, y, z) => g.translate(x, y, z);

// Precision-lathed authentic LEGO stud with a chamfered top crown rim that catches crisp ABS specular glints.
// Base sits at y = 0, top sits at y = 0.21 (real LEGO stud proportion: dia 4.8mm / pitch 8mm = 0.60 -> r = 0.30, h = 1.7mm -> 0.212).
export function makeStudGeo(seg = 14) {
  const pts = [
    new THREE.Vector2(0.305, 0.0),
    new THREE.Vector2(0.305, 0.165),
    new THREE.Vector2(0.275, 0.205),
    new THREE.Vector2(0.245, 0.212),
    new THREE.Vector2(0.0, 0.212),
  ];
  const g = new THREE.LatheGeometry(pts, seg);
  g.computeVertexNormals();
  return g;
}

// Authentic 1x1 beveled LEGO brick with chamfered top stud (unit-normalized so scaling by [w,h,d] fits any brick!).
export function makeLooseBrickGeo() {
  const body = flat(new RoundedBoxGeometry(0.96, 0.96, 0.96, 2, 0.055));
  const stud = flat(makeStudGeo(12));
  stud.scale(1.0, 0.9, 1.0);
  stud.translate(0, 0.47, 0);
  const pA = body.attributes.position, nA = body.attributes.normal;
  const pB = stud.attributes.position, nB = stud.attributes.normal;
  const pos = new Float32Array((pA.count + pB.count) * 3);
  const nrm = new Float32Array((nA.count + nB.count) * 3);
  pos.set(pA.array, 0); pos.set(pB.array, pA.array.length);
  nrm.set(nA.array, 0); nrm.set(nB.array, nA.array.length);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
  g.computeBoundingSphere();
  return g;
}

// 1x1 LEGO round stud tile for brick-built fire, smoke, dust, and sparkle particles.
export function makeParticleStudGeo() {
  const pts = [
    new THREE.Vector2(0.0, -0.18),
    new THREE.Vector2(0.46, -0.18),
    new THREE.Vector2(0.48, -0.14),
    new THREE.Vector2(0.48, 0.14),
    new THREE.Vector2(0.44, 0.18),
    new THREE.Vector2(0.30, 0.18),
    new THREE.Vector2(0.30, 0.34),
    new THREE.Vector2(0.26, 0.37),
    new THREE.Vector2(0.0, 0.37),
  ];
  const g = new THREE.LatheGeometry(pts, 12);
  g.computeVertexNormals();
  return g;
}

const studGeo = flat(makeStudGeo(12));

function shape(id, W, Hh, L) {
  const o = [], add = (g, t = 0, e = 0) => o.push([g, t, e]);
  const sc = (g) => g.scale(W, Hh, 1);
  switch (id) {
    case 'round': {
      add(cyl(W*.488,W*.488,Hh-.02,24).rotateX(Math.PI/2));
      for(let x=.5-W/2;x<W/2;x++) for(let z=.5-W/2;z<W/2;z++)
        if(Math.hypot(x,z)+.29<=W/2) add(at(studGeo.clone(), x, Hh/2 - .01, z));
      break;
    }
    case 'arch': {
      const w=W/2-.02,h=Hh/2-.01,r=w-.6;
      const path=new THREE.Shape();
      path.moveTo(-w,-h); path.lineTo(-r,-h);
      path.bezierCurveTo(-r,h*.9,r,h*.9,r,-h);
      path.lineTo(w,-h); path.lineTo(w,h); path.lineTo(-w,h); path.closePath();
      add(flat(new THREE.ExtrudeGeometry(path,{depth:L-.04,bevelEnabled:true,bevelThickness:.025,bevelSize:.025,bevelSegments:1}).translate(0,0,-L/2+.02)));
      break;
    }
    case 'frame':
      for(const sign of [-1,1]) {
        add(at(box(W-.03,.3,L-.03),0,sign*(Hh/2-.16),0));
        add(at(box(.3,Hh-.62,L-.03),sign*(W/2-.16),0,0));
      } break;
    case 'axle': add(box(.55,.18,L-.03,.03)); add(box(.18,.55,L-.03,.03)); break;
    case 'gear': {
      const r=Math.min(W,Hh)/2, count=W*8;
      add(cyl(r-.15,r-.15,L*.65,count));
      for(let i=0;i<count;i++) {
        const a=i*Math.PI*2/count;
        add(at(box(.18,.22,L*.6,.025).rotateZ(a),-Math.sin(a)*(r-.12),Math.cos(a)*(r-.12),0));
      } break;
    }
    case 'slope': {
      const s = new THREE.Shape([new THREE.Vector2(-L/2, -Hh/2), new THREE.Vector2(L/2, -Hh/2), new THREE.Vector2(L/2, -Hh/2 + .16), new THREE.Vector2(-L/2 + Math.min(.5, L*.3), Hh/2), new THREE.Vector2(-L/2, Hh/2)]);
      add(flat(new THREE.ExtrudeGeometry(s, { depth: W - .06, bevelEnabled: true, bevelThickness: .02, bevelSize: .02, bevelSegments: 1 }).translate(0, 0, -(W - .06) / 2).rotateY(-Math.PI / 2))); break; }
    case 'armor': add(box(W - .03, Hh - .02, L - .03, .14)); if (Math.min(W, Hh) > 1) { add(at(box(W * .55, Math.max(.1, Hh * .5), L + .05, .04), 0, 0, 0), 1); } break;
    case 'glass': { const g = flat(new THREE.SphereGeometry(.5, 16, 9, 0, Math.PI * 2, 0, Math.PI / 2)); g.scale(W * .98, Hh * 1.7, L); at(g, 0, -Hh * .36, 0); add(g, 2, .16); add(at(box(W, Hh * .16, L, .05), 0, -Hh * .42, 0), 1); break; }
    case 'seat': add(at(box(W - .1, .4, L - .1), 0, -Hh / 2 + .2, 0)); add(at(box(W - .3, Hh - .4, .35, .12), 0, .1, -L / 2 + .3)); add(at(box(.18, .7, .5), W / 2 - .2, -.1, .1), 1); add(at(box(.18, .7, .5), -W / 2 + .2, -.1, .1), 1); break;
    case 'steer': {
      // LDraw 3829c01: 1x2 console base + angled steering column + 3-spoke round steering wheel rim
      const tilt = 0.62;
      const rimR = Math.max(.34, Math.min(W * .46, L * .34));
      add(at(box(W - .06, Hh * .28, L * .82, .04), 0, -Hh / 2 + Hh * .14, L * .06), 0);
      add(at(box(W * .76, Hh * .24, L * .42, .04), 0, -Hh / 2 + Hh * .36, L * .22), 1);
      add(cyl(.11, .14, Hh * .68, 12).rotateX(Math.PI / 2 - tilt).translate(0, Hh * .04, -L * .02), 1);
      const wy = Hh * .24, wz = -L * .24;
      const rim = flat(new THREE.TorusGeometry(rimR, .065, 8, 22)).rotateX(-tilt).translate(0, wy, wz);
      add(rim, 6);
      const hub = cyl(.13, .13, .09, 12).rotateX(-tilt).translate(0, wy, wz);
      add(hub, 3);
      for (let i = 0; i < 3; i++) {
        const a = i * (Math.PI * 2 / 3);
        const spk = box(.055, rimR * .95, .055, .015).translate(0, rimR * .47, 0).rotateZ(a).rotateX(-tilt).translate(0, wy, wz);
        add(spk, 6);
      }
      break;
    }
    case 'prop': {
      // LDraw 3480: Axial airplane propeller with hub collar, pointed nose spinner & 3 pitched airfoil blades
      const r = Math.max(1.1, Math.min(W, Hh) * .48);
      add(at(cyl(.28, .30, L * .36, 14), 0, 0, -L * .28), 1);
      add(at(cyl(.04, .34, L * .64, 16), 0, 0, L * .18), 0);
      for (let i = 0; i < 3; i++) {
        const a = i * (Math.PI * 2 / 3);
        const bl = box(r * .92, .36, .11, .03).rotateX(.26).translate(r * .48, 0, L * .02).rotateZ(a);
        add(bl, 6);
      }
      break;
    }
    case 'engine': {
      // LEGO V-cylinder engine block with dark crankcase, twin angled cylinder heads, intake scoop & chrome headers
      add(box(W * .84, Hh * .66, L * .86, .06), 1);
      for (const sx of [-1, 1]) {
        const bank = box(W * .34, Hh * .44, L * .78, .05).rotateZ(sx * -0.40).translate(sx * W * .26, Hh * .18, 0);
        add(bank, 0);
        const cover = box(W * .26, Hh * .12, L * .72, .03).rotateZ(sx * -0.40).translate(sx * W * .35, Hh * .36, 0);
        add(cover, 3);
        const pipe = cyl(.09, .09, L * .96, 10).translate(sx * W * .44, -Hh * .04, -L * .04);
        add(pipe, 3);
      }
      add(at(box(W * .36, Hh * .28, L * .52, .05), 0, Hh * .36, L * .08), 3);
      add(at(box(W * .30, Hh * .16, .12, .02), 0, Hh * .38, L * .36), 5, .7);
      break;
    }
    case 'hull': {
      // Authentic buoyant LEGO boat hull with V-keel, tapered pointed bow (+z), gunwale rails & transom stern (-z)
      const g = box(W - .04, Hh - .04, L - .04, .08);
      const a = g.attributes.position;
      for (let i = 0; i < a.count; i++) {
        const x = a.getX(i), y = a.getY(i), z = a.getZ(i);
        const zn = (z + L * .5) / L; // 0 = stern (-z), 1 = bow (+z)
        const yn = (y + Hh * .5) / Hh; // 0 = keel bottom, 1 = deck top
        const bowTaper = zn > 0.52 ? 1 - Math.pow((zn - 0.52) / 0.48, 1.45) * 0.86 : 1;
        const keelTaper = 0.62 + 0.38 * yn;
        a.setX(i, x * bowTaper * keelTaper);
        if (zn > 0.65 && yn < 0.35) a.setY(i, y + (zn - 0.65) * Hh * 0.55);
      }
      g.computeVertexNormals();
      add(g, 0);
      // Raised gunwale rails along port/starboard and stern transom lip
      for (const sx of [-1, 1]) {
        add(at(box(.22, .22, L * .54, .04), sx * (W * .46), Hh * .48, -L * .20), 1);
      }
      add(at(box(W * .94, .22, .24, .04), 0, Hh * .48, -L * .46), 1);
      break;
    }
    case 'tube': add(sc(cyl(.36, .36, L, 16))); add(sc(at(cyl(.46, .46, L * .16), 0, 0, L * .42)), 1); add(sc(at(cyl(.48, .48, L * .22), 0, 0, -L * .39)), 1); add(sc(at(cyl(.27, .27, .04), 0, 0, L / 2 + .02)), 4); break;
    case 'nozzle': add(sc(at(cyl(.5, .3, L * .7, 16), 0, 0, L * .15)), 0); add(sc(at(cyl(.36, .42, L * .3), 0, 0, -L * .35)), 1); add(sc(at(cyl(.42, .42, .05), 0, 0, L / 2 + .01)), 5, 1.6); break;
    case 'tank': add(sc(cyl(.46, .46, L * .66, 16))); add(sc(at(flat(new THREE.SphereGeometry(.46, 14, 8)).scale(1, 1, L * .36), 0, 0, L * .32))); add(sc(at(flat(new THREE.SphereGeometry(.46, 14, 8)).scale(1, 1, L * .36), 0, 0, -L * .32))); add(sc(at(cyl(.495, .495, L * .08, 16), 0, 0, L * .2)), 3); add(sc(at(cyl(.495, .495, L * .08, 16), 0, 0, -L * .2)), 3); break;
    case 'cone': add(sc(at(cyl(.1, .46, L * .86, 16), 0, 0, L * .07))); add(sc(at(cyl(.5, .5, L * .14, 16), 0, 0, -L * .43))); break;
    case 'screw': add(sc(cyl(.03, .4, L, 12))); for (let i = 0; i < 9; i++) { const t = i / 9, r = .5 * (1 - t); const a = i * 1.1; add(sc(at(cyl(r * .75, r, L * .07, 10), Math.cos(a) * .04, Math.sin(a) * .04, -L * .44 + t * L * .9)), i % 2 ? 3 : 0); } break;
    case 'wheel': add(flat(new THREE.CylinderGeometry(.5, .5, W * .9, 20).rotateZ(Math.PI / 2)).scale(1, Hh, L), 6); add(flat(new THREE.CylinderGeometry(.3, .3, W * .96, 14).rotateZ(Math.PI / 2)).scale(1, Hh, L)); add(flat(new THREE.CylinderGeometry(.1, .1, W * 1.04, 8).rotateZ(Math.PI / 2)).scale(1, Hh, L), 3); for (let i = 0; i < 10; i++) { const a = i / 10 * 6.283; add(box(W * .92, .12, .3, .03).rotateX(a).translate(0, Math.cos(a + 1.571) * Hh * .5 * -1, Math.sin(a + 1.571) * L * .5), 6); } break;
    case 'rotor': for (let i = 0; i < 4; i++) add(box(W * .5, .12, .7, .04).translate(W * .25, 0, 0).rotateX(.12).rotateY(i * Math.PI / 2)); add(cyl(.35, .35, .4).rotateX(Math.PI / 2), 1); break;
    case 'wing': { const g = box(W, Hh * .8, L, .08), a = g.attributes.position; for (let i = 0; i < a.count; i++) { const t = (a.getX(i) / W + .5); a.setZ(i, a.getZ(i) * (1 - t * .55) - t * L * .2); } g.computeVertexNormals(); add(g); break; }
    case 'dish': { add(sc(at(cyl(.5, .16, L * .5, 18, true), 0, 0, L * .2))); add(sc(at(cyl(.47, .1, L * .4, 18), 0, 0, L * .16)), 2); add(sc(at(cyl(.2, .26, L * .4), 0, 0, -L * .3)), 1); add(sc(at(cyl(.05, .05, L * .9, 6), 0, 0, L * .3)), 3); add(sc(at(flat(new THREE.SphereGeometry(.09, 8, 6)), 0, 0, L * .75)), 5, 1.2); break; }
    case 'orb': add(flat(new THREE.SphereGeometry(.48, 18, 12)).scale(W, Hh, L), 0, .25); add(flat(new THREE.CylinderGeometry(.5, .5, .1, 18)).scale(W, Hh, L), 1); break;
    case 'lamp': add(flat(new THREE.CylinderGeometry(.4, .46, Hh * .9, 14)), 0, .95); break;
    case 'grille': add(box(W - .04, Hh - .04, L - .1)); for (let i = 0; i < 4; i++) add(at(box(W * .86, Hh * .11, .12, .02), 0, (-.36 + i * .24) * Hh, L / 2), i % 2 ? 1 : 3); break;
    case 'crate': add(box(W - .1, Hh - .1, L - .1)); for (const [x, z] of [[-1,-1],[1,-1],[-1,1],[1,1]]) add(at(box(.26, Hh, .26, .05), x * (W / 2 - .13), 0, z * (L / 2 - .13)), 1); add(at(box(W, .22, L), 0, Hh / 2 - .11, 0), 1); break;
    case 'rod': add(cyl(.09, .12, L, 8)); add(at(flat(new THREE.SphereGeometry(.2, 10, 8)), 0, 0, L / 2 - .15)); add(at(cyl(.28, .32, .25), 0, 0, -L / 2 + .12), 1); break;
    case 'blade': { const g = box(.18, Hh * .8, L * .8, .03).translate(0, 0, L * .1), a = g.attributes.position; for (let i = 0; i < a.count; i++) { const t = clamp01((a.getZ(i) + L * .3) / (L * .8)); a.setY(i, a.getY(i) * (1 - t * .8)); } g.computeVertexNormals(); add(g); add(at(box(.5, Hh * .9, L * .2, .06), 0, 0, -L * .4), 1); break; }
    case 'sail': { const g = flat(new THREE.PlaneGeometry(W, Hh, 8, 8)), a = g.attributes.position; for (let i = 0; i < a.count; i++) a.setZ(i, Math.cos(a.getX(i) / W * 3) * Math.cos(a.getY(i) / Hh * 3) * .9 - .4); g.computeVertexNormals(); add(g); const b = g.clone(), pa = b.attributes.position.array, n = b.attributes.normal.array; for (let i = 0; i < pa.length; i += 9) for (let k = 0; k < 3; k++) { let t = pa[i + k]; pa[i + k] = pa[i + 6 + k]; pa[i + 6 + k] = t; } for (let i = 0; i < n.length; i++) n[i] *= -1; add(b); add(cyl(.16, .16, Hh, 8).rotateX(Math.PI / 2), 1); break; }
    default: add(box(W - .025, Hh - .02, L - .025, .055));
  }
  return o;
}
const clamp01 = v => Math.max(0, Math.min(1, v));

const TINT = [null, new THREE.Color(0x2b3035), new THREE.Color(0xbfe6ef), new THREE.Color(0xb9bfc4), new THREE.Color(0x08090a), new THREE.Color(0xffb45a), new THREE.Color(0x17191b)];
const colObj = COLORS.map(c => new THREE.Color(c[1]));
export class Soup {
  constructor() { this.p = []; this.n = []; this.c = []; this.x = []; }
  add(g, m, color, glow = 0, metal = 0) {
    g = flat(g); const p = g.attributes.position, n = g.attributes.normal, v = new THREE.Vector3(), nm = new THREE.Matrix3().getNormalMatrix(m);
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i).applyMatrix4(m); this.p.push(v.x, v.y, v.z);
      v.fromBufferAttribute(n, i).applyMatrix3(nm).normalize(); this.n.push(v.x, v.y, v.z);
      this.c.push(color.r, color.g, color.b); this.x.push(glow, metal);
    }
  }
  geometry() {
    const g = new THREE.BufferGeometry(), A = (a, k) => new THREE.BufferAttribute(new Float32Array(a), k);
    g.setAttribute('position', A(this.p, 3)); g.setAttribute('normal', A(this.n, 3)); g.setAttribute('color', A(this.c, 3)); g.setAttribute('aX', A(this.x, 2));
    g.computeBoundingSphere(); return g;
  }
}

export function partInto(soup, p, ox = 0, oy = 0, oz = 0) {
  const d = dims(p), P = PARTS[p.id] || PARTS.brick, up = p.f > 3;
  const W = p.s[0], Hh = up ? d[2] : p.s[1] * PL, L = up ? d[1] * PL : p.s[2];
  const key = p.id + [W, Hh, L].join();
  if (!cache.has(key)) cache.set(key, shape(p.id, W, Hh, L));
  const c = centre(p), q = p.id === 'wing' && p.flip ? new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, Math.PI)).premultiply(FQ[p.f]) : FQ[p.f];
  const m = new THREE.Matrix4().compose(new THREE.Vector3(c[0] - ox, c[1] - oy, c[2] - oz), q, new THREE.Vector3(1, 1, 1));
  const ci = (p.c >= 0 && p.c < colObj.length) ? p.c : 0;
  const base = colObj[ci], glowing = COLORS[ci][2] ? 1 : 0, metal = ci === 9 || ci === 10 ? .55 : 0;
  const custom = designs.get(p.dat);
  if(custom) { for(const g of custom.parts) soup.add(g,m,base,glowing,metal); return; }
  if (p.cat) { bakeCatalogIntoSoup(soup, { ...p, spec: p.cat }, ox, oy, oz); return; }
  for (const [g, t, e] of cache.get(key)) soup.add(g, m, t ? TINT[t] : base, t ? e : (glowing ? Math.max(e, .9) : e * .4), t === 3 ? .9 : t ? 0 : metal);
  if (P.studs && p.f < 4) for (let i = 0; i < d[0]; i++) for (let k = 0; k < d[2]; k++) {
    if (p.id === 'hull') {
      // Only place deck studs inside the tapered boat hull envelope
      const lx = (i + .5) / d[0] - .5, lz = (k + .5) / d[2];
      const along = p.f === 0 ? lz : p.f === 2 ? 1 - lz : p.f === 1 ? (i + .5) / d[0] : 1 - (i + .5) / d[0];
      const halfSpan = along > 0.55 ? 0.5 * (1 - Math.pow((along - 0.55) / 0.45, 1.4) * 0.85) : 0.48;
      const across = (p.f === 1 || p.f === 3) ? Math.abs(lz - .5) : Math.abs(lx);
      if (across > halfSpan) continue;
    }
    soup.add(studGeo, new THREE.Matrix4().makeTranslation(p.x + i + .5 - ox, (p.y + d[1]) * PL - .01 - oy, p.z + k + .5 - oz), base, glowing * .9, metal);
  }
}
export function buildGeometry(parts, com = [0, 0, 0]) { const s = new Soup(); for (const p of parts) partInto(s, p, com[0], com[1], com[2]); return s.geometry(); }
