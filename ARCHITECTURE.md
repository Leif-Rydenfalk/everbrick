# Everbrick v5.0 — Permanent One-Engine Architecture Contract

> **Mandate:** ONE Pure-Blood `0.0.26` engine. ONE unified GPU instance & mesh stream. Used identically on every platform, every live session, every screenshot, and every demo.

---

## 1. System Topology (ONE Engine -> Two Thin Presenters)

```text
+=============================================================================+
|               ONE PURE-BLOOD 0.0.26 ENGINE  (`engine/src/`, caps: [])       |
|                                                                             |
|  World & 1:1 Brick LOD        Physics, Cosmos & Mechanisms                  |
|  - mega_world_gen.blood       - newtonian_cosmos.blood (7-body + Flat Earth)|
|  - brick_lod_decomposer.blood - emergent_vehicle_physics.blood              |
|  - street_life_1to1.blood     - zero_clip_solver.blood (15-axis OBB SAT)    |
|  - million_brick_engine.blood - technic_mechanics.blood (gears & linkages)  |
|  - parts_catalogue_blood.blood + solar_system_lego / ldraw / lego_hydro     |
|                                                                             |
|                 v   EXACT SAME MESH PACK & 64-BYTE GPU STREAM   v           |
|              +---------------------------------------------------+          |
|              |      engine/src/unified_render_bridge.blood       |          |
|              +---------------------------------------------------+          |
+=============================================================================+
                     |                                       |
     WASM32 (`--target wasm32`)               Native Linux/Vulkan (`--release`)
                     v                                       v
+--------------------------------------+   +----------------------------------+
|  engine/everbrick.wasm               |   |  gpu_blood/ (Native Vulkan 1.3)  |
|                 |                    |   |  - Consumes the EXACT SAME mesh  |
|                 v                    |   |    pack & 64-byte instance buf   |
|  js/blood_gpu_canvas.js              |   |                                  |
|  (ONE thin WebGL2 presenter;         |   |  Targets:                        |
|   ZERO Three.js, ZERO sim logic)     |   |  - Native Desktop Runtime        |
|                 |                    |   |  - ALL Marketing/QA Screenshots  |
|                 v                    |   |  - ALL Recorded Videos & Demos   |
|  v5.html  (-> index.html)            |   +----------------------------------+
|                                      |
|  Targets:                            |   +----------------------------------+
|  - iPad / iPhone Safari PWA          |   |  mp_blood/ (Pure Blood 0.0.26)   |
|  - Desktop Browsers                  |   |  - Loopback-bound multiplayer    |
|  - https://play.ce-net.com/everbrick/|   |    room & state sync server      |
|  - ce://everbrick                    |   |  - Served at /everbrick/mp/* on  |
+--------------------------------------+   |    HTTPS and ce://everbrick/mp/* |
                                           +----------------------------------+
```

---

## 2. How the Single Pipeline Works

1. **Single Source of Simulation & Geometry (`engine/src/`):** Every city, landmark, 1:1 brick decomposition (`sx, sz <= 4`, `sy <= 1.2`), street prop, vehicle, planet, explosion, and camera/input step runs inside Pure Blood `0.0.26` with zero host capabilities (`caps: []`) and zero heap allocations on hot paths.
2. **One Unified Render Bridge (`engine/src/unified_render_bridge.blood`):** Emits one canonical brick mesh pack and one flat **64-byte-per-instance GPU buffer** (transform, brick dimensions/kind, color/PBR flags) plus compact frame telemetry (zone, altitude, G-force, active 1:1 brick count).
3. **Web Target (`engine/everbrick.wasm` + `js/blood_gpu_canvas.js` + `v5.html`):** The browser loads ONLY `everbrick.wasm` and the thin WebGL2 presenter `js/blood_gpu_canvas.js` (`mountUnifiedEngine`). Zero Three.js, zero duplicate JS worldgen, zero duplicate JS physics.
4. **Native Target (`gpu_blood/`):** Native Vulkan 1.3 binds the exact same `unified_render_bridge.blood` mesh pack and 64-byte instance buffer. Every screenshot and video proof renders the real playable world — never a separate hardcoded showcase scene.
5. **Multiplayer (`mp_blood/`):** Pure Blood `0.0.26` WebSocket/HTTP room server exposed at `/everbrick/mp/*` over both `https://play.ce-net.com/everbrick/mp/*` and private `ce://everbrick/mp/*`.

---

## 3. Standing Maintenance Rules (Non-Negotiable)

