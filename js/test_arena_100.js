// Everbrick Engine Test Arena — 100 Live Playable & Benchmarkable 3D Engine Scenarios
// Self-contained ES module: zero external imports beyond the passed THREE instance.
// Compatible with Browser (WebGL2 / Mac / iPad Touch 60 FPS) AND pure Node.js verification suites.
//
// Exports:
//   - ARENA_CATEGORIES (10 categories)
//   - ARENA_SCENARIOS  (100 distinct scenarios, IDs 1..100, 10 per category)
//   - createEngineTestArena(THREE, ctx)

export const ARENA_CATEGORIES = Object.freeze([
  { id: 'cosmic',     index: 1,  name: 'Cosmic & Planetary Scale',                     short: 'Cosmic',     icon: '☄️', color: '#7a3f98', range: [1, 10] },
  { id: 'structural', index: 2,  name: 'Structural FEA, Materials & Crushing',         short: 'FEA/Crush',  icon: '🏗️', color: '#d8402b', range: [11, 20] },
  { id: 'water',      index: 3,  name: 'Solid-Block LEGO Water, Waves & Tsunamis',     short: 'Water',      icon: '🌊', color: '#149a9c', range: [21, 30] },
  { id: 'aircraft',   index: 4,  name: 'Aircraft, Helicopters & Blade-Element Aero',   short: 'Aero',       icon: '✈️', color: '#2358b8', range: [31, 40] },
  { id: 'vehicles',   index: 5,  name: 'Cars, Trucks, Tanks & Technic Mechanisms',     short: 'Vehicles',   icon: '🏎️', color: '#ef5a2f', range: [41, 50] },
  { id: 'cities',     index: 6,  name: 'Procedural Cities & Architectural Styles',     short: 'Cities',     icon: '🏙️', color: '#3f9d46', range: [51, 60] },
  { id: 'terrain',    index: 7,  name: 'Macro Terrain, 1×4 Slopes, Biomes & Forests',  short: 'Terrain',    icon: '⛰️', color: '#6b8e23', range: [61, 70] },
  { id: 'building',   index: 8,  name: 'Building, Snapping, Spawning & Open Sets',     short: 'Building',   icon: '🧱', color: '#f0801f', range: [71, 80] },
  { id: 'minifig',    index: 9,  name: 'Adult Minifigure, Wardrobe & Character Phys',  short: 'Minifig',    icon: '🎭', color: '#d6a014', range: [81, 90] },
  { id: 'rendering',  index: 10, name: 'PBR, Volumetrics, Explosions & 100K Stress',   short: 'PBR/100K',   icon: '💥', color: '#1f2327', range: [91, 100] },
]);

const CAT_BY_ID = Object.fromEntries(ARENA_CATEGORIES.map(c => [c.id, c]));

const BRICK_H = 1.2;
const PLATE_H = 0.4;
const REAL_G = 9.81;

const ABS_PALETTE = Object.freeze({
  tomato: 0xd8402b,
  tangerine: 0xf0801f,
  sunflower: 0xf6b91c,
  meadow: 0x3f9d46,
  lagoon: 0x149a9c,
  cobalt: 0x2358b8,
  plum: 0x7a3f98,
  bubblegum: 0xec7fae,
  chalk: 0xf1eee6,
  fog: 0x9aa3a9,
  slate: 0x4d565d,
  coal: 0x1f2327,
  timber: 0x8a5631,
  dune: 0xd9bd87,
  sand: 0xe6cf9a,
  redRock: 0xc4633a,
  snow: 0xf5f8fb,
  waterDeep: 0x1158a6,
  waterMid: 0x1a86d4,
  waterShallow: 0x3bc4e8,
  foam: 0xf2f7fc,
  cyan: 0x5fe9ff,
  ember: 0xff6a2a,
  lime: 0xa8ff4f,
  rose: 0xff4f8a,
  gold: 0xffd23f,
  titanium: 0x8e99a4,
  glass: 0x8adcf0,
});

const ENGINEERING_MATERIALS = Object.freeze([
  { id: 'tomato',   name: 'Tomato',           density: 950,   yieldPa: 1.5e4,  brittle: false, hex: 0xe63422 },
  { id: 'glass',    name: 'Tempered Glass',   density: 2500,  yieldPa: 5.0e7,  brittle: true,  hex: 0x7fd4e6 },
  { id: 'wood',     name: 'Pine Wood',        density: 520,   yieldPa: 3.5e7,  brittle: false, hex: 0x8a5631 },
  { id: 'concrete', name: 'Concrete',         density: 2400,  yieldPa: 4.0e7,  brittle: true,  hex: 0x9aa3a9 },
  { id: 'abs',      name: 'LEGO ABS',         density: 1050,  yieldPa: 4.5e7,  brittle: false, hex: 0xd8402b },
  { id: 'steel',    name: 'Structural Steel', density: 7850,  yieldPa: 2.5e8,  brittle: false, hex: 0x6f7b85 },
  { id: 'titanium', name: 'Titanium Ti6Al4V', density: 4430,  yieldPa: 9.7e8,  brittle: false, hex: 0x8e99a4 },
  { id: 'cnt',      name: 'CNT Orbital',      density: 1400,  yieldPa: 6.3e10, brittle: false, hex: 0x3ee6ff },
]);

const OMR_40_IDS = Object.freeze([
  '10226-1', '10124-1', '6741-1', '7808-1', '5935-1', '1775-1', '4778-1', '613-1',
  '7236-1', '9395-1', '9397-1', '6509-1', '6521-1', '106-1', '6526-1', '6527-1', '889-1',
  '6195-1', '310-3', '311-1', '312-3', '314-1',
  '7140-1', '9396-1', '4017-1', '4037-1', '30054-1', '4489-1', '6516-1', '5983-1',
  '6878-1', '885-1', '891-1', '30051-1', '6966-1', '4494-1',
  '5891-1', '6040-1', '148-1', '30023-1',
]);

const ADULT_MINIFIG_PRESETS = Object.freeze([
  { id: 'builder',   name: 'Master Builder',    skin: 0xf7c92a, top: 0x2358b8, low: 0x1f3c7a, hatC: 0xf6b91c },
  { id: 'spaceman',  name: 'Classic Spaceman',  skin: 0xf7c92a, top: 0x2358b8, low: 0x2358b8, hatC: 0x2358b8 },
  { id: 'aviator',   name: 'Ace Aviator',       skin: 0xf2b72a, top: 0x8a5631, low: 0x3b434a, hatC: 0x4d565d },
  { id: 'knight',    name: 'Lion Knight',       skin: 0xf7c92a, top: 0x4d565d, low: 0x2f363d, hatC: 0x9aa3a9 },
  { id: 'firechief', name: 'Fire Chief',        skin: 0xd89b6a, top: 0x1f2327, low: 0x1f2327, hatC: 0xd8402b },
  { id: 'police',    name: 'Metro Officer',     skin: 0xf7c92a, top: 0x1e355e, low: 0x1a2230, hatC: 0x1e355e },
  { id: 'ninja',     name: 'Shadow Ninja',      skin: 0xf7c92a, top: 0x1f2327, low: 0x1a1e22, hatC: 0x1f2327 },
  { id: 'cyber',     name: 'Cyber Runner',      skin: 0xf3c8a0, top: 0x242833, low: 0x1a1d26, hatC: 0x7a3f98 },
  { id: 'pirate',    name: 'Pirate Captain',    skin: 0xd89b6a, top: 0xa32620, low: 0x2c2420, hatC: 0x1f2327 },
  { id: 'chef',      name: 'Master Chef',       skin: 0xf7c92a, top: 0xf1eee6, low: 0x2d343b, hatC: 0xf1eee6 },
  { id: 'racer',     name: 'GP Racer',          skin: 0xf7c92a, top: 0xf1eee6, low: 0xd8402b, hatC: 0xd8402b },
  { id: 'explorer',  name: 'Jungle Explorer',   skin: 0xf7c92a, top: 0xd9bd87, low: 0x6b472a, hatC: 0x5c3a1e },
  { id: 'orbital',   name: 'Orbital Commander', skin: 0xf7c92a, top: 0xf1eee6, low: 0xf1eee6, hatC: 0xf1eee6 },
  { id: 'scientist', name: 'Brick Scientist',   skin: 0xf3c8a0, top: 0xf1eee6, low: 0x4d565d, hatC: 0x8a5631 },
  { id: 'diver',     name: 'Deep Sea Diver',    skin: 0xf7c92a, top: 0x149a9c, low: 0x1f2327, hatC: 0xf6b91c },
  { id: 'synth',     name: 'Mech Synth',        skin: 0xa4acb1, top: 0x4d565d, low: 0x2d3339, hatC: 0x149a9c },
]);

function mkScenario(id, category, name, summary, systems, camera, config) {
  const cat = CAT_BY_ID[category];
  return Object.freeze({
    id,
    code: `#${String(id).padStart(2, '0')}`,
    category,
    categoryName: cat.name,
    categoryShort: cat.short,
    categoryIcon: cat.icon,
    categoryColor: cat.color,
    name,
    summary,
    systems: Object.freeze(systems),
    camera: Object.freeze({
      offset: Object.freeze(camera.offset),
      lookAt: Object.freeze(camera.lookAt),
      fov: camera.fov ?? 56,
    }),
    config: Object.freeze({ ...config }),
  });
}

