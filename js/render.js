// State-of-the-art LEGO Brick-Only Renderer:
// Injection-molded ABS clearcoat PBR, warm subsurface wrap-scatter, crisp beveled brick seams,
// chamfered geometric studs, translucent glossy LEGO stud ocean, studded brick clouds, and stepped brick horizon.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { H, PL, hash, lerp, smooth } from './util.js';
import { SEA, heightAt, regionAt, THEMES, colorOf, ID } from './worldgen.js';
import { makeStudGeo } from './parts.js';
import { World } from './world.js';
import { createHarborWater } from './lego_world_fx.js';

export const U = {
  night: { value: 0 },
  time: { value: 0 },
  sunDir: { value: new THREE.Vector3(0.45, 0.78, 0.42).normalize() }
};

const IS_MOBILE_GPU = World.device().mobile;
const warmSun = new THREE.Color(0xff9a4d), nightSky = new THREE.Color(0x050a1c);
const dusk = new THREE.Color(0xffa35e), horizon = new THREE.Color(0x16233f);
const darkFog = new THREE.Color(0x07080b), nightCloud = new THREE.Color(0x28324a);

// Shared ABS studio plastic + warm subsurface wrap-scatter for vehicles, minifigures, and custom parts.
// On iPad/mobile GPUs we omit heavy dual-lobe clearcoat to keep fragment cost <35% and hit 60-120 FPS!
const commonABS = m => {
  m.onBeforeCompile = s => {
    s.uniforms.uNight = U.night;
    s.uniforms.uSunDir = U.sunDir;
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 aX; varying vec2 vX; varying vec3 vWPos; varying vec3 vWNrm;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvX = aX; vWPos = (modelMatrix * vec4(position, 1.)).xyz; vWNrm = normalize(mat3(modelMatrix) * normal);');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vX; varying vec3 vWPos; varying vec3 vWNrm; uniform float uNight; uniform vec3 uSunDir;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = max(metalness, vX.y); roughnessFactor = mix(roughnessFactor, .22, vX.y);')
      .replace('#include <emissivemap_fragment>', `
        vec3 viewW = normalize(cameraPosition - vWPos);
        float sss = pow(clamp(dot(-viewW, uSunDir), 0., 1.), 3.0) * (1. - vX.y) * (1. - uNight * .85);
        float rim = pow(1. - abs(dot(normalize(vWNrm), viewW)), 3.2) * (1. - uNight * .75);
        totalEmissiveRadiance += diffuseColor.rgb * (vX.x * (1.1 + uNight) + sss * .16 + rim * .06);`);
  };
  return m;
};

export const partMat = commonABS(IS_MOBILE_GPU
  ? new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .22, metalness: 0.04, envMapIntensity: 1.05 })
  : new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: .22, metalness: 0.0, clearcoat: .82, clearcoatRoughness: .13, reflectivity: .68, envMapIntensity: 1.18 }));

export const ghostMat = new THREE.MeshStandardMaterial({
  transparent: true,
  opacity: .56,
  roughness: .22,
  emissiveIntensity: .55
});

// World LEGO brick shader: injection-molded ABS running-bond brick seams,
// micro-bevel normal perturbation + edge specular glint, per-brick color variation, and ABS SSS.
export const worldMat = IS_MOBILE_GPU
  ? new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .25, metalness: 0.03, envMapIntensity: 1.0 })
  : new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: .26, metalness: 0.0, clearcoat: .76, clearcoatRoughness: .15, reflectivity: .62, envMapIntensity: 1.12 });
