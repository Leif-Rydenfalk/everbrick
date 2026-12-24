# Clutchlands

An open world made of loose bricks, in the browser. Original kits, places, folk and story.

Run locally: `python3 -m http.server 8791 --bind 127.0.0.1` in this folder, then open http://127.0.0.1:8791.

| file | what |
|---|---|
| `js/parts.js` | the part catalogue and its geometry |
| `js/kits.js` | 21 original kit designs, each a generator. The last argument of a part is what a child would say it is for |
| `js/rules.js` | learns part jobs from the kits, judges any build, works out what it can do |
| `js/worldgen.js`, `js/worker.js` | regions, terrain, structures, caves, ore, meshing (in workers) |
| `js/world.js` | streaming, editing, rays |
| `js/physics.js`, `js/rig.js` | rigid bodies; vehicles that only do what their surviving parts can do |
| `js/game.js` | the running game | 
| `js/story.js` | residents, jobs, rumours, feuds, the long story |
| `js/build.js`, `js/main.js` | workbench; input and display |
| `test/` | `node test/kits.mjs`, `node test/world.mjs`, and browser helpers |

To teach the game a new kit, add a generator to `kits.js`. Its parts feed the rules on the next load.

Licence: [AGPL-3.0](LICENSE). three.js is loaded from a CDN under its MIT licence.