// ============================================================================
// ALL 100 DISTINCT ENGINE TEST SCENARIOS (10 Categories × 10 Scenarios Each)
// ============================================================================
export const ARENA_SCENARIOS = Object.freeze([
  // ---------------- 1. Cosmic & Planetary Scale (#01–#10) ----------------
  mkScenario(1, 'cosmic', 'Chondrite Mid-Air Asteroid Breakup',
    'Porous stony chondrite enters at 14 km/s; dynamic ram pressure exceeds 2.2 MPa tensile limit causing pancake airburst breakup.',
    ['Ram Pressure', 'Airburst Fracture', 'Plasma Wake'],
    { offset: [38, 30, 56], lookAt: [0, 22, 0] },
    { entrySpeedKmS: 14.2, tensileMPa: 2.2, fragmentCount: 48, breakupAlt: 24, material: 'chondrite' }),

  mkScenario(2, 'cosmic', 'Iron-Nickel Hypervelocity Crater',
    'Dense Fe-Ni metallic bolide punches intact into layered bedrock, excavating a transient bowl, ejecta curtain & rebound peak.',
    ['Fe-Ni Cohesion', 'Crater Mechanics', 'Ejecta Curtain'],
    { offset: [44, 34, 48], lookAt: [0, 6, 0] },
    { densityKgM3: 7800, impactSpeedKmS: 18.5, craterRadius: 18, ejectaCount: 96, material: 'iron_nickel' }),

  mkScenario(3, 'cosmic', '1.44T-Brick Planetary Moon Shatter (4-Tier LOD)',
    'Four-tier hierarchical LOD moon (1.44 trillion virtual bricks) fracturing from tectonic crust plates down to physical bricks.',
    ['1.44T Virtual Bricks', '4-Tier LOD', 'Tectonic Fracture'],
    { offset: [56, 36, 68], lookAt: [0, 26, 0] },
    { virtualBricks: 1.44e12, lodTiers: 4, visualRadius: 16, tectonicPlates: 42, coreTempK: 5400 }),

  mkScenario(4, 'cosmic', '100 km CNT Space-Elevator (Zero Height Limit)',
    'Carbon-nanotube orbital tether rising 100 km with zero height cap, active climber carriage & exponential taper stress readout.',
    ['Zero Height Limit', '63 GPa CNT', 'Climber Kinematics'],
    { offset: [34, 42, 58], lookAt: [0, 32, 0] },
    { targetHeightKm: 100, tensileGPa: 63, climberSpeedMS: 280, markersKm: [10, 25, 50, 100] }),

  mkScenario(5, 'cosmic', 'Binary Asteroid Grazing Collision',
    'Spinning stony & basalt asteroids graze at oblique impact parameter b=0.62, transferring spin and pulling a tidal debris bridge.',
    ['Oblique Impact', 'Angular Momentum', 'Tidal Debris'],
    { offset: [42, 24, 52], lookAt: [0, 18, 0] },
    { massRatio: 0.45, impactParam: 0.62, spinRadS: 1.4, debrisBricks: 64, gravity: 0 }),

  mkScenario(6, 'cosmic', '64-Fragment Meteor Shower',
    'Swarm of 64 fiery LEGO meteors screaming along parallel radiant trajectories with glowing plasma wakes and staggered impacts.',
    ['64-Body Swarm', 'Radiant Trajectories', 'Shock Rings'],
    { offset: [52, 34, 56], lookAt: [0, 14, 0] },
    { meteorCount: 64, radiantDeg: 42, entryVel: 38, impactZoneR: 32 }),

  mkScenario(7, 'cosmic', 'Zero-G Starship Broadside & Recoil',
    'Microgravity naval duel between twin brick capital ships exchanging salvos with exact Newton 3rd-Law recoil & drifting hull debris.',
    ['Zero-G Dynamics', '3rd-Law Recoil', 'Shield Ripples'],
    { offset: [38, 22, 52], lookAt: [0, 18, 0] },
    { gravity: 0, shipMassKg: 48000, salvoRateHz: 1.8, recoilImpulseNS: 24000, turrets: 8 }),

  mkScenario(8, 'cosmic', '100,000 km Floating-Origin Precision Stack',
    'Precision 1:1 brick tower operating at virtual world coordinate x = 100,000,000 m via double-precision floating-origin rebasing.',
    ['Floating Origin', '100,000 km Offset', 'Sub-mm Stability'],
    { offset: [18, 12, 24], lookAt: [0, 7, 0] },
    { worldOffsetKm: 100000, stackBricks: 16, seamMm: 0.2, jitterToleranceMm: 0.001 }),

  mkScenario(9, 'cosmic', 'Capital Hyper-Beam Asteroid Belt',
    'Sweeping capital-class cyan hyper-beam cleaving a 36-asteroid belt along exact cut planes with molten seams and recoil scatter.',
    ['Ray-Plane Cleave', '36-Rock Belt', 'Thermal Glow'],
    { offset: [48, 28, 56], lookAt: [0, 18, 0] },
    { asteroidCount: 36, beamPowerGW: 420, sweepSpeedRadS: 0.55, beltRadius: 28 }),

  mkScenario(10, 'cosmic', 'Orbital Drop-Pod Re-Entry',
    'Armored drop-pod plunging from 40 km through Mach 8 plasma glow, deploying drogue + main canopies and firing retro-burners.',
    ['Mach 8 Heating', 'Parachute Drag', 'Retro-Burn Land'],
    { offset: [30, 26, 42], lookAt: [0, 16, 0] },
    { entryAltKm: 40, machPeak: 8.2, chuteDeployY: 22, retroBurnY: 9, targetPadR: 5 }),

  // ---------------- 2. Structural FEA, Materials & Crushing (#11–#20) ----------------
  mkScenario(11, 'structural', '1,000-Tomato Stack Crush & Burst (~#35)',
    'Tall ripe-tomato brick stack (15 kPa yield, ν=0.48) squashing laterally at base and bursting around #35 into red 1×1 pulp studs.',
    ['Column FEA', 'Poisson ν=0.48', 'Critical Crush #35'],
    { offset: [22, 18, 28], lookAt: [0, 12, 0] },
    { nominalStack: 1000, visualStack: 44, yieldPa: 15000, poisson: 0.48, critIndex: 35, material: 'tomato' }),

  mkScenario(12, 'structural', '2×2 ABS 3.5 km Crush vs Skinny Euler Buckling',
    'Side-by-side comparison: stocky 2×2 ABS compression limit (3.5 km) vs slender 1×1 tower failing early by elastic Euler buckling.',
    ['Euler P_cr=π²EI/L²', 'ABS 45 MPa', 'Slenderness Ratio'],
    { offset: [28, 20, 34], lookAt: [0, 14, 0] },
    { absCrushHeightKm: 3.5, slenderHeightBricks: 28, stockyHeightBricks: 28, modulusGPa: 2.3 }),

  mkScenario(13, 'structural', '12-Story Asymmetric Pier Demolition (Zero Sand)',
    'Severing SE/SW corner piers triggers true rigid-body tilting hinge and coherent multi-brick slab pancake collapse (zero sand!).',
    ['Rigid Hinged Tilt', 'Zero Sand Trick', '12-Story Frame'],
    { offset: [34, 24, 42], lookAt: [0, 14, 0] },
    { stories: 12, footprintStuds: 10, piersCut: ['SE', 'SW'], slabBricks: 240 }),

  mkScenario(14, 'structural', '18-Stud Cantilever Root-Snap',
    '18-stud horizontal brick beam under growing tip load shows live bending-moment heatmap until root stud-clutch shears cleanly.',
    ['Bending Moment M=FL', 'Stress Heatmap', 'Root Shear Snap'],
    { offset: [20, 14, 28], lookAt: [8, 9, 0] },
    { spanStuds: 18, rootClutchNm: 42, tipLoadStepN: 3.2, deflectionScale: 1.4 }),

  mkScenario(15, 'structural', 'Roman/Vitruvian Arch Keystone Collapse',
    'True compression-only masonry voussoir arch stands solidly until hydraulic puller extracts the central keystone, triggering inward collapse.',
    ['Voussoir Thrust Line', 'Keystone Extraction', 'Rigid Collapse'],
    { offset: [24, 14, 30], lookAt: [0, 9, 0] },
    { voussoirs: 11, archRadius: 9, keystonePullAtS: 2.2, abutmentMass: 120 }),

  mkScenario(16, 'structural', 'Suspension Bridge Cable Snap',
    'Parabolic main cables & vertical hangers carry deck traffic until east mid-span cable snaps, sending a torsional wave down the deck.',
    ['Cable Tension', 'Deck Torsion Wave', 'Progressive Unzip'],
    { offset: [36, 20, 44], lookAt: [0, 10, 0] },
    { spanStuds: 44, hangers: 16, snapTimeS: 2.0, towerHeight: 16 }),

  mkScenario(17, 'structural', 'Material Blast Gauntlet (Tomato/Glass/Wood/Concrete/Steel/Titanium)',
    'Six engineering walls struck simultaneously by a calibrated blast wave, proving real graded survival from splatter to titanium armor.',
    ['6 Real Materials', 'Blast Overpressure', 'Brittle vs Ductile'],
    { offset: [30, 18, 38], lookAt: [0, 6, 0] },
    { blastPeakMPa: 62, wallMaterials: ['tomato', 'glass', 'wood', 'concrete', 'steel', 'titanium'] }),

  mkScenario(18, 'structural', 'Domino Skyscraper Chain Reaction',
    'Seven escalating brick skyscrapers spaced at 0.62× height topple sequentially via momentum transfer and floor-by-floor fractures.',
    ['Momentum Cascade', '7 Skyscrapers', 'Impact Fracture'],
    { offset: [48, 28, 54], lookAt: [0, 14, 0] },
    { towerCount: 7, spacingRatio: 0.62, baseHeight: 14, heightStep: 2 }),

  mkScenario(19, 'structural', 'Ductile Steel Bridge Tank Overload',
    '65-ton LEGO battle tank rolls across a 45-ton steel truss span, driving ductile plastic yielding sag before dramatic mid-span buckle.',
    ['Ductile Plasticity', '65t Tank Overload', 'Truss Stress'],
    { offset: [34, 18, 38], lookAt: [0, 9, 0] },
    { tankMassTons: 65, bridgeRatingTons: 45, spanStuds: 34, yieldStrainPct: 2.4 }),

  mkScenario(20, 'structural', 'Exact 1:1 Stud-Clutch & 0.200 mm Seam Stress Rig',
    'Macro metrology rig measuring real 8.000 mm stud pitch, 4.800 mm stud Ø, 0.200 mm air seam, and 1.8 N single-stud pull-off force.',
    ['1.8 N Stud Clutch', '0.200 mm Seam', '8.000 mm Pitch'],
    { offset: [16, 12, 22], lookAt: [0, 7, 0] },
    { studPitchMm: 8.0, studDiamMm: 4.8, seamMm: 0.2, clutchForceN: 1.8, studCount: 4 }),

  // ---------------- 3. Solid-Block LEGO Water, Waves & Tsunamis (#21–#30) ----------------
  mkScenario(21, 'water', '28-Stud Mass-Conserving City-Inundation Tsunami',
    'Shallow-water mass-conserving 28-stud solid LEGO brick wave surges out of harbor onto coastal blocks with <0.1% mass drift.',
    ['28-Stud Tsunami', 'SWE Mass-Conserving', 'Solid Brick Water'],
    { offset: [46, 28, 50], lookAt: [0, 8, 0] },
    { waveHeightStuds: 28, gridN: 24, buildings: 12, massTolerancePct: 0.1 }),

  mkScenario(22, 'water', 'Deep-to-Shallow Beach Wave Shoaling',
    'Cross-section brick flume from deep sapphire to 1×4 sloped beach showing wavelength compression, shoaling amplification & foam surf.',
    ['Green Law H~d^-1/4', '1×4 Sloped Beach', 'Breaking Foam Studs'],
    { offset: [28, 16, 36], lookAt: [0, 5, 0] },
    { flumeLen: 36, deepDepth: 10, beachSlopeDeg: 14, wavePeriodS: 2.6 }),

  mkScenario(23, 'water', 'Starboard Hull-Breach Boat Flooding & Sinking',
    'Cargo vessel takes starboard breach below waterline, progressively flooding compartments, listing to 42° heel, and sinking with bubbles.',
    ['Compartment Flood', 'Heel Angle List', 'Buoyancy Loss'],
    { offset: [28, 16, 32], lookAt: [0, 5, 0] },
    { hullLen: 16, compartments: 4, breachSide: 'starboard', maxHeelDeg: 46, floodRateLps: 18 }),

  mkScenario(24, 'water', 'Metacentric Self-Righting vs Capsize',
    'Twin boats hit by identical 65° roll impulse: deep-keel positive-GM lifeboat self-rights while high-CG negative-GM barge capsizes.',
    ['Metacentric GM', 'Righting Arm GZ', 'Self-Right vs Flip'],
    { offset: [28, 14, 34], lookAt: [0, 5, 0] },
    { impulseDeg: 65, gmStableM: 1.45, gmUnstableM: -0.35, dampingRatio: 0.24 }),

  mkScenario(25, 'water', '50-Brick Slab Plunge -> Ring Wave Rocks Boat',
    '50-brick concrete slab plunges from 24 studs into calm LEGO brick pool, launching a concentric ring wave that pitches & rolls a sailboat.',
    ['Slab Impact Plunge', 'Radial Ring Wave', 'Boat Heave/Pitch'],
    { offset: [32, 20, 36], lookAt: [0, 7, 0] },
    { slabBricks: 50, dropHeightStuds: 24, waveSpeed: 12.5, boatDistStuds: 14 }),

  mkScenario(26, 'water', 'Great Escarpment Waterfall Cascade',
    'Continuous turquoise-and-foam LEGO water bricks pouring down a 32-stud stepped limestone cliff into a turbulent mist plunge pool.',
    ['32-Stud Cascade', 'Plunge Pool Mist', 'Brick Flow Stream'],
    { offset: [34, 24, 42], lookAt: [0, 14, 0] },
    { cliffHeightStuds: 32, flowBricks: 120, poolRadius: 16, mistStuds: 48 }),

  mkScenario(27, 'water', 'Storm-Scale Multi-Brick Swells',
    'Beaufort-10 ocean storm superimposing 4 directional wave harmonics (8-stud swells) tossing a brick trawler amid flying spray studs.',
    ['4-Harmonic Swells', '8-Stud Crests', 'Ship Seakeeping'],
    { offset: [36, 20, 42], lookAt: [0, 6, 0] },
    { beaufort: 10, swellHeightStuds: 8, harmonics: 4, sprayCount: 60 }),

  mkScenario(28, 'water', 'Submarine Ballast Dive & Blow',
    'Research sub floods ballast tanks to submerge cleanly beneath solid brick water, runs sonar sweep, then emergency-blows to broach.',
    ['Ballast Buoyancy', 'Submerged Cruise', 'Emergency Broach'],
    { offset: [30, 16, 36], lookAt: [0, 6, 0] },
    { maxDepthStuds: 11, diveTimeS: 4.0, cruiseTimeS: 3.5, blowImpulse: 18 }),

  mkScenario(29, 'water', 'Splash Stud Mass-Return Audit',
    'Closed hydrology basin tracking every ejected splash stud ballistically back into the pool to verify 100.00% water mass conservation.',
    ['Mass Conservation', 'Ballistic Splashes', 'Zero-Leak Audit'],
    { offset: [28, 18, 32], lookAt: [0, 6, 0] },
    { poolCells: 196, dropIntervalS: 1.8, splashBatch: 36, initialVolume: 784 }),

  mkScenario(30, 'water', 'Seaplane Water-Skim Takeoff & Wake Studs',
    'Twin-float LEGO seaplane accelerates across harbor bricks, transitions onto planing step with Kelvin V-wake studs, and lifts off.',
    ['Hydrodynamic Planing', 'Kelvin V-Wake', 'Water-to-Air Liftoff'],
    { offset: [38, 18, 42], lookAt: [0, 8, 0] },
    { takeoffSpeed: 24, planingSpeed: 11, wakeStuds: 64, runwayWaterLen: 54 }),

  // ---------------- 4. Aircraft, Helicopters & Blade-Element Aero (#31–#40) ----------------
  mkScenario(31, 'aircraft', 'OMR 10226 Sopwith Camel Runway Takeoff & Bank',
    'Classic OMR 10226 biplane accelerates down a marked runway, rotates at V_to, climbs out, and flies coordinated 35° banked turns.',
    ['OMR 10226-1', 'Blade-Element Lift', 'Coordinated Bank'],
    { offset: [38, 22, 46], lookAt: [0, 12, 0] },
    { omrId: '10226-1', vTakeoff: 19, bankMaxDeg: 35, wingArea: 14.5, runwayLen: 64 }),

  mkScenario(32, 'aircraft', 'Asymmetric Wing-Loss Mid-Flight Spiral',
    'Cruising brick fighter loses starboard wing mid-flight -> unbalanced rolling torque drives a rapid helical corkscrew spiral dive.',
    ['Asymmetric Lift ΔL', 'Snap-Roll Torque', 'Detached Wing Aero'],
    { offset: [36, 28, 44], lookAt: [0, 22, 0] },
    { cruiseAlt: 34, wingDetachAtS: 2.0, rollTorqueNm: 1850, spiralRateRadS: 3.4 }),

  mkScenario(33, 'aircraft', 'OMR 9396 Technic Rescue Helicopter VTOL & Rooftop Land',
    'OMR 9396 rescue helicopter lifts vertically, transitions to cyclic cruise, hovers over a skyscraper H-pad with downwash, and lands.',
    ['OMR 9396-1', 'Collective/Cyclic VTOL', 'Helipad Downwash'],
    { offset: [36, 26, 42], lookAt: [0, 16, 0] },
    { omrId: '9396-1', mainRotorRpm: 420, tailRotorRpm: 1680, helipadY: 18, cyclePeriodS: 12 }),

  mkScenario(34, 'aircraft', 'High-AoA Stall & Recovery Dive',
    'Aerobatic jet pitches past 18° critical AoA, triggering lift collapse and wingtip vortices before diving to recover airspeed.',
    ['Critical AoA 18°', 'CL/CD Stall Polar', 'Recovery Pullout'],
    { offset: [38, 26, 46], lookAt: [0, 20, 0] },
    { critAoADeg: 18, peakAoADeg: 27, clMax: 1.48, stallCl: 0.62, recoveryAlt: 14 }),

  mkScenario(35, 'aircraft', 'OMR 10124 Wright Flyer Ground-Effect Skim',
    'OMR 10124 twin-prop biplane skimming 1.5–4 studs over dunes demonstrating wing-in-ground-effect induced-drag reduction (k_IGE).',
    ['OMR 10124-1', 'Ground Effect k_IGE', 'Twin Pusher Props'],
    { offset: [28, 12, 34], lookAt: [0, 5, 0] },
    { omrId: '10124-1', wingspan: 14, skimHeightStuds: 2.4, inducedDragFactor: 0.56, speed: 12.5 }),

  mkScenario(36, 'aircraft', 'OMR 7140 X-Wing Sky-Ring Slalom',
    'OMR 7140 X-Wing with articulated S-foils and glowing ion drives weaving through 6 aerial cyan sky-rings at high speed.',
    ['OMR 7140-1', '6-DOF Ion Flight', 'Sky-Ring Slalom'],
    { offset: [44, 26, 52], lookAt: [0, 20, 0] },
    { omrId: '7140-1', ringCount: 6, cruiseSpeed: 32, sFoilAngleDeg: 18, ringRadius: 5.5 }),

  mkScenario(37, 'aircraft', 'Hybrid Flying Car Road-to-Air Transition',
    'Sports car drives on Pacejka tires down boulevard, unfolds articulated wings & thruster, takes off into flight, and lands back to road.',
    ['Pacejka -> Aero', 'Morphing Wings', 'Multi-Mode Transition'],
    { offset: [38, 18, 44], lookAt: [0, 10, 0] },
    { roadSpeed: 22, airSpeed: 30, transitionAtS: 3.0, wingSpanFull: 12 }),

  mkScenario(38, 'aircraft', 'Heavy Cargo Plane Crosswind Landing',
    '4-engine freighter flies a 14° crosswind crab approach, executes wing-low decrab flare, touches down with tire smoke, and reverses thrust.',
    ['18 kt Crosswind', '14° Crab -> Decrab', 'Reverse Thrust'],
    { offset: [42, 20, 48], lookAt: [0, 8, 0] },
    { crosswindKt: 18, crabDeg: 14, engines: 4, landingMassKg: 28000, runwayLen: 68 }),

  mkScenario(39, 'aircraft', '4-Brick Micro Wonder Mach Jet',
    'Four-brick Micro Wonder resonance jet (1.8× micro thrust boost) punches past Mach 1 with an expanding translucent LEGO vapor cone.',
    ['4-Brick Micro Tier', '1.8× Resonance', 'Mach 1 Vapor Cone'],
    { offset: [34, 18, 40], lookAt: [0, 16, 0] },
    { brickCount: 4, resonanceBoost: 1.8, peakMach: 1.35, sonicBoomAtS: 2.2 }),

  mkScenario(40, 'aircraft', 'Coaxial Dual-Rotor Torque Balance',
    'Contra-rotating upper (+ω) and lower (-ω) rotors cancel net yaw torque to 0.00 N·m without tail rotor, then run differential yaw spin.',
    ['Contra-Rotating ±ω', 'Zero Tail Rotor', 'Differential Yaw'],
    { offset: [24, 18, 28], lookAt: [0, 12, 0] },
    { rotorRpm: 480, netTorqueHoverNm: 0.0, diffYawAtS: 3.5, hoverAlt: 14 }),

  // ---------------- 5. Cars, Trucks, Tanks & Technic Mechanisms (#41–#50) ----------------
  mkScenario(41, 'vehicles', 'OMR 7236 Police Car Pacejka Drift & Brake Dive',
    'OMR 7236 police interceptor carving high-slip-angle Pacejka figure-8 drifts with body roll, tire smoke, and hard braking nose-dive.',
    ['OMR 7236-1', 'Pacejka Tire Slip', 'Brake Pitch Dive'],
    { offset: [30, 18, 36], lookAt: [0, 4, 0] },
    { omrId: '7236-1', peakSlipDeg: 24, driftRadius: 14, brakeDecelG: 1.15, cones: 12 }),

  mkScenario(42, 'vehicles', 'OMR 9395 Tow Truck Curb Climb',
    'OMR 9395 pickup tow truck climbs 1-, 2-, and 3-brick stepped curbs showcasing independent spring-damper wheel articulation & axle flex.',
    ['OMR 9395-1', '4-Wheel Suspension', 'Curb Articulation'],
    { offset: [26, 14, 30], lookAt: [0, 5, 0] },
    { omrId: '9395-1', curbStepsBricks: [1, 2, 3], springK: 420, damperC: 38, wheelTravel: 1.6 }),

  mkScenario(43, 'vehicles', 'Tank Cannon Newton\'s 3rd Law Suspension Recoil',
    'Tracked main battle tank fires high-velocity shells, kicking backward via exact momentum conservation with torsion-bar pitch squat.',
    ['Momentum m₁v₁=m₂v₂', 'Torsion Suspension', 'Ballistic Recoil'],
    { offset: [30, 15, 34], lookAt: [4, 5, 0] },
    { tankMassKg: 62000, shellMassKg: 24, muzzleVelMS: 1650, recoilVelMS: 0.64, firePeriodS: 2.6 }),

  mkScenario(44, 'vehicles', '9:1 Technic Hoist & Self-Locking Worm Gear',
    'Compound 9:1 Technic gear train & worm drive lifts a gold bullion crate; when drive cuts mid-air, self-locking worm holds load still.',
    ['9:1 Gear Reduction', 'Self-Locking Worm', 'Static Hold Proof'],
    { offset: [22, 16, 26], lookAt: [0, 10, 0] },
    { gearRatio: 9, wormLeadDeg: 5.2, frictionCoeff: 0.25, payloadKg: 180, powerCutAtS: 3.2 }),

  mkScenario(45, 'vehicles', '24T White Slip Clutch Overload',
    'Motor drives a jammed stone load through a white 24T slip clutch gear (5.0 N·cm limit): input spins smoothly while clutch safely slips.',
    ['24T Clutch Gear', '5.0 N·cm Slip Limit', 'Zero Axle Shear'],
    { offset: [20, 12, 24], lookAt: [0, 6, 0] },
    { clutchTeeth: 24, slipTorqueNCm: 5.0, motorTorqueNCm: 12.0, jamAtS: 1.5 }),

  mkScenario(46, 'vehicles', 'Open vs LSD Differential (1 Wheel Lifted)',
    'Side-by-side Technic axles with left wheel lifted: Open Diff wastes all speed into free wheel; LSD transfers torque to grounded wheel!',
    ['Open Differential', 'LSD Clutch Pack', 'Torque Split Audit'],
    { offset: [24, 14, 28], lookAt: [0, 5, 0] },
    { inputRpm: 120, openBiasPct: 0, lsdLockPct: 72, liftedSide: 'left' }),

  mkScenario(47, 'vehicles', 'Stunt Ramp Canyon Jump',
    'Turbo brick buggy launches off a 30° studded ramp across a 36-stud red-rock canyon with exact ballistic arc and 4-wheel cushioned touch.',
    ['30° Launch Ramp', '36-Stud Canyon Gap', 'Ballistic Arc'],
    { offset: [38, 22, 46], lookAt: [0, 10, 0] },
    { rampDeg: 30, canyonGapStuds: 36, launchSpeed: 31, gravity: 24 }),

  mkScenario(48, 'vehicles', '50-Brick Curved Domino Wave',
    'S-curved track of 50 tall standing LEGO slabs toppling sequentially with authentic angular momentum transfer and wave speed telemetry.',
    ['50-Slab S-Curve', 'Sequential Topple', 'Angular Cadence'],
    { offset: [30, 22, 36], lookAt: [0, 5, 0] },
    { dominoCount: 50, slabHeight: 4.2, spacingStuds: 1.75, waveSpeedEst: 14.5 }),

  mkScenario(49, 'vehicles', '25° Stick vs 35° Slide ABS Friction Ramp',
    'Dual ABS ramps (μ_s=0.55, critical 28.8°): bricks stick cleanly on the 25° slope while identical bricks slide smoothly down the 35° slope.',
    ['Coulomb μ_s=0.55', '25° Stick Proof', '35° Slide Proof'],
    { offset: [26, 16, 30], lookAt: [0, 7, 0] },
    { muStatic: 0.55, muKinetic: 0.42, stickDeg: 25, slideDeg: 35, critDeg: 28.81 }),

  mkScenario(50, 'vehicles', 'OMR 9397 Logging Truck Crane Haul',
    'OMR 9397 articulated logging truck deploys outriggers, swings its multi-joint crane boom to grapple timber logs, loads flatbed, and hauls.',
    ['OMR 9397-1', 'Multi-Joint Crane IK', 'Log Load Deflection'],
    { offset: [30, 18, 34], lookAt: [0, 6, 0] },
    { omrId: '9397-1', logCount: 6, craneSegments: 3, outriggerSpan: 9 }),

  // ---------------- 6. Procedural Cities & Architectural Styles (#51–#60) ----------------
  mkScenario(51, 'cities', 'Modern Glass Metropolis',
    'Sunlit glass curtain-wall skyscrapers, skybridge, rooftop helipad, boulevard crosswalks, and flowing LEGO city traffic.',
    ['City Style: Modern', 'Curtain-Wall Glass', 'City Traffic'],
    { offset: [44, 30, 48], lookAt: [0, 14, 0] },
    { cityStyle: 'modern', towers: 8, maxFloors: 14, vehicles: 8 }),

  mkScenario(52, 'cities', 'Medieval Stone Castle & Drawbridge',
    'Crenellated stone curtain wall, 4 red-roofed watchtowers, royal keep, moat water bricks, and animated chain-driven timber drawbridge.',
    ['City Style: Medieval', 'Hinged Drawbridge', 'Moat & Keep'],
    { offset: [42, 26, 46], lookAt: [0, 12, 0] },
    { cityStyle: 'medieval', watchtowers: 4, drawbridgeDegMax: 82, moatWidth: 4 }),

  mkScenario(53, 'cities', 'Vitruvian Classical Acropolis & Dome',
    'Stepped limestone acropolis, fluted Doric colonnade peristyle, pediment temple, and ribbed Pantheon rotunda with golden oculus light.',
    ['City Style: Vitruvian', 'Classical Colonnade', 'Ribbed Dome'],
    { offset: [42, 26, 46], lookAt: [0, 12, 0] },
    { cityStyle: 'vitruvian', columns: 16, domeRadius: 10, oculusLight: true }),

  mkScenario(54, 'cities', 'Cyberpunk Neon Vertical Megacity',
    'Obsidian megatowers laced with pulsing cyan/magenta neon light strips, elevated skybridges, holo-signs, and flying hover-cruisers.',
    ['City Style: Cyberpunk', 'Emissive Neon', 'Hover Traffic'],
    { offset: [44, 30, 48], lookAt: [0, 18, 0] },
    { cityStyle: 'cyberpunk', megatowers: 9, hoverCars: 10, neonStrips: 36 }),

  mkScenario(55, 'cities', 'Japanese Tiered Pagoda & Sakura Town',
    'Vermilion Torii gate, 5-tier upturned-eave pagoda with golden sorin spire, zen sand garden, stone lanterns, and drifting sakura petals.',
    ['City Style: Pagoda', '5-Tier Sweeping Eaves', 'Sakura Petals'],
    { offset: [38, 24, 44], lookAt: [0, 14, 0] },
    { cityStyle: 'pagoda', pagodaTiers: 5, sakuraTrees: 6, petalCount: 80 }),

  mkScenario(56, 'cities', 'Spaceport Geodesic Biodome Colony',
    'Pressurized geodesic glass biodome housing lush interior trees beside a launch gantry rocket venting cryo vapor and perimeter beacons.',
    ['City Style: Spaceport', 'Geodesic Biodome', 'Orbital Gantry'],
    { offset: [42, 26, 46], lookAt: [0, 13, 0] },
    { cityStyle: 'spaceport', domeRadius: 11, rocketHeight: 24, cryoPlume: true }),

  mkScenario(57, 'cities', 'Venetian Canal Old Town',
    'Warm ochre & terracotta arched palazzi lining a turquoise solid-brick grand canal spanned by a humpback bridge with drifting gondolas.',
    ['Venetian Canal', 'Arched Palazzi', 'Drifting Gondolas'],
    { offset: [40, 22, 46], lookAt: [0, 8, 0] },
    { canalWidth: 10, palazziCount: 8, gondolas: 4, archBridge: true }),

  mkScenario(58, 'cities', 'Full 2,048×2,048 Streaming Metropolis',
    'Macro urban streaming simulator rendering concentric LOD rings across a virtual 2,048×2,048-stud metropolis within tight frame budget.',
    ['2,048×2,048 Footprint', 'Concentric City LOD', 'Chunk Streaming'],
    { offset: [58, 42, 62], lookAt: [0, 10, 0] },
    { virtualSpanStuds: 2048, chunkSize: 16, lodRings: 4, buildingsInstanced: 196 }),

  mkScenario(59, 'cities', 'Hinged Working LEGO Doors & Furnished Cafe',
    'Cutaway modular street cafe with cycling hinged front door, swinging window shutters, checkered floor, espresso bar, and sidewalk seating.',
    ['Hinged Doors', 'Swinging Shutters', 'Furnished Interior'],
    { offset: [22, 14, 26], lookAt: [0, 6, 0] },
    { hingedDoors: 2, shutters: 4, tables: 4, interiorBricks: 140 }),

  mkScenario(60, 'cities', 'OMR Modular Street Row',
    'Connected modular townhouse & shop row (OMR 5891, 6040, 148, 30023 hooks) lining a lamp-lit cobblestone promenade.',
    ['OMR Modular Row', '4 Facade Styles', 'Promenade Lamps'],
    { offset: [38, 20, 40], lookAt: [0, 9, 0] },
    { omrIds: ['5891-1', '6040-1', '148-1', '30023-1'], buildings: 4, streetLamps: 6 }),

  // ---------------- 7. Macro Terrain, 1×4 Slopes, Biomes & Forests (#61–#70) ----------------
  mkScenario(61, 'terrain', '1×4/1×3 Smooth Sloped Emerald Foothills',
    'Sunlit meadow hills clad in genuine 1×4 (14°) and 1×3 (18°) glossy LEGO terrain slopes with winding trail and wildflower studs.',
    ['1×4 & 1×3 Slopes', 'Emerald Foothills', 'Winding Trail'],
    { offset: [40, 22, 46], lookAt: [0, 8, 0] },
    { slopeAnglesDeg: [14, 18], hillCount: 5, maxElevStuds: 16, flowerStuds: 48 }),

  mkScenario(62, 'terrain', '75° Towering Snow-Capped Alpine Peaks',
    'High-relief alpine massif built from steep 75° cliff slopes, jagged ridge lines, snowcaps, and drifting high-altitude snow flurries.',
    ['75° Alpine Slopes', 'Glacial Ridges', 'Snow Flurries'],
    { offset: [46, 30, 52], lookAt: [0, 16, 0] },
    { cliffDeg: 75, peakHeightStuds: 34, peaks: 4, snowParticles: 90 }),

  mkScenario(63, 'terrain', 'Red-Rock Mesa Canyons w/ Inverted-Slope Overhangs',
    'Stratified terracotta/ochre/dune canyon mesas carved with genuine inverted-slope overhangs, natural stone arch, and desert cacti.',
    ['Inverted Slopes', 'Stratified Mesa', 'Natural Stone Arch'],
    { offset: [42, 24, 48], lookAt: [0, 10, 0] },
    { strataLayers: 6, overhangs: 14, archSpanStuds: 14, cacti: 10 }),

  mkScenario(64, 'terrain', 'Volcanic Basalt Caldera & Lava River',
    'Charcoal basalt volcano caldera pulsing with incandescent magma bricks, stepped glowing lava river, and buoyant volcanic ember sparks.',
    ['Basalt Caldera', 'Flowing Lava River', 'Ember Plume'],
    { offset: [44, 28, 48], lookAt: [0, 12, 0] },
    { calderaHeight: 22, lavaCells: 64, emberParticles: 72, pulseHz: 1.4 }),

  mkScenario(65, 'terrain', 'Dense Layered-Plate Pine & Oak LEGO Forest',
    '28 procedural layered-plate LEGO pine conifers and spreading multi-canopy oaks over mossy floor with swaying treetops & sunbeams.',
    ['Layered-Plate Trees', '28 Pine & Oak', 'Wind Canopy Sway'],
    { offset: [38, 22, 44], lookAt: [0, 9, 0] },
    { pineCount: 16, oakCount: 12, boulders: 14, windStrength: 0.45 }),

  mkScenario(66, 'terrain', 'Continuous Mountain-to-Sea River & Waterfall',
    'Complete watershed transect from alpine spring through carved valley river and cliff waterfall into meandering delta and coastal bay.',
    ['Full Watershed', 'Valley Carving', 'Delta Estuary'],
    { offset: [46, 28, 52], lookAt: [0, 10, 0] },
    { riverSegments: 48, dropStuds: 20, flowStuds: 70, deltaBranches: 3 }),

  mkScenario(67, 'terrain', '16,384×16,384 Continental LOD Flyover',
    '4-LOD continental terrain sweep over a virtual 16,384×16,384-stud tectonic landmass with streaming LOD rings and elevation contours.',
    ['16,384×16,384 World', '4-Tier Terrain LOD', 'Orbital Flyover'],
    { offset: [56, 38, 60], lookAt: [0, 8, 0] },
    { worldSpanStuds: 16384, lodTiers: 4, gridSamples: 32, flySpeed: 0.35 }),

  mkScenario(68, 'terrain', '384-Stud Flat Coastal Runway',
    'Precision-leveled 384-stud coastal airstrip with threshold piano keys, sequencing approach strobe beacons, control tower & surf edge.',
    ['384-Stud Flatness', 'Approach Beacons', 'Control Tower'],
    { offset: [44, 20, 52], lookAt: [0, 6, 0] },
    { virtualRunwayStuds: 384, visibleLen: 72, beaconPairs: 14, maxSlopeErrMm: 0.0 }),

  mkScenario(69, 'terrain', 'Rocky Headland & Striped Lighthouse',
    'Granite coastal promontory washed by breaking brick waves, crowned by a red-and-white striped lighthouse with rotating Fresnel beam.',
    ['Rotating Light Beam', 'Coastal Headland', 'Breaking Surf'],
    { offset: [36, 22, 42], lookAt: [0, 12, 0] },
    { lighthouseHeight: 24, beamRpm: 12, waveBricks: 96, cliffHeight: 8 }),

  mkScenario(70, 'terrain', 'Multi-Biome Transition Trek',
    'Seamless 5-biome transect blending Alpine Snow -> Pine Forest -> Emerald Meadow -> Red-Rock Desert -> Tropical Cove with roving scout.',
    ['5-Biome Blend', 'Continuous Elevation', 'Scout Telemetry'],
    { offset: [48, 26, 52], lookAt: [0, 8, 0] },
    { biomes: ['alpine', 'forest', 'meadow', 'desert', 'tropical'], stripLen: 60, blendWidth: 6 }),

  // ---------------- 8. Building, Snapping, Spawning & Open-Source Sets (#71–#80) ----------------
  mkScenario(71, 'building', 'Grand Expo Parade of All 40 Real OMR 3D Sets',
    'Exhibition concourse presenting all 40 official LDraw OMR 3D set plinths grouped across Air, Road, Sea, Space & Town turntables.',
    ['All 40 OMR Sets', '5 Domain Pavilions', 'Turntable Showcase'],
    { offset: [46, 28, 52], lookAt: [0, 6, 0] },
    { omrCount: 40, pavilions: 5, spinRadS: 0.45, showcaseIds: ['10226-1', '7236-1', '7140-1', '9396-1'] }),

  mkScenario(72, 'building', '2,869 Rebrickable Open-Source Sets Classifier Stress',
    'High-speed classifier stress sweep over 2,869 open-source sets updating 10 live 3D brick bar-chart towers & sets/ms throughput.',
    ['2,869 Open Sets', '10-Class Classifier', 'Live 3D Histogram'],
    { offset: [36, 22, 42], lookAt: [0, 10, 0] },
    { totalCatalogSets: 2869, categories: 10, batchPerFrame: 48 }),

  mkScenario(73, 'building', '1:1 LDraw Food & Produce Table (Apples/Bananas/Pizza/Croissants)',
    'Macro picnic table displaying 1:1 brick-built apples (with stems), curved bananas, sliced pepperoni pizza, croissants & produce crates.',
    ['1:1 LDraw Produce', 'Macro Brick Craft', 'Turntable Detail'],
    { offset: [18, 12, 22], lookAt: [0, 5, 0] },
    { apples: 8, bananas: 6, pizzaSlices: 8, croissants: 5, crates: 3 }),

  mkScenario(74, 'building', '1:1 LDraw Doors/Windows/Shutters Bench',
    'Architectural joinery bench cycling hinged doors, lattice windows, double shutters, roll-up garage slats & arched frames in sync.',
    ['Hinged Joinery', 'Roll-Up Garage', 'Shutter Kinematics'],
    { offset: [24, 14, 28], lookAt: [0, 6, 0] },
    { doors: 3, windows: 4, shutters: 6, garageSlats: 6 }),

  mkScenario(75, 'building', 'SNOT + Technic Multi-Port Snap Lab',
    '6-axis Studs-Not-On-Top brackets, Technic pin holes, cross-axles & ball-joints with glowing valid/conflict port indicators.',
    ['6-Axis SNOT', 'Technic Pin/Axle', 'Port Solver'],
    { offset: [20, 14, 24], lookAt: [0, 7, 0] },
    { snotFaces: 6, technicPorts: 18, cycleParts: 12 }),

  mkScenario(76, 'building', 'X/Z Mirror-Symmetry Starfighter Build',
    'Animated starfighter assembly mirroring every brick instantaneously across X and Z laser symmetry planes with synchronized snap pulses.',
    ['X/Z Mirror Planes', '4-Way Symmetry', 'Live Snap Assembly'],
    { offset: [26, 18, 32], lookAt: [0, 8, 0] },
    { mirrorAxes: ['X', 'Z'], quadrantParts: 14, totalParts: 56, buildRateHz: 6 }),

  mkScenario(77, 'building', '128-Deep Undo/Redo Wall Builder',
    'Automated masonry stacker pushing 128 bricks onto an undo/redo stack, rewinding 64 steps cleanly, and redoing back to 128 with 0 leaks.',
    ['128-Deep History', 'Zero Ghost Bricks', 'Exact State Parity'],
    { offset: [26, 16, 30], lookAt: [0, 8, 0] },
    { stackDepth: 128, wallCols: 16, wallRows: 8, rewindTo: 64 }),

  mkScenario(78, 'building', 'Rapid LEGO Movie Brick-by-Brick Set Spawner',
    'Master-Builder kinetic assembly flying 96 loose bricks along eased arcs from surrounding heaps to snap together a classic starfighter.',
    ['96-Brick Kinetic Spawn', 'Eased Arc Snaps', 'Master-Builder FX'],
    { offset: [28, 18, 34], lookAt: [0, 8, 0] },
    { totalBricks: 96, spawnDurationS: 4.5, scatterRadius: 22 }),

  mkScenario(79, 'building', 'Custom Child Contraption Imagination Lab',
    'Whimsical kid-built wheel+wing+rocket+rotor+dish contraption evaluated live by procedural role inference & resonance boost badges.',
    ['Imagination Engine', 'Procedural Roles', 'Multi-Mode Contraption'],
    { offset: [24, 15, 28], lookAt: [0, 7, 0] },
    { partsCount: 24, inferredRoles: ['wheel', 'wing', 'engine', 'rotor', 'sensor', 'gun'], resonance: 1.35 }),

  mkScenario(80, 'building', 'Lossless LDraw .ldr Round-Trip',
    'Serializes a multi-color 3D assembly to canonical LDraw .ldr lines, re-parses it side-by-side, and verifies 0.000 diff across all bricks.',
    ['LDraw .ldr Export', 'Lossless Re-Parse', '0.000 Diff Audit'],
    { offset: [26, 14, 30], lookAt: [0, 6, 0] },
    { sourceBricks: 24, ldrawScaleLduPerStud: 20, maxErrStuds: 0.0 }),

  // ---------------- 9. Adult LEGO Minifigure, Wardrobe & Character Physics (#81–#90) ----------------
  mkScenario(81, 'minifig', '16-Preset Adult Minifigure Parade',
    'All 16 official 4-brick-tall (4.80-stud) adult LEGO minifigures marching in crisp synchronized parade formation under studio spotlights.',
    ['16 Adult Presets', '4.80-Stud Scale', 'Articulated Gait'],
    { offset: [26, 14, 32], lookAt: [0, 4, 0] },
    { presetCount: 16, figureHeightStuds: 4.8, paradeRows: 2, strideHz: 2.2 }),

  mkScenario(82, 'minifig', 'Pure-Blood 64×64 Printed Face/Torso Gallery',
    'Museum gallery pedestals showcasing all 12 printed face expressions & 12 printed torso emblems on rotating glossy ABS display busts.',
    ['64×64 Printed Tex', '12 Faces × 12 Torsos', 'Studio Rim Light'],
    { offset: [28, 14, 32], lookAt: [0, 5, 0] },
    { facesCount: 12, torsosCount: 12, texRes: 64, pedestalSpin: 0.7 }),

  mkScenario(83, 'minifig', '10-Step Stair Climb & Moving Platform',
    'Adult minifigure climbs a 10-step brick staircase with crisp step-up IK, rides a reciprocating moving platform with zero slip, and loops.',
    ['10-Step Stair IK', 'Moving Platform', 'Zero-Slip Ride'],
    { offset: [24, 14, 28], lookAt: [0, 7, 0] },
    { stairSteps: 10, stepHeight: 1.2, platformTravel: 14, platformSpeed: 4.5 }),

  mkScenario(84, 'minifig', 'Minifig Riding Plane Wing (Exact Velocity Inheritance)',
    'Daredevil adult minifigure stands clutched onto a banking biplane wing inheriting exact parent velocity & rotation (v + ω×r) with 0 slip.',
    ['Parent Frame v+ω×r', 'Wing Clutch Lock', 'Zero Drift Proof'],
    { offset: [32, 22, 38], lookAt: [0, 16, 0] },
    { wingOffsetX: 4.2, orbitRadius: 20, bankDeg: 28, slipToleranceMm: 0.001 }),

  mkScenario(85, 'minifig', 'Blast Knockback & 1.8 N Stud-Clutch Hat Pop',
    'Shock charge launches minifigure backward; when head acceleration exceeds 1.8 N stud-clutch threshold, helmet pops free and tumbles!',
    ['1.8 N Hat Pop', 'Knockback Impulse', 'Detached Helmet Body'],
    { offset: [22, 12, 26], lookAt: [2, 5, 0] },
    { clutchForceN: 1.8, blastAccelG: 24, hatMassKg: 0.012, popForceN: 2.82 }),

  mkScenario(86, 'minifig', 'C-Claw Picking Up & Throwing Real Apple',
    'Articulated adult minifigure bends, grasps a real LEGO apple in its C-claw hand, winds up, and tosses it ballistically into a crate.',
    ['C-Claw Latch', 'Arm Throw Arc', 'Ballistic Bounce'],
    { offset: [18, 10, 22], lookAt: [3, 4, 0] },
    { appleMassKg: 0.18, throwVel: 14.5, targetCrateX: 11, cyclePeriodS: 4.2 }),

  mkScenario(87, 'minifig', 'Swimming & Wave-Riding in Solid LEGO Harbor',
    'Adult minifigure dives into solid-brick swells, treads & swims with alternating stroke kinematics, and rides wave crests with splash studs.',
    ['Buoyant Swimming', 'Solid Brick Swells', 'Wave Crest Ride'],
    { offset: [24, 14, 28], lookAt: [0, 5, 0] },
    { poolSize: 22, waveAmp: 1.4, strokeHz: 1.8, buoyancyRatio: 1.08 }),

  mkScenario(88, 'minifig', 'Cockpit Seat Clutch Mount/Dismount',
    'Minifigure walks to open roadster, bends legs -90° onto cockpit seat studs, drives a quick lap, then dismounts cleanly to upright stance.',
    ['-90° Seated Legs', 'Cockpit Stud Clutch', 'Mount/Dismount Loop'],
    { offset: [24, 13, 28], lookAt: [0, 4, 0] },
    { seatClutchPitchRad: -1.48, lapRadius: 11, cyclePeriodS: 9.0 }),

  mkScenario(89, 'minifig', '50-Minifig Downtown Crowd',
    'Fifty autonomous 4-brick adult minifigures navigating a downtown plaza with pairwise collision avoidance, crosswalk stops & waving.',
    ['50-Agent Crowd', 'Boids Separation', '60 FPS Instancing'],
    { offset: [34, 22, 38], lookAt: [0, 4, 0] },
    { crowdCount: 50, plazaSpan: 34, separationR: 2.2, walkSpeed: 3.4 }),

  mkScenario(90, 'minifig', 'Ultrahand Grab/Weld/Fling Playground',
    'Glowing emerald telekinetic beam grabs loose brick assemblies, rotates & welds them with bright glue seams, lifts skyward, and flings.',
    ['Telekinetic Grab', 'Dynamic Weld Seam', 'Momentum Fling'],
    { offset: [28, 18, 34], lookAt: [0, 8, 0] },
    { partAssemblies: 5, weldGlowHex: 0x39ff88, flingSpeed: 28, cyclePeriodS: 7.5 }),

  // ---------------- 10. PBR, Volumetrics, Explosions & 100K Stress Benchmarks (#91–#100) ----------------
  mkScenario(91, 'rendering', 'Real-Plastic ABS Macro Studio (Frosted Slopes + Clearcoat + SSS)',
    'Macro studio light-box comparing IOR 1.54 clearcoat tiles, frosted pebbled 45° slopes, and backlit translucent SSS glow bricks.',
    ['ABS IOR 1.54', 'Frosted Slopes', 'Translucent SSS'],
    { offset: [18, 11, 22], lookAt: [0, 5, 0] },
    { ior: 1.54, clearcoat: 0.92, frostedRoughness: 0.44, sssSpecimens: 6 }),

  mkScenario(92, 'rendering', 'Volumetric Fog/God-Rays & 3D Cumulus Clouds',
    'Sweeping sun azimuth drives golden god-ray shafts through brick canyon arches beneath drifting 3D cumulus cloud banks & valley mist.',
    ['Volumetric God-Rays', '3D Cumulus Clouds', 'Height-Fog Mist'],
    { offset: [44, 24, 52], lookAt: [0, 14, 0] },
    { godRayShafts: 12, cumulusClusters: 14, mistLayers: 6, sunCycleS: 16 }),

  mkScenario(93, 'rendering', '100% 3D LEGO Fireball/Smoke/Shockwave Explosion',
    'Cycling 100% brick-built detonation: incandescent white-gold core -> cooling orange fireball -> buoyant gray smoke plume & shock ring.',
    ['Blackbody Fireball', 'Buoyant Smoke Plume', 'Sedov-Taylor Ring'],
    { offset: [32, 20, 38], lookAt: [0, 10, 0] },
    { fireBricks: 120, smokeBricks: 96, shockStuds: 64, blastPeriodS: 4.0 }),

  mkScenario(94, 'rendering', 'Tempered Glass Facade Blast Shatter',
    'Eight-story tempered glass curtain-wall hit by calibrated blast -> crack flash followed by 180 glittering cyan brick shards scattering.',
    ['180 Glass Shards', 'Brittle Crack Flash', 'Floor Bounce'],
    { offset: [30, 18, 36], lookAt: [0, 10, 0] },
    { facadeFloors: 8, shardCount: 180, blastAtS: 1.2, restitution: 0.36 }),

  mkScenario(95, 'rendering', '100K Rigid-Body Collision Stress',
    'High-density rigid-body broadphase stress benchmark simulating 100,000 spatial-hash body pairs alongside instanced cascading LEGO bricks.',
    ['100K Broadphase', 'Spatial Hash Grid', 'Instanced Rain'],
    { offset: [38, 26, 44], lookAt: [0, 12, 0] },
    { virtualBodies: 100000, renderedBodies: 240, gridCellSize: 4.0, solverSubsteps: 2 }),

  mkScenario(96, 'rendering', '500 m/s Swept CCD vs 1-Stud Wall',
    'Hypervelocity 500 m/s railgun bolt (>8 studs/frame) intercepted cleanly by swept-TOI CCD on a 1-stud wall with 0 tunneling.',
    ['500 m/s Swept CCD', '1-Stud Thin Wall', 'Zero Tunneling'],
    { offset: [26, 14, 30], lookAt: [0, 7, 0] },
    { projectileSpeedMS: 500, wallThicknessStuds: 1, dtRef: 0.016, firePeriodS: 2.4 }),

  mkScenario(97, 'rendering', '24-Brick L-Shaped Compound Chunk Drop & Wedge',
    'Asymmetric 24-brick L-shaped compound rigid body dropped onto a 45° wedge anvil demonstrating exact COM torque tip-over & settle.',
    ['24-Brick Compound', 'Asymmetric COM', '45° Wedge Contact'],
    { offset: [22, 16, 26], lookAt: [0, 8, 0] },
    { chunkBricks: 24, dropHeight: 18, wedgeDeg: 45, restitution: 0.25 }),

  mkScenario(98, 'rendering', '30-Brick Tower + Arch Sleep Stability',
    '30-brick free-standing tower beside 3-piece masonry arch settling into exact zero-jitter solver sleep (KE < 1e-4 J, 0.000 drift).',
    ['Solver Sleep Proof', 'KE < 1e-4 J', 'Zero Jitter Drift'],
    { offset: [24, 16, 28], lookAt: [0, 9, 0] },
    { towerBricks: 30, archPieces: 3, sleepThresholdJ: 1e-4, settleTimeS: 1.5 }),

  mkScenario(99, 'rendering', 'AgX Filmic & Tilt-Shift Macro Lens Showcase',
    'HDR emissive + sunlit miniature LEGO town showcasing AgX filmic highlight roll-off (zero color clipping) & tilt-shift macro framing.',
    ['AgX Highlight Roll-Off', 'HDR Emissives', 'Tilt-Shift Macro'],
    { offset: [30, 22, 34], lookAt: [0, 7, 0] },
    { hdrPeakNits: 8.5, exposure: 1.06, dofBlurBand: 0.28, dioramaBuildings: 18 }),

  mkScenario(100, 'rendering', 'ULTIMATE COMBINED CHAOS',
    'Mid-air shattering asteroid + 28-stud city tsunami + flying planes & X-Wings + drifting cars + adult minifig squad + 60-building metropolis ALL AT ONCE!',
    ['ALL 10 SUBSYSTEMS', '60-Bldg City + Tsunami', 'Asteroid + Fleet'],
    { offset: [64, 42, 74], lookAt: [0, 14, 0] },
    { buildings: 60, tsunamiHeight: 28, planes: 4, cars: 6, minifigs: 16, asteroidBricks: 64, explosions: 4 }),
]);

