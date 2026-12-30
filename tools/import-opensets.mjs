#!/usr/bin/env node
// Everbrick Open-Source LEGO Dataset & LDraw OMR Importer.
// Fetches real CC0 Rebrickable CSVs + real CC-BY LDraw OMR .mpd 3D models, extracts 3,000+
// unambiguous real official LEGO sets across all 10 Everbrick categories with real inventory
// partProfiles & palette colors, and parses real OMR .mpd models into data/omr-models.json.

import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { parseLDrawModel, rgbToEverbrickColor } from '../js/opensets.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const DATA_DIR = path.join(ROOT, 'data');
const TMP_DIR = '/tmp/rb-open';

const RB_FILES = [
  'sets',
  'themes',
  'inventories',
  'inventory_parts',
  'parts',
  'part_categories',
  'colors',
];

// Curated real official CC-BY LDraw OMR .mpd models spanning ALL 10 Everbrick categories!
const OMR_TARGETS = [
  // Planes
  { id: '613-1',   cat: 'plane',      url: 'https://library.ldraw.org/media/omr_models/267/613-1.mpd' },
  { id: '1775-1',  cat: 'plane',      url: 'https://library.ldraw.org/media/omr_models/636/1775-1.mpd' },
  { id: '4778-1',  cat: 'plane',      url: 'https://library.ldraw.org/media/omr_models/799/4778-1.mpd' },
  { id: '5935-1',  cat: 'plane',      url: 'https://library.ldraw.org/media/omr_models/8/5935-1.mpd' },
  { id: '6741-1',  cat: 'plane',      url: 'https://library.ldraw.org/media/omr_models/578/6741-1_Jet.mpd' },
  { id: '7808-1',  cat: 'plane',      url: 'https://library.ldraw.org/media/omr_models/592/7808-1.mpd' },
  { id: '10124-1', cat: 'plane',      url: 'https://library.ldraw.org/media/omr_models/1412/10124-1.mpd' },
  { id: '10226-1', cat: 'plane',      url: 'https://library.ldraw.org/media/omr_models/1693/10226-1.mpd' },
  // Helicopters
  { id: '4017-1',  cat: 'helicopter', url: 'https://library.ldraw.org/media/omr_models/149/4017-1.mpd' },
  { id: '4037-1',  cat: 'helicopter', url: 'https://library.ldraw.org/media/omr_models/170/4037-1.mpd' },
  { id: '9396-1',  cat: 'helicopter', url: 'https://library.ldraw.org/media/omr_models/993/9396-1.mpd' },
  // Cars & Trucks
  { id: '106-1',   cat: 'car',        url: 'https://library.ldraw.org/media/omr_models/621/106-1.mpd' },
  { id: '6509-1',  cat: 'car',        url: 'https://library.ldraw.org/media/omr_models/675/6509-1.mpd' },
  { id: '6521-1',  cat: 'car',        url: 'https://library.ldraw.org/media/omr_models/441/6521-1.mpd' },
  { id: '6526-1',  cat: 'car',        url: 'https://library.ldraw.org/media/omr_models/476/6526-1.mpd' },
  { id: '6527-1',  cat: 'car',        url: 'https://library.ldraw.org/media/omr_models/477/6527-1.mpd' },
  { id: '7236-1',  cat: 'car',        url: 'https://library.ldraw.org/media/omr_models/1148/7236-1.mpd' },
  { id: '889-1',   cat: 'car',        url: 'https://library.ldraw.org/media/omr_models/112/889-1.mpd' },
  // Boats
  { id: '310-3',   cat: 'boat',       url: 'https://library.ldraw.org/media/omr_models/256/310-3.mpd' },
  { id: '311-1',   cat: 'boat',       url: 'https://library.ldraw.org/media/omr_models/257/311-1.mpd' },
  { id: '312-3',   cat: 'boat',       url: 'https://library.ldraw.org/media/omr_models/258/312-3.mpd' },
  { id: '314-1',   cat: 'boat',       url: 'https://library.ldraw.org/media/omr_models/259/314-1.mpd' },
  // Submarine / Aquazone
  { id: '6195-1',  cat: 'submarine',  url: 'https://library.ldraw.org/media/omr_models/1873/6195-1.mpd' },
  // Spaceships
  { id: '885-1',   cat: 'spaceship',  url: 'https://library.ldraw.org/media/omr_models/110/885-1.mpd' },
  { id: '891-1',   cat: 'spaceship',  url: 'https://library.ldraw.org/media/omr_models/113/891-1.mpd' },
  { id: '5983-1',  cat: 'spaceship',  url: 'https://library.ldraw.org/media/omr_models/820/5983-1.mpd' },
  { id: '6878-1',  cat: 'spaceship',  url: 'https://library.ldraw.org/media/omr_models/190/6878-1.mpd' },
  { id: '7140-1',  cat: 'spaceship',  url: 'https://raw.githubusercontent.com/mrdoob/three.js/dev/examples/models/ldraw/officialLibrary/models/7140-1-X-wingFighter.mpd_Packed.mpd' },
  // Tank / Mech / Walkers
  { id: '6516-1',  cat: 'tank_mech',  url: 'https://library.ldraw.org/media/omr_models/1843/6516-1.mpd' },
  { id: '30054-1', cat: 'tank_mech',  url: 'https://library.ldraw.org/media/omr_models/146/30054-1.mpd' },
  { id: '4489-1',  cat: 'tank_mech',  url: 'https://raw.githubusercontent.com/mrdoob/three.js/dev/examples/models/ldraw/officialLibrary/models/4489-1-AT-AT-Mini.mpd_Packed.mpd' },
  // Buildings & Castles
  { id: '5891-1',  cat: 'building',   url: 'https://library.ldraw.org/media/omr_models/1371/5891-1.mpd' },
  { id: '6040-1',  cat: 'building',   url: 'https://library.ldraw.org/media/omr_models/1614/6040-1.mpd' },
  { id: '148-1',   cat: 'building',   url: 'https://library.ldraw.org/media/omr_models/1597/148-1.mpd' },
  { id: '30023-1', cat: 'building',   url: 'https://raw.githubusercontent.com/mrdoob/three.js/dev/examples/models/ldraw/officialLibrary/models/30023-1-Lighthouse.ldr_Packed.mpd' },
  // Technic
  { id: '9395-1',  cat: 'technic',    url: 'https://library.ldraw.org/media/omr_models/992/9395-1.mpd' },
  { id: '9397-1',  cat: 'technic',    url: 'https://library.ldraw.org/media/omr_models/994/9397-1_Snowplow.mpd' },
  // Micro
  { id: '30051-1', cat: 'micro',      url: 'https://raw.githubusercontent.com/mrdoob/three.js/dev/examples/models/ldraw/officialLibrary/models/30051-1-X-wingFighter-Mini.mpd_Packed.mpd' },
  { id: '6966-1',  cat: 'micro',      url: 'https://raw.githubusercontent.com/mrdoob/three.js/dev/examples/models/ldraw/officialLibrary/models/6966-1-JediStarfighter-Mini.mpd_Packed.mpd' },
  { id: '4494-1',  cat: 'micro',      url: 'https://raw.githubusercontent.com/mrdoob/three.js/dev/examples/models/ldraw/officialLibrary/models/4494-1-Imperial%20Shuttle-Mini.mpd_Packed.mpd' },
];

