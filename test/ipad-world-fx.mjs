// Headless Node verification test for Everbrick iPad-60FPS LEGO World FX Engine (js/lego_world_fx.js)
// Run on Linux worker (e.g. debian): node test/ipad-world-fx.mjs
// Optionally pass REAL_THREE=/path/to/three.module.js to verify against genuine Three.js!
import assert from 'node:assert/strict';
import {
  createLegoWorldFX,
  CITY_ATMOSPHERES,
  blackbodyColorRGB,
  SEA_LEVEL_DEFAULT,
  PLATE_H,
  WATER_IOR,
  ABS_IOR,
  TOMATO_POISSON,
  TOMATO_CRIT_STACK,
  MAX_EXTRA_DRAW_CALLS,
} from '../js/lego_world_fx.js';

// ============================================================================
// Lightweight Zero-Dependency Headless Three.js Mock (for standalone Node CI)
// ============================================================================
function createThreeMock() {
  class Vector2 {
    constructor(x = 0, y = 0) { this.x = x; this.y = y; }
    set(x, y) { this.x = x; this.y = y; return this; }
    copy(v) { this.x = v.x; this.y = v.y; return this; }
  }
  class Vector3 {
    constructor(x = 0, y = 0, z = 0) { this.x = x; this.y = y; this.z = z; }
    set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; }
    setScalar(s) { this.x = s; this.y = s; this.z = s; return this; }
    copy(v) { this.x = v.x; this.y = v.y; this.z = v.z; return this; }
    normalize() {
      const l = Math.hypot(this.x, this.y, this.z) || 1;
      this.x /= l; this.y /= l; this.z /= l;
      return this;
    }
  }
  class Vector4 {
    constructor(x = 0, y = 0, z = 0, w = 0) { this.x = x; this.y = y; this.z = z; this.w = w; }
    set(x, y, z, w) { this.x = x; this.y = y; this.z = z; this.w = w; return this; }
    copy(v) { this.x = v.x; this.y = v.y; this.z = v.z; this.w = v.w; return this; }
  }
  class Color {
    constructor(r = 1, g = 1, b = 1) {
      if (typeof r === 'number' && g === undefined) {
        this.r = ((r >> 16) & 255) / 255;
        this.g = ((r >> 8) & 255) / 255;
        this.b = (r & 255) / 255;
      } else {
        this.r = r; this.g = g; this.b = b;
      }
    }
    setRGB(r, g, b) { this.r = r; this.g = g; this.b = b; return this; }
    copy(c) { this.r = c.r; this.g = c.g; this.b = c.b; return this; }
  }
  class Euler {
    constructor(x = 0, y = 0, z = 0) { this.x = x; this.y = y; this.z = z; }
    set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; }
  }
  class Quaternion {
    constructor(x = 0, y = 0, z = 0, w = 1) { this.x = x; this.y = y; this.z = z; this.w = w; }
    identity() { this.x = 0; this.y = 0; this.z = 0; this.w = 1; return this; }
    setFromEuler(e) {
      const c1 = Math.cos(e.x / 2), c2 = Math.cos(e.y / 2), c3 = Math.cos(e.z / 2);
      const s1 = Math.sin(e.x / 2), s2 = Math.sin(e.y / 2), s3 = Math.sin(e.z / 2);
      this.x = s1 * c2 * c3 + c1 * s2 * s3;
      this.y = c1 * s2 * c3 - s1 * c2 * s3;
      this.z = c1 * c2 * s3 + s1 * s2 * c3;
      this.w = c1 * c2 * c3 - s1 * s2 * s3;
      return this;
    }
  }
  class Matrix4 {
    constructor() { this.elements = new Float32Array(16); this.elements[0] = this.elements[5] = this.elements[10] = this.elements[15] = 1; }
    compose(pos, q, sc) {
      const e = this.elements;
      e[0] = sc.x; e[1] = 0; e[2] = 0; e[3] = 0;
      e[4] = 0; e[5] = sc.y; e[6] = 0; e[7] = 0;
      e[8] = 0; e[9] = 0; e[10] = sc.z; e[11] = 0;
      e[12] = pos.x; e[13] = pos.y; e[14] = pos.z; e[15] = 1;
      return this;
    }
  }
  class BufferAttribute {
    constructor(array, itemSize) {
      this.array = array;
      this.itemSize = itemSize;
      this.count = Math.floor(array.length / itemSize);
      this.needsUpdate = false;
    }
    getX(i) { return this.array[i * this.itemSize]; }
    getY(i) { return this.array[i * this.itemSize + 1]; }
    getZ(i) { return this.array[i * this.itemSize + 2]; }
    setX(i, v) { this.array[i * this.itemSize] = v; }
    setY(i, v) { this.array[i * this.itemSize + 1] = v; }
    setZ(i, v) { this.array[i * this.itemSize + 2] = v; }
  }
  class InstancedBufferAttribute extends BufferAttribute {}
  class BufferGeometry {
    constructor() { this.attributes = {}; this.disposed = false; }
    setAttribute(name, attr) { this.attributes[name] = attr; return this; }
    rotateX() { return this; }
    computeBoundingSphere() {}
    computeVertexNormals() {}
    clone() {
      const g = new BufferGeometry();
      for (const [k, v] of Object.entries(this.attributes)) {
        g.attributes[k] = new BufferAttribute(new v.array.constructor(v.array), v.itemSize);
      }
      return g;
    }
    dispose() { this.disposed = true; }
  }
  class PlaneGeometry extends BufferGeometry {
    constructor(w = 1, h = 1, ws = 1, hs = 1) {
      super();
      const cnt = (ws + 1) * (hs + 1);
      const pos = new Float32Array(cnt * 3);
      const nrm = new Float32Array(cnt * 3);
      for (let j = 0; j <= hs; j++) {
        for (let i = 0; i <= ws; i++) {
          const idx = (j * (ws + 1) + i) * 3;
          pos[idx] = (i / ws - 0.5) * w;
          pos[idx + 1] = 0;
          pos[idx + 2] = (j / hs - 0.5) * h;
          nrm[idx + 1] = 1;
        }
      }
      this.setAttribute('position', new BufferAttribute(pos, 3));
      this.setAttribute('normal', new BufferAttribute(nrm, 3));
    }
  }
  class SphereGeometry extends BufferGeometry {
    constructor() {
      super();
      this.setAttribute('position', new BufferAttribute(new Float32Array(36), 3));
      this.setAttribute('normal', new BufferAttribute(new Float32Array(36), 3));
    }
  }
  class DataTexture {
    constructor(data, width, height, format, type) {
      this.image = { data, width, height };
      this.format = format;
      this.type = type;
      this.needsUpdate = false;
      this.disposed = false;
    }
    dispose() { this.disposed = true; }
  }
  class ShaderMaterial {
    constructor(params = {}) {
      Object.assign(this, params);
      this.uniforms = params.uniforms || {};
      this.userData = {};
      this.disposed = false;
    }
    dispose() { this.disposed = true; }
  }
  class MeshPhysicalMaterial {
    constructor(params = {}) {
      this.roughness = params.roughness ?? 0.3;
      this.metalness = params.metalness ?? 0.0;
      this.clearcoat = params.clearcoat ?? 0.0;
      this.clearcoatRoughness = params.clearcoatRoughness ?? 0.2;
      this.ior = params.ior ?? 1.5;
      this.reflectivity = params.reflectivity ?? 0.5;
      this.userData = {};
      this.needsUpdate = false;
      this.disposed = false;
    }
    dispose() { this.disposed = true; }
  }
  class Object3D {
    constructor() {
      this.children = [];
      this.position = new Vector3();
      this.visible = true;
      this.name = '';
      this.userData = {};
    }
    add(...objs) { for (const o of objs) this.children.push(o); return this; }
    remove(...objs) { for (const o of objs) { const i = this.children.indexOf(o); if (i >= 0) this.children.splice(i, 1); } return this; }
    traverse(fn) { fn(this); for (const c of this.children) c.traverse?.(fn); }
  }
  class Group extends Object3D {}
  class Scene extends Object3D {
    constructor() { super(); this.fog = { color: new Color(), near: 100, far: 900 }; }
  }
  class Mesh extends Object3D {
    constructor(geometry, material) { super(); this.geometry = geometry; this.material = material; }
    dispose() {}
  }
  class InstancedMesh extends Mesh {
    constructor(geometry, material, maxCount) {
      super(geometry, material);
      this.isInstancedMesh = true;
      this.maxCount = maxCount;
      this.count = maxCount;
      this.instanceMatrix = { array: new Float32Array(maxCount * 16), needsUpdate: false };
      this.instanceColor = { array: new Float32Array(maxCount * 3), needsUpdate: false };
    }
    setMatrixAt(i, m) { this.instanceMatrix.array.set(m.elements, i * 16); }
    setColorAt(i, c) {
      const k = i * 3;
      this.instanceColor.array[k] = c.r;
      this.instanceColor.array[k + 1] = c.g;
      this.instanceColor.array[k + 2] = c.b;
    }
    dispose() {}
  }
  return {
    Vector2, Vector3, Vector4, Color, Euler, Quaternion, Matrix4,
    BufferAttribute, InstancedBufferAttribute, BufferGeometry, PlaneGeometry, SphereGeometry,
    DataTexture, ShaderMaterial, MeshPhysicalMaterial, Object3D, Group, Scene, Mesh, InstancedMesh,
    AgXToneMapping: 6,
    ACESFilmicToneMapping: 4,
    SRGBColorSpace: 'srgb',
    RGBAFormat: 1023,
    UnsignedByteType: 1009,
    RepeatWrapping: 1000,
    ClampToEdgeWrapping: 1001,
    LinearFilter: 1006,
    BackSide: 1,
    DoubleSide: 2,
    AdditiveBlending: 2,
  };
}