1. **Zero Simulation Logic in JavaScript:** Never add worldgen, physics, destruction, brick LOD, flight, or cosmos math in `js/`. JavaScript exists strictly to forward input, upload the WASM 64-byte instance buffer to WebGL2, and render the thin HUD.
2. **Zero Separate Demo or Diorama Engines:** Never create bespoke screenshot or trailer scene builders. If a screenshot or demo needs a new landmark, vehicle, or shader improvement, add it to the ONE Pure-Blood engine so live players get it immediately.
3. **Zero Three.js Regressions:** Do not reintroduce Three.js, importmaps, or second renderers into `v5.html` / `index.html`.
4. **Edit Once, Update Everywhere:** Every change in `engine/src/` compiles to both `everbrick.wasm` and `gpu_blood/` so iPad, Phone, Desktop Web, `ce://everbrick`, Native Vulkan, screenshots, and demos stay bit-for-bit aligned on world layout and physics.
5. **Kid-Safe Player UI:** Player-facing HTML (`v5.html` / `index.html`) must remain clean, playful, and 100% free of internal toolchain wording in all player-visible titles, labels, buttons, and messages.
6. **Linux-Offloaded Builds:** Run all `blood check`, `blood test`, WASM builds, and Vulkan renders on admitted Linux workers — never on MacBook.

---

## 4. Active One-Engine Files vs. Legacy Archival Queue

| Status | Path | Role |
|---|---|---|
| **Active (Core)** | `engine/src/unified_render_bridge.blood` | Unified mesh pack, 64-byte GPU instance stream, input/warp/blast bridge |
| **Active (Core)** | `engine/src/mega_world_gen.blood`, `brick_lod_decomposer.blood`, `street_life_1to1.blood`, `million_brick_engine.blood`, `parts_catalogue_blood.blood` | Deterministic 2048×2048 6-city world, strict 1:1 brick decomposition, street props, 1M-brick packing, part catalog |
| **Active (Core)** | `engine/src/newtonian_cosmos.blood`, `emergent_vehicle_physics.blood`, `zero_clip_solver.blood`, `technic_mechanics.blood` | 7-body Newtonian gravity & planets, emergent vehicle flight/drive, 15-axis OBB SAT, Technic gears |
| **Active (Core)** | `engine/src/{solar_system_lego,ldraw_system,catalog_sdf,exact_contacts,structural_fea,materials_continuum,mech_dynamics,lego_hydro,unified_physics,minifig*,pbr_volumetrics,everbrick}.blood` | Shared Pure-Blood domain cores compiled into the single engine target |
| **Active (Artifact)** | `engine/everbrick.wasm` | Zero-import WASM32 build of the ONE Pure-Blood engine |
| **Active (Web)** | `v5.html` *(atomic promotion -> `index.html`)* | Zero-Three.js fullscreen WebGL2/WASM playable shell + 9-zone warp HUD + touch pads |
| **Active (Web)** | `js/blood_gpu_canvas.js` | ONE thin WebGL2 instanced presenter (`mountUnifiedEngine`, zero simulation logic) |
| **Active (Native)** | `gpu_blood/` (`vk_ffi.blood`, `gpu_device.blood`, `gpu_shaders.blood`, `main.blood`) | Native Vulkan 1.3 presenter consuming `unified_render_bridge.blood` for desktop, screenshots & demos |
| **Active (MP)** | `mp_blood/` (`main.blood`, `src/{http_server,protocol,rooms,types,ws}.blood`) | Pure-Blood multiplayer room server (`/everbrick/mp/*`) |
| **Active (Docs)** | `ARCHITECTURE.md` | This permanent One-Engine architecture contract |
| **Legacy -> `legacy/`** | `index.html` *(archived -> `legacy.html`)*, `style.css` | Superseded v4.6 Three.js web shell & HUD stylesheet |
| **Legacy -> `legacy/`** | `js/*.js` *(all 42 legacy files except `js/blood_gpu_canvas.js`)* | Superseded Three.js renderer (`render.js`, `main.js`) and duplicate JS worldgen/physics/destruction/flight/FX modules (`mega_world.js`, `brick_lod_near.js`, `space_flight.js`, `flight_physics.js`, `physics.js`, `contacts.js`, `destruction.js`, `crazy_features.js`, `test_arena_100.js`, etc.) |
| **Legacy -> `legacy/`** | `gpu_blood_lineup/` and standalone demo scenes (`gpu_blood/src/scene_100k.blood`, `scene_ultra_city.blood`, `cosmos_space_scene.blood`, `playable_world_scene.blood`, `v4_real_materials.blood`) | Forked standalone demo/diorama scene paths replaced by `unified_render_bridge.blood` |
