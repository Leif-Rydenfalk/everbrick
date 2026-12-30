# Everbrick

**Everbrick** is a 100% open-source, brick-built LEGO-style planetary & solar-system sandbox, physics simulation, and Vulkan/WebAssembly game engine written in **Pure Blood (`0.0.23`+)** with zero ambient host capabilities (`caps: []`).

Dual-licensed under **[MIT](LICENSE-MIT) OR [Apache-2.0](LICENSE-APACHE)** (at your option). See [NOTICE.md](NOTICE.md) for third-party open-standard attributions (LDraw CC BY 4.0, Rebrickable CC0, Blood, Three.js, Vulkan SDK, and NASA/JPL public-domain orbital ephemeris).

---

## Highlights

- **Pure-Blood Core Engine (`engine/src/`, `caps: []`)** — 27+ zero-dependency Pure-Blood modules compiling to zero-import WebAssembly (`engine/everbrick.wasm`), native C11/C++11 static libraries (`engine/dist/libeverbrick_engine.a`), and native Linux binaries:
  - **Real-Scale J2000 LEGO Solar System (`solar_system_lego.blood`)**: Real JPL J2000 ephemeris (Standish Table 1 + Table 2a + satellite mean elements) for 21 real bodies (Sun, Mercury, Venus, Earth/`Brickterra`, Moon/`Luna`, Mars, Phobos, Deimos, Ceres, Vesta, Jupiter, Io, Europa, Ganymede, Callisto, Saturn with orbiting LEGO Brick Rings & Cassini Division, Titan, Uranus, Neptune, Triton, Pluto) + procedural Main Asteroid Belt; 3 exact scale modes (`TRUE_1TO1`, `MINIFIG_1_44` `1:43.75`, and playable `LEGO_GAME`); 64-bit sector-rebased floating origin (`0.000000 mm` precision at Neptune/Triton `4.5B km`); 6-face equiangular cubed-sphere brick planets (`LOD0..LOD12`); N-body RK4 orbital flight, atmospheric re-entry, radial brick landings, and Hohmann transfers.
  - **1:1 LDraw Open-Standard Importer & Clutch Solver (`ldraw_system.blood`)**: Exact official LEGO metric dimensions (`1 LDU = 0.400 mm`, `8.000 mm` stud pitch, `3.200 mm` plate, `9.600 mm` brick, `0.200 mm` seam gap), `LDConfig.ldr` 322+ color PBR resolver, `.dat`/`.ldr`/`.mpd` & Studio `.io` parser with BFC winding, LDCad snap-port extraction, real stud/pin/clip/hinge clutch physics, and lossless `.ldr`/`.mpd` export.
  - **All-Scales Physics, Contacts, FEA & Hydrodynamics**:
    - `exact_contacts.blood` — 15-axis OBB SAT, Sutherland-Hodgman 4-point manifolds, compound 3×3 inertia + BVH, warm-started SSOR PGS + split-impulse NGS.
    - `structural_fea.blood` — 6-DOF direct-stiffness structural FEA & progressive stud-clutch brittle fracture.
    - `materials_continuum.blood` — 16 real SI engineering & organic materials, unbounded vertical column statics, Sutton-Graves asteroid breakup, blast overpressure.
    - `mech_dynamics.blood` — N-wheel suspension + Pacejka tires, 6-DOF blade-element aerodynamics with asymmetric wing damage, Technic gears/differentials.
    - `lego_hydro.blood` — 2D staggered Arakawa C-grid shallow-water hydrodynamics, submerged-brick buoyancy, and multi-brick LEGO water & splash studs.
    - `unified_physics.blood` & `physics_verify.blood` — Unified all-scales physics world and 9-scale torture verification suite.
  - **Worlds, Cities, Catalog, Imagination & Minifigures**:
    - `catalog_sdf.blood` — 25,235 LEGO catalog IDs across 32 brick families, analytical CSG-SDF, concave compound hulls, typed connection ports, GPU mesh baker.
    - `terrain_macro.blood`, `city_macro.blood`, `world_cities_and_builder.blood`, `vitruvian_brick.blood` — Continental macro terrain with 11 official LEGO slope families, 6 procedural city styles (Vitruvian Classical, Medieval, Cyberpunk, Japanese Pagoda, Spaceport Colony, Modern Metropolis), and 4-tier trillion-brick planetary LOD destruction.
    - `minifig.blood` & `minifig_wardrobe.blood` — Articulated 9-part adult LEGO Minifigure (`40.000 mm` / `100 LDU`) with wardrobe & clutch attachment.
    - `pbr_volumetrics.blood` — Real-plastic ABS micro-surface PBR, AgX tone mapping, Planckian blackbody fireballs, volumetric clouds & explosions.
    - `imagination.blood`, `joints.blood`, `worldgen.blood`, `mesher.blood`, `physics.blood`, `rules.blood`, `math.blood`.
