# Changelog

All notable changes to **Everbrick** are documented here.

## [v6.0.0] - 2026-12-30
### Added
- **ONE Pure-Blood `0.0.26` Unified Engine (Zero Sprawl):** Single-source Pure-Blood workspace (`workspace.blood` linking `engine` + `gpu_blood` via native Blood path dependency — zero file duplication, zero symlinks!) compiled to both WebAssembly (`engine/everbrick.wasm`, `2.2 MB`, `0` imports, `282` exports, `0` missing exports, WebGL2 thin presenter with `0` Three.js and `0` visible `"Blood"` strings) and Native Vulkan (`gpu_blood/`, **215.5–529.4 FPS** steady-state on GTX 1060, `130.7 FPS` at max detail `3.5` with `239,791` instances, `0` dropped frames, `0` NaNs).
- **True Livable 1:1 LEGO City & 64-Stud Grand Boulevard:**
  - `engine/src/brick_lod_decomposer.blood`: 8 distinct Creator-Expert modular building archetypes (Parisian Bistro w/ vine pergola, outdoor café, exterior stairs & curved mansard roof; Bay-Window Brownstone w/ front stoop; Corner Auto Garage; Palace Cinema marquee; Fire Brigade; Sage-Green Pagoda; Twin Birch Bookshop & Bakery; Art Deco downtown towers) with recessed open `4×6` doorways and warm-lit furnished interiors (`bd_01..bd_17`, **17/17 PASS**).
  - `engine/src/unified_render_bridge.blood`: Expanded Grand Boulevard to `64` studs wide (`40`-stud 4-lane glossy smooth-tiled road + `4`-stud landscaped/monorail median + `12`-stud sidewalks each side), building corridor exclusion, animated monorail, wooden utility poles + sleek overhead wires, striped food truck, 7 OMR vehicles across all 4 lanes with `>= 24.67`-stud pairwise clearance, and `15 Hz` stop-motion cobalt/azure LEGO brick ocean waves + ship foam wakes (`urb_18`, `urb_19` **PASS**).
  - `engine/src/everbrick_gameplay_v5.blood`: Hard zero-clipping pairwise crowd separation (`min_dist >= 3.2` studs), sidewalk & crosswalk compliance, 4-lane traffic headway braking (`>= 18` studs), articulated `15 Hz` *LEGO Movie* minifigures w/ C-clamp hands & seated driving poses, 6/8-wide open-cockpit drivable cars, and 4-stage Animal Logic volumetric brick explosions + cauliflower round-stud smoke plumes (`gp5 01..20`, **20/20 PASS**).
- **64 Official CC-BY 4.0 Open-Source LDraw OMR Sets (`18,491` parts):** Expanded `data/omr-models.json` & `engine/src/omr_sets_compiled.blood` (`40 -> 64` sets) adding `21309` NASA Apollo Saturn V, `10213` Space Shuttle, `6339` Shuttle Launch Pad, `928` Galaxy Explorer, `10179` UCS Millennium Falcon, `75055` Star Destroyer, `10243` Parisian Restaurant, `10182` Cafe Corner, `10185` Green Grocer, `10218` Pet Shop, 4 Creator Houses, City Fire/Police/Train Stations, Fire Truck, City Bus, Dump Truck, Ambulance, and Metroliner (`omr_01..omr_11`, **11/11 PASS**).
- **Animal Logic ABS Plastic Shaders & 3 Real-Music Engine Trailers:** Upgraded both Vulkan (`gpu_blood/src/unified_vulkan_presenter.blood`) and WebGL2 (`js/blood_gpu_canvas.js`) shaders with warm golden-hour sunlight, cerulean shadows, warm ABS minifigure SSS glow, embossed stud-top specular collars, glossy street-tile reflections, and translucent polycarbonate brick water. Shipped 3 engine-captured trailers (`4/4` native cue tests PASS, `0` dropped frames, `H.264 High yuv420p 1280x720 30fps`, `48 kHz` stereo AAC):
  - `Everbrick-Official-Launch-Trailer-v6.mp4` (`20.0s`, `13 MB`, `211,609` peak bricks, Leif's `trailer.mp3`, `-14.03 LUFS`)
  - `Everbrick-Trailer-Bricksburg-City-v6.mp4` (`15.0s`, `9.6 MB`, `225,721` peak bricks, Leif's `nice.mp3`, `-14.06 LUFS`)
  - `Everbrick-Trailer-Water-Explosions-v6.mp4` (`15.0s`, `9.6 MB`, `201,525` peak bricks, Leif's `Ascend.mp3`, `-14.06 LUFS`)
- **Live Movie-vs-Engine Visual Comparison Board (`brand/compare.html`):** Updated in-place with all 3 v6.0 trailers, 7 v6.0 side-by-side comparisons against *The LEGO Movie* (2014) & `10243 Parisian Restaurant`, and all 14 curated reference stills.

### Rollback Target
- Previous verified commit on `main`: `73263f4`
- Exact rollback command: `git checkout 73263f4` (and `cp -a engine/everbrick.wasm.bak-v53 engine/everbrick.wasm` on `debian`)
