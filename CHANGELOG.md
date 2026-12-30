# Changelog

All notable changes to **Everbrick** are documented here.

## [v6.0.0] - 2026-12-30
### Added
- **ONE Pure-Blood `0.0.26` Unified Engine (Zero Sprawl):** Single-source Pure-Blood core compiled to both WebAssembly (`engine/everbrick.wasm`, `0` imports, WebGL2 thin presenter with `0` Three.js and `0` visible `"Blood"` strings) and Native Vulkan (`gpu_blood/`, `>= 200 FPS` on GTX 1060). Shared engine modules in `gpu_blood/src/` are Git-tracked relative symlinks to `../../engine/src/` — zero manual file duplication.
- **True Livable 1:1 LEGO City & 64-Stud Grand Boulevard:**
  - `engine/src/brick_lod_decomposer.blood`: 8 distinct Creator-Expert modular building archetypes (Parisian Bistro w/ vine pergola, outdoor café, exterior stairs & curved mansard roof; Bay-Window Brownstone w/ front stoop; Corner Auto Garage; Palace Cinema marquee; Fire Brigade; Sage-Green Pagoda; Twin Birch Bookshop & Bakery; Art Deco downtown towers) with recessed open `4×6` doorways and warm-lit furnished interiors (`bd_01..bd_17`).
  - `engine/src/unified_render_bridge.blood`: Expanded Grand Boulevard to `64` studs wide (`40`-stud 4-lane glossy smooth-tiled road + `4`-stud landscaped/monorail median + `12`-stud sidewalks each side), building corridor exclusion, animated monorail, wooden utility poles + sleek overhead wires, striped food truck, and `15 Hz` stop-motion cobalt/azure LEGO brick ocean waves + ship foam wakes (`urb_01..urb_19`).
  - `engine/src/everbrick_gameplay_v5.blood`: Hard zero-clipping pairwise crowd separation (`min_dist >= 3.2` studs), sidewalk & crosswalk compliance, 4-lane traffic headway braking (`>= 18` studs), articulated `15 Hz` *LEGO Movie* minifigures w/ C-clamp hands & seated driving poses, 6/8-wide open-cockpit drivable cars, and 4-stage Animal Logic volumetric brick explosions + cauliflower round-stud smoke plumes (`gp5 01..20`).
- **64 Official CC-BY 4.0 Open-Source LDraw OMR Sets (`18,491` parts):** Expanded `data/omr-models.json` & `engine/src/omr_sets_compiled.blood` (`40 -> 64` sets) adding `21309` NASA Apollo Saturn V, `10213` Space Shuttle, `6339` Shuttle Launch Pad, `928` Galaxy Explorer, `10179` UCS Millennium Falcon, `75055` Star Destroyer, `10243` Parisian Restaurant, `10182` Cafe Corner, `10185` Green Grocer, `10218` Pet Shop, 4 Creator Houses, City Fire/Police/Train Stations, Fire Truck, City Bus, Dump Truck, Ambulance, and Metroliner (`omr_01..omr_11`).
- **Animal Logic ABS Plastic Shaders & Multi-Trailer Suite:** Upgraded both Vulkan (`gpu_blood/src/unified_vulkan_presenter.blood`) and WebGL2 (`js/blood_gpu_canvas.js`) shaders with warm golden-hour sunlight, cerulean shadows, warm ABS minifigure SSS glow, embossed stud-top specular collars, glossy street-tile reflections, and translucent polycarbonate brick water. Added 3 themed engine-captured trailers (`--trailer`, `--trailer-city`, `--trailer-water-fx`) scored with Leif's real MP3 tracks (`-14 LUFS`, 48 kHz stereo AAC) plus the live Movie-vs-Engine Visual Comparison Board (`brand/compare.html`).

### Rollback Target
- Previous commit on `main`: `73263f4`
- Exact rollback command: `git checkout 73263f4` (and `mv engine/everbrick.wasm.bak-pre-v60 engine/everbrick.wasm` on `debian`)