- **Native Vulkan 1.3 GPU 100K-Brick Engine (`gpu_blood/`, `gpu_blood_lineup/`)** — Pure-Blood headless & real-time Vulkan 1.3 instanced brick renderer, GPU compute physics (`scene_100k.blood`, `scene_ultra_city.blood`, `v4_real_materials.blood`, `lego_water_gpu.blood`), and OMR multi-city showcase (`gpu_blood_lineup/`).
- **100-Scenario Live Engine Test Arena (`js/test_arena_100.js`, press `F8` in browser)** — 100 playable & benchmarkable 3D engine scenarios across 10 categories (Cosmic & Planetary Scale, Structural FEA & Crushing, LEGO Water & Tsunamis, Blade-Element Aero, Vehicles & Technic, Procedural Cities, Macro Terrain, Building & Open Sets, Minifigure Physics, PBR & 100K Stress).

---

## Pure-Blood Engine Modules (`engine/src/`)

| Module | Subsystem | Key Exports / APIs |
|---|---|---|
| `solar_system_lego.blood` | J2000 21-body Solar System + Main Belt, 3 scales (`1:1`, `1:43.75`, `LEGO_GAME`), 64-bit `SolarPos`, cubed-sphere brick planets, Saturn rings, RK4 N-body & Hohmann | `solar_body_state`, `solar_cubedsphere_patch`, `solar_ring_brick_patch`, `solar_step_craft`, `solar_hohmann_transfer`, `eb_solar_*` |
| `ldraw_system.blood` | LDraw CC BY 4.0 `.dat`/`.ldr`/`.mpd` parser/writer, `LDConfig.ldr` PBR, exact mm snap ports & clutch solver | `ldraw_parse_mpd`, `ldraw_extract_snap_ports`, `ldraw_attach_parts`, `eb_ldraw_*` |
| `catalog_sdf.blood` | 25,235-part catalog, 32 families, analytical CSG-SDF, concave compound hulls, 11 port types, GPU mesh baker | `eb_catalog_resolve`, `eb_part_sdf`, `eb_part_bounds_hull`, `eb_bake_part_mesh` |
| `exact_contacts.blood` | 15-axis OBB SAT, 4-point Sutherland-Hodgman manifolds, compound 3×3 inertia BVH, warm-started SSOR PGS | `ec_world_step_single`, `ec_solve_single_contact_vel` |
| `structural_fea.blood` | 6-DOF direct-stiffness FEA & progressive stud-clutch fracture | `fea_*` |
| `materials_continuum.blood` | 16 SI materials, unbounded columns, Sutton-Graves asteroid breakup, blast overpressure | `eb_mc_*` |
| `mech_dynamics.blood` | Pacejka wheel suspension, 6-DOF blade-element aero, Technic powertrains | `mech_*` |
| `lego_hydro.blood` | Arakawa C-grid shallow-water solver, submerged buoyancy, LEGO water bricks & splash studs | `eb_water_height`, `hydro_*` |
| `unified_physics.blood` | Unified all-scales physics world with 64-bit `SectorPos`, CCD, joints, aero & sleeping islands | `eb_uphys_version`, `UnifiedWorld` |
| `terrain_macro.blood` | Continental `32768×32768` stud terrain, 11 LEGO slope families, rivers/waterfalls, 4-tier LOD | `tm_*` |
| `city_macro.blood` & `world_cities_and_builder.blood` | 6 procedural LEGO city styles, road networks, builder assemblies & structural load tags | `city_*`, `wcb_*` |
| `vitruvian_brick.blood` | Classical Vitruvian brick masonry + 4-tier trillion-brick celestial destruction | `eb_vitruvian_city_lot`, `eb_lod_impact_fracture`, `eb_lod_step_world` |
| `pbr_volumetrics.blood` | Real-plastic ABS micro-surface PBR, AgX tone mapping, volumetric fireballs/smoke/clouds | `pbr_*`, `vol_*` |
| `minifig.blood` & `minifig_wardrobe.blood` | Articulated 9-part Minifigure kinematics, seat clutch & modular wardrobe | `eb_minifig_part_count`, `mf_*` |
| `imagination.blood` | Survival vs. Creative multi-scale brick property & archetype solver | `eb_imagine_assembly`, `eb_imagine_part_detail` |
| `joints.blood`, `worldgen.blood`, `mesher.blood`, `physics.blood`, `rules.blood`, `math.blood`, `everbrick.blood` | Core v1–v3 worldgen, running-bond mesher, spatial hash, joints, CRDT & FFI ABI | `eb_engine_version`, `eb_gen_chunk`, `eb_mesh_chunk`, `eb_solve_loose_batch` |