async function runSuite(label, THREE) {
  const scene = new THREE.Scene();
  scene.fog = scene.fog || { color: new THREE.Color(), near: 100, far: 900 };
  const renderer = { toneMapping: 0, toneMappingExposure: 1.0, outputColorSpace: '' };
  const camera = { position: new THREE.Vector3(0, SEA_LEVEL_DEFAULT + 18, 24) };
  const legacySea = new THREE.Group();
  legacySea.name = 'LegacySea';
  const flatOceanDummy = new THREE.Mesh(new THREE.PlaneGeometry(10, 10), new THREE.ShaderMaterial({}));
  flatOceanDummy.name = 'flatOcean';
  scene.add(legacySea, flatOceanDummy);

  const sunLight = { color: new THREE.Color(), intensity: 1 };
  const hemiLight = { color: new THREE.Color(), groundColor: new THREE.Color(), intensity: 1 };

  const fx = createLegoWorldFX(THREE, scene, renderer, camera, {
    seaLevel: SEA_LEVEL_DEFAULT,
    origin: { x: 0, y: SEA_LEVEL_DEFAULT, z: 0 },
    view: { sea: legacySea },
    sunLight,
    hemiLight,
  });

  // --------------------------------------------------------------------------
  // 1. iPad Draw-Call Budget & Solid-LEGO-Only Water (ZERO Flat Ocean Plane!)
  // --------------------------------------------------------------------------
  const s0 = fx.getStats();
  assert.equal(s0.drawCalls.withinIpadBudget, true, `Draw calls ${s0.drawCalls.totalMeshes} must be <= ${MAX_EXTRA_DRAW_CALLS}`);
  assert.ok(s0.drawCalls.totalMeshes <= 25, `Expected <= 25 total FX draw calls, got ${s0.drawCalls.totalMeshes}`);
  assert.equal(s0.water.mode, 'solid-lego-blocks-only', 'Water must be 100% solid 3D LEGO blocks');
  assert.equal(s0.water.hasFlatOceanPlane, false, 'Must NOT create any flat ocean plane');
  assert.equal(s0.water.legacyFlatOceanHidden, true, 'Legacy flat sea must be hidden');
  assert.equal(legacySea.visible, false, 'Legacy view.sea must be hidden');
  assert.equal(flatOceanDummy.visible, false, 'Named flatOcean mesh must be hidden');
  assert.equal(s0.water.plateStepHeight, PLATE_H, 'Solid water must step in 0.4-stud LEGO plate increments');
  assert.equal(s0.water.ior, WATER_IOR, 'Water optical IOR must be 1.333');
  assert.ok(s0.water.causticsUniform > 0.5, 'Caustics uniform must be active');
  assert.deepEqual(s0.water.beerLambertSigma, [0.42, 0.095, 0.048], 'Beer-Lambert absorption sigma must be calibrated');

  // Verify ~80% playable dry land / ~20% bounded LEGO Harbor Cove & River Channel!
  assert.ok(
    s0.water.landCoveragePct >= 72 && s0.water.landCoveragePct <= 88,
    `Expected ~80% playable dry land (72-88%), got ${s0.water.landCoveragePct.toFixed(1)}%`
  );
  assert.ok(
    s0.water.waterCoveragePct >= 12 && s0.water.waterCoveragePct <= 28,
    `Expected ~20% bounded Harbor Cove + River water (12-28%), got ${s0.water.waterCoveragePct.toFixed(1)}%`
  );
  assert.ok(s0.water.tileCount > 50, `Expected solid 2x4 LEGO water tiles > 50, got ${s0.water.tileCount}`);
  assert.ok(s0.water.brick2x2Count > 50, `Expected solid 2x2 studded LEGO water bricks > 50, got ${s0.water.brick2x2Count}`);
  assert.ok(s0.water.foamCount > 10, `Expected solid 1x2 studded LEGO foam plates > 10, got ${s0.water.foamCount}`);

  // Verify water physics rules (Harbor Cove + River are wet with buoyancy; city plaza is dry playable land!)
  const coveSample = fx.sampleWaterPhysics(-12, -68);
  assert.equal(coveSample.inWater, true, 'Harbor Cove (-12, -68) must be active solid LEGO water');
  assert.ok(coveSample.buoyancyAccel > 15, 'Harbor Cove water must apply upward buoyancy');
  const riverSample = fx.sampleWaterPhysics(-10, 20);
  assert.equal(riverSample.inWater, true, 'River channel near (-10, 20) must be active solid LEGO water');
  const plazaSample = fx.sampleWaterPhysics(48, 12);
  assert.equal(plazaSample.inWater, false, 'East City Plaza (48, 12) must be dry playable land');

  // Interactive splash rules check (Minifigure / vehicle / chunk splash)
  const spRes = fx.triggerWaterSplash({ x: -12, y: SEA_LEVEL_DEFAULT, z: -64 }, 8, 1.2);
  assert.ok(spRes.splashStudsSpawned >= 8, `Water splash should spawn >= 8 physical 1x1 studs, got ${spRes.splashStudsSpawned}`);

  // --------------------------------------------------------------------------
  // 2. All 6 City Atmospheres (Volumetric Sky, Clouds, Mist, God-Rays, Stars)
  // --------------------------------------------------------------------------
  const expectedStyles = ['modern', 'medieval', 'vitruvian', 'cyberpunk', 'japanese', 'spaceport'];
  assert.deepEqual(Object.keys(CITY_ATMOSPHERES), expectedStyles);
  const seenMist = new Set();
  for (const st of expectedStyles) {
    const cfg = fx.setCityAtmosphere(st);
    const snap = fx.getStats().atmosphere;
    assert.equal(cfg.id, st);
    assert.equal(snap.id, st);
    seenMist.add(snap.mistDensity);
    if (st === 'spaceport') assert.equal(snap.starIntensity, 1.0, 'Spaceport must show crisp twilight stars');
    if (st === 'vitruvian') assert.ok(snap.causticsIntensity >= 1.4, 'Vitruvian Mediterranean must have bright caustics');
    if (st === 'cyberpunk') assert.ok(snap.starIntensity > 0.3 && snap.mistDensity > 0.003, 'Cyberpunk must have neon twilight haze');
  }
  assert.equal(seenMist.size, 6, 'All 6 atmospheres must configure distinct mist/fog density');
  fx.setCityAtmosphere('modern');

  // --------------------------------------------------------------------------
  // 3. Injection-Molded ABS Plastic PBR Enhancer & Tone Mapping
  // --------------------------------------------------------------------------
  assert.ok(
    renderer.toneMapping === THREE.AgXToneMapping || renderer.toneMapping === THREE.ACESFilmicToneMapping,
    'Renderer must configure AgX or ACESFilmic tone mapping'
  );
  const testMat = new THREE.MeshPhysicalMaterial({ roughness: 0.5 });
  let prevHookRan = false;
  testMat.onBeforeCompile = () => { prevHookRan = true; };
  fx.applyLegoPlasticPBR(testMat, { sloped: true });
  assert.equal(testMat.ior, ABS_IOR, 'ABS plastic material must use IOR 1.54');
  assert.equal(testMat.userData.legoPlasticPBR.applied, true);
  assert.equal(testMat.userData.legoPlasticPBR.slopeRoughness, 0.42);
  const mockShader = {
    uniforms: {},
    vertexShader: '#include <common>\n#include <begin_vertex>',
    fragmentShader: '#include <common>\n#include <color_fragment>\n#include <roughnessmap_fragment>\n#include <normal_fragment_maps>\n#include <emissivemap_fragment>',
  };
  testMat.onBeforeCompile(mockShader, renderer);
  assert.equal(prevHookRan, true, 'applyLegoPlasticPBR must chain existing onBeforeCompile without clobbering');
  assert.ok(mockShader.uniforms.uLPGrainTex && mockShader.uniforms.uLPPebbleTex, 'Must bind procedural grain & pebbled slope textures');
  assert.ok(mockShader.fragmentShader.includes('lpMoldTint'), 'Must inject per-instance mold variation');
  assert.ok(mockShader.fragmentShader.includes('lpPeb'), 'Must inject frosted pebbled slope normal micro-bump');
  assert.ok(mockShader.fragmentShader.includes('lpWarmSSS'), 'Must inject warm backlit ABS subsurface glow');

  // --------------------------------------------------------------------------
  // 4. Mass-Conserving Tsunami Propagation, Seawall Overtop & Splash Return (< 1% drift)
  // --------------------------------------------------------------------------
  const massBefore = fx.getStats().water.initialMass;
  assert.ok(massBefore > 500, `Expected significant harbor+river water volume, got ${massBefore}`);
  fx.triggerTsunami({ x: -12, y: SEA_LEVEL_DEFAULT, z: -66 }, 1.85);

  let peakWaveSeen = 0;
  let maxAirborneSeen = 0;
  let maxFloodedStreets = 0;
  let maxSlopeCount = 0;
  let maxFloodPlates = 0;
  let maxMassDriftPct = 0;

  // Simulate 5.5 seconds of real-time 60 FPS tsunami surge & splashdown!
  for (let f = 0; f < 330; f++) {
    fx.update(1 / 60);
    const st = fx.getStats().water;
    if (st.peakWaveHeight > peakWaveSeen) peakWaveSeen = st.peakWaveHeight;
    if (st.airborneMass > maxAirborneSeen) maxAirborneSeen = st.airborneMass;
    if (st.floodedStreetCells > maxFloodedStreets) maxFloodedStreets = st.floodedStreetCells;
    if (st.slopeCount > maxSlopeCount) maxSlopeCount = st.slopeCount;
    if (st.floodPlateCount > maxFloodPlates) maxFloodPlates = st.floodPlateCount;
    if (st.massDriftPct > maxMassDriftPct) maxMassDriftPct = st.massDriftPct;
  }

  const wAfter = fx.getStats().water;
  assert.ok(peakWaveSeen > 1.8, `Tsunami must raise a real wave crest (> 1.8 studs), got ${peakWaveSeen.toFixed(2)}`);
  assert.ok(maxAirborneSeen > 0.5, `Tsunami must launch physical airborne 1x1 splash studs, got airborne=${maxAirborneSeen.toFixed(2)}`);
  assert.ok(maxSlopeCount > 30, `Tsunami wave fronts must switch into solid 45-deg LEGO slope bricks, got ${maxSlopeCount}`);
  assert.ok(maxFloodedStreets > 10, `Tsunami must physically overtop seawall & flood dry streets (> 10 cells), got ${maxFloodedStreets}`);
  assert.ok(maxFloodPlates > 10, `Flooded streets must render surging trans-cyan 2x2 LEGO plates, got ${maxFloodPlates}`);
  assert.ok(maxMassDriftPct < 1.0, `Peak water mass drift during tsunami & splashes must be < 1%, got ${maxMassDriftPct.toFixed(4)}%`);
  assert.ok(wAfter.massDriftPct < 1.0, `Post-splashdown mass drift must be < 1%, got ${wAfter.massDriftPct.toFixed(4)}%`);
  assert.equal(fx.getStats().nanCount, 0, 'Zero NaNs allowed in SWE or particle sim');

  // --------------------------------------------------------------------------
  // 5. 100% 3D LEGO Explosions, Blackbody Cooling & Fiery Fragmenting Asteroid
  // --------------------------------------------------------------------------
  const bbHot = blackbodyColorRGB(3000, 0);
  const bbOrg = blackbodyColorRGB(1900, 0);
  const bbRed = blackbodyColorRGB(1150, 0);
  const bbSmk = blackbodyColorRGB(550, 0);
  assert.equal(bbHot.stage, 'white-yellow');
  assert.equal(bbOrg.stage, 'orange');
  assert.equal(bbRed.stage, 'red');
  assert.equal(bbSmk.stage, 'smoke');
  assert.ok(bbHot.b > bbOrg.b && bbOrg.g > bbRed.g && bbSmk.heat === 0, 'Blackbody cooling colors must monotonically cool into opaque gray smoke');

  fx.triggerLegoExplosion({ x: 24, y: SEA_LEVEL_DEFAULT + 2, z: 10 }, 16);
  fx.update(1 / 60);
  const eHot = fx.getStats().explosions;
  assert.ok(eHot.hotFireBricks > 30, `Explosion must launch blazing 3D LEGO fireball bricks, got ${eHot.hotFireBricks}`);
  assert.ok(eHot.shockwaveStuds >= 32, `Explosion must spawn Sedov-Taylor trans-clear 1x1 shockwave studs, got ${eHot.shockwaveStuds}`);
  assert.ok(eHot.glassShards >= 16, `Explosion must spawn persistent sparkling glass shards, got ${eHot.glassShards}`);

  let sawCoolingOrangeRed = false;
  let sawGraySmoke = false;
  for (let f = 0; f < 180; f++) {
    fx.update(1 / 60);
    const ex = fx.getStats().explosions;
    if (ex.coolingOrangeRedBricks > 10) sawCoolingOrangeRed = true;
    if (ex.graySmokeBricks > 15) sawGraySmoke = true;
  }
  assert.equal(sawCoolingOrangeRed, true, '3D LEGO fireball bricks must cool through orange/red blackbody stages');
  assert.equal(sawGraySmoke, true, '3D LEGO fireball bricks must cool into thermally buoyant gray LEGO smoke bricks');

  // Incoming fiery LEGO asteroid -> mid-air fragmentation -> ground/water impact -> explosion + tsunami!
  const prevImpacts = fx.getStats().explosions.asteroidImpacts;
  const prevTsunamis = fx.getStats().water.tsunamiCount;
  fx.triggerAsteroidImpact({ x: -12, y: SEA_LEVEL_DEFAULT, z: -66 }, { flightTime: 1.5 });
  for (let f = 0; f < 160; f++) fx.update(1 / 60);
  const afterAst = fx.getStats();
  assert.ok(afterAst.explosions.midairFragments >= 4, `Asteroid must fragment in mid-air via ram pressure, got ${afterAst.explosions.midairFragments}`);
  assert.ok(afterAst.explosions.asteroidImpacts > prevImpacts, 'Asteroid must slam down and register impact');
  assert.ok(afterAst.water.tsunamiCount > prevTsunamis, 'Asteroid impact must automatically trigger mass-conserving tsunami');
  assert.ok(afterAst.water.massDriftPct < 1.0, `Mass drift after asteroid tsunami must stay < 1%, got ${afterAst.water.massDriftPct.toFixed(4)}%`);

  // --------------------------------------------------------------------------
  // 6. Live Tomato Stack Crush Experiment (Poisson nu=0.48, burst at stack ~38)
  // --------------------------------------------------------------------------
  // Short stack (20 tomatoes): squishes & bulges via nu=0.48, does NOT burst!
  fx.spawnTomatoStackCrush({ x: 32, y: SEA_LEVEL_DEFAULT + 2, z: 16 }, { count: 20 });
  for (let f = 0; f < 90; f++) fx.update(1 / 60);
  const tShort = fx.getStats().tomato;
  assert.ok(tShort.squished > 0, '20-tomato stack should visibly squish bottom tomatoes');
  assert.equal(tShort.burst, 0, '20-tomato stack (< 38) must NOT burst yet');
  assert.ok(tShort.minScaleY < 0.92 && tShort.maxScaleXZ > 1.04, 'Squished tomatoes must flatten scale_y & bulge scale_xz via Poisson nu=0.48');

  // Stack of 39 tomatoes: bottom tomato supports exactly 38 tomatoes above -> bursts right at stack ~38!
  fx.spawnTomatoStackCrush({ x: 35, y: SEA_LEVEL_DEFAULT + 2, z: 16 }, { count: 39 });
  for (let f = 0; f < 130; f++) fx.update(1 / 60);
  const tCrit = fx.getStats().tomato;
  assert.ok(tCrit.burst >= 1, `39-tomato stack (load=38) must burst bottom tomato, got burst=${tCrit.burst}`);
  assert.equal(tCrit.firstBurstLoad, 38, `First burst on 39-tomato stack must occur at load=38, got ${tCrit.firstBurstLoad}`);

  // Tall stack (44 tomatoes): bottom layers exceed stack load ~38 -> squish & BURST into persistent red 1x1 pulp studs!
  fx.spawnTomatoStackCrush({ x: 38, y: SEA_LEVEL_DEFAULT + 2, z: 16 }, { count: 44 });
  for (let f = 0; f < 150; f++) fx.update(1 / 60);
  const tTall = fx.getStats().tomato;
  assert.equal(tTall.criticalStackCount, TOMATO_CRIT_STACK);
  assert.equal(tTall.poissonRatio, TOMATO_POISSON);
  assert.ok(tTall.burst >= 5, `44-tomato stack must burst bottom tomatoes under load ~38, got burst=${tTall.burst}`);
  assert.ok(tTall.pulpStuds >= 60, `Bursting tomatoes must scatter persistent red 1x1 LEGO pulp studs, got ${tTall.pulpStuds}`);
  // Check finite-strain Poisson volume relation: scale_xz ≈ scale_y^(-0.48)
  const expectedBulge = Math.pow(tTall.minScaleY, -TOMATO_POISSON);
  assert.ok(
    Math.abs(tTall.maxScaleXZ - expectedBulge) < 0.05,
    `Poisson bulge mismatch: got scale_xz=${tTall.maxScaleXZ.toFixed(3)}, expected ~${expectedBulge.toFixed(3)}`
  );

  // Verify draw calls remain strictly within iPad 60 FPS budget even with EVERY system firing simultaneously!
  const peakStats = fx.getStats();
  assert.ok(
    peakStats.drawCalls.activeDrawCalls <= MAX_EXTRA_DRAW_CALLS && peakStats.drawCalls.totalMeshes <= MAX_EXTRA_DRAW_CALLS,
    `Peak iPad draw calls ${peakStats.drawCalls.activeDrawCalls}/${peakStats.drawCalls.totalMeshes} must stay <= ${MAX_EXTRA_DRAW_CALLS}`
  );

  // Clean disposal test
  fx.dispose();
  assert.equal(scene.children.some(c => c.name === 'EverbrickLegoWorldFX'), false, 'dispose() must cleanly remove FX group from scene');

  console.log(
    `[PASS:${label}] drawCalls=${peakStats.drawCalls.activeDrawCalls}/${peakStats.drawCalls.totalMeshes} (budget<=${MAX_EXTRA_DRAW_CALLS}) | ` +
    `land/water=${s0.water.landCoveragePct.toFixed(1)}%/${s0.water.waterCoveragePct.toFixed(1)}% solidBlocks=${s0.water.activeBrickInstances} | ` +
    `tsunami(wave=${peakWaveSeen.toFixed(2)}, flood=${maxFloodedStreets}, drift=${maxMassDriftPct.toFixed(4)}%) | ` +
    `astFrags=${afterAst.explosions.midairFragments} | tomato(burst=${tTall.burst} @load=${tTall.firstBurstLoad}, pulp=${tTall.pulpStuds}, sy=${tTall.minScaleY.toFixed(2)}, sxz=${tTall.maxScaleXZ.toFixed(2)}) | ` +
    `frameCpu=${peakStats.frameTimeMs.toFixed(2)}ms | NaNs=${peakStats.nanCount}`
  );
}

await runSuite('headless-mock', createThreeMock());

if (process.env.REAL_THREE) {
  const realThree = await import(process.env.REAL_THREE);
  await runSuite('real-three.module.js', realThree);
}