const OMR_SET_CAT_OVERRIDE = new Map(OMR_TARGETS.map(t => [t.id, t.cat]));

function splitCSVLine(line) {
  if (!line.includes('"')) return line.split(',');
  const out = [];
  let field = '';
  let inQ = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQ) {
      if (ch === '"' && line[i + 1] === '"') { field += '"'; i++; }
      else if (ch === '"') inQ = false;
      else field += ch;
    } else if (ch === '"') {
      inQ = true;
    } else if (ch === ',') {
      out.push(field);
      field = '';
    } else {
      field += ch;
    }
  }
  out.push(field);
  return out;
}

function readGzLines(filePath) {
  return zlib.gunzipSync(fs.readFileSync(filePath)).toString('utf8').split(/\r?\n/);
}

async function ensureRebrickableFiles() {
  await fsp.mkdir(TMP_DIR, { recursive: true });
  await Promise.all(RB_FILES.map(async name => {
    const dest = path.join(TMP_DIR, `${name}.csv.gz`);
    if (fs.existsSync(dest) && fs.statSync(dest).size > 100) return;
    const url = `https://cdn.rebrickable.com/media/downloads/${name}.csv.gz`;
    const res = await fetch(url);
    if (!res.ok) throw new Error(`Failed to download ${url}: HTTP ${res.status}`);
    const buf = Buffer.from(await res.arrayBuffer());
    await fsp.writeFile(dest, buf);
  }));
}

function getCliArg(flag) {
  const idx = process.argv.indexOf(flag);
  return (idx >= 0 && idx + 1 < process.argv.length) ? process.argv[idx + 1] : null;
}

async function fetchOmrModels({ partBoxes = null, omrCacheDir = null } = {}) {
  const models = [];
  // Fetch in bounded concurrency batches of 6 so we're polite to library.ldraw.org
  const BATCH = 6;
  for (let i = 0; i < OMR_TARGETS.length; i += BATCH) {
    const slice = OMR_TARGETS.slice(i, i + BATCH);
    const res = await Promise.all(slice.map(async target => {
      try {
        let text = null;
        if (omrCacheDir) {
          const cachedPath = path.join(omrCacheDir, `${target.id}.mpd`);
          if (fs.existsSync(cachedPath) && fs.statSync(cachedPath).size > 40) {
            text = await fsp.readFile(cachedPath, 'utf8');
          }
        }
        if (!text) {
          const ctrl = new AbortController();
          const timer = setTimeout(() => ctrl.abort(), 15000);
          const r = await fetch(target.url, { signal: ctrl.signal });
          clearTimeout(timer);
          if (!r.ok) return null;
          text = await r.text();
        }
        if (!text || text.length < 40) return null;
        const parsed = parseLDrawModel(text, {
          maxParts: target.cat === 'micro' ? 40 : 420,
          partBoxes,
          alignHint: target.cat,
        });
        if (!parsed.parts.length) return null;
        return {
          id: target.id,
          name: parsed.name,
          author: parsed.author,
          category: target.cat,
          source: target.url,
          rawCount: parsed.rawCount,
          parts: parsed.parts,
        };
      } catch {
        return null;
      }
    }));
    for (const m of res) if (m) models.push(m);
  }
  return models;
}

// Strict noise-free Rebrickable part classifier -> functional partProfile tags
const ROTOR_IDS = new Set(['2479', '3461', '3462', '3480', '3481', '64566', '99012', '62743', '2712', '4745', '30332', '6041', '15540', '19000', '2483', '98281', '98282', '54096']);
const AIRCRAFT_IDS = new Set(['2340', '44661', '6152', '6153', '54091', '54092', '54093', '54094', '54095', '87613', '87614', '87615', '87616', '98834', '3475', '4868', '4869', '54093', '6032', '6239', '30363', '11293', '11295', '11297']);