// ============================================================================
// Deterministic PRNG & Math Helpers
// ============================================================================
function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
const lerp = (a, b, t) => a + (b - a) * t;
const safeNum = (v, fallback = 0) => (Number.isFinite(v) ? v : fallback);

function formatBrickCount(n) {
  if (!Number.isFinite(n) || n <= 0) return '0';
  if (n >= 1e12) return `${(n / 1e12).toFixed(2)}T`;
  if (n >= 1e9) return `${(n / 1e9).toFixed(1)}B`;
  if (n >= 1e6) return `${(n / 1e6).toFixed(1)}M`;
  if (n >= 1e3) return `${(n / 1e3).toFixed(1)}K`;
  return String(Math.round(n));
}

// ============================================================================
// Reusable Three.js LEGO Brick Kit (Zero External Imports Beyond THREE)
// ============================================================================
function createLegoKit(THREE) {
  const sharedGeos = [];
  const sharedMats = new Map();

  const trackGeo = g => { sharedGeos.push(g); return g; };

  const unitBoxGeo = trackGeo(new THREE.BoxGeometry(1, 1, 1));
  const unitStudGeo = trackGeo(new THREE.CylinderGeometry(0.30, 0.30, 0.22, 10));
  const unitCylGeo = trackGeo(new THREE.CylinderGeometry(0.5, 0.5, 1, 14));
  const unitSphereGeo = trackGeo(new THREE.SphereGeometry(0.5, 14, 10));
  const unitConeGeo = trackGeo(new THREE.ConeGeometry(0.5, 1, 12));
  const unitTorusGeo = trackGeo(new THREE.TorusGeometry(1, 0.14, 8, 24));
  const unitPlaneGeo = trackGeo(new THREE.PlaneGeometry(1, 1));

  // Build an authentic triangular-prism LEGO slope geometry (1x1x1 normalized)
  const unitSlopeGeo = (() => {
    const g = new THREE.BufferGeometry();
    const verts = new Float32Array([
      // bottom
      -0.5, -0.5, -0.5,  0.5, -0.5, -0.5,  0.5, -0.5,  0.5,
      -0.5, -0.5, -0.5,  0.5, -0.5,  0.5, -0.5, -0.5,  0.5,
      // back vertical face (-Z)
      -0.5, -0.5, -0.5, -0.5,  0.5, -0.5,  0.5,  0.5, -0.5,
      -0.5, -0.5, -0.5,  0.5,  0.5, -0.5,  0.5, -0.5, -0.5,
      // sloped top face
      -0.5,  0.5, -0.5, -0.5, -0.5,  0.5,  0.5, -0.5,  0.5,
      -0.5,  0.5, -0.5,  0.5, -0.5,  0.5,  0.5,  0.5, -0.5,
      // left triangle (-X)
      -0.5, -0.5, -0.5, -0.5, -0.5,  0.5, -0.5,  0.5, -0.5,
      // right triangle (+X)
       0.5, -0.5, -0.5,  0.5,  0.5, -0.5,  0.5, -0.5,  0.5,
    ]);
    g.setAttribute('position', new THREE.BufferAttribute(verts, 3));
    if (typeof g.computeVertexNormals === 'function') g.computeVertexNormals();
    return trackGeo(g);
  })();

  const M4 = new THREE.Matrix4();
  const Q = new THREE.Quaternion();
  const E = new THREE.Euler();
  const P = new THREE.Vector3();
  const S = new THREE.Vector3();
  const C = new THREE.Color();

  function getMat(hex, opts = {}) {
    const rough = opts.roughness ?? (opts.frosted ? 0.46 : 0.20);
    const metal = opts.metalness ?? 0.0;
    const emissive = opts.emissive ?? 0x000000;
    const emInt = opts.emissiveIntensity ?? (emissive ? 1.4 : 0);
    const transp = !!opts.transparent;
    const opac = opts.opacity ?? (transp ? 0.55 : 1.0);
    const key = `${hex}:${rough.toFixed(2)}:${metal.toFixed(2)}:${emissive}:${emInt.toFixed(1)}:${transp ? 1 : 0}:${opac.toFixed(2)}:${opts.basic ? 1 : 0}`;
    if (sharedMats.has(key)) return sharedMats.get(key);
    let mat;
    if (opts.basic) {
      mat = new THREE.MeshBasicMaterial({ color: hex, transparent: transp, opacity: opac });
    } else if (typeof THREE.MeshPhysicalMaterial === 'function') {
      mat = new THREE.MeshPhysicalMaterial({
        color: hex,
        roughness: rough,
        metalness: metal,
        clearcoat: opts.frosted ? 0.22 : (opts.clearcoat ?? 0.86),
        clearcoatRoughness: opts.frosted ? 0.36 : 0.12,
        emissive,
        emissiveIntensity: emInt,
        transparent: transp,
        opacity: opac,
      });
    } else {
      mat = new THREE.MeshStandardMaterial({
        color: hex,
        roughness: rough,
        metalness: metal,
        emissive,
        emissiveIntensity: emInt,
        transparent: transp,
        opacity: opac,
      });
    }
    sharedMats.set(key, mat);
    return mat;
  }

  function makeBrick(w, h, d, hex, opts = {}) {
    const grp = new THREE.Group();
    const body = new THREE.Mesh(unitBoxGeo, getMat(hex, opts));
    body.scale.set(w, h, d);
    body.castShadow = body.receiveShadow = true;
    grp.add(body);
    if (opts.studs && w >= 1 && d >= 1 && w * d <= 16) {
      const sx = Math.min(4, Math.max(1, Math.round(w)));
      const sz = Math.min(4, Math.max(1, Math.round(d)));
      const stepX = w / sx, stepZ = d / sz;
      const mat = getMat(hex, opts);
      for (let ix = 0; ix < sx; ix++) {
        for (let iz = 0; iz < sz; iz++) {
          const st = new THREE.Mesh(unitStudGeo, mat);
          st.position.set(-w / 2 + (ix + 0.5) * stepX, h / 2 + 0.11, -d / 2 + (iz + 0.5) * stepZ);
          grp.add(st);
        }
      }
    }
    return grp;
  }

  function makeSlope(w, h, d, hex, opts = {}) {
    const mesh = new THREE.Mesh(unitSlopeGeo, getMat(hex, { frosted: true, ...opts }));
    mesh.scale.set(w, h, d);
    if (opts.inverted) mesh.rotation.x = Math.PI;
    mesh.castShadow = mesh.receiveShadow = true;
    return mesh;
  }

  function makeInstancedPool(capacity, kind = 'box', opts = {}) {
    const geo = kind === 'stud' ? unitStudGeo
      : kind === 'slope' ? unitSlopeGeo
      : kind === 'sphere' ? unitSphereGeo
      : kind === 'cyl' ? unitCylGeo
      : unitBoxGeo;
    const mat = getMat(0xffffff, opts);
    const mesh = new THREE.InstancedMesh(geo, mat, Math.max(1, capacity));
    mesh.frustumCulled = false;
    mesh.castShadow = opts.castShadow !== false;
    mesh.receiveShadow = opts.receiveShadow !== false;
    mesh.count = 0;
    return {
      mesh,
      capacity,
      set(i, x, y, z, sx = 1, sy = 1, sz = 1, rx = 0, ry = 0, rz = 0, hex = 0xffffff) {
        if (i < 0 || i >= capacity) return;
        P.set(safeNum(x), safeNum(y), safeNum(z));
        E.set(safeNum(rx), safeNum(ry), safeNum(rz));
        Q.setFromEuler(E);
        S.set(Math.max(1e-4, safeNum(sx, 1)), Math.max(1e-4, safeNum(sy, 1)), Math.max(1e-4, safeNum(sz, 1)));
        M4.compose(P, Q, S);
        mesh.setMatrixAt(i, M4);
        if (typeof mesh.setColorAt === 'function') {
          C.setHex(hex);
          mesh.setColorAt(i, C);
        }
      },
      commit(count) {
        mesh.count = clamp(count | 0, 0, capacity);
        if (mesh.instanceMatrix) mesh.instanceMatrix.needsUpdate = true;
        if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      },
    };
  }

  function makeStageBase(w, d, hex = ABS_PALETTE.fog, rimHex = ABS_PALETTE.slate) {
    const g = new THREE.Group();
    const slab = new THREE.Mesh(unitBoxGeo, getMat(hex, { roughness: 0.34 }));
    slab.scale.set(w, 1.0, d);
    slab.position.set(0, -0.5, 0);
    slab.receiveShadow = true;
    g.add(slab);
    const rim = new THREE.Mesh(unitBoxGeo, getMat(rimHex, { roughness: 0.4 }));
    rim.scale.set(w + 1.2, 0.5, d + 1.2);
    rim.position.set(0, -0.85, 0);
    g.add(rim);
    return g;
  }

  // Authentic 4-brick (4.80-stud) Adult LEGO Minifigure with articulated head/hat/arms/legs!
  function makeAdultMinifig(preset = ADULT_MINIFIG_PRESETS[0]) {
    const root = new THREE.Group();
    const skinMat = getMat(preset.skin);
    const topMat = getMat(preset.top);
    const lowMat = getMat(preset.low);
    const hatMat = getMat(preset.hatC);

    const makeLeg = () => {
      const leg = new THREE.Group();
      const col = new THREE.Mesh(unitBoxGeo, lowMat);
      col.scale.set(0.70, 1.50, 0.72);
      col.position.set(0, -0.82, 0);
      const foot = new THREE.Mesh(unitBoxGeo, lowMat);
      foot.scale.set(0.70, 0.34, 0.96);
      foot.position.set(0, -1.68, 0.12);
      leg.add(col, foot);
      return leg;
    };
    const lf = makeLeg(); lf.position.set(0.42, 1.85, 0);
    const rf = makeLeg(); rf.position.set(-0.42, 1.85, 0);

    const body = new THREE.Group();
    body.position.set(0, 2.22, 0);
    const hips = new THREE.Mesh(unitBoxGeo, lowMat);
    hips.scale.set(1.70, 0.36, 0.86);
    hips.position.set(0, -0.17, 0);
    const torso = new THREE.Mesh(unitBoxGeo, topMat);
    torso.scale.set(1.56, 1.40, 0.86);
    torso.position.set(0, 0.70, 0);
    const neck = new THREE.Mesh(unitCylGeo, skinMat);
    neck.scale.set(0.72, 0.26, 0.72);
    neck.position.set(0, 1.50, 0);
    body.add(hips, torso, neck);

    const makeArm = side => {
      const arm = new THREE.Group();
      arm.position.set(side * 0.94, 3.38, 0);
      const sleeve = new THREE.Mesh(unitBoxGeo, topMat);
      sleeve.scale.set(0.36, 0.94, 0.38);
      sleeve.position.set(0, -0.44, 0.06);
      const claw = new THREE.Mesh(unitTorusGeo, skinMat);
      claw.scale.setScalar(0.22);
      claw.position.set(0, -1.08, 0.22);
      claw.rotation.y = Math.PI / 2;
      arm.add(sleeve, claw);
      return arm;
    };
    const lh = makeArm(1), rh = makeArm(-1);

    const head = new THREE.Group();
    head.position.set(0, 4.24, 0);
    const skull = new THREE.Mesh(unitCylGeo, skinMat);
    skull.scale.set(1.12, 0.92, 1.12);
    const topStud = new THREE.Mesh(unitStudGeo, skinMat);
    topStud.scale.set(1.3, 1.2, 1.3);
    topStud.position.set(0, 0.54, 0);
    head.add(skull, topStud);

    const hat = new THREE.Group();
    hat.position.set(0, 0.42, 0);
    const dome = new THREE.Mesh(unitSphereGeo, hatMat);
    dome.scale.set(1.26, 0.75, 1.26);
    const brim = new THREE.Mesh(unitCylGeo, hatMat);
    brim.scale.set(1.42, 0.14, 1.42);
    brim.position.set(0, -0.14, 0.06);
    hat.add(dome, brim);
    head.add(hat);

    root.add(lf, rf, body, lh, rh, head);
    return { root, lf, rf, body, lh, rh, head, hat, preset };
  }

  function makeAircraftModel(kind, primary = ABS_PALETTE.tomato, accent = ABS_PALETTE.chalk) {
    const g = new THREE.Group();
    const fuse = makeBrick(1.8, 1.6, 8.2, primary, { studs: true });
    g.add(fuse);
    const tailFin = makeBrick(0.4, 2.2, 1.8, accent);
    tailFin.position.set(0, 1.3, -3.4);
    const tailPlane = makeBrick(4.2, 0.35, 1.2, accent);
    tailPlane.position.set(0, 0.4, -3.5);
    g.add(tailFin, tailPlane);

    const refs = { root: g, props: [], rotors: [], wings: [], sFoils: [] };
    if (kind === 'biplane' || kind === 'wright') {
      const wLo = makeBrick(11.6, 0.32, 2.2, accent);
      wLo.position.set(0, -0.3, 0.6);
      const wHi = makeBrick(11.6, 0.32, 2.2, primary);
      wHi.position.set(0, 2.0, 0.6);
      g.add(wLo, wHi);
      refs.wings.push(wLo, wHi);
      for (const sx of [-3.6, 3.6]) {
        const strut = makeBrick(0.24, 2.3, 0.24, ABS_PALETTE.timber);
        strut.position.set(sx, 0.85, 0.6);
        g.add(strut);
      }
      const prop = makeBrick(2.6, 0.28, 0.22, ABS_PALETTE.timber);
      prop.position.set(0, 0, kind === 'wright' ? -4.2 : 4.35);
      g.add(prop);
      refs.props.push(prop);
    } else if (kind === 'helicopter' || kind === 'coaxial') {
      const cabin = makeBrick(2.6, 2.0, 5.2, primary);
      cabin.position.set(0, 0.3, 1.0);
      const glass = makeBrick(2.3, 1.2, 2.0, ABS_PALETTE.glass, { transparent: true, opacity: 0.6 });
      glass.position.set(0, 0.6, 2.7);
      const mainRotor = new THREE.Group();
      mainRotor.position.set(0, 2.0, 0.8);
      const b1 = makeBrick(11.0, 0.16, 0.55, ABS_PALETTE.coal);
      const b2 = makeBrick(0.55, 0.16, 11.0, ABS_PALETTE.coal);
      mainRotor.add(b1, b2);
      g.add(cabin, glass, mainRotor);
      refs.rotors.push(mainRotor);
      if (kind === 'coaxial') {
        const upperRotor = new THREE.Group();
        upperRotor.position.set(0, 2.85, 0.8);
        upperRotor.add(makeBrick(10.6, 0.16, 0.55, ABS_PALETTE.sunflower), makeBrick(0.55, 0.16, 10.6, ABS_PALETTE.sunflower));
        g.add(upperRotor);
        refs.rotors.push(upperRotor);
      } else {
        const tailRotor = makeBrick(0.18, 2.2, 0.32, ABS_PALETTE.sunflower);
        tailRotor.position.set(0.45, 1.4, -3.9);
        g.add(tailRotor);
        refs.rotors.push(tailRotor);
      }
    } else if (kind === 'xwing') {
      const nose = makeBrick(1.3, 1.1, 4.4, accent);
      nose.position.set(0, 0, 5.2);
      g.add(nose);
      for (const sx of [-1, 1]) {
        for (const sy of [-1, 1]) {
          const foil = new THREE.Group();
          foil.position.set(sx * 0.9, sy * 0.25, -0.5);
          const wing = makeBrick(5.2, 0.28, 2.1, accent);
          wing.position.set(sx * 2.6, 0, 0);
          const cannon = makeBrick(0.32, 0.32, 3.6, ABS_PALETTE.tomato);
          cannon.position.set(sx * 5.2, 0, 1.2);
          const glow = makeBrick(0.7, 0.7, 0.7, ABS_PALETTE.rose, { emissive: ABS_PALETTE.rose, emissiveIntensity: 2.0 });
          glow.position.set(sx * 0.6, 0, -1.6);
          foil.add(wing, cannon, glow);
          g.add(foil);
          refs.sFoils.push({ foil, sx, sy });
        }
      }
    } else if (kind === 'seaplane') {
      const wing = makeBrick(12.2, 0.38, 2.4, accent);
      wing.position.set(0, 1.1, 0.5);
      g.add(wing);
      refs.wings.push(wing);
      for (const sx of [-1.9, 1.9]) {
        const fl = makeBrick(1.0, 0.8, 6.2, primary);
        fl.position.set(sx, -1.65, 0.5);
        g.add(fl);
      }
      const prop = makeBrick(2.4, 0.26, 0.2, ABS_PALETTE.coal);
      prop.position.set(0, 0.2, 4.3);
      g.add(prop);
      refs.props.push(prop);
    } else {
      // Modern jet / cargo / flying-car wings split into L & R for detachment/morphing!
      const span = kind === 'cargo' ? 8.0 : kind === 'micro' ? 2.2 : 5.2;
      const wL = makeBrick(span, 0.34, 2.4, accent);
      wL.position.set(-span / 2 - 0.8, 0.1, 0.2);
      const wR = makeBrick(span, 0.34, 2.4, accent);
      wR.position.set(span / 2 + 0.8, 0.1, 0.2);
      g.add(wL, wR);
      refs.wings.push(wL, wR);
      const after = makeBrick(1.1, 1.0, 1.0, ABS_PALETTE.cyan, { emissive: ABS_PALETTE.cyan, emissiveIntensity: 2.0 });
      after.position.set(0, 0, -4.4);
      g.add(after);
    }
    return refs;
  }

  function makeVehicleModel(kind, primary = ABS_PALETTE.cobalt, accent = ABS_PALETTE.chalk) {
    const g = new THREE.Group();
    const wheels = [];
    const body = new THREE.Group();
    g.add(body);
    if (kind === 'tank') {
      const hull = makeBrick(4.2, 1.6, 7.2, ABS_PALETTE.meadow);
      hull.position.set(0, 1.4, 0);
      const turret = new THREE.Group();
      turret.position.set(0, 2.6, -0.2);
      turret.add(makeBrick(2.8, 1.2, 3.2, ABS_PALETTE.slate));
      const barrel = makeBrick(0.45, 0.45, 5.2, ABS_PALETTE.coal);
      barrel.position.set(0, 0.1, 3.8);
      turret.add(barrel);
      body.add(hull, turret);
      for (const sx of [-2.2, 2.2]) {
        const track = makeBrick(0.9, 1.3, 7.4, ABS_PALETTE.coal);
        track.position.set(sx, 0.8, 0);
        g.add(track);
      }
      return { root: g, body, turret, barrel, wheels };
    }
    if (kind === 'boat' || kind === 'sub') {
      const hull = makeBrick(kind === 'sub' ? 3.2 : 4.2, 1.8, 11.2, primary);
      hull.position.set(0, 0.4, 0);
      body.add(hull);
      const tower = makeBrick(kind === 'sub' ? 1.4 : 2.6, 2.0, 2.8, accent);
      tower.position.set(0, 2.1, kind === 'sub' ? 0.6 : -1.4);
      body.add(tower);
      const prop = makeBrick(1.4, 0.25, 0.25, ABS_PALETTE.gold);
      prop.position.set(0, 0.2, -5.9);
      body.add(prop);
      return { root: g, body, tower, prop, wheels };
    }
    const len = kind === 'truck' || kind === 'logger' ? 9.2 : 6.4;
    const chassis = makeBrick(3.4, 1.2, len, primary, { studs: true });
    chassis.position.set(0, 1.3, 0);
    const cab = makeBrick(3.0, 1.3, 2.8, accent);
    cab.position.set(0, 2.4, kind === 'truck' || kind === 'logger' ? 2.4 : -0.2);
    body.add(chassis, cab);
    const zPos = kind === 'truck' || kind === 'logger' ? [-3.2, -1.2, 3.0] : [-2.0, 2.0];
    for (const wz of zPos) {
      for (const sx of [-1.85, 1.85]) {
        const w = new THREE.Mesh(unitCylGeo, getMat(ABS_PALETTE.coal, { roughness: 0.72 }));
        w.scale.set(1.45, 0.72, 1.45);
        w.rotation.z = Math.PI / 2;
        w.position.set(sx, 0.75, wz);
        g.add(w);
        wheels.push(w);
      }
    }
    return { root: g, body, cab, wheels };
  }

  function makeTree(kind = 'pine', scale = 1.0) {
    const g = new THREE.Group();
    const trunk = makeBrick(0.9 * scale, 3.2 * scale, 0.9 * scale, ABS_PALETTE.timber);
    trunk.position.set(0, 1.6 * scale, 0);
    g.add(trunk);
    const leafCol = kind === 'sakura' ? ABS_PALETTE.bubblegum : kind === 'oak' ? ABS_PALETTE.meadow : 0x267336;
    if (kind === 'pine') {
      for (let i = 0; i < 4; i++) {
        const w = (4.2 - i * 0.95) * scale;
        const tier = makeBrick(w, 1.1 * scale, w, leafCol);
        tier.position.set(0, (3.0 + i * 1.15) * scale, 0);
        g.add(tier);
      }
    } else {
      const c1 = makeBrick(3.8 * scale, 1.6 * scale, 3.8 * scale, leafCol);
      c1.position.set(0, 3.8 * scale, 0);
      const c2 = makeBrick(2.6 * scale, 1.4 * scale, 2.6 * scale, leafCol);
      c2.position.set(0, 5.1 * scale, 0);
      g.add(c1, c2);
    }
    return g;
  }

  function dispose() {
    for (const g of sharedGeos) g?.dispose?.();
    for (const m of sharedMats.values()) m?.dispose?.();
    sharedGeos.length = 0;
    sharedMats.clear();
  }

  return {
    unitBoxGeo, unitStudGeo, unitCylGeo, unitSphereGeo, unitConeGeo, unitTorusGeo, unitPlaneGeo, unitSlopeGeo,
    getMat, makeBrick, makeSlope, makeInstancedPool, makeStageBase, makeAdultMinifig, makeAircraftModel, makeVehicleModel, makeTree, dispose,
  };
}