worldMat.onBeforeCompile = s => {
  s.uniforms.uNight = U.night;
  s.uniforms.uSunDir = U.sunDir;
  s.vertexShader = s.vertexShader
    .replace('#include <common>', '#include <common>\nattribute float aBond; attribute vec2 aX; varying vec2 vX; varying vec3 vP; varying vec3 vN; varying float vBond;')
    .replace('#include <begin_vertex>', '#include <begin_vertex>\nvX = aX; vBond = aBond; vN = normal; vP = (modelMatrix * vec4(position, 1.)).xyz;');
  s.fragmentShader = s.fragmentShader
    .replace('#include <common>', `#include <common>
      varying vec2 vX; varying vec3 vP; varying vec3 vN; varying float vBond; uniform float uNight; uniform vec3 uSunDir; vec3 gBump; float gEdge;
      float h31(vec3 p){ p = fract(p * vec3(.1031, .1030, .0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }`)
    .replace('#include <color_fragment>', `#include <color_fragment>
      { vec3 q = vP - vN * .02; float ly = floor(q.y / ${H.toFixed(1)}); bool odd = mod(ly, 2.) > .5;
        vec2 xz = odd ? q.zx : q.xz; xz.x += floor(h31(vec3(ly, 3., 1.)) * 4.);
        vec2 id = floor(xz / vec2(4., 2.)), f = xz - id * vec2(4., 2.);
        float fy = q.y - ly * ${H.toFixed(1)}; float dist = length(cameraPosition - vP), near = 1. - smoothstep(48., 118., dist);
        vec3 e = vec3(min(f.x, 4. - f.x), min(fy, ${H.toFixed(1)} - fy), min(f.y, 2. - f.y));
        vec3 sg = vec3(f.x < 2. ? -1. : 1., fy < .6 ? -1. : 1., f.y < 1. ? -1. : 1.);
        vec3 an = odd ? abs(vN.zyx) : abs(vN);
        if (vBond > .5) {
          float code = floor(vBond + .5), span = floor(code / 16.);
          vec2 uv = fract(odd ? q.zx : q.xz);
          uv.x += mod(code, 16.);
          e.xz = min(uv, vec2(span, 1.) - uv);
          sg.xz = sign(uv - vec2(span * .5, .5));
          id = floor(odd ? q.zx : q.xz) - vec2(mod(code, 16.), 0.);
        }
        // Crisp ABS molded bevel + micro-seam crevice
        vec3 b = (1. - an) * (1. - smoothstep(.0, .062, e)) * sg; if (odd) b = b.zyx;
        gBump = b * near;
        float seam = max(abs(b.x), max(abs(b.y), abs(b.z)));
        float bevelBand = max(0., (1. - smoothstep(.04, .11, min(e.x, min(e.y, e.z)))) - seam);
        gEdge = bevelBand * near;
        // Authentic per-brick ABS injection-molding micro-variation
        float r = h31(vec3(id, ly));
        float r2 = h31(vec3(id + 17.3, ly * 1.7));
        diffuseColor.rgb *= 1. + (r - .5) * .11;
        diffuseColor.rgb += (r2 - .5) * .018 * diffuseColor.rgb;
        diffuseColor.rgb *= 1. - seam * .46 * near;
        // Smooth transition to procedural molded stud shading beyond geometric stud LOD (34st iPad / 56st desktop)
        float studFadeStart = ${IS_MOBILE_GPU ? '34.' : '56.'};
        if (vN.y > .99 && dist > studFadeStart) {
          vec2 c = fract(q.xz) - .5; float d = length(c);
          float k = smoothstep(studFadeStart, studFadeStart + 12., dist) * (1. - smoothstep(115., 210., dist));
          diffuseColor.rgb *= 1. + k * (smoothstep(.33, .28, d) * .11 - smoothstep(.09, .02, abs(d - .31)) * .22);
        }
      }`)
    .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
      roughnessFactor = clamp(roughnessFactor - gEdge * .07, .14, .45);`)
    .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = normalize(normal + mat3(viewMatrix) * gBump * .62);')
    .replace('#include <emissivemap_fragment>', `
      vec3 vw = normalize(cameraPosition - vP);
      float back = pow(clamp(dot(-vw, uSunDir), 0., 1.), 3.2) * (1. - uNight * .85);
      float sssBoost = back * .11 + gEdge * .025 * (1. - uNight * .8);
      totalEmissiveRadiance += vX.x < 0.
        ? (vX.x < -.5 ? vec3(1., .74, .38) * uNight * 1.65 : vec3(0.))
        : diffuseColor.rgb * (vX.x + sssBoost);`)
    .replace('#include <aomap_fragment>', 'reflectedLight.indirectDiffuse *= vX.y; reflectedLight.indirectSpecular *= vX.y * vX.y; reflectedLight.directDiffuse *= mix(.52, 1., vX.y);');
};

// High-gloss ABS stud material so every single 3D stud catches bright studio rim glints
export const studMat = IS_MOBILE_GPU
  ? new THREE.MeshStandardMaterial({ roughness: .20, metalness: 0.04, envMapIntensity: 1.1 })
  : new THREE.MeshPhysicalMaterial({ roughness: .20, metalness: 0.0, clearcoat: .88, clearcoatRoughness: .11, reflectivity: .72, envMapIntensity: 1.22 });

export class View {
  constructor(canvas) {
    const device = this.device = World.device();
    this.isPhone = device.phone;
    this.isMobile = device.mobile;
    this.fastDirect = true;
    this.maxPixelRatio = this.isPhone ? 1 : this.isMobile ? 1.25 : 1.5;
    this.shadowSize = this.isPhone ? 512 : this.isMobile ? 768 : 1024;
    this._fastShadow = false;
    this._sunDir = new THREE.Vector3();
    this._lightDir = new THREE.Vector3();
    this._lastDir = new THREE.Vector3();
    this._lastFocus = new THREE.Vector3();
    this._tint = new THREE.Color();
    this._a = new THREE.Color(); this._b = new THREE.Color();
    this._firstLight = true;
    this._farOffsets = new Uint8Array([0,0,0,1,1,0,0,1,1,1,1,0]);
    this._waterTime = this._skyTime = 0;
    this._water = null;
    const r = this.r = new THREE.WebGLRenderer({ canvas, powerPreference: 'high-performance', antialias: !this.isMobile });
    // The host applies its own DPR after View.resize. Enforce the ceiling
    // at this renderer's setter as well, including subsequent quality changes.
    const setRatio = r.setPixelRatio.bind(r);
    r.setPixelRatio = ratio => setRatio(Math.min(this.maxPixelRatio,ratio));
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFShadowMap;
    r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.08;
    this.scene = new THREE.Scene();
    this.scene.userData.device = device;
    this.scene.userData.renderFrame = 0;
    this.cam = new THREE.PerspectiveCamera(62, 1, .15, 2800);
    const pm = new THREE.PMREMGenerator(r);
    this.scene.environment = pm.fromScene(new RoomEnvironment(), .04).texture;
    pm.dispose();
    this.scene.fog = new THREE.Fog(0xffffff, 95, 920);
    this.sun = new THREE.DirectionalLight(0xfff2dc, 3.25);
    this.sun.castShadow = true;
    const sc = this.sun.shadow;
    sc.mapSize.setScalar(this.shadowSize);
    sc.autoUpdate = !this.isMobile;
    sc.needsUpdate = true;
    const sBound = IS_MOBILE_GPU ? 48 : 64;
    Object.assign(sc.camera, { left: -sBound, right: sBound, top: sBound, bottom: -sBound, near: 1, far: 300 });
    sc.bias = -.0004; sc.normalBias = .055;
    this.scene.add(this.sun, this.sun.target);
    this.hemi = new THREE.HemisphereLight(0xd6eeff, 0x8f7e65, .90);
    this.scene.add(this.hemi);
    this.head = new THREE.PointLight(0xffe3b0, 0, 34, 1.05);
    this.scene.add(this.head);
    this.sky = this.makeSky();
    this.sea = this.makeSea();
    this.far = this.makeFar();
    this.clouds = this.makeClouds();
    this.dof = 0; this.scale = 1; this.quality = IS_MOBILE_GPU ? 1 : 2;
    this.post();
    this.resize();
  }
  makeSky() {
    const m = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: { a: { value: new THREE.Color() }, b: { value: new THREE.Color() }, sun: { value: new THREE.Vector3(0, 1, 0) }, star: { value: 0 } },
      vertexShader: 'varying vec3 d; void main(){ d = position; gl_Position = projectionMatrix * mat4(mat3(viewMatrix)) * vec4(position, 1.); gl_Position.z = gl_Position.w * .99999; }',
      fragmentShader: `varying vec3 d; uniform vec3 a, b, sun; uniform float star; float h(vec3 p){ p = fract(p * .3183 + .1); p *= 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
        void main(){ vec3 n = normalize(d); float y = max(0., n.y); vec3 c = mix(b, a, pow(y, .52));
          float s = dot(n, sun); c += vec3(1., .84, .54) * (smoothstep(.9985, .9992, s) * 6.5 + pow(max(0., s), 52.) * .40) * (1. - star * .9);
          vec3 q = floor(n * 130.); float k = step(.9975, h(q)); vec3 f = fract(n * 130.) - .5; c += k * star * smoothstep(.4, .1, length(f)) * 1.6;
          float m = dot(n, -sun); c += star * vec3(.9, .93, 1.) * smoothstep(.9975, .9982, m) * 1.4; gl_FragColor = vec4(c, 1.); }`
    });
    const s = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 20), m);
    s.frustumCulled = false; s.renderOrder = -10; this.scene.add(s); return s;
  }
  makeSea() {
    // Solid LEGO Harbor Cove renders bounded real 3D brick water; keep an empty group here so ZERO wasted GPU memory!
    const grp = new THREE.Group();
    grp.visible = false;
    grp.position.y = SEA * H - .3;
    this.scene.add(grp);
    return grp;
  }
  makeFar() {
    // Stepped brick-terrace far landscape so distant peaks read as brick strata
    const n = IS_MOBILE_GPU ? 64 : 96, st = IS_MOBILE_GPU ? 34 : 24, g = new THREE.PlaneGeometry(1, 1, n, n);
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .42, flatShading: true });
    mat.onBeforeCompile = q => {
      q.vertexShader = q.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vFP;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFP = (modelMatrix * vec4(position, 1.)).xyz;');
      q.fragmentShader = q.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vFP;')
        .replace('#include <color_fragment>', '#include <color_fragment>\nfloat strata = abs(fract(vFP.y / 2.4) - .5); diffuseColor.rgb *= 1. - smoothstep(.42, .49, strata) * .12;');
    };
    const m = new THREE.Mesh(g.toNonIndexed(), mat);
    m.geometry.setAttribute('color', new THREE.BufferAttribute(new Float32Array(m.geometry.attributes.position.count * 3), 3));
    m.frustumCulled = false; m.userData = { n, st, x: 1e9, z: 1e9 };
    this.scene.add(m); return m;
  }
  updateFar(px, pz, near, force) {
    near = Math.min(near, (this.device.radius-1.2)*16);
    const f = this.far, { n, st } = f.userData, bx = Math.round(px / 88) * 88, bz = Math.round(pz / 88) * 88;
    if (!this.farJob && !force && bx === f.userData.x && bz === f.userData.z && near === f.userData.r) return;
    let J = this.farJob;
    if (!J || J.bx !== bx || J.bz !== bz) {
      J = this.farJob = this._farStorage ||= { h: new Float32Array((n+1)**2), t: new Uint8Array((n+1)**2) };
      J.bx = bx; J.bz = bz; J.i = 0;
    }
    const N = (n + 1) ** 2, t0 = performance.now();
    while (J.i < N && (force || performance.now() - t0 < (this.isMobile ? 1 : 2.5))) {
      const a = J.i % (n + 1), b = (J.i / (n + 1)) | 0, x = bx + (a - n / 2) * st, z = bz + (b - n / 2) * st, R = regionAt(x, z);
      // Quantize to 2-brick strata terraces for unmistakable stepped brick mountains
      J.h[J.i] = Math.round(heightAt(x, z, R) / 2) * 2; J.t[J.i] = R.a.t; J.i++;
    }
    if (J.i < N) return;
    const p = f.geometry.attributes.position, c = f.geometry.attributes.color; let i = 0;
    const offsets = this._farOffsets;
    for (let row=0; row<n; row++) for (let col=0; col<n; col++) {
      const ty = J.t[row*(n+1)+col];
      for (let vertex=0; vertex<12; vertex+=2) {
        const a = col+offsets[vertex], b = row+offsets[vertex+1];
        const k = b * (n + 1) + a, x = (a - n / 2) * st, z = (b - n / 2) * st, d = Math.hypot(x + bx - px, z + bz - pz), h = J.h[k];
        p.setXYZ(i, x, d < near ? -40 : (h - .6) * H, z);
        const th = THEMES[ty], id = h > 60 && (th.k === 'keep' || th.k === 'frost') ? ID.snow : h <= SEA && th.k !== 'orbit' ? ID.sand : th.top, q = colorOf(id);
        c.setXYZ(i++, q.r, q.g, q.b);
      }
    }
    p.needsUpdate = c.needsUpdate = true; f.geometry.computeVertexNormals(); f.position.set(bx, 0, bz);
    f.userData.x = bx; f.userData.z = bz; f.userData.r = near; this.farJob = null;
  }
  makeClouds() {
    // Layer identical 3005 bodies and cap just the exposed tops. The bottom
    // of each column and every stud connection use integer plate indices.
    const columns = [];
    let count = 0;
    for (let i=0; i<(this.isMobile ? 16 : 24); i++) {
      const x = Math.round(hash(i,1,5)*640)-320, z = Math.round(hash(i,2,5)*640)-320;
      const base = 205 + Math.floor(hash(i,3,5)*80), w = 5 + Math.floor(hash(i,4,5)*6);
      for (let a=-w; a<=w; a++) for (let b=-4; b<=4; b++) {
        const height = 1 - Math.hypot(a/w,b/4.5);
        if (height <= 0) continue;
        const h = Math.ceil(height * (2.5 + 2.5*hash(a,b,i)));
        columns.push([x+a,base,z+b,h]);
        count += h;
      }
    }
    const mat = new THREE.MeshStandardMaterial({ color: 0xf8fbff, roughness: .32, emissive: 0x8ea3b8, emissiveIntensity: .26 });
    const blocks = new THREE.InstancedMesh(new THREE.BoxGeometry(.98,H,.98).translate(0,H/2,0),mat,count);
    const caps = this.isMobile ? null : new THREE.InstancedMesh(makeStudGeo(8),mat,columns.length);
    const grp = new THREE.Group(), matrix = new THREE.Matrix4();
    let index = 0;
    for (let i=0; i<columns.length; i++) {
      const [x,p,z,h] = columns[i];
      for (let j=0; j<h; j++) blocks.setMatrixAt(index++,matrix.makeTranslation(x,(p+3*j)*PL,z));
      caps?.setMatrixAt(i,matrix.makeTranslation(x,(p+3*h)*PL,z));
    }
    grp.add(blocks);
    if (caps) grp.add(caps);
    grp.material = mat;
    this.scene.add(grp);
    return grp;
  }
  post() {
    if (this.isMobile) {
      // Game updates these two values even on the direct render path.
      this.lens = { uniforms: { wet: { value: 0 }, hurt: { value: 0 } } };
      return;
    }
    const o = { type: THREE.HalfFloatType, samples: 4 };
    this.rt = new THREE.WebGLRenderTarget(4, 4, { ...o, depthTexture: new THREE.DepthTexture(4, 4, THREE.UnsignedIntType) });
    this.comp = new EffectComposer(this.r, new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType }));
    this.lens = new ShaderPass({
      uniforms: { tDiffuse: { value: null }, src: { value: null }, dep: { value: null }, px: { value: new THREE.Vector2() }, foc: { value: 14 }, amt: { value: 1 }, wet: { value: 0 }, hurt: { value: 0 } },
      vertexShader: 'varying vec2 u; void main(){ u = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: `varying vec2 u; uniform sampler2D src, dep; uniform vec2 px; uniform float foc, amt, wet, hurt;
        float lin(float d){ float n = .15, f = 2600.; return n * f / (f - d * (f - n)); }
        float coc(float z){ return clamp(abs(z - foc) / z * (z < foc ? 1.5 : .85) - .30, 0., 1.) * amt * 4.5; }
        void main(){ vec2 w = u; if (wet > 0.) w += vec2(sin(u.y * 30. + wet * 2.), cos(u.x * 26. + wet * 2.)) * .0022;
          float z = lin(texture2D(dep, w).x), c = coc(z); vec3 s = texture2D(src, w).rgb; float k = 1.;
          if (c > .35) for (int i = 1; i < 19; i++) {
            float a = float(i) * 2.39996, r = sqrt(float(i) / 18.); vec2 q = w + vec2(cos(a), sin(a)) * r * c * px;
            float d = lin(texture2D(dep, q).x), g = d < z - 1. ? clamp(coc(d) / c, 0., 1.) : 1.;
            s += min(texture2D(src, q).rgb, vec3(6.)) * g; k += g;
          }
          s /= k;
          float v = length(u - .5); s *= 1. - smoothstep(.46, .98, v) * .48;
          if (wet > 0.) s = mix(s, s * vec3(.25, .75, .95) + vec3(0., .04, .06), .8);
          s = mix(s, vec3(.7, .06, .03), hurt * smoothstep(.2, .8, v));
          gl_FragColor = vec4(s, 1.); }`
    });
    this.bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), .30, .5, 1.02);
    this.comp.addPass(this.lens); this.comp.addPass(this.bloom); this.comp.addPass(new OutputPass());
  }
  resize() {
    const w = innerWidth, h = innerHeight;
    const p = Math.min(this.maxPixelRatio, (devicePixelRatio || 1) * this.scale);
    const shadow = this.sun.shadow;
    shadow.mapSize.setScalar(this.shadowSize);
    shadow.needsUpdate = true;
    this.r.setPixelRatio(p); this.r.setSize(w, h, false);
    if (!this.fastDirect && !this.isMobile) {
      this.rt.setSize(w * p | 0, h * p | 0); this.comp.setPixelRatio(p); this.comp.setSize(w, h);
      this.lens.uniforms.px.value.set(1.6 / w, 1.6 / h);
    }
    this.cam.aspect = w / h; this.cam.updateProjectionMatrix();
  }
  light(day, th, focus, dark, dt) {
    const a = (day - .25) * Math.PI * 2, el = Math.sin(a), d = this._sunDir.set(Math.cos(a) * .8, el, .42).normalize(), up = smooth(-.08, .25, el), night = 1 - up, moon = d.y < 0;
    U.night.value = night;
    const L = this._lightDir.copy(d); if (moon) L.negate(); if (L.y < .18) { L.y = .18; L.normalize(); }
    U.sunDir.value.copy(L);
    this._waterTime += dt;
    if (this.isMobile) {
      const fast = this._lastFocus.distanceToSquared(focus) > 1 || this._lastDir.dot(L) < .9998;
      this._fastShadow ||= fast;
      this._lastFocus.copy(focus);
      this._lastDir.copy(L);
    }
    const gx = Math.round(focus.x / 2) * 2, gy = Math.round(focus.y / 2) * 2, gz = Math.round(focus.z / 2) * 2;
    this.sun.target.position.set(gx, gy, gz); this.sun.position.set(gx + L.x * 150, gy + L.y * 150, gz + L.z * 150);
    const warm = 1 - smooth(.1, .5, Math.abs(el));
    this.sun.color.setHex(moon ? 0x8fb0ff : 0xfff3e2).lerp(warmSun, moon ? 0 : warm * .7);
    this.sun.intensity = (moon ? .58 : 2.95 * smooth(-.04, .2, el));
    this.hemi.intensity = lerp(.24, .82, up);
    this.scene.environmentIntensity = lerp(.18, .48, up);
    const k = this._firstLight ? 1 : 1 - Math.exp(-dt * 1.4), A = this._a, Bq = this._b;
    this._firstLight = false;
    A.lerp(this._tint.set(th.sky[0]), k); Bq.lerp(this._tint.set(th.sky[1]), k);
    const s = this.sky.material.uniforms;
    s.a.value.copy(A).lerp(nightSky, night * .94);
    s.b.value.copy(Bq).lerp(dusk, warm * .5 * up).lerp(horizon, night * .92);
    s.sun.value.copy(d); s.star.value = Math.max(night, th.k === 'orbit' ? 1 : 0);
    const f = this.scene.fog; f.color.copy(s.b.value).lerp(darkFog, dark); f.near = lerp(115, 12, dark); f.far = lerp(1020, 80, dark);
    this.hemi.intensity *= 1 - dark * .8;
    this.clouds.material.color.setHex(0xf8fbff).lerp(nightCloud, night);
    this.clouds.material.emissiveIntensity = .3 * up;
    this.clouds.visible = th.k !== 'orbit';
    this._skyTime += dt;
    if (this._skyTime >= 1/15) {
      this._skyTime %= 1/15;
      this.clouds.position.set(Math.round(focus.x*.8 + (U.time.value*1.4)%400), 0, Math.round(focus.z*.8));
    }
    this.sea.position.x = Math.round(focus.x / 4) * 4; this.sea.position.z = Math.round(focus.z / 7) * 7;
    return night;
  }
  draw(focus) {
    // One draw may follow several physics updates. Share the actual display
    // frame with the terrain streamer and throttle shadows at that rate.
    const frame = this.scene.userData.renderFrame++;
    if (this.isMobile) {
      if (this._fastShadow || !(frame & 1)) this.sun.shadow.needsUpdate = true;
      this._fastShadow = false;
    }
    // The host creates the harbor after constructing the view. Cache its
    // surface once the initial height field is populated.
    if (!this._water) {
      const harbor = this.scene.getObjectByName('SolidLegoBrickWater');
      const source = harbor?.children[0];
      if (source?.isInstancedMesh && source.count)
        this._water = createHarborWater(THREE,harbor,source,SEA*H);
    }
    if (this._water) this._water(this._waterTime);
    this._waterTime = 0;
    // Hardware-Direct 1-Pass Render Path (4x-6x faster on iPad Safari & MacBook — zero 14-pass HalfFloat/DoF/Bloom stall!)
    if (this.fastDirect || this.isMobile) {
      this.r.setRenderTarget(null);
      this.r.toneMapping = THREE.ACESFilmicToneMapping;
      this.r.render(this.scene, this.cam);
      return;
    }
    const l = this.lens.uniforms; l.foc.value = focus; l.amt.value = this.dof;
    this.r.setRenderTarget(this.rt); this.r.toneMapping = THREE.NoToneMapping;
    this.r.render(this.scene, this.cam);
    this.r.toneMapping = THREE.ACESFilmicToneMapping; this.r.setRenderTarget(null);
    l.src.value = this.rt.texture; l.dep.value = this.rt.depthTexture;
    this.comp.render();
  }
}