---

## Building & Testing on Linux

Heavy compiles and test suites should run on a Linux workstation/worker with Blood (`0.0.23`+ / `0.0.26`), Clang 16+, and (for GPU binaries) the Vulkan SDK + `libvulkan`:

```sh
# 1. Pure-Blood core engine: typecheck, lint (0 findings), VM & native release tests
cd engine
blood check
blood lint
blood test --engine vm
blood test --engine native --release

# 2. Run only the J2000 Solar System & Spherical Brick Planets test suite
blood test -k "solar test" --engine vm
blood test -k "solar test" --engine native --release

# 3. Build native C-ABI static library & header
blood build everbrick.part --release --opt 3 \
  --emit staticlib --emit-header include/everbrick_engine.h \
  -o dist/libeverbrick_engine.a

# 4. Build zero-import WebAssembly module
blood build everbrick.part --target wasm32-unknown-unknown --opt 3 \
  --emit cdylib -o everbrick.wasm

# 5. Build native Vulkan 1.3 100K-brick GPU engine (Linux with Vulkan SDK)
cd ../gpu_blood
blood check && blood lint && blood build --release

# 6. Build Vulkan OMR & 6-City Expo Lineup
cd ../gpu_blood_lineup
blood check && blood lint && blood build --release
```

### Browser & Node Verification

```sh
# Serve the browser client locally (or open on CE-Net via `ce://everbrick`)
python3 -m http.server 8791 --bind 127.0.0.1

# Run Node/WASM verification suites
for t in wasm engine edges broadphase replica room workers blood-bench catalog-physics v3-systems opensets vehicle-physics; do
  node "test/$t.mjs" || exit 1
done
```

Press **`F8`** in the browser client to open the **100-Scenario Live Engine Test Arena** (`js/test_arena_100.js`).

---

## Repository Layout

```text
everbrick/
├── engine/                 # Pure-Blood core engine (`caps: []`, WASM + C staticlib)
│   ├── package.blood
│   ├── catalog.json
│   └── src/                # 27+ Pure-Blood modules (incl. solar_system_lego.blood, ldraw_system.blood)
├── gpu_blood/              # Native Vulkan 1.3 100K-brick GPU physics & PBR renderer (Blood)
├── gpu_blood_lineup/       # Native Vulkan OMR & 6-City Expo showcase (Blood)
├── js/                     # Browser WebGL2 / Three.js client + 100-Scenario Test Arena (`test_arena_100.js`)
├── test/                   # Automated Node.js / WASM / E2E verification suites
├── tools/                  # LDraw OMR & Rebrickable open-set importers
├── LICENSE-MIT             # MIT License
├── LICENSE-APACHE          # Apache License, Version 2.0
└── NOTICE.md               # Third-party open-source attributions
```

---

## License

Copyright (c) 2026 Everbrick / CE-Net Contributors.

Everbrick is dual-licensed under either of:

- **MIT License** ([LICENSE-MIT](LICENSE-MIT) or <https://opensource.org/licenses/MIT>)
- **Apache License, Version 2.0** ([LICENSE-APACHE](LICENSE-APACHE) or <https://www.apache.org/licenses/LICENSE-2.0>)

at your option. Unless you explicitly state otherwise, any contribution intentionally submitted for inclusion in Everbrick shall be dual-licensed as above, without any additional terms or conditions. See [NOTICE.md](NOTICE.md) for third-party component notices.