function buildPartTagMap() {
  const partTags = new Map();
  const lines = readGzLines(path.join(TMP_DIR, 'parts.csv.gz'));
  for (let i = 1; i < lines.length; i++) {
    const line = lines[i];
    if (!line) continue;
    const [pnum, pname, catStr] = splitCSVLine(line);
    const cat = +catStr;
    // Skip stickers, Duplo/Fabuland/Clikits/Modulex/Pen
    if (cat === 58 || cat === 4 || cat === 42 || cat === 48 || cat === 57 || cat === 66 || cat === 78) continue;
    const baseNum = (/^(\d+)/.exec(pnum) || [])[1] || pnum;
    const n = pname.toLowerCase();
    const tags = [];

    // Helicopter rotors / bodies
    if (ROTOR_IDS.has(baseNum) ||
        ((cat === 35 || cat === 26 || cat === 47) && /\b(rotor|helicopter)\b/.test(n))) {
      tags.push('rotors');
    } else if ((cat === 35 || cat === 26) && /\bpropeller\b/.test(n)) {
      tags.push('props');
    }

    // Dedicated Aircraft fuselage / tail / wing / jet engine molds (NEVER animal tails!)
    if (AIRCRAFT_IDS.has(baseNum) ||
        ((cat === 35 || cat === 47) && !/\b(helicopter|rotor|boat|ship|sail)\b/.test(n) &&
         /\b(aircraft|airplane|aeroplane|fuselage|tail|wing|jet engine|biplane|turboprop|stabilizer)\b/.test(n))) {
      tags.push('aircraft');
    }

    // Wings & Wedges
    if (cat === 6 || cat === 49 || ((cat === 35 || cat === 47) && /\b(wing|wedge|stabilizer)\b/.test(n))) {
      tags.push('wings');
    }

    // Sails & Rigging (cat 35 / 38 only)
    if ((cat === 35 || cat === 38) && /\b(sail|rigging|yardarm)\b/.test(n)) {
      tags.push('sails');
    }

    // Real Boat Hulls & Marine Hardware (strictly cat 35 or dedicated boat parts — NEVER "Boat Stud"!)
    if ((cat === 35 && !/\b(aircraft|airplane|helicopter|rotor|fuselage|sail)\b/.test(n) &&
         /\b(boat|hull|anchor|mast|rudder|kayak|canoe|pontoon|raft|oar|paddle|life ?buoy|crow.?s nest|ship|deck)\b/.test(n)) ||
        (cat === 18 && /\bboat hull\b/.test(n))) {
      tags.push('hulls');
    }

    // Submarine / Scuba / Underwater Diving hardware
    if ((cat === 35 || cat === 47 || cat === 71 || cat === 27 || cat === 72) &&
        /\b(submarine|scuba|diving|airtank|air tank|flipper|harpo+n|aquashark|aquanaut|bathysphere|underwater)\b/.test(n)) {
      tags.push('sub');
    }

    // Tracks / Treads
    if (/\b(tread|track link|crawler|caterpillar)\b/.test(n)) {
      tags.push('treads');
    }

    // Rubber Tires & Train Wheels vs Generic Wheel Hubs
    if (cat === 29) {
      tags.push('wheels');
      if (/\b(tyre|tire|train wheel|mudguard|complete assembly|treaded)\b/.test(n)) {
        tags.push('tires');
      }
    } else if (cat === 36) {
      tags.push('wheels');
      if (/\b(train|wheel|bogie|mudguard|chassis|vehicle base)\b/.test(n)) tags.push('tires');
    }

    // Windscreens & Canopies
    if (cat === 47 || /\b(windscreen|canopy|cockpit)\b/.test(n)) {
      tags.push('canopies');
    }

    // Seats & Minifig Crew
    if (cat === 13 || /\b(seat|chair|steering wheel)\b/.test(n)) {
      tags.push('seats');
    }

    // Technic ecosystem
    if (cat === 52 || cat === 17 || /\bgear\b/.test(n)) tags.push('gears');
    if (cat === 46 || /\baxle\b/.test(n)) tags.push('axles');
    if (cat === 12 || cat === 53 || cat === 54) tags.push('pins');
    if (cat === 8 || cat === 22 || cat === 25 || cat === 26 || cat === 40 || cat === 44 || cat === 51 || cat === 55) tags.push('beams');

    // Joints / Mech Articulation
    if (cat === 18 || cat === 41 || /\b(ball ?joint|socket|turntable|hinge|mech|claw)\b/.test(n)) {
      tags.push('joints');
    }

    // Weapons / Blasters / Cannons
    if (cat === 68 || cat === 69 || cat === 73 ||
        /\b(shooter|blaster|cannon|missile|laser|turret|torpedo|gun|lightsaber|sword|spear|lance|flick|spring)\b/.test(n)) {
      tags.push('weapons');
    }

    // Panels & Armor
    if (cat === 23 || /\b(panel|armour|armor|shield)\b/.test(n)) {
      tags.push('panels');
    }

    // Rocket Nozzles, Cones & Jet Engines
    if (cat === 20 || /\b(cone|nozzle|thruster|rocket|exhaust|turbine|engine)\b/.test(n)) {
      tags.push('nozzles');
    }

    // Dishes, Radar & Space Domes
    if (/\b(dish|radar|antenna|satellite|dome|solar)\b/.test(n)) {
      tags.push('dishes');
    }

    // Containers, Tanks & Crates
    if (cat === 7 || /\b(barrel|tank|canister|crate|chest)\b/.test(n)) {
      tags.push('tanks');
    }

    // Structural Bricks, Plates, Slopes, Arches, Windows, Baseplates, Bars
    if (cat === 3 || cat === 37) tags.push('slopes');
    if (cat === 11 || cat === 5 || cat === 33) tags.push('bricks');
    if (cat === 14 || cat === 9 || cat === 19 || cat === 15 || cat === 21 || cat === 67) tags.push('plates');
    if (cat === 34 || /\b(arch|column|pillar|stair|balcony|battlement)\b/.test(n)) tags.push('arches');
    if (cat === 16 || /\b(window|door|shutter|frame|fence|gate|roof)\b/.test(n)) tags.push('windows');
    if (cat === 1 || /\bbaseplate\b/.test(n)) tags.push('baseplates');
    if (cat === 30 || cat === 32) tags.push('bars');

    if (tags.length) partTags.set(pnum, tags);
  }
  return partTags;
}

