# Third-Party Notices and Attributions

Everbrick is open-source software dual-licensed under the [MIT License](LICENSE-MIT)
or the [Apache License, Version 2.0](LICENSE-APACHE), at your option.

Everbrick builds upon and interoperates with the following open standards,
community datasets, toolchains, and libraries. All trademarks belong to their
respective owners; Everbrick is an independent open-source project and is not
affiliated with, endorsed by, or sponsored by the LEGO Group.

---

## 1. LDraw Parts Library & Official Model Repository (OMR)

- **Project:** LDraw.org Open Standard & LDraw Parts Library / OMR Models
- **Website:** <https://www.ldraw.org/> and <https://library.ldraw.org/>
- **License:** Creative Commons Attribution 4.0 International (CC BY 4.0)
  (<https://creativecommons.org/licenses/by/4.0/>)
- **Usage in Everbrick:**
  - Exact LDraw metric specification (`1 LDU = 0.400 mm`, stud pitch `8.000 mm`,
    plate `3.200 mm`, brick `9.600 mm`), `LDConfig.ldr` color definitions,
    `.dat` / `.ldr` / `.mpd` recursive geometry parsing, BFC winding rules, and
    community-authored OMR models imported via `engine/src/ldraw_system.blood`
    and `tools/fetch-ldraw-open.mjs`.
  - Original LDraw part and model authors retain copyright under CC BY 4.0;
    author headers (`0 Author:`) are preserved in imported and exported LDraw
    files.

## 2. Rebrickable Open Parts & Sets Database

- **Project:** Rebrickable Open CSV Database
- **Website:** <https://rebrickable.com/downloads/>
- **License:** Creative Commons Zero 1.0 Universal (CC0 1.0 Public Domain
  Dedication) (<https://creativecommons.org/publicdomain/zero/1.0/>)
- **Usage in Everbrick:**
  - Open part IDs, color indices, and catalog taxonomy referenced by
    `engine/catalog.json`, `engine/src/catalog_sdf.blood`, and
    `tools/import-opensets.mjs`.

## 3. Blood Programming Language & Compiler

- **Project:** Blood Programming Language (`0.0.23` / `0.0.26` toolchain)
- **Repository:** <https://github.com/anomalyco/blood>
- **Usage in Everbrick:**
  - Compiles all Pure-Blood simulation modules under `engine/src/` (`caps: []`)
    to native libraries (`staticlib`), zero-import WebAssembly (`everbrick.wasm`),
    and the native Vulkan GPU binaries under `gpu_blood/` and `gpu_blood_lineup/`.

## 4. Three.js

- **Project:** Three.js 3D Library
- **Website:** <https://threejs.org/>
- **License:** MIT License (<https://github.com/mrdoob/three.js/blob/dev/LICENSE>)
- **Usage in Everbrick:**
  - Browser WebGL viewport and interactive 3D workbench renderer (`index.html`,
    `js/`).

## 5. Vulkan SDK, Headers & SPIR-V Toolchain

- **Project:** Khronos Group Vulkan API, Vulkan-Headers, and Khronos SPIR-V
  ecosystem
- **Website:** <https://www.khronos.org/vulkan/>
- **License:** Apache License, Version 2.0
  (<https://www.apache.org/licenses/LICENSE-2.0>)
- **Usage in Everbrick:**
  - Native Vulkan 1.3 GPU compute, instanced brick rendering, and shader
    compilation in `gpu_blood/` and `gpu_blood_lineup/`.

## 6. NASA / JPL Astronomical Ephemeris Reference

- **Reference:** E. M. Standish (1992), *Keplerian Elements for Approximate
  Positions of the Major Planets* (JPL/Caltech, Solar System Dynamics) and
  JPL Planetary Satellite Mean Elements (<https://ssd.jpl.nasa.gov/>).
- **Status:** U.S. Government public-domain scientific constants and orbital
  elements used in `engine/src/solar_system_lego.blood`.