function buildColorTable() {
  const map = new Map();
  const lines = readGzLines(path.join(TMP_DIR, 'colors.csv.gz'));
  for (let i = 1; i < lines.length; i++) {
    const line = lines[i];
    if (!line) continue;
    const [idStr, name, rgbHex, isTransStr] = splitCSVLine(line);
    const id = +idStr;
    const isTrans = isTransStr === 'True';
    const isEnergyGlow = isTrans && !/^(Trans-Clear|Trans-Black|Trans-Brown|Trans-Very Lt Blue)$/i.test(name);
    const rgb = parseInt(rgbHex, 16);
    const r = (rgb >> 16) & 255, g = (rgb >> 8) & 255, b = rgb & 255;
    const ebIdx = rgbToEverbrickColor(r, g, b, isEnergyGlow);
    map.set(id, { ebIdx, isTrans, isEnergyGlow });
  }
  return map;
}

const EXCLUDE_THEME = /^(Duplo|Fabuland|Belville|Scala|Clikits|Primo|Quatro|Modulex|Gear|Books|Collectible Minifigures|Educational and Dacta|Service Packs|Bulk Bricks|Key Chain|Storage|Stationery|Bionicle|Hero Factory|BrickHeadz|DOTS|LEGO Art|Super Mario|Znap|Galidor|Dimensions|Vidiyo|Classic|Basic Set|Universal Building Set|Supplemental|Promotional|Seasonal|Sports|Games|Board Games|Mindstorms|SPIKE|Powered Up|Control\+|Serious Play)/i;

function classifyGroundTruthSet(setNum, name, year, tp, np) {
  if (OMR_SET_CAT_OVERRIDE.has(setNum)) return OMR_SET_CAT_OVERRIDE.get(setNum);
  if (np < 6 || year < 1970) return null;
  if (EXCLUDE_THEME.test(tp)) return null;
  if (/\b(pack|collection|bundle|value|calendar|advent|mini-?fig|minifigure|accessories|track pack|rails|road plates|baseplate|brick box|creative|tub|bucket|bin|parts|sticker|key ?chain|magnet|watch|clock|lamp|frame|book|magazine|display|flower|rose|bouquet|bonsai|orchid|succulent|plants|crest|banner|mosaic|diorama)\b/i.test(name)) {
    return null;
  }

  // 1. Micro Builds (<= 25 real parts, real System/Creator/Star Wars/City/Ninjago/Space/Technic mini & polybag builds)
  if (np <= 25) {
    if (/\b(mini|micro|microfighter|polybag|foil|pocket|jet|car|racer|plane|biplane|copter|helicopter|ship|boat|sub|submarine|mech|tank|shuttle|fighter|wing|starfighter|walker|speeder|cruiser|blaster|rover|truck|tractor|buggy|castle|house|tower|rocket|train|locomotive|digger|crane|yacht|kayak|catamaran|hovercraft|drone|bot|robot|atv|quad|van|bus|jeep|glider|lander|probe|turret|cannon|bike|cycle|sled|cart|wagon|catapult|skiff|pod|craft|station|shop|stand|bridge|gate|cabin|fort|hut|tent|island)\b/i.test(name) ||
        /^(Creator|City|Town|Space|Star Wars|Technic|Castle|Pirates|Ninjago|Racers|Speed Champions|Friends|Minecraft|Super Heroes)\b/i.test(tp)) {
      return 'micro';
    }
    return null;
  }

  // 2. Technic Mechanical Machines (Technic theme >= 55 pcs -> gears, axles, beams, liftarms)
  if (/^Technic\b/i.test(tp) && np >= 55) {
    return 'technic';
  }

  // 3. Submarine / Deep-Sea Explorers
  if (/\b(submarine|submersible|bathysphere|deep[- ]?sea.*sub|aquanaut|aquashark|hydronaut|ocean.*sub|exploration.*sub|sea.*sub|yellow submarine|u-?boat|nautilus|seafloor.*sub|crystal explorer|sea sprint|neptune|stingray|sea creeper|manta|typhoon turbo sub|mini sub|deep sea striker|ocean mini-?sub|arctic explorer sub|exploration diving|shark scout|spy shark|crystal scavenger|sub-?mariner|sea claw|deep sea explorer|ocean exploration)\b/i.test(name) ||
      (/\bsub\b/i.test(name) && /(aquazone|aqua|ocean|sea|city|atlantis|creator|deep|sub)/i.test(tp + ' ' + name)) ||
      (/^Aquazone\b/i.test(tp) && !/\b(base|lab|outpost|reef|island)\b/i.test(name))) {
    return 'submarine';
  }

  // 4. Helicopters & Rotorcraft
  if (/\b(helicopter|chopper|heli\b|rotorcraft|gyrocopter|chinook|apache|osprey|tilt-?rotor|rescue.*copter|police.*copter|air.*ambulance|skycrane|twin-?rotor|rescue chopper|fire copter|cargo heli|transport helicopter|whirlybird|sky patrol|air rescue|copters?)\b/i.test(name) &&
      !/\b(base|station|hq|headquarters|carrier|truck|transporter|trailer|boat|ship|airport|helipad)\b/i.test(name)) {
    return 'helicopter';
  }

  // 5. Airplanes (atmospheric fixed-wing aircraft)
  if ((/\b(airplane|aeroplane|biplane|triplane|seaplane|airliner|cargo plane|passenger plane|stunt plane|propeller plane|fighter jet|jet plane|supersonic jet|fire plane|air show|glider|cessna|concorde|boeing|airbus|sopwith|fokker|spitfire|red baron|mail plane|bush plane|water plane|floatplane|jet aircraft|sky police jet|race plane|acrobat.*plane|wright flyer|island hopper|sky flyer|stunt jet|air race|crop duster|rescue plane|water bomber|thunderbolt|mustang.*plane|stealth jet|sonic boom|blue power jet|future flyer|twin-?prop|propeller|aerobatic|airshow|wing flyer|mini jet|water jet|quinjet|batwing|batjet|private jet|cargo jet|monoplane|ultralight|sky jet|air patrol|thunder jet|rescue jet|acrobat|cargo aircraft)\b/i.test(name) ||
       (/\b(jet|plane)\b/i.test(name) && /(airport|city|town|creator|icons|adventurers|agents|juniors|legoland|super heroes)/i.test(tp))) &&
      !/\b(airport|terminal|hangar|transporter|truck|star wars|space|boat|ski|pack|car|tractor|mech|dragon|temple|ninja)\b/i.test(tp + ' ' + name)) {
    return 'plane';
  }

  // 6. Spaceships, Starfighters, Rockets, Shuttles & Capital Cruisers
  if ((/\b(starfighter|spaceship|starship|x-?wing|y-?wing|a-?wing|b-?wing|u-?wing|v-?wing|tie fighter|tie interceptor|tie bomber|tie striker|tie silencer|tie advanced|millennium falcon|star destroyer|space shuttle|rocket|saturn v|lunar lander|apollo|galaxy explorer|space cruiser|interceptor|freighter|gunship|dropship|podracer|naboo|jedi.*fighter|slave i|razor crest|ghost|phantom|mothership|ufo|saucer|lunar module|mars.*shuttle|space.*explorer|space scooter|galaxy commander|starfleet voyager|deep freeze defender|cosmic fleet|planetary prowler|galactic mediator|stellar recon|benny.?s spaceship|interstellar|orbital|shuttlecraft|imperial shuttle|rebel blockade|tantive|venator|malevolence|invisible hand|arc-?170|n-?1 starfighter|fang fighter|scimitar|nightbuzzard|justifier|marauder|milano|benatar|guardians.*ship|lightyear.*ship|xl-?15|snowspeeder|landspeeder|speeder bike)\b/i.test(name) ||
       (/^Space\b/i.test(tp) && /\b(ship|cruiser|fighter|shuttle|rocket|glider|scout|explorer|craft|vessel|wing|interceptor|defender|voyager|avenger|guardian|runner|flyer)\b/i.test(name))) &&
      !/\b(base|station|launchpad|launch pad|port|academy|command center|buggy|rover|truck|car|tank|walker|mech|planet|helmet)\b/i.test(name)) {
    return 'spaceship';
  }

  // 7. Mechs, Exo-Suits, Walkers & Armored Tanks
  if ((/\b(mech|mecha|exo-?suit|exosuit|titan mech|battle mech|at-?at|at-?st|at-?te|at-?ap|at-?dp|at-?m6|at-?ot|walker|hulkbuster|war machine|tank|panzer|armored.*tank|assault tank|battle tank|spider tank|crawler.*tank|turbo tank|aat|mtt|tx-?130|hailfire|homing spider|corporate alliance|dwarf spider|mech armor|samurai mech|fire mech|quake mech|ultra mech|robo-?rider|battle machine|battle suit)\b/i.test(name) ||
       (/^Exo-Force\b/i.test(tp) && np >= 60)) &&
      !/\b(fish tank|water tank|tanker|gas tank|fuel tank|shark tank|septic|oil tank|milk tank|fortress|base|bridge|gate|tower)\b/i.test(name)) {
    return 'tank_mech';
  }

  // 8. Boats, Pirate Ships, Yachts, Speedboats & Vessels
  if ((/\b(pirate ship|galleon|sailboat|sailing|yacht|speedboat|tugboat|tug boat|ferry boat|tanker boat|police boat|coast guard.*boat|coast guard.*ship|fire boat|rescue boat|fishing boat|catamaran|frigate|warship|battleship|destroyer|cargo ship|container ship|ferry|steamship|titanic|barracuda|bounty|hydrofoil|hovercraft|motorboat|patrol boat|lifeboat|rowing boat|viking ship|longship|dragon boat|research vessel|exploration ship|diving yacht|schooner|clipper|sloop|brig|cutter|trawler|icebreaker|skiff|dinghy|cruise ship|riverboat|airboat|swamp boat|houseboat|canal boat|paddle steamer|renegade runner|caribbean clipper|imperial flagship|queen anne|black pearl|silent mary|sea cow|destiny.?s bounty|endurance|maersk.*ship|powerboat|cabin cruiser|surf rescue|coast guard.*patrol|sea rescue|ocean vessel|boat)\b/i.test(name) ||
       (/^Pirates\b/i.test(tp) && /\b(ship|raft|boat|clipper|runner|flagship|schooner|sloop)\b/i.test(name))) &&
      !/\b(harbor|harbour|port|dock|marina|pier|lighthouse|island|fortress|star destroyer|space|truck|trailer|transporter|car|show|race.*truck|ramp)\b/i.test(name)) {
    return 'boat';
  }

  // 9. Cars, Trucks, Racers, Off-Roaders & Trains (checked BEFORE building so "Hogwarts Express" -> rail!)
  if ((/^(Speed Champions|Racers|Train)\b/i.test(tp) ||
       /\b(race car|racing car|sports car|rally car|supercar|formula 1|f1|dragster|buggy|jeep|off-?roader|monster truck|pickup truck|dump truck|fire truck|tow truck|cement mixer|garbage truck|tractor|bulldozer|excavator|forklift|ambulance|police car|taxi|bus|camper|van|convertible|coupe|roadster|sedan|limousine|locomotive|passenger train|cargo train|freight train|express train|hogwarts express|hot rod|go-?kart|dune buggy|atv|quad|motorcycle|motorbike|snowplow|harvester|semi truck|car transporter|tipper truck|repair truck|mail truck|radar truck|red line racer|red devil racer|batmobile|tumbler|delorean|ecto-?1|mustang|porsche|ferrari|lamborghini|mclaren|bugatti|corvette|camaro|charger|challenger|land rover|defender|vespa|fiat|mini cooper|volkswagen|beetle|fire engine|street sweeper|snow groomer|wheel loader|front loader|mobile crane|logging truck|tanker truck|ice cream truck|food truck|pizza van|delivery truck|recycling truck|armored truck|swat truck|racing truck|stunt truck|stunt bike|motorhome|caravan|limo|suv|4x4|4wd|racer|truck|car|train)\b/i.test(name)) &&
      !/\b(garage|station|pit stop|track|circuit|headquarters|showroom|wash|dealership|bridge|crossing|airport|boat|helicopter|plane|wagon.*station|signal box|shed|shop|carrier|star|space|mech|castle|house|tower|fortress|village)\b/i.test(name)) {
    return 'car';
  }

  // 10. Buildings, Castles, Houses, Landmarks, Modulars & Stations
  if ((/^Architecture\b/i.test(tp) ||
       /\b(castle|fortress|house|cottage|villa|mansion|tower|lighthouse|church|cathedral|temple|palace|station|headquarters|hq|fire station|police station|hospital|school|hotel|cafe|bakery|shop|store|museum|library|theater|theatre|cinema|bank|garage|barn|farmhouse|cabin|bridge|gate|citadel|keep|inn|tavern|town hall|city hall|modular|apartment|skyscraper|colosseum|eiffel|taj mahal|big ben|pyramid|capitol|white house|opera house|pagoda|monastery|dojo|sanctum|hogwarts|village|windmill|mill|blacksmith|observatory|bookstore|bookshop|boutique|pizzeria|diner|restaurant|market|plaza|courthouse|embassy|manor|abbey|chateau|bastion|stronghold|outpost|watchtower|gatehouse|harbor|harbour|airport|terminal|salon|clinic|vet|florist|stadium|arena|clock tower|bell tower|hall|academy|sanctuary|shrine|fort|camp|farm|ranch|stable)\b/i.test(name)) &&
      !/\b(truck|car|van|bus|train|express|locomotive|boat|ship|plane|helicopter|mech|fighter|shuttle|buggy|cycle|bike|wagon|cart|herbology|quidditch)\b/i.test(name)) {
    return 'building';
  }

  return null;
}

// Verify set's real Rebrickable inventory actually matches its ground-truth physical category
// (eliminates mislabeled name collisions like a building with 0 walls or a submarine with 0 parts)
function verifyInventoryConsistency(cat, P, np, isOmr) {
  if (isOmr) return true;
  const totalTagged = Object.values(P).reduce((a, b) => a + b, 0);
  if (totalTagged < 4) return false;
  const strongBuilding = (P.baseplates || 0) >= 1 || ((P.windows || 0) >= 14 && (P.bricks || 0) >= 35 && (P.aircraft || 0) < 4) || ((P.arches || 0) >= 10 && (P.bricks || 0) >= 50 && (P.aircraft || 0) < 4);
  switch (cat) {
    case 'micro':
      return np <= 25 && (P.bricks || 0) + (P.plates || 0) + (P.slopes || 0) + (P.wings || 0) + (P.wheels || 0) >= 5;
    case 'technic':
      return ((P.gears || 0) + (P.axles || 0) + (P.pins || 0) + (P.beams || 0)) / Math.max(1, np) >= 0.62 &&
             ((P.beams || 0) + (P.pins || 0)) >= ((P.plates || 0) + (P.bricks || 0)) * 0.8 && !strongBuilding;
    case 'submarine':
      return (P.sub || 0) >= 1 && (P.sails || 0) === 0 && (P.tires || 0) < 8 && (P.rotors || 0) <= 3 && !strongBuilding;
    case 'boat':
      return ((P.sails || 0) >= 1 || ((P.hulls || 0) >= 1 && (P.sub || 0) <= 2)) && (P.aircraft || 0) === 0 && (P.rotors || 0) === 0 && (P.tires || 0) < 6 && !strongBuilding;
    case 'helicopter':
      return (P.rotors || 0) >= 1 && (P.aircraft || 0) <= (P.rotors || 0) + 1 && (P.tires || 0) <= 10 && (P.windows || 0) < 12 && (P.arches || 0) < 6 && (P.baseplates || 0) === 0;
    case 'plane': {
      const spaceDom = (P.tires || 0) === 0 && (P.props || 0) === 0 && (
        ((P.dishes || 0) >= 2 && ((P.weapons || 0) >= 2 || (P.glow || 0) >= 2)) ||
        ((P.weapons || 0) >= 6 && (P.canopies || 0) >= 1) ||
        ((P.glow || 0) >= 5 && (P.wings || 0) >= 6 && (P.aircraft || 0) <= 4)
      );
      return !spaceDom && ((P.aircraft || 0) >= 1 || (P.props || 0) >= 1 || ((P.wings || 0) >= 8 && (P.tires || 0) >= 1 && (P.tires || 0) <= 3)) &&
             (P.rotors || 0) === 0 && (P.sails || 0) === 0 && (P.sub || 0) === 0 && (P.hulls || 0) === 0 &&
             ((P.aircraft || 0) >= 4 || ((P.windows || 0) < 15 && (P.arches || 0) < 8 && (P.baseplates || 0) === 0));
    }
    case 'spaceship':
      return (P.tires || 0) === 0 && (P.treads || 0) === 0 && (P.hulls || 0) === 0 && (P.sails || 0) === 0 && (P.rotors || 0) === 0 && (P.sub || 0) === 0 &&
             (P.baseplates || 0) === 0 && (P.windows || 0) < 10 && (P.arches || 0) < 6 &&
             ((P.aircraft || 0) === 0 || (P.dishes || 0) >= 2 || (P.weapons || 0) >= 6 || (P.glow || 0) >= 5) &&
             ((P.wings || 0) >= 6 || ((P.canopies || 0) >= 1 && ((P.wings || 0) >= 2 || (P.nozzles || 0) >= 3 || (P.dishes || 0) >= 1)) || ((P.dishes || 0) >= 2 && (P.nozzles || 0) >= 4));
    case 'tank_mech':
      return (P.rotors || 0) === 0 && (P.sails || 0) === 0 && (P.hulls || 0) === 0 && (P.aircraft || 0) === 0 && (P.sub || 0) === 0 && (P.baseplates || 0) === 0 && (P.windows || 0) < 8 && !strongBuilding &&
             ((P.treads || 0) >= 4 ||
              (((P.bricks || 0) < (P.plates || 0) * 0.50 && (P.arches || 0) < 4 && (P.dishes || 0) <= 6 && (P.wings || 0) < Math.max(18, (P.joints || 0) * 1.8)) &&
               (((P.joints || 0) >= 10 && (P.weapons || 0) >= 2 && (P.canopies || 0) <= 1) ||
                ((P.joints || 0) >= 6 && (P.weapons || 0) >= 4 && (P.canopies || 0) <= 1 && (P.tires || 0) < 4) ||
                ((P.joints || 0) >= 16 && (P.panels || 0) >= 3 && (P.canopies || 0) <= 1))) ||
              ((P.tires || 0) >= 4 && (P.weapons || 0) >= 5 && (P.panels || 0) >= 3));
    case 'car':
      return ((P.tires || 0) >= 2 || (P.wheels || 0) >= 4) && !strongBuilding &&
             (P.rotors || 0) === 0 && (P.aircraft || 0) === 0 && (P.props || 0) === 0 && (P.hulls || 0) === 0 && (P.sails || 0) === 0 && (P.sub || 0) === 0 && (P.baseplates || 0) === 0 && (P.treads || 0) < 4 &&
             !((P.tires || 0) <= 3 && (P.wings || 0) >= 8);
    case 'building':
      return (strongBuilding && (P.aircraft || 0) < 4 && (P.rotors || 0) === 0 && (P.hulls || 0) === 0 && (P.sails || 0) === 0) ||
             ((P.tires || 0) < 2 && (P.wheels || 0) < 4 && (P.rotors || 0) === 0 && (P.aircraft || 0) === 0 && (P.props || 0) === 0 && (P.hulls || 0) === 0 && (P.sails || 0) === 0 && (P.sub || 0) === 0 && (P.treads || 0) === 0 &&
              ((P.bricks || 0) + (P.plates || 0) + (P.arches || 0) + (P.windows || 0) >= 15) &&
              !((P.canopies || 0) >= 1 && (P.windows || 0) < 10 && (P.arches || 0) < 6 && (P.baseplates || 0) === 0));
    default:
      return false;
  }
}

async function main() {
  const t0 = Date.now();
  const keepTmp = process.argv.includes('--keep-tmp');
  const omrOnly = process.argv.includes('--omr-only');
  const partBoxesPath = getCliArg('--part-boxes') || (fs.existsSync('/tmp/omr-dat-bboxes.json') ? '/tmp/omr-dat-bboxes.json' : null);
  const omrCacheDir = getCliArg('--omr-cache') || (fs.existsSync('/tmp/omr-raw') ? '/tmp/omr-raw' : null);
  const partBoxes = partBoxesPath && fs.existsSync(partBoxesPath)
    ? JSON.parse(await fsp.readFile(partBoxesPath, 'utf8'))
    : null;
  await fsp.mkdir(DATA_DIR, { recursive: true });

  if (omrOnly) {
    console.log(`OMR-only rebuild (partBoxes=${partBoxes ? Object.keys(partBoxes).length : 0}, cache=${omrCacheDir || 'network'})...`);
    const omrModels = await fetchOmrModels({ partBoxes, omrCacheDir });
    const omrPayload = {
      source: 'LDraw Official Model Repository (CC-BY / CCAL 2.0)',
      generatedAt: new Date().toISOString(),
      total: omrModels.length,
      models: omrModels,
    };
    const omrPath = path.join(DATA_DIR, 'omr-models.json');
    await fsp.writeFile(omrPath, JSON.stringify(omrPayload));
    const omrBytes = fs.statSync(omrPath).size;
    console.log(JSON.stringify({
      elapsedMs: Date.now() - t0,
      omrModelsParsed: omrModels.length,
      totalBricks: omrModels.reduce((a, m) => a + m.parts.length, 0),
      omrFileBytes: omrBytes,
      omrFileKB: +(omrBytes / 1024).toFixed(1),
    }, null, 2));
    return;
  }

  console.log('1/5 Downloading Rebrickable CC0 CSV datasets...');
  await ensureRebrickableFiles();

  console.log(`2/5 Fetching & parsing real official LDraw OMR .mpd 3D models (partBoxes=${partBoxes ? Object.keys(partBoxes).length : 0})...`);
  const omrModels = await fetchOmrModels({ partBoxes, omrCacheDir });
  const omrIds = new Set(omrModels.map(m => m.id));
  console.log(`    Parsed ${omrModels.length} real official LDraw OMR models.`);

  console.log('3/5 Indexing Rebrickable themes, colors, and 45k+ parts...');
  const themes = new Map();
  for (const l of readGzLines(path.join(TMP_DIR, 'themes.csv.gz')).slice(1)) {
    if (!l) continue;
    const [id, name, pid] = splitCSVLine(l);
    themes.set(id, { name, parent: pid || '' });
  }
  const tpCache = new Map();
  const themePath = id => {
    if (tpCache.has(id)) return tpCache.get(id);
    const arr = [];
    let cur = themes.get(id), guard = 0;
    while (cur && guard++ < 8) { arr.unshift(cur.name); cur = cur.parent ? themes.get(cur.parent) : null; }
    const s = arr.join(' / ');
    tpCache.set(id, s);
    return s;
  };

  const colorTable = buildColorTable();
  const partTags = buildPartTagMap();

  // Select candidate sets from sets.csv.gz
  const candidates = new Map(); // setNum -> metadata
  for (const l of readGzLines(path.join(TMP_DIR, 'sets.csv.gz')).slice(1)) {
    if (!l) continue;
    const [setNum, name, yearStr, tid, npStr] = splitCSVLine(l);
    if (!setNum) continue;
    const np = +npStr, year = +yearStr;
    const tp = themePath(tid);
    const cat = classifyGroundTruthSet(setNum, name, year, tp, np);
    if (!cat) continue;
    candidates.set(setNum, {
      id: setNum,
      name,
      year,
      theme: tp.split(' / ').slice(0, 2).join(' / '),
      numParts: np,
      category: cat,
      isOmr: omrIds.has(setNum),
    });
  }
  console.log(`    Candidate sets matched: ${candidates.size}`);

  // Map latest inventory_id -> set_num for candidate sets
  const bestInv = new Map();
  for (const l of readGzLines(path.join(TMP_DIR, 'inventories.csv.gz')).slice(1)) {
    if (!l) continue;
    const [invId, verStr, snum] = l.split(',');
    if (!candidates.has(snum)) continue;
    const ver = +verStr;
    const prev = bestInv.get(snum);
    if (!prev || ver > prev.ver) bestInv.set(snum, { invId, ver });
  }
  const invToSet = new Map();
  for (const [snum, info] of bestInv) invToSet.set(info.invId, snum);

  console.log('4/5 Joining inventory_parts with parts, categories & colors...');
  const profiles = new Map();
  const colorHist = new Map();
  for (const l of readGzLines(path.join(TMP_DIR, 'inventory_parts.csv.gz')).slice(1)) {
    if (!l) continue;
    const c1 = l.indexOf(',');
    if (c1 < 0) continue;
    const invId = l.slice(0, c1);
    const snum = invToSet.get(invId);
    if (!snum) continue;
    const rest = l.slice(c1 + 1).split(',');
    const pnum = rest[0];
    const colId = +rest[1];
    const qty = +rest[2] || 1;
    const isSpare = rest[3] === 'True';
    if (isSpare) continue;

    let prof = profiles.get(snum);
    if (!prof) { prof = {}; profiles.set(snum, prof); }

    const tags = partTags.get(pnum);
    if (tags) {
      for (const tg of tags) prof[tg] = (prof[tg] || 0) + qty;
    }

    const col = colorTable.get(colId);
    if (col) {
      if (col.isEnergyGlow) prof.glow = (prof.glow || 0) + qty;
      let ch = colorHist.get(snum);
      if (!ch) { ch = new Uint32Array(18); colorHist.set(snum, ch); }
      ch[col.ebIdx] += qty;
    }
  }

  // Assemble verified sets list, prioritizing all OMR sets + balanced rich coverage >= 2,600+ sets
  const verified = [];
  const catCounts = {};
  for (const [snum, meta] of candidates) {
    const prof = profiles.get(snum) || {};
    if (!verifyInventoryConsistency(meta.category, prof, meta.numParts, meta.isOmr)) continue;
    const ch = colorHist.get(snum);
    let topColors = [0, 8, 10];
    if (ch) {
      topColors = Array.from(ch.entries())
        .filter(([, count]) => count > 0)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 4)
        .map(([idx]) => idx);
      if (!topColors.length) topColors = [0, 8, 10];
    }
    const entry = {
      id: meta.id,
      name: meta.name,
      year: meta.year,
      theme: meta.theme,
      numParts: meta.numParts,
      category: meta.category,
      colors: topColors,
      partProfile: prof,
    };
    if (meta.isOmr) entry.omr = 1;
    verified.push(entry);
    catCounts[meta.category] = (catCounts[meta.category] || 0) + 1;
  }

  // Sort: OMR models first, then newest iconic sets by year & part count
  verified.sort((a, b) => (b.omr || 0) - (a.omr || 0) || b.year - a.year || b.numParts - a.numParts || a.id.localeCompare(b.id));

  console.log('5/5 Writing compact JSON datasets...');
  const setsPayload = {
    source: 'Rebrickable CC0 (cdn.rebrickable.com/media/downloads) + LDraw OMR CC-BY',
    generatedAt: new Date().toISOString(),
    total: verified.length,
    categoryCounts: catCounts,
    sets: verified,
  };
  const omrPayload = {
    source: 'LDraw Official Model Repository (CC-BY / CCAL 2.0)',
    generatedAt: new Date().toISOString(),
    total: omrModels.length,
    models: omrModels,
  };

  const setsPath = path.join(DATA_DIR, 'opensource-sets.json');
  const omrPath = path.join(DATA_DIR, 'omr-models.json');
  await fsp.writeFile(setsPath, JSON.stringify(setsPayload));
  await fsp.writeFile(omrPath, JSON.stringify(omrPayload));

  const setsBytes = fs.statSync(setsPath).size;
  const omrBytes = fs.statSync(omrPath).size;

  if (!keepTmp) {
    await fsp.rm(TMP_DIR, { recursive: true, force: true });
  }

  console.log(JSON.stringify({
    elapsedMs: Date.now() - t0,
    totalSets: verified.length,
    categoryCounts: catCounts,
    omrModelsParsed: omrModels.length,
    omrByCategory: omrModels.reduce((acc, m) => { acc[m.category] = (acc[m.category] || 0) + 1; return acc; }, {}),
    setsFileBytes: setsBytes,
    setsFileMB: +(setsBytes / 1048576).toFixed(3),
    omrFileBytes: omrBytes,
    omrFileKB: +(omrBytes / 1024).toFixed(1),
    tmpCleaned: !keepTmp,
  }, null, 2));
}

main().catch(err => {
  console.error('Import failed:', err);
  process.exit(1);
});
