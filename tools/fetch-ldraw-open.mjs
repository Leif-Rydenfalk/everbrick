#!/usr/bin/env node
// Everbrick Official Open-Source LDraw Dataset & OMR Harvester (`fetch-ldraw-open.mjs`)
// Fetches CC-BY 4.0 official LDraw resources strictly from official library.ldraw.org:
//   1. Official LDraw Complete Parts Library (`complete.zip`: ~25,235 .dat parts, 9,414 subparts,
//      2,866 primitives, and official `LDConfig.ldr` with 322 LEGO colors & finishes).
//   2. Official LDraw OMR (Official Model Repository) catalog (`library.ldraw.org/omr/sets`) and
//      110-130+ real official `.mpd` sets spanning Modular Buildings, City, Trains, Castles,
//      Airplanes, Helicopters, Cars/Trucks/Fire Engines, Technic Machines, Boats/Submarines,
//      and Space/Starships.
//   3. Builds a compact verified catalog (`data/ldraw-open-catalog.json`, strictly < 3 MB) plus
//      a prioritized 1,200+ hero `.dat` part list (`hero-parts-list.txt`) for native Pure-Blood
//      triangulation & GPU pack generation (`real-parts-pack.bin`).

import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

function parseArgs(argv) {
  const opts = {
    cacheDir: path.join(os.homedir(), 'dev', 'games', 'everbrick-ldraw-cache'),
    outPath: path.join(ROOT, 'data', 'ldraw-open-catalog.json'),
    targetSets: 120,
    maxPages: 65,
    heroLimit: 1200,
    skipNetwork: false,
    expandOmrModels: false,
    omrModelsPath: path.join(ROOT, 'data', 'omr-models.json'),
    datCacheDir: '/tmp/eb-omr-dat-cache',
    ldrawDir: null,
  };
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--cache-dir' && argv[i + 1]) opts.cacheDir = path.resolve(argv[++i]);
    else if (a === '--out' && argv[i + 1]) opts.outPath = path.resolve(argv[++i]);
    else if (a === '--target-sets' && argv[i + 1]) opts.targetSets = Math.max(20, parseInt(argv[++i], 10) || 120);
    else if (a === '--max-pages' && argv[i + 1]) opts.maxPages = Math.max(1, parseInt(argv[++i], 10) || 65);
    else if (a === '--hero-limit' && argv[i + 1]) opts.heroLimit = Math.max(200, parseInt(argv[++i], 10) || 1200);
    else if (a === '--skip-network') opts.skipNetwork = true;
    else if (a === '--expand-omr-models') opts.expandOmrModels = true;
    else if (a === '--omr-models-out' && argv[i + 1]) opts.omrModelsPath = path.resolve(argv[++i]);
    else if (a === '--dat-cache-dir' && argv[i + 1]) opts.datCacheDir = path.resolve(argv[++i]);
    else if (a === '--ldraw-dir' && argv[i + 1]) opts.ldrawDir = path.resolve(argv[++i]);
  }
  return opts;
}

const OPTS = parseArgs(process.argv);
const LDRAW_DIR = path.join(OPTS.cacheDir, 'ldraw');
const OMR_DIR = path.join(OPTS.cacheDir, 'omr');
const OMR_INDEX_PATH = path.join(OPTS.cacheDir, 'omr-index.json');
const HERO_LIST_PATH = path.join(OPTS.cacheDir, 'hero-parts-list.txt');

const USER_AGENT = 'Everbrick-LDraw-Open-Harvester/1.0 (CC-BY 4.0 Open-Source Engine)';

async function fetchText(url, timeoutMs = 20000) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: ctrl.signal,
      headers: { 'User-Agent': USER_AGENT, Accept: 'text/html,text/plain,*/*' },
    });
    if (!res.ok) return null;
    return await res.text();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function ensureCompleteLibrary() {
  await fsp.mkdir(OPTS.cacheDir, { recursive: true });
  const ldconfig = path.join(LDRAW_DIR, 'LDConfig.ldr');
  const partsDir = path.join(LDRAW_DIR, 'parts');
  if (fs.existsSync(ldconfig) && fs.existsSync(partsDir)) {
    console.log(`[ldraw] Using cached official LDraw library at ${LDRAW_DIR}`);
    return;
  }
  if (OPTS.skipNetwork) {
    throw new Error(`Missing cached LDraw library at ${LDRAW_DIR} and --skip-network set`);
  }
  const zipPath = '/tmp/eb-ldraw-complete.zip';
  console.log('[ldraw] Downloading official complete.zip from library.ldraw.org...');
  execFileSync('curl', ['-fSL', '-o', zipPath, 'https://library.ldraw.org/library/updates/complete.zip'], {
    stdio: 'inherit',
  });
  console.log('[ldraw] Extracting complete.zip...');
  execFileSync('unzip', ['-q', '-o', zipPath, '-d', OPTS.cacheDir], { stdio: 'inherit' });
  await fsp.rm(zipPath, { force: true });
}

function parseLdConfig(ldconfigPath) {
  const raw = fs.readFileSync(ldconfigPath, 'utf8');
  const colors = [];
  const seen = new Set();
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed.startsWith('0 !COLOUR ')) continue;
    const tokens = trimmed.split(/\s+/);
    if (tokens.length < 7) continue;
    const name = tokens[2];
    let code = -1;
    let hex = '#808080';
    let edgeHex = '#333333';
    let alpha = 255;
    let luminance = 0;
    let finish = 'solid';
    for (let i = 3; i < tokens.length; i++) {
      const k = tokens[i].toUpperCase();
      if (k === 'CODE' && i + 1 < tokens.length) code = parseInt(tokens[++i], 10);
      else if (k === 'VALUE' && i + 1 < tokens.length) hex = tokens[++i].toUpperCase();
      else if (k === 'EDGE' && i + 1 < tokens.length) edgeHex = tokens[++i].toUpperCase();
      else if (k === 'ALPHA' && i + 1 < tokens.length) alpha = parseInt(tokens[++i], 10);
      else if (k === 'LUMINANCE' && i + 1 < tokens.length) luminance = parseInt(tokens[++i], 10);
      else if (k === 'CHROME') finish = 'chrome';
      else if (k === 'PEARLESCENT') finish = 'pearl';
      else if (k === 'RUBBER') finish = 'rubber';
      else if (k === 'MATTE_METALLIC') finish = 'matte_metallic';
      else if (k === 'METAL') finish = 'metallic';
      else if (k === 'MATERIAL' && i + 1 < tokens.length) {
        const matTok = tokens[++i].toLowerCase();
        if (matTok === 'speckle') finish = 'speckle';
        else if (matTok === 'glitter') finish = 'glitter';
        else if (matTok === 'fabric') finish = 'fabric';
        else finish = matTok;
      }
    }
    if (code < 0 || Number.isNaN(code) || seen.has(code)) continue;
    seen.add(code);
    if (finish === 'solid' && alpha < 255) finish = 'transparent';
    if (luminance > 0 && finish === 'solid') finish = 'glow';

    let materialClass = 'MAT_LEGO_ABS';
    if (luminance > 0) materialClass = 'MAT_EMISSIVE';
    else if (finish === 'rubber') materialClass = 'MAT_RUBBER';
    else if (finish === 'chrome' || finish === 'metallic' || finish === 'matte_metallic' || finish === 'pearl') materialClass = 'MAT_STEEL';
    else if (alpha < 255) materialClass = 'MAT_TEMPERED_GLASS';

    colors.push({
      code,
      name,
      hex,
      edge_hex: edgeHex,
      alpha,
      luminance,
      finish,
      material_class: materialClass,
    });
  }
  colors.sort((a, b) => a.code - b.code);
  return colors;
}

function decodeHtmlEntities(s) {
  return s
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#039;/g, "'")
    .replace(/&apos;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

function parseOmrPageHtml(html) {
  const rows = [];
  const rowRe = /<tr[^>]*class="fi-ta-row[^>]*>([\s\S]*?)<\/tr>/g;
  let m;
  while ((m = rowRe.exec(html)) !== null) {
    const r = m[1];
    const img = /\/media\/omr_models\/(\d+)\/conversions\/([^"?]+)-thumb\.png/.exec(r);
    if (!img) continue;
    const mediaId = img[1];
    const slug = img[2];
    const setIdMatch = /\/omr\/sets\/(\d+)/.exec(r);
    const omrId = setIdMatch ? parseInt(setIdMatch[1], 10) : 0;

    const getCell = (colName) => {
      const escaped = colName.replace(/\./g, '\\.');
      const re = new RegExp(`fi-ta-cell-${escaped}[\\s\\S]*?<div[^>]*fi-ta-text-item[^>]*>([\\s\\S]*?)<\\/div>`);
      const cm = re.exec(r);
      return cm ? decodeHtmlEntities(cm[1].replace(/<[^>]+>/g, '')) : '';
    };

    const setNumber = getCell('number') || slug.split('_')[0];
    const name = getCell('name') || slug;
    const theme = getCell('theme.name') || 'Unknown';
    const yearStr = getCell('year');
    const year = parseInt(yearStr, 10) || 0;

    rows.push({
      omr_id: omrId,
      media_id: mediaId,
      slug,
      set_number: setNumber,
      name,
      theme,
      year,
      mpd_url: `https://library.ldraw.org/media/omr_models/${mediaId}/${slug}.mpd`,
    });
  }
  return rows;
}

async function harvestOmrIndex() {
  if (fs.existsSync(OMR_INDEX_PATH)) {
    try {
      const cached = JSON.parse(fs.readFileSync(OMR_INDEX_PATH, 'utf8'));
      if (Array.isArray(cached) && cached.length >= 1000) {
        console.log(`[omr] Loaded cached OMR index (${cached.length} sets)`);
        return cached;
      }
    } catch {
      // re-fetch
    }
  }
  if (OPTS.skipNetwork) {
    throw new Error(`Missing cached OMR index at ${OMR_INDEX_PATH} and --skip-network set`);
  }

  console.log('[omr] Crawling official library.ldraw.org/omr/sets pages...');
  const page1 = await fetchText('https://library.ldraw.org/omr/sets?page=1');
  if (!page1) throw new Error('Failed to fetch library.ldraw.org/omr/sets?page=1');

  let totalResults = 1501;
  const tm = /of\s+([0-9,]+)\s+results/i.exec(page1);
  if (tm) totalResults = parseInt(tm[1].replace(/,/g, ''), 10) || 1501;
  const totalPages = Math.min(OPTS.maxPages, Math.ceil(totalResults / 25));

  const all = new Map();
  for (const row of parseOmrPageHtml(page1)) {
    all.set(`${row.media_id}:${row.slug}`, row);
  }

  const pageNums = [];
  for (let p = 2; p <= totalPages; p++) pageNums.push(p);

  const CONCURRENCY = 8;
  for (let i = 0; i < pageNums.length; i += CONCURRENCY) {
    const batch = pageNums.slice(i, i + CONCURRENCY);
    const pages = await Promise.all(
      batch.map((p) => fetchText(`https://library.ldraw.org/omr/sets?page=${p}`, 20000))
    );
    for (const html of pages) {
      if (!html) continue;
      for (const row of parseOmrPageHtml(html)) {
        all.set(`${row.media_id}:${row.slug}`, row);
      }
    }
  }

  const list = [...all.values()].sort((a, b) => a.set_number.localeCompare(b.set_number, undefined, { numeric: true }));
  await fsp.writeFile(OMR_INDEX_PATH, JSON.stringify(list, null, 2));
  console.log(`[omr] Indexed ${list.length} official OMR sets across ${totalPages} pages`);
  return list;
}

function classifyOmrSet(item) {
  const hay = `${item.theme} ${item.name}`.toLowerCase();
  const num = item.set_number;

  // Modular Buildings & Icons / Architecture
  if (
    /modular/i.test(hay) ||
    /^(10182|10185|10190|10197|10211|10218|10224|10232|10243|10246|10251|10255|10260|10264|10270|10278|10297|10312|10326)-/.test(num) ||
    /\b(cafe corner|green grocer|fire brigade|market street|grand emporium|pet shop|town hall|palace cinema|parisian restaurant|detective|brick bank|assembly square|corner garage|bookshop|police station|boutique hotel)\b/i.test(hay)
  ) {
    return 'modular_building';
  }
  if (/\btechnic\b/i.test(item.theme)) return 'technic';
  if (/\b(train|locomotive|railway|railroad|monorail|tram|cargo train|passenger train|emerald night|horizon express|metroliner|station)\b/i.test(hay) && /\b(train|rail|locomotive|monorail|tram|engine|wagon|caboose|crossing)\b/i.test(hay)) {
    return 'train';
  }
  if (/\b(submarine|submersible|aquazone|aquanaut|aquashark|divers|deep sea|seafloor|nautilus)\b/i.test(hay)) {
    return 'submarine';
  }
  if (/\b(helicopter|chopper|rotor|air ambulance|skycrane|heli)\b/i.test(hay) && !/\b(station|airport|base|hq)\b/i.test(hay)) {
    return 'helicopter';
  }
  if (/\b(airplane|aeroplane|biplane|plane|jet|airliner|seaplane|glider|sopwith|wright flyer|fighter|bomber|concorde|airport)\b/i.test(hay) && !/\b(starfighter|x-wing|tie|imperial|republic|jedi|star wars)\b/i.test(hay)) {
    return 'airplane';
  }
  if (/\b(star wars|space|starship|x-wing|tie |millennium falcon|shuttle|rocket|saturn|lunar|galaxy explorer|classic space|futuron|blacktron|m-tron|ice planet|mars|astronaut|spacecraft|starfighter|cruiser|interceptor)\b/i.test(hay)) {
    return 'space_starship';
  }
  if (/\b(boat|ship|yacht|ferry|schooner|frigate|galleon|clipper|catamaran|pirate|tug|barge|coast guard|harbor|harbour|raft|canoe|kayak|vessel|flagship|barracuda|skulls eye|caribbean)\b/i.test(hay) && !/\b(spaceship|starship|dropship|gunship)\b/i.test(hay)) {
    return 'boat_ship';
  }
  if (/\b(castle|fortress|kingdom|medieval|blacksmith|knight|tower|keep|citadel|mill village|market village|joust|guardhouse|bridge|abbey|dungeon|dragon)\b/i.test(hay)) {
    return 'castle_historic';
  }
  if (/\b(house|shop|store|cafe|bakery|restaurant|hotel|hospital|police station|fire station|firehouse|garage|town|village|lighthouse|bank|cinema|theater|theatre|museum|library|school|church|cottage|villa|cabin|lodge|mansion|farm|barn|windmill|tower|skyscraper|architecture|building|market|grocery|pizzeria|office|salon|boutique|bridge|harbor)\b/i.test(hay)) {
    return 'building_city';
  }
  if (/\b(car|truck|fire engine|fire truck|ambulance|bus|van|racer|formula|ferrari|porsche|lamborghini|bugatti|jeep|tractor|bulldozer|excavator|crane|loader|dumper|tow truck|pickup|suv|sedan|coupe|convertible|rally|hot rod|dragster|cab|taxi|limousine|camper|caravan|motorcycle|bike|atv|buggy|speed champions|racers)\b/i.test(hay)) {
    return 'car_truck';
  }
  return 'city_misc';
}

const PRIORITY_SET_PREFIXES = [
  // Modular Buildings & Creator Houses / Landmarks
  '10182-', '10185-', '10190-', '10197-', '10211-', '10218-', '10224-', '10232-',
  '10243-', '10246-', '10251-', '10255-', '10260-', '10264-', '10270-',
  '10193-', '10223-', '10214-', '10242-', '10248-', '10220-', '10226-', '10124-',
  '5891-', '4956-', '4954-', '6754-', '7346-', '31012-', '31026-', '31036-', '31050-',
  '6040-', '6080-', '6085-', '6086-', '6090-', '6074-', '6276-', '6285-', '6286-',
  // City Stations, Trains, Fire, Police, Boats, Planes, Helicopters
  '7945-', '7208-', '7744-', '7498-', '60047-', '60004-', '60110-', '6382-', '6386-', '6389-',
  '10194-', '10219-', '10233-', '7938-', '7939-', '60051-', '60052-', '4558-', '4559-', '4563-',
  '7893-', '3181-', '3182-', '60022-', '60104-', '5935-', '6741-', '4953-',
  '9396-', '42025-', '42009-', '8043-', '8110-', '8258-', '8275-', '8285-', '8421-', '9395-', '9397-', '9398-',
  '6195-', '6175-', '6190-', '60092-', '60095-', '7774-', '7775-',
  // Space & Star Wars Icons
  '928-', '497-', '6980-', '6985-', '6990-', '6991-', '10213-', '10231-', '21309-',
  '7140-', '7191-', '10179-', '10240-', '75105-', '7965-', '6211-', '7150-', '7163-', '8017-',
];

function selectDiverseOmrSets(index, targetCount) {
  const enriched = index.map((it) => ({
    ...it,
    category: classifyOmrSet(it),
    is_priority: PRIORITY_SET_PREFIXES.some((p) => it.set_number.startsWith(p)),
  }));

  // Deduplicate by set_number (prefer shortest clean slug, avoiding alt-model duplicates unless needed)
  const bySet = new Map();
  for (const it of enriched) {
    const existing = bySet.get(it.set_number);
    if (!existing || it.slug.length < existing.slug.length) {
      bySet.set(it.set_number, it);
    }
  }
  const unique = [...bySet.values()];

  const quotas = {
    modular_building: 16,
    building_city: 18,
    castle_historic: 12,
    train: 10,
    airplane: 12,
    helicopter: 8,
    car_truck: 16,
    technic: 14,
    boat_ship: 10,
    submarine: 8,
    space_starship: 16,
  };

  const selected = [];
  const chosenNums = new Set();

  // First pass: priority sets
  for (const it of unique) {
    if (it.is_priority && !chosenNums.has(it.set_number)) {
      selected.push(it);
      chosenNums.add(it.set_number);
    }
  }

  // Second pass: fill per-category quotas (preferring newer/richer sets 1985-2025)
  const byCat = new Map();
  for (const it of unique) {
    if (chosenNums.has(it.set_number)) continue;
    if (!byCat.has(it.category)) byCat.set(it.category, []);
    byCat.get(it.category).push(it);
  }
  for (const arr of byCat.values()) {
    arr.sort((a, b) => {
      // Spread across modern + classic eras, prefer sets with richer numbers (5-digit / 4-digit)
      const score = (x) => (x.year >= 2005 ? 40 : x.year >= 1995 ? 25 : 10) + (x.set_number.length >= 6 ? 15 : 0);
      return score(b) - score(a) || b.year - a.year;
    });
  }

  for (const [cat, quota] of Object.entries(quotas)) {
    let have = selected.filter((s) => s.category === cat).length;
    const pool = byCat.get(cat) || [];
    // Pick evenly spaced items from pool for variety
    let idx = 0;
    while (have < quota && idx < pool.length) {
      const cand = pool[idx++];
      if (!chosenNums.has(cand.set_number)) {
        selected.push(cand);
        chosenNums.add(cand.set_number);
        have++;
      }
    }
  }

  // Trim or pad to ~targetCount + 15 buffer (in case a few URLs 404)
  const desiredWithBuffer = targetCount + 20;
  if (selected.length < desiredWithBuffer) {
    for (const it of unique) {
      if (selected.length >= desiredWithBuffer) break;
      if (!chosenNums.has(it.set_number) && it.year >= 1990) {
        selected.push(it);
        chosenNums.add(it.set_number);
      }
    }
  }
  return selected.slice(0, desiredWithBuffer);
}

function looksLikeLdraw(text) {
  if (!text || text.length < 40) return false;
  const head = text.slice(0, 400).trimStart();
  if (head.startsWith('<!DOCTYPE') || head.startsWith('<html') || head.startsWith('<HTML')) return false;
  let type1 = 0;
  for (const line of text.split(/\r?\n/)) {
    const s = line.trim();
    if (s.startsWith('1 ')) {
      type1++;
      if (type1 >= 5) return true;
    }
  }
  return false;
}

async function downloadOmrModels(candidates) {
  await fsp.mkdir(OMR_DIR, { recursive: true });
  const downloaded = [];
  const CONCURRENCY = 6;

  for (let i = 0; i < candidates.length; i += CONCURRENCY) {
    const batch = candidates.slice(i, i + CONCURRENCY);
    const res = await Promise.all(
      batch.map(async (item) => {
        const safeName = item.slug.replace(/[^A-Za-z0-9._-]/g, '_');
        const mpdPath = path.join(OMR_DIR, `${safeName}.mpd`);
        if (fs.existsSync(mpdPath) && fs.statSync(mpdPath).size > 80) {
          const text = fs.readFileSync(mpdPath, 'utf8');
          if (looksLikeLdraw(text)) {
            return { ...item, local_file: mpdPath, file_bytes: Buffer.byteLength(text, 'utf8'), raw_text: text };
          }
        }
        if (OPTS.skipNetwork) return null;

        let url = item.mpd_url;
        let text = await fetchText(url, 25000);
        if (!looksLikeLdraw(text)) {
          // Try .ldr fallback
          url = url.replace(/\.mpd$/, '.ldr');
          text = await fetchText(url, 25000);
        }
        if (!looksLikeLdraw(text)) return null;
        await fsp.writeFile(mpdPath, text, 'utf8');
        return { ...item, mpd_url: url, local_file: mpdPath, file_bytes: Buffer.byteLength(text, 'utf8'), raw_text: text };
      })
    );
    for (const r of res) {
      if (r) downloaded.push(r);
    }
  }
  return downloaded;
}

// Fast exact MPD recursive flattener in JS for catalog statistics & compact preview geometry
// (Full authoritative parsing, triangulation, snap-port extraction, and round-trip verification run natively in Pure Blood!)
function analyzeMpdQuick(text) {
  const submodels = new Map();
  let mainKey = null;
  let curKey = '__main__';
  let author = '';
  let title = '';

  for (const rawLine of text.split(/\r?\n/)) {
    const s = rawLine.trim();
    if (!s) continue;
    if (/^0\s+FILE\s+/i.test(s)) {
      const name = s.replace(/^0\s+FILE\s+/i, '').trim().toLowerCase().replace(/\\/g, '/');
      curKey = name;
      if (mainKey === null) mainKey = name;
      if (!submodels.has(curKey)) submodels.set(curKey, []);
      continue;
    }
    if (/^0\s+NOFILE\b/i.test(s)) continue;
    if (!submodels.has(curKey)) {
      if (mainKey === null) mainKey = curKey;
      submodels.set(curKey, []);
    }
    if (!title && s.startsWith('0 ') && !/^0\s+(Name:|Author:|!|BFC|STEP|WRITE|PRINT|CLEAR|\/\/)/i.test(s)) {
      title = s.slice(2).trim();
    }
    if (!author && /^0\s+Author:\s*/i.test(s)) {
      author = s.replace(/^0\s+Author:\s*/i, '').trim();
    }
    if (s.startsWith('1 ')) {
      const tok = s.split(/\s+/);
      if (tok.length >= 15) {
        const col = parseInt(tok[1], 10);
        const x = parseFloat(tok[2]), y = parseFloat(tok[3]), z = parseFloat(tok[4]);
        const m = [
          parseFloat(tok[5]), parseFloat(tok[6]), parseFloat(tok[7]),
          parseFloat(tok[8]), parseFloat(tok[9]), parseFloat(tok[10]),
          parseFloat(tok[11]), parseFloat(tok[12]), parseFloat(tok[13]),
        ];
        const file = tok.slice(14).join(' ').trim().toLowerCase().replace(/\\/g, '/');
        if (Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z) && m.every(Number.isFinite)) {
          submodels.get(curKey).push({ col, x, y, z, m, file });
        }
      }
    }
  }

  const bricks = [];
  const uniqueParts = new Map();
  const paletteCounts = new Map();

  function mulMat(pm, px, py, pz, cm, cx, cy, cz) {
    const nx = pm[0] * cx + pm[1] * cy + pm[2] * cz + px;
    const ny = pm[3] * cx + pm[4] * cy + pm[5] * cz + py;
    const nz = pm[6] * cx + pm[7] * cy + pm[8] * cz + pz;
    const nm = [
      pm[0] * cm[0] + pm[1] * cm[3] + pm[2] * cm[6],
      pm[0] * cm[1] + pm[1] * cm[4] + pm[2] * cm[7],
      pm[0] * cm[2] + pm[1] * cm[5] + pm[2] * cm[8],
      pm[3] * cm[0] + pm[4] * cm[3] + pm[5] * cm[6],
      pm[3] * cm[1] + pm[4] * cm[4] + pm[5] * cm[7],
      pm[3] * cm[2] + pm[4] * cm[5] + pm[5] * cm[8],
      pm[6] * cm[0] + pm[7] * cm[3] + pm[8] * cm[6],
      pm[6] * cm[1] + pm[7] * cm[4] + pm[8] * cm[7],
      pm[6] * cm[2] + pm[7] * cm[5] + pm[8] * cm[8],
    ];
    return { m: nm, x: nx, y: ny, z: nz };
  }

  function walk(key, pm, px, py, pz, curColor, depth) {
    if (depth > 24) return;
    const refs = submodels.get(key);
    if (!refs) return;
    for (const r of refs) {
      const effCol = (r.col === 16 || r.col === 24) ? curColor : r.col;
      const xf = mulMat(pm, px, py, pz, r.m, r.x, r.y, r.z);
      const base = r.file.split('/').pop();
      if (submodels.has(r.file)) {
        walk(r.file, xf.m, xf.x, xf.y, xf.z, effCol, depth + 1);
      } else if (submodels.has(base)) {
        walk(base, xf.m, xf.x, xf.y, xf.z, effCol, depth + 1);
      } else {
        // Leaf part! Exact pure Y-flip: LDraw (LDU, Y-down) -> Everbrick studs (20 LDU = 1 stud, Y-up)
        const sx = +(xf.x / 20.0).toFixed(3);
        const sy = +(-xf.y / 20.0).toFixed(3);
        const sz = +(xf.z / 20.0).toFixed(3);
        bricks.push([base, effCol, sx, sy, sz]);
        uniqueParts.set(base, (uniqueParts.get(base) || 0) + 1);
        paletteCounts.set(effCol, (paletteCounts.get(effCol) || 0) + 1);
      }
    }
  }

  if (mainKey) walk(mainKey, [1, 0, 0, 0, 1, 0, 0, 0, 1], 0, 0, 0, 16, 0);

  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const b of bricks) {
    if (b[2] < minX) minX = b[2];
    if (b[2] > maxX) maxX = b[2];
    if (b[3] < minY) minY = b[3];
    if (b[3] > maxY) maxY = b[3];
    if (b[4] < minZ) minZ = b[4];
    if (b[4] > maxZ) maxZ = b[4];
  }
  if (!bricks.length) { minX = maxX = minY = maxY = minZ = maxZ = 0; }

  const paletteSorted = [...paletteCounts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 16).map(([c]) => c);
  const topParts = [...uniqueParts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 20).map(([p, n]) => [p, n]);

  // Compact evenly-strided sample of real placements (<= 90 placements per set to keep JSON strictly < 3 MB)
  const MAX_SAMPLE = 80;
  let samplePlacements = bricks;
  if (bricks.length > MAX_SAMPLE) {
    samplePlacements = [];
    for (let i = 0; i < MAX_SAMPLE; i++) {
      const idx = Math.floor((i * bricks.length) / MAX_SAMPLE);
      samplePlacements.push(bricks[idx]);
    }
  }

  return {
    title,
    author,
    submodel_count: submodels.size,
    brick_count: bricks.length,
    unique_parts_count: uniqueParts.size,
    unique_part_counts: uniqueParts,
    bounds_studs: [+minX.toFixed(2), +minY.toFixed(2), +minZ.toFixed(2), +maxX.toFixed(2), +maxY.toFixed(2), +maxZ.toFixed(2)],
    palette_ldraw_codes: paletteSorted,
    top_parts: topParts,
    sample_placements: samplePlacements,
  };
}

const MUST_HAVE_HERO_PARTS = [
  // Food & Produce (Leif's explicit showcase: apples, food, produce, tableware!)
  '33051.dat', '33085.dat', '33172.dat', '33057.dat', '33048.dat', '4342.dat', '4150p02.dat',
  '14769p07.dat', '14769p15.dat', '14769p82.dat', '14769p84.dat', '22667.dat', '10170.dat',
  '1411.dat', '6254.dat', '2343.dat', '3899.dat', '33061.dat', '33057.dat', '33125.dat',
  '33183.dat', '33078.dat', '33048.dat', '2599.dat', '30350.dat', '98374.dat', '98384.dat',
  '11610.dat', '25375.dat', '33058.dat', '33059.dat', '33060.dat', '33062.dat', '33063.dat',
  // Doors, Windows, Shutters, Stairs, Fences, Arches
  '60596.dat', '3861c.dat', '60623.dat', '60616.dat', '60592.dat', '60594.dat', '60603.dat',
  '3856.dat', '3853.dat', '3854.dat', '30134.dat', '3633.dat', '30055.dat', '2339.dat',
  '3659.dat', '6182.dat', '4490.dat', '3307.dat', '3308.dat', '60593.dat', '60598.dat',
  '60601.dat', '60602.dat', '60607.dat', '60608.dat', '57895.dat', '57894.dat', '3188.dat', '3189.dat',
  // Plants, Flowers, Trees & Animals
  '24866.dat', '3742.dat', '3741c01.dat', '2423.dat', '2417.dat', '3471.dat', '3470.dat',
  '6251.dat', '48812.dat', '4493c01.dat', '30169.dat', '33320.dat', '6064.dat', '24855.dat',
  '33291.dat', '30176.dat', '2518.dat', '2566.dat', '64648.dat', '30238.dat', '30103.dat',
  // Vehicles, Wheels, Tires, Windshields, Wings & Propellers
  '30648.dat', '50951.dat', '55982.dat', '3829c01.dat', '3828.dat', '3823.dat', '44675.dat',
  '2479.dat', '30332.dat', '50304.dat', '50305.dat', '4084.dat', '3641.dat', '4624.dat',
  '6014.dat', '6015.dat', '4185.dat', '30391.dat', '2437.dat', '3822.dat', '3821.dat',
  '2450.dat', '41769.dat', '41770.dat', '43722.dat', '43723.dat', '6153a.dat', '44661.dat',
  // Minifig Anatomy, Helmets, Hair & Tools
  '3626c.dat', '973.dat', '3815c01.dat', '3816.dat', '3817.dat', '3818.dat', '3819.dat',
  '3820.dat', '2446a.dat', '3901.dat', '4006.dat', '30193.dat', '3959.dat', '3838.dat',
  '3842a.dat', '3844.dat', '3898.dat', '3878.dat', '2544.dat', '4522.dat', '30173.dat',
  // Technic Gears, Beams, Pins, Axles & Shocks
  '3647.dat', '3648b.dat', '3649.dat', '4716.dat', '32524.dat', '2780.dat', '32062.dat',
  '32270.dat', '6589.dat', '32269.dat', '32198.dat', '32523.dat', '32525.dat', '32316.dat',
  '40490.dat', '3705.dat', '3706.dat', '3707.dat', '3708.dat', '32002.dat', '3673.dat',
  '4274.dat', '6558.dat', '3700.dat', '3701.dat', '3702.dat', '3894.dat', '3895.dat',
  // Core Standard Bricks, Plates, Slopes, Tiles, Round, Cones, Dishes
  '3001.dat', '3002.dat', '3003.dat', '3004.dat', '3005.dat', '3006.dat', '3007.dat',
  '3008.dat', '3009.dat', '3010.dat', '3020.dat', '3021.dat', '3022.dat', '3023.dat',
  '3024.dat', '3031.dat', '3032.dat', '3034.dat', '3035.dat', '3036.dat', '3040b.dat',
  '3039.dat', '3038.dat', '3037.dat', '3660.dat', '3665.dat', '3068b.dat', '3069b.dat',
  '3070b.dat', '2431.dat', '6636.dat', '3062b.dat', '3941.dat', '4073.dat', '6141.dat',
  '4589.dat', '3942c.dat', '4740.dat', '3960.dat', '3794b.dat', '54200.dat', '85984.dat',
];

function classifyDatSemantic(title, cat) {
  const tl = title.toLowerCase();
  const cl = cat.toLowerCase();
  if (/\b(food|apple|banana|carrot|croissant|pizza|bread|baguette|cherry|cherries|goblet|cup|mug|wine glass|hot dog|hotdog|fish|turkey|drumstick|ice cream|pie|cake|cookie|pretzel|donut|cheese|egg|tomato|strawberry|watermelon|pineapple|corn|burger|cupcake|sausage|steak|sandwich|lemon|orange|pear|grape|pumpkin|melon|sushi|bowl|frying pan)\b/.test(tl)) {
    return { domain: 'food_produce', material: 'MAT_TOMATO' };
  }
  if (cl === 'door' || /\bdoor\b/.test(tl)) {
    return { domain: 'doors_windows', material: /\bglass\b/.test(tl) ? 'MAT_TEMPERED_GLASS' : 'MAT_PINE_WOOD' };
  }
  if (cl === 'window' || /\b(window|shutter|staircase|fence|arch|lattice)\b/.test(tl)) {
    return { domain: 'doors_windows', material: /\bglass\b/.test(tl) ? 'MAT_TEMPERED_GLASS' : 'MAT_LEGO_ABS' };
  }
  if (cl === 'animal' || /\b(animal|cat|dog|wolf|horse|frog|bird|shark|bear|cow|pig|sheep|chicken|owl|spider|scorpion|snake|monkey|elephant|dinosaur|dragon)\b/.test(tl)) {
    return { domain: 'plants_animals', material: 'MAT_LEGO_ABS' };
  }
  if (cl === 'plant' || /\b(plant|flower|petal|leaf|leaves|tree|bush|vine|bamboo|cactus|palm|grass|shrub|fern|stem)\b/.test(tl)) {
    return { domain: 'plants_animals', material: 'MAT_PINE_WOOD' };
  }
  if (cl === 'windscreen' || /\b(windscreen|canopy|cockpit)\b/.test(tl)) {
    return { domain: 'vehicles_wheels', material: 'MAT_TEMPERED_GLASS' };
  }
  if (/\b(tyre|tire|rubber|tread)\b/.test(tl)) {
    return { domain: 'vehicles_wheels', material: 'MAT_RUBBER' };
  }
  if (cl === 'wheel' || cl === 'vehicle' || cl === 'boat' || cl === 'train' || /\b(wheel|rim|steering|propeller|rotor|wing|hull|fuselage|car seat)\b/.test(tl)) {
    return { domain: 'vehicles_wheels', material: 'MAT_LEGO_ABS' };
  }
  if (cl.startsWith('minifig') || /\b(minifig|helmet|hair|torso|head|hips|arm|hand|tool|spanner|wrench|screwdriver|torch|axe|sword|shovel)\b/.test(tl)) {
    return { domain: 'minifigs_tools', material: /\b(tool|spanner|wrench|axe|sword)\b/.test(tl) ? 'MAT_STEEL' : 'MAT_LEGO_ABS' };
  }
  if (cl === 'technic' || /\b(technic|gear|axle|liftarm|beam|shock absorber|pneumatic|universal joint)\b/.test(tl)) {
    return { domain: 'technic', material: /\b(gear|axle|shock)\b/.test(tl) ? 'MAT_STEEL' : 'MAT_LEGO_ABS' };
  }
  if (cl === 'slope' || /\bslope\b/.test(tl)) return { domain: 'slopes_wedges', material: 'MAT_LEGO_ABS' };
  if (cl === 'tile' || /\btile\b/.test(tl)) return { domain: 'tiles_plates', material: 'MAT_LEGO_ABS' };
  if (cl === 'plate' || cl === 'baseplate' || /\bplate\b/.test(tl)) return { domain: 'tiles_plates', material: 'MAT_LEGO_ABS' };
  if (cl === 'brick' || /\bbrick\b/.test(tl)) return { domain: 'bricks', material: 'MAT_LEGO_ABS' };
  return { domain: 'specialty_other', material: 'MAT_LEGO_ABS' };
}

function scanOfficialPartsLibrary(omrPartFreq) {
  const partsDir = path.join(LDRAW_DIR, 'parts');
  const subpartsDir = path.join(LDRAW_DIR, 'parts', 's');
  const primsDir = path.join(LDRAW_DIR, 'p');

  const partFiles = fs.readdirSync(partsDir).filter((f) => f.toLowerCase().endsWith('.dat')).sort();
  const subpartCount = fs.existsSync(subpartsDir)
    ? fs.readdirSync(subpartsDir).filter((f) => f.toLowerCase().endsWith('.dat')).length
    : 0;
  let primCount = 0;
  const countPrims = (dir) => {
    for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
      if (ent.isDirectory()) countPrims(path.join(dir, ent.name));
      else if (ent.name.toLowerCase().endsWith('.dat')) primCount++;
    }
  };
  if (fs.existsSync(primsDir)) countPrims(primsDir);

  const domainCounts = {};
  const ldrawCatCounts = {};
  const partMeta = new Map();
  const domainBuckets = {
    food_produce: [],
    doors_windows: [],
    plants_animals: [],
    vehicles_wheels: [],
    minifigs_tools: [],
    technic: [],
    bricks: [],
    slopes_wedges: [],
    tiles_plates: [],
  };

  for (const fn of partFiles) {
    const fullPath = path.join(partsDir, fn);
    const fd = fs.openSync(fullPath, 'r');
    const buf = Buffer.allocUnsafe(900);
    const n = fs.readSync(fd, buf, 0, 900, 0);
    fs.closeSync(fd);
    const head = buf.toString('utf8', 0, n);
    const lines = head.split(/\r?\n/);
    let title = '';
    let cat = '';
    for (let i = 0; i < Math.min(lines.length, 16); i++) {
      const s = lines[i].trim();
      if (i === 0) title = s.startsWith('0 ') ? s.slice(2).trim() : s;
      else if (s.startsWith('0 !CATEGORY ')) { cat = s.slice(12).trim(); break; }
    }
    if (!cat) cat = (title.split(/\s+/)[0] || 'Other');
    ldrawCatCounts[cat] = (ldrawCatCounts[cat] || 0) + 1;

    const sem = classifyDatSemantic(title, cat);
    domainCounts[sem.domain] = (domainCounts[sem.domain] || 0) + 1;

    const isCleanPart = !title.startsWith('~') && !title.startsWith('_') && !title.startsWith('=') && !/^sticker\b/i.test(cat) && !/^sticker\b/i.test(title);
    const lowerFn = fn.toLowerCase();
    const meta = { file: lowerFn, title, category: cat, domain: sem.domain, material: sem.material };
    partMeta.set(lowerFn, meta);

    if (isCleanPart && domainBuckets[sem.domain]) {
      domainBuckets[sem.domain].push(meta);
    }
  }

  // Build prioritized hero parts list (~1,200 real official .dat parts):
  //   1. All MUST_HAVE_HERO_PARTS that exist in official parts/
  //   2. ALL clean food_produce parts (so EVERY apple, banana, carrot, croissant, pizza, etc. is in the pack!)
  //   3. Top 650 most-frequently-used real parts from our 120+ downloaded OMR .mpd sets!
  //   4. Diverse samples from doors_windows, plants_animals, vehicles_wheels, minifigs_tools, technic, bricks, slopes, tiles
  const heroSet = new Set();
  const heroList = [];
  const addHero = (fn) => {
    const key = fn.toLowerCase();
    if (heroSet.has(key)) return false;
    const meta = partMeta.get(key);
    if (!meta) return false;
    heroSet.add(key);
    heroList.push(meta);
    return true;
  };

  for (const fn of MUST_HAVE_HERO_PARTS) addHero(fn);
  for (const m of domainBuckets.food_produce) {
    if (heroList.length >= OPTS.heroLimit) break;
    addHero(m.file);
  }
  const omrTopParts = [...omrPartFreq.entries()].sort((a, b) => b[1] - a[1]);
  let omrAdded = 0;
  for (const [fn] of omrTopParts) {
    if (omrAdded >= 650 || heroList.length >= OPTS.heroLimit) break;
    if (addHero(fn)) omrAdded++;
  }
  const extraQuotas = [
    ['doors_windows', 90],
    ['plants_animals', 80],
    ['vehicles_wheels', 90],
    ['minifigs_tools', 90],
    ['technic', 90],
    ['bricks', 60],
    ['slopes_wedges', 60],
    ['tiles_plates', 60],
  ];
  for (const [dom, q] of extraQuotas) {
    let added = 0;
    const bucket = domainBuckets[dom] || [];
    const step = Math.max(1, Math.floor(bucket.length / Math.max(1, q)));
    for (let i = 0; i < bucket.length && added < q && heroList.length < OPTS.heroLimit; i += step) {
      if (addHero(bucket[i].file)) added++;
    }
  }

  return {
    library_stats: {
      total_official_parts: partFiles.length,
      total_subparts: subpartCount,
      total_primitives: primCount,
      total_dat_files: partFiles.length + subpartCount + primCount,
      domain_counts: domainCounts,
      top_ldraw_categories: Object.entries(ldrawCatCounts).sort((a, b) => b[1] - a[1]).slice(0, 30),
    },
    hero_list: heroList,
  };
}

// ============================================================================
// Everbrick v6.0 OMR Expansion: 24 Real Official LDraw OMR Sets (Indices 40..63)
// Appends cleanly after the preserved canonical 40 sets (Indices 0..39) in
// `data/omr-models.json` with exact official LDraw `.dat` LDU bounding boxes
// and exterior-silhouette-preserving hero capping (up to ~650-850 bricks/set).
// ============================================================================

const OMR_V6_EXPANSION_TARGETS = [
  // ---- HUGE ROCKETS & SPACESHIPS (indices 40..47) ----
  {
    id: '21309-1',
    name: 'NASA Apollo Saturn V',
    category: 'spaceship',
    alignHint: 'rocket',
    maxParts: 820,
    sliceCount: 24,
    url: 'https://library.ldraw.org/media/omr_models/1026/21309-1.mpd',
    skipSubs: ['minifig'],
  },
  {
    id: '10213-1',
    name: 'NASA Shuttle Adventure',
    category: 'spaceship',
    alignHint: 'rocket',
    maxParts: 780,
    sliceCount: 18,
    url: 'https://library.ldraw.org/media/omr_models/1021/10213-1.mpd',
    skipSubs: ['car', 'minifig', 'lamp'],
  },
  {
    id: '6339-1',
    name: 'Shuttle Launch Pad',
    category: 'spaceship',
    alignHint: 'rocket',
    maxParts: 780,
    sliceCount: 18,
    url: 'https://library.ldraw.org/media/omr_models/734/6339-1.mpd',
    skipSubs: ['minifig'],
  },
  {
    id: '928-1',
    name: 'Galaxy Explorer (Classic Space)',
    category: 'spaceship',
    alignHint: 'spaceship',
    maxParts: 600,
    url: 'https://library.ldraw.org/media/omr_models/784/928-1.mpd',
    rootSub: '928 - space ship.ldr',
  },
  {
    id: '6980-1',
    name: 'Galaxy Commander (Classic Space)',
    category: 'spaceship',
    alignHint: 'spaceship',
    maxParts: 600,
    url: 'https://library.ldraw.org/media/omr_models/1210/6980-1.mpd',
    skipSubs: ['baseplate', 'buggy', 'minifig'],
  },
  {
    id: '10179-1',
    name: 'UCS Millennium Falcon',
    category: 'spaceship',
    alignHint: 'none',
    maxParts: 850,
    sliceCount: 14,
    url: 'https://library.ldraw.org/media/omr_models/347/10179-1.mpd',
    skipSubs: ['minifig'],
  },
  {
    id: '75055-1',
    name: 'Imperial Star Destroyer',
    category: 'spaceship',
    alignHint: 'none',
    maxParts: 780,
    sliceCount: 14,
    url: 'https://library.ldraw.org/media/omr_models/1052/75055-1.mpd',
    skipSubs: ['minifig'],
  },
  {
    id: '10175-1',
    name: "Vader's TIE Advanced",
    category: 'spaceship',
    alignHint: 'none',
    maxParts: 720,
    sliceCount: 16,
    url: 'https://library.ldraw.org/media/omr_models/518/10175-1.mpd',
    skipSubs: ['minifig'],
  },

  // ---- REAL 1:1 LIVABLE LEGO CITY HOUSES, STATIONS & MODULARS (indices 48..58) ----
  {
    id: '4954-1',
    name: 'Creator Model Town House',
    category: 'building',
    alignHint: 'building',
    maxParts: 800,
    sliceCount: 16,
    url: 'https://library.ldraw.org/media/omr_models/1354/4954-1.mpd',
    skipSubs: ['car', 'minifig'],
  },
  {
    id: '4956-1',
    name: 'Creator Suburban House',
    category: 'building',
    alignHint: 'building',
    maxParts: 700,
    sliceCount: 16,
    url: 'https://library.ldraw.org/media/omr_models/1357/4956-1.mpd',
    skipSubs: ['minifig'],
  },
  {
    id: '5771-1',
    name: 'Creator Hillside House',
    category: 'building',
    alignHint: 'building',
    maxParts: 700,
    sliceCount: 16,
    url: 'https://library.ldraw.org/media/omr_models/1736/5771-1.mpd',
    skipSubs: ['vehicle', 'minifig'],
  },
  {
    id: '31153-1',
    name: 'Creator Modern House',
    category: 'building',
    alignHint: 'building',
    maxParts: 780,
    sliceCount: 16,
    url: 'https://library.ldraw.org/media/omr_models/1858/31153-1.mpd',
    skipSubs: ['minifig'],
  },
  {
    id: '6389-1',
    name: 'City Fire Control Center',
    category: 'building',
    alignHint: 'building',
    maxParts: 600,
    url: 'https://library.ldraw.org/media/omr_models/409/6389-1.mpd',
    rootSub: '6389 - building.ldr',
  },
  {
    id: '6386-1',
    name: 'City Police Command Base',
    category: 'building',
    alignHint: 'building',
    maxParts: 600,
    url: 'https://library.ldraw.org/media/omr_models/661/6386-1.mpd',
    rootSub: '6386 - building.ldr',
  },
  {
    id: '7997-1',
    name: 'City Train Station',
    category: 'building',
    alignHint: 'building',
    maxParts: 600,
    url: 'https://library.ldraw.org/media/omr_models/1315/7997-1.mpd',
    rootSub: '7997 - train station.ldr',
  },
  {
    id: '10182-1',
    name: 'Cafe Corner Modular',
    category: 'building',
    alignHint: 'building',
    maxParts: 840,
    sliceCount: 18,
    url: 'https://library.ldraw.org/media/omr_models/997/10182-1.mpd',
    skipSubs: ['minifig'],
  },
  {
    id: '10185-1',
    name: 'Green Grocer Modular',
    category: 'building',
    alignHint: 'building',
    maxParts: 840,
    sliceCount: 18,
    url: 'https://library.ldraw.org/media/omr_models/999/10185-1.mpd',
    skipSubs: ['minifig'],
  },
  {
    id: '10218-1',
    name: 'Pet Shop & Townhouse Modular',
    category: 'building',
    alignHint: 'building',
    maxParts: 840,
    sliceCount: 18,
    url: 'https://library.ldraw.org/media/omr_models/1320/10218-1.mpd',
    skipSubs: ['minifig'],
  },
  {
    id: '10243-1',
    name: 'Parisian Restaurant Modular',
    category: 'building',
    alignHint: 'building',
    maxParts: 840,
    sliceCount: 18,
    url: 'https://library.ldraw.org/media/omr_models/527/10243-1.mpd',
    skipSubs: ['minifig'],
  },

  // ---- REAL LEGO CITY VEHICLES & TRAINS (indices 59..63) ----
  {
    id: '6480-1',
    name: 'Hook and Ladder Fire Truck',
    category: 'car',
    alignHint: 'car',
    maxParts: 400,
    url: 'https://library.ldraw.org/media/omr_models/435/6480-1.mpd',
    skipSubs: ['minifig'],
  },
  {
    id: '3405-1',
    name: 'City Passenger Bus',
    category: 'car',
    alignHint: 'car',
    maxParts: 400,
    url: 'https://library.ldraw.org/media/omr_models/788/3405-1.mpd',
    rootSub: '3405 - bus.ldr',
  },
  {
    id: '7631-1',
    name: 'City Dump Truck',
    category: 'car',
    alignHint: 'car',
    maxParts: 400,
    url: 'https://library.ldraw.org/media/omr_models/1271/7631-1.mpd',
    rootSub: '7631 - truck.ldr',
  },
  {
    id: '4431-1',
    name: 'City Ambulance',
    category: 'car',
    alignHint: 'car',
    maxParts: 400,
    url: 'https://library.ldraw.org/media/omr_models/1745/4431-1.mpd',
    rootSub: '4431 - ambulance.ldr',
  },
  {
    id: '4558-1',
    name: 'Metroliner Passenger Train',
    category: 'car',
    alignHint: 'car',
    maxParts: 400,
    url: 'https://library.ldraw.org/media/omr_models/650/4558-1.mpd',
    rootSub: '4558 - train 1.ldr',
  },
];

const EB_VALID_PARTS = {
  brick: 0, plate: 0, slope: 0, tile: 0, round: 0, arch: 0, axle: 1, gear: 1,
  frame: 0, armor: 0, glass: 0, seat: 0, tube: 1, nozzle: 1, tank: 1, cone: 1,
  screw: 1, wheel: 0, rotor: 0, wing: 0, dish: 1, orb: 0, lamp: 0, grille: 1,
  crate: 0, rod: 1, blade: 1, sail: 0,
};

const EB_TINY_INTERIOR_DATS = new Set([
  '2780', '3673', '4274', '6558', '32054', '3713', '4265', '4265c', '32123', '32123b',
  '32002', '6562', '32062', '43093', '89678', '11214', '15100', '22961', '18651', '32138',
  '4519', '3705', '32073', '3749', '32013', '32014', '32015', '32016', '32034', '6536',
  '32184', '22961', '6538c', '59443', '62462', '10197',
]);

const EB_PART_PRIORITY = {
  seat: 100, rotor: 98, wing: 95, wheel: 94, sail: 94, glass: 92, nozzle: 90,
  cone: 88, arch: 86, frame: 84, dish: 82, orb: 80, slope: 74, armor: 68,
  tube: 66, tank: 64, gear: 62, axle: 60, lamp: 58, grille: 56, crate: 54,
  round: 52, brick: 48, plate: 44, tile: 42, rod: 20,
};

function ebStripDat(rawName) {
  let s = String(rawName || '').trim().replace(/\\/g, '/');
  const slash = s.lastIndexOf('/');
  if (slash >= 0) s = s.slice(slash + 1);
  return s.replace(/\.(dat|ldr|mpd)$/i, '').toLowerCase();
}

function ebNumericPrefix(id) {
  const m = /^(\d+)/.exec(id);
  return m ? m[1] : id;
}

function ebDims(p) {
  const [w, h, l] = p.s;
  return p.f === 1 || p.f === 3 ? [l, h, w] : p.f > 3 ? [w, l * 3, Math.max(1, Math.round(h / 3))] : [w, h, l];
}

function ebFitSizeAndFacing(id, dx, dy, dz, rawFacing) {
  let f = rawFacing;
  if (id === 'wheel') {
    f = dz < dx ? 1 : 0;
  } else if (!EB_VALID_PARTS[id] && f > 3) {
    f = 0;
  }
  if (f === 4 || f === 5) {
    const l = Math.max(1, Math.round(dy / 3));
    if (l * 3 === dy) return { s: [dx, dz * 3, l], f };
    f = 0;
  }
  if (f === 1 || f === 3) return { s: [dz, dy, dx], f };
  return { s: [dx, dy, dz], f };
}

function ebMat4Mul(A, B) {
  const O = new Float64Array(16);
  for (let r = 0; r < 4; r++) {
    const r4 = r * 4;
    for (let c = 0; c < 4; c++) {
      O[r4 + c] = A[r4] * B[c] + A[r4 + 1] * B[4 + c] + A[r4 + 2] * B[8 + c] + A[r4 + 3] * B[12 + c];
    }
  }
  return O;
}

function ebMatrixToFacing(M) {
  const fx = M[2], fy = -M[6], fz = M[10];
  const ax = Math.abs(fx), ay = Math.abs(fy), az = Math.abs(fz);
  if (ay >= ax && ay >= az) return fy >= 0 ? 4 : 5;
  if (ax >= az) return fx >= 0 ? 1 : 3;
  return fz >= 0 ? 0 : 2;
}

function ebMatrixToNonAxisQuat(M) {
  const c0 = Math.hypot(M[0], M[4], M[8]) || 1;
  const c1 = Math.hypot(M[1], M[5], M[9]) || 1;
  const c2 = Math.hypot(M[2], M[6], M[10]) || 1;
  const r00 = M[0] / c0,  r01 = -M[1] / c1, r02 = M[2] / c2;
  const r10 = -M[4] / c0, r11 = M[5] / c1,  r12 = -M[6] / c2;
  const r20 = M[8] / c0,  r21 = -M[9] / c1, r22 = M[10] / c2;
  const vals = [r00, r01, r02, r10, r11, r12, r20, r21, r22];
  if (vals.every((v) => Math.abs(v) < 0.04 || Math.abs(Math.abs(v) - 1) < 0.04)) return null;
  const det = r00 * (r11 * r22 - r12 * r21) - r01 * (r10 * r22 - r12 * r20) + r02 * (r10 * r21 - r11 * r20);
  if (det < 0) return null;
  const tr = r00 + r11 + r22;
  let qw, qx, qy, qz;
  if (tr > 0) {
    const s = Math.sqrt(tr + 1.0) * 2;
    qw = 0.25 * s; qx = (r21 - r12) / s; qy = (r02 - r20) / s; qz = (r10 - r01) / s;
  } else if (r00 > r11 && r00 > r22) {
    const s = Math.sqrt(1.0 + r00 - r11 - r22) * 2;
    qw = (r21 - r12) / s; qx = 0.25 * s; qy = (r01 + r10) / s; qz = (r02 + r20) / s;
  } else if (r11 > r22) {
    const s = Math.sqrt(1.0 + r11 - r00 - r22) * 2;
    qw = (r02 - r20) / s; qx = (r01 + r10) / s; qy = 0.25 * s; qz = (r12 + r21) / s;
  } else {
    const s = Math.sqrt(1.0 + r22 - r00 - r11) * 2;
    qw = (r10 - r01) / s; qx = (r02 + r20) / s; qy = (r12 + r21) / s; qz = 0.25 * s;
  }
  const len = Math.hypot(qx, qy, qz, qw);
  if (!Number.isFinite(len) || len < 1e-6) return null;
  return [+(qx / len).toFixed(4), +(qy / len).toFixed(4), +(qz / len).toFixed(4), +(qw / len).toFixed(4)];
}

function ebClassifyPartId(clean, title, dx, dy, dz, colorIdx) {
  const t = String(title || '').toLowerCase();
  const flat = dy <= 2 && Math.max(dx, dz) >= 2;
  if (t) {
    if (/\b(rotor|helicopter)\b/.test(t)) return ((Math.min(dx, dz) >= 3) || (dy <= 2 && Math.max(dx, dz) >= 10)) ? 'rotor' : 'nozzle';
    if (/\bpropeller\b/.test(t)) return (Math.min(dx, dz) >= 3 && Math.max(dx, dz) >= 4) ? 'rotor' : 'nozzle';
    if (/\bsail\b/.test(t)) return 'sail';
    if (/\b(tyre|tire|wheel)\b/.test(t) && !/\b(steering|holder|arch|mudguard|pulley|cog|gear|cover|cap|plate|brick|fork)\b/.test(t)) return 'wheel';
    if (/\b(windscreen|canopy|cockpit)\b/.test(t)) return 'glass';
    if (/\b(seat|chair)\b/.test(t) && !/\bwheel\b/.test(t)) return 'seat';
    if (/\b(wing|wedge)\b/.test(t) && /\b(plate|left|right|wing)\b/.test(t) && flat) return 'wing';
    if (/\b(tail|stabilizer|wing)\b/.test(t) && !flat) return 'slope';
    if (/\b(gear|cog)\b/.test(t) && !/\blanding\b/.test(t)) return 'gear';
    if (/\baxle\b/.test(t) && !/\b(brick|plate|beam|liftarm|connector|pin|wheel|hub|panel|bush)\b/.test(t)) return 'axle';
    if (/\b(cone|nozzle|jet engine|exhaust|turbine|rocket)\b/.test(t)) return 'nozzle';
    if (/\barch\b/.test(t) && !/\bwheel\b/.test(t)) return 'arch';
    if (/\b(window|door|shutter|frame|glass for)\b/.test(t)) return 'frame';
    if (/\b(dish|radar)\b/.test(t)) return 'dish';
    if (/\b(dome|sphere|orb)\b/.test(t)) return 'orb';
    if (/\bgrille?\b/.test(t)) return 'grille';
    if (/\b(crate|chest|container)\b/.test(t)) return 'crate';
    if (/\b(barrel|tank|canister)\b/.test(t)) return 'tank';
    if (/\b(blaster|cannon|shooter|gun|laser|missile|launcher)\b/.test(t)) return 'tube';
    if (/\b(slope|wedge|roof|curved|boat bow|nose)\b/.test(t)) return 'slope';
    if (/\b(panel|wall|cylinder|round half)\b/.test(t)) return /\bcylinder\b/.test(t) ? 'round' : 'armor';
    if (/\btile\b/.test(t)) return 'tile';
    if (/\b(plate|baseplate)\b/.test(t)) return (dx === 1 && dz === 1 && dy === 1 && colorIdx >= 14) ? 'lamp' : 'plate';
    if (/\b(brick.*round|round brick)\b/.test(t)) return (dx === 1 && dz === 1 && colorIdx >= 14) ? 'lamp' : 'round';
    if (/\b(bar|rod|antenna|pole|hose|pin|bush)\b/.test(t)) return 'rod';
    if (/\bbrick\b/.test(t)) return 'brick';
  }
  if (dx === 1 && dz === 1 && dy <= 2 && colorIdx >= 14) return 'lamp';
  return dy === 1 ? 'plate' : 'brick';
}

function ebRotateParts90Y(parts) {
  for (const p of parts) {
    const d = ebDims(p);
    const nx = p.z;
    const nz = -p.x - d[0];
    p.x = nx;
    p.z = nz;
    const ndx = d[2], ndy = d[1], ndz = d[0];
    const nf = p.f < 4 ? (p.f + 1) % 4 : p.f;
    const fitted = ebFitSizeAndFacing(p.id, ndx, ndy, ndz, nf);
    p.f = fitted.f;
    p.s = fitted.s;
  }
}

// Fetch official LDraw .dat files (parts/, parts/s/, p/) from local complete.zip library
// (or on-demand fallback) and compute exact LDU body boxes + official part titles.
async function buildExactDatBoxResolver(neededPartFiles, datCacheDir) {
  await fsp.mkdir(datCacheDir, { recursive: true });
  const ldrawRoot = OPTS.ldrawDir || LDRAW_DIR;
  const hasLocalLib = fs.existsSync(path.join(ldrawRoot, 'parts')) && fs.existsSync(path.join(ldrawRoot, 'p'));
  if (hasLocalLib) {
    console.log(`[omr-expand] Using local official LDraw library at ${ldrawRoot} (zero network rate-limit!)`);
  }
  const textCache = new Map();
  const parsedCache = new Map();

  function parseDatLines(raw) {
    const lines = raw.split(/\r?\n/);
    let title = '';
    const type1 = [];
    const verts = [];
    for (const rawLine of lines) {
      const s = rawLine.trim();
      if (!s) continue;
      if (!title && s.startsWith('0 ') && !/^0\s+(Name:|Author:|!|BFC|FILE|NOFILE|STEP)/i.test(s)) {
        title = s.slice(2).trim();
      }
      const c0 = s[0];
      if (c0 === '1') {
        const t = s.split(/\s+/);
        if (t.length >= 15) {
          const nums = t.slice(2, 14).map(Number);
          if (nums.every(Number.isFinite)) {
            const ref = t.slice(14).join(' ').trim().toLowerCase().replace(/\\/g, '/');
            type1.push({ m: [nums[3], nums[4], nums[5], nums[0], nums[6], nums[7], nums[8], nums[1], nums[9], nums[10], nums[11], nums[2]], ref });
          }
        }
      } else if (c0 === '3' || c0 === '4') {
        const t = s.split(/\s+/);
        const cnt = c0 === '3' ? 3 : 4;
        if (t.length >= 2 + cnt * 3) {
          for (let i = 0; i < cnt; i++) {
            const vx = parseFloat(t[2 + i * 3]), vy = parseFloat(t[3 + i * 3]), vz = parseFloat(t[4 + i * 3]);
            if (Number.isFinite(vx) && Number.isFinite(vy) && Number.isFinite(vz)) verts.push([vx, vy, vz]);
          }
        }
      }
    }
    return { title, type1, verts };
  }

  function localPathsForRef(refNorm) {
    const out = [];
    if (refNorm.startsWith('s/')) {
      out.push(path.join(ldrawRoot, 'parts', refNorm));
    } else if (refNorm.startsWith('48/') || refNorm.startsWith('8/')) {
      out.push(path.join(ldrawRoot, 'p', refNorm));
    } else {
      out.push(path.join(ldrawRoot, 'parts', refNorm));
      out.push(path.join(ldrawRoot, 'p', refNorm));
      out.push(path.join(ldrawRoot, 'parts', 's', refNorm));
    }
    return out;
  }

  function fallbackVariants(refNorm) {
    const vars = [refNorm];
    if (!refNorm.includes('/')) {
      const base = refNorm.replace(/\.dat$/i, '');
      // Strip printed/sticker/composite suffixes: e.g. 3069bp01 -> 3069b -> 3069
      const noPat = base.replace(/(p|d|c|s|k)[0-9a-z]+$/i, '');
      if (noPat && noPat !== base) vars.push(`${noPat}.dat`);
      const numOnly = ebNumericPrefix(base);
      if (numOnly && numOnly !== base && numOnly !== noPat) {
        vars.push(`${numOnly}.dat`, `${numOnly}a.dat`, `${numOnly}b.dat`, `${numOnly}c01.dat`);
      }
    }
    return [...new Set(vars)];
  }

  function datUrlsForRef(refNorm) {
    const urls = [];
    if (refNorm.startsWith('s/')) {
      urls.push(`https://library.ldraw.org/library/official/parts/${refNorm}`);
      urls.push(`https://library.ldraw.org/library/unofficial/parts/${refNorm}`);
    } else if (refNorm.startsWith('48/') || refNorm.startsWith('8/')) {
      urls.push(`https://library.ldraw.org/library/official/p/${refNorm}`);
    } else {
      urls.push(`https://library.ldraw.org/library/official/parts/${refNorm}`);
      urls.push(`https://library.ldraw.org/library/official/p/${refNorm}`);
      urls.push(`https://library.ldraw.org/library/unofficial/parts/${refNorm}`);
    }
    return urls;
  }

  async function loadDat(refRaw) {
    const refNorm = refRaw.toLowerCase().replace(/\\/g, '/').trim();
    if (textCache.has(refNorm)) return textCache.get(refNorm);

    // 1. Check local official complete.zip library first (with pattern/variant fallback)
    if (hasLocalLib) {
      for (const variant of fallbackVariants(refNorm)) {
        for (const lp of localPathsForRef(variant)) {
          if (fs.existsSync(lp)) {
            const txt = fs.readFileSync(lp, 'utf8');
            textCache.set(refNorm, txt);
            return txt;
          }
        }
      }
    }

    // 2. Check cached downloads (skip stale __404__ if local lib is missing)
    const cacheFile = path.join(datCacheDir, refNorm.replace(/\//g, '__'));
    if (fs.existsSync(cacheFile)) {
      const txt = fs.readFileSync(cacheFile, 'utf8');
      if (txt !== '__404__') {
        textCache.set(refNorm, txt);
        return txt;
      }
    }

    // 3. Network fallback ONLY if not found in local library
    if (!OPTS.skipNetwork) {
      for (const url of datUrlsForRef(refNorm)) {
        const txt = await fetchText(url, 15000);
        if (txt && !txt.trimStart().startsWith('<')) {
          await fsp.writeFile(cacheFile, txt, 'utf8');
          textCache.set(refNorm, txt);
          return txt;
        }
      }
    }
    textCache.set(refNorm, null);
    return null;
  }

  // BFS load up to depth 8 (part -> subparts -> primitives)
  const queued = new Set();
  let frontier = [...neededPartFiles].map((f) => f.toLowerCase().replace(/\\/g, '/'));
  for (const f of frontier) queued.add(f);

  for (let depth = 0; depth < 8 && frontier.length > 0; depth++) {
    const nextFrontier = [];
    const CONC = hasLocalLib ? 64 : 6;
    for (let i = 0; i < frontier.length; i += CONC) {
      const batch = frontier.slice(i, i + CONC);
      await Promise.all(batch.map(async (ref) => {
        const txt = await loadDat(ref);
        if (!txt) return;
        const parsed = parseDatLines(txt);
        parsedCache.set(ref, parsed);
        for (const ch of parsed.type1) {
          const base = ebStripDat(ch.ref);
          if (/^stud[0-9a-z_-]*$/.test(base)) continue;
          if (!queued.has(ch.ref)) {
            queued.add(ch.ref);
            nextFrontier.push(ch.ref);
          }
        }
      }));
    }
    frontier = nextFrontier;
  }

  const boxMemo = new Map();
  const visiting = new Set();

  function computeBox(ref, depth = 0, skipStuds = true) {
    const key = `${ref}|${skipStuds ? 1 : 0}`;
    if (boxMemo.has(key)) return boxMemo.get(key);
    if (depth > 12 || visiting.has(key)) return null;
    const p = parsedCache.get(ref);
    if (!p) return null;
    visiting.add(key);

    let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9, z0 = 1e9, z1 = -1e9;
    let has = false;
    const add = (x, y, z) => {
      has = true;
      if (x < x0) x0 = x; if (x > x1) x1 = x;
      if (y < y0) y0 = y; if (y > y1) y1 = y;
      if (z < z0) z0 = z; if (z > z1) z1 = z;
    };
    for (const [vx, vy, vz] of p.verts) add(vx, vy, vz);
    for (const ch of p.type1) {
      const base = ebStripDat(ch.ref);
      if (skipStuds && /^stud[0-9a-z_-]*$/.test(base)) continue;
      const cb = computeBox(ch.ref, depth + 1, skipStuds);
      if (!cb) continue;
      const [sx0, sx1, sy0, sy1, sz0, sz1] = cb.box;
      const m = ch.m;
      for (const cx of [sx0, sx1]) for (const cy of [sy0, sy1]) for (const cz of [sz0, sz1]) {
        add(
          m[0] * cx + m[1] * cy + m[2] * cz + m[3],
          m[4] * cx + m[5] * cy + m[6] * cz + m[7],
          m[8] * cx + m[9] * cy + m[10] * cz + m[11]
        );
      }
    }
    visiting.delete(key);
    if (!has && skipStuds) return computeBox(ref, depth, false);
    const out = has ? { box: [x0, x1, y0, y1, z0, z1], title: p.title } : null;
    boxMemo.set(key, out);
    return out;
  }

  const resolved = {};
  let exactHits = 0;
  for (const f of neededPartFiles) {
    const k = f.toLowerCase().replace(/\\/g, '/');
    const clean = ebStripDat(k);
    const res = computeBox(k, 0, true);
    if (res && res.box.every(Number.isFinite)) {
      resolved[clean] = res;
      exactHits++;
    }
  }
  console.log(`[omr-expand] Computed exact official LDraw LDU boxes for ${exactHits}/${neededPartFiles.size} unique .dat parts (${parsedCache.size} files parsed)`);
  return resolved;
}

// Parse an official LDraw OMR .mpd into high-fidelity Everbrick brick format
// with exterior silhouette preservation + vertical-slice coverage for mega-sets.
function convertMpdToEverbrickModel(text, target, datBoxes, ldrawColorToEverbrick) {
  const lines = String(text || '').split(/\r?\n/);
  const submodels = new Map();
  let curName = null;

  const ensureSub = (name) => {
    const key = name.trim().toLowerCase().replace(/\\/g, '/');
    if (!submodels.has(key)) {
      submodels.set(key, {
        name: name.trim(),
        title: '',
        author: '',
        lines: [],
        hasType1: false,
        isDat: /\.dat$/i.test(name.trim()),
      });
    }
    return submodels.get(key);
  };

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;
    const mFile = /^0\s+FILE\s+(.+)$/i.exec(line);
    if (mFile) {
      curName = mFile[1].trim().toLowerCase().replace(/\\/g, '/');
      ensureSub(mFile[1]);
      continue;
    }
    if (!curName) {
      curName = 'main.ldr';
      ensureSub(curName);
    }
    const sub = submodels.get(curName);
    if (!sub.title && /^0\s+(?!\/\/|Name:|Author:|!|STEP|BFC|NOFILE|FILE|WRITE|PRINT|CLEAR|PAUSE|SAVE)/i.test(line)) {
      sub.title = line.slice(2).trim();
    }
    if (!sub.author && /^0\s+Author:\s*(.+)$/i.test(line)) {
      sub.author = line.replace(/^0\s+Author:\s*/i, '').trim();
    }
    if (line[0] === '1') {
      sub.hasType1 = true;
      sub.lines.push(line);
    }
  }

  let rootKey = target.rootSub ? target.rootSub.toLowerCase() : null;
  if (!rootKey || !submodels.has(rootKey)) {
    for (const [k, s] of submodels) {
      if (!/ldconfig/i.test(k) && s.hasType1 && !s.isDat) { rootKey = k; break; }
    }
  }
  const rootSub = submodels.get(rootKey);
  const firstSub = submodels.values().next().value;
  const author = rootSub?.author || firstSub?.author || 'LDraw OMR Contributor';

  const skipWords = (target.skipSubs || []).map((w) => w.toLowerCase());
  const rawBricks = [];
  const IDENTITY = new Float64Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);

  function traverse(key, parentMat, parentColor, depth) {
    if (depth > 22 || rawBricks.length >= 25000) return;
    const sub = submodels.get(key);
    if (!sub) return;
    for (const line of sub.lines) {
      const tok = line.split(/\s+/);
      if (tok.length < 15) continue;
      const colCode = parseInt(tok[1], 10);
      const x = parseFloat(tok[2]), y = parseFloat(tok[3]), z = parseFloat(tok[4]);
      const a = parseFloat(tok[5]), b = parseFloat(tok[6]), c = parseFloat(tok[7]);
      const d = parseFloat(tok[8]), e = parseFloat(tok[9]), f = parseFloat(tok[10]);
      const g = parseFloat(tok[11]), h = parseFloat(tok[12]), ii = parseFloat(tok[13]);
      if (![x, y, z, a, b, c, d, e, f, g, h, ii].every(Number.isFinite)) continue;
      const refName = tok.slice(14).join(' ').trim();
      const refKey = refName.toLowerCase().replace(/\\/g, '/');
      const refBase = refKey.split('/').pop();
      const colorIdx = ldrawColorToEverbrick(colCode, parentColor);

      const localMat = new Float64Array([a, b, c, x, d, e, f, y, g, h, ii, z, 0, 0, 0, 1]);
      const worldMat = ebMat4Mul(parentMat, localMat);

      const childKey = submodels.has(refKey) ? refKey : (submodels.has(refBase) ? refBase : null);
      if (childKey && !submodels.get(childKey).isDat && submodels.get(childKey).hasType1) {
        if (depth === 0 && skipWords.some((w) => childKey.includes(w))) continue;
        if (/(?:^|[\s_-])(minifig|minifigure|pilot|driver|figure|astronaut|policeman|policemen|fireman|firemen|worker|traveler|stewart|fig)(?:[\s._0-9-]|$)/i.test(childKey)) {
          continue;
        }
        traverse(childKey, worldMat, colorIdx, depth + 1);
        continue;
      }

      if (/^(s\/|48\/|8\/|stud|box|cyl|disc|ring|rect|edge|sticker)/i.test(refKey)) continue;
      const cleanId = ebStripDat(refName);
      const numId = ebNumericPrefix(cleanId);
      // Skip minifig body parts anywhere
      if (/^(3626|973|3814|3815|3816|3817|3818|3819|3820|3624|3833|3834|3896|4485|2446|970|971|972|3901|4530|62810)/.test(numId)) continue;

      const resolved = datBoxes[cleanId] || datBoxes[numId] || { box: [-10, 10, 0, 24, -10, 10], title: '' };
      const [lx0, lx1, ly0, ly1, lz0, lz1] = resolved.box;
      let minEx = Infinity, maxEx = -Infinity;
      let minEy = Infinity, maxEy = -Infinity;
      let minEz = Infinity, maxEz = -Infinity;
      for (const cx of [lx0, lx1]) {
        for (const cy of [ly0, ly1]) {
          for (const cz of [lz0, lz1]) {
            const wx = worldMat[0] * cx + worldMat[1] * cy + worldMat[2] * cz + worldMat[3];
            const wy = worldMat[4] * cx + worldMat[5] * cy + worldMat[6] * cz + worldMat[7];
            const wz = worldMat[8] * cx + worldMat[9] * cy + worldMat[10] * cz + worldMat[11];
            const ex = wx / 20;
            const ey = -wy / 8;
            const ez = wz / 20;
            if (ex < minEx) minEx = ex; if (ex > maxEx) maxEx = ex;
            if (ey < minEy) minEy = ey; if (ey > maxEy) maxEy = ey;
            if (ez < minEz) minEz = ez; if (ez > maxEz) maxEz = ez;
          }
        }
      }
      if (![minEx, maxEx, minEy, maxEy, minEz, maxEz].every(Number.isFinite)) continue;

      const gx = Math.round(minEx);
      const gy = Math.round(minEy);
      const gz = Math.round(minEz);
      const dx = Math.max(1, Math.min(48, Math.round(maxEx - minEx)));
      const dy = Math.max(1, Math.min(48, Math.round(maxEy - minEy)));
      const dz = Math.max(1, Math.min(48, Math.round(maxEz - minEz)));

      const partId = ebClassifyPartId(cleanId, resolved.title, dx, dy, dz, colorIdx);
      const rawFacing = ebMatrixToFacing(worldMat);
      const { s, f: finalF } = ebFitSizeAndFacing(partId, dx, dy, dz, rawFacing);
      const q = ebMatrixToNonAxisQuat(worldMat);

      const brick = { id: partId, x: gx, y: gy, z: gz, s, c: colorIdx, f: finalF, flip: 0, dat: cleanId };
      if (q) brick.q = q;
      rawBricks.push(brick);
    }
  }

  traverse(rootKey, IDENTITY, 8, 0);

  // 1. Deduplicate exact coincident bricks
  const seen = new Set();
  let list = [];
  for (const b of rawBricks) {
    const d = ebDims(b);
    const key = `${b.x}|${b.y}|${b.z}|${d[0]}|${d[1]}|${d[2]}|${b.id}|${b.c}`;
    if (seen.has(key)) continue;
    seen.add(key);
    list.push(b);
  }

  // 2. Smart silhouette-preserving hero cap for mega-sets (> maxParts)
  const maxParts = target.maxParts || 780;
  if (list.length > maxParts) {
    // Drop invisible tiny internal Technic pins / bushes / tiny rods first
    const noPins = list.filter((p) => {
      const base = ebNumericPrefix(p.dat || '');
      if (EB_TINY_INTERIOR_DATS.has(p.dat) || EB_TINY_INTERIOR_DATS.has(base)) return false;
      const d = ebDims(p);
      return !(p.id === 'rod' && d[0] * d[1] * d[2] <= 3);
    });
    if (noPins.length >= Math.min(60, list.length)) list = noPins;
  }

  if (list.length > maxParts) {
    // Build 6-direction exterior silhouette envelope on coarse 2-stud / 3-plate grid
    const xyMinZ = new Map(), xyMaxZ = new Map();
    const zyMinX = new Map(), zyMaxX = new Map();
    const xzMinY = new Map(), xzMaxY = new Map();
    let globalMinY = Infinity, globalMaxY = -Infinity;

    for (const p of list) {
      const d = ebDims(p);
      const cx = p.x + d[0] * 0.5;
      const cy = p.y + d[1] * 0.5;
      const cz = p.z + d[2] * 0.5;
      if (p.y < globalMinY) globalMinY = p.y;
      if (p.y + d[1] > globalMaxY) globalMaxY = p.y + d[1];

      const bx = Math.floor(cx / 2), by = Math.floor(cy / 3), bz = Math.floor(cz / 2);
      const kxy = `${bx},${by}`, kzy = `${bz},${by}`, kxz = `${bx},${bz}`;
      if (!xyMinZ.has(kxy) || p.z < xyMinZ.get(kxy)) xyMinZ.set(kxy, p.z);
      if (!xyMaxZ.has(kxy) || p.z + d[2] > xyMaxZ.get(kxy)) xyMaxZ.set(kxy, p.z + d[2]);
      if (!zyMinX.has(kzy) || p.x < zyMinX.get(kzy)) zyMinX.set(kzy, p.x);
      if (!zyMaxX.has(kzy) || p.x + d[0] > zyMaxX.get(kzy)) zyMaxX.set(kzy, p.x + d[0]);
      if (!xzMinY.has(kxz) || p.y < xzMinY.get(kxz)) xzMinY.set(kxz, p.y);
      if (!xzMaxY.has(kxz) || p.y + d[1] > xzMaxY.get(kxz)) xzMaxY.set(kxz, p.y + d[1]);
    }

    const sliceCount = target.sliceCount || 16;
    const ySpan = Math.max(1, globalMaxY - globalMinY);
    const slices = Array.from({ length: sliceCount }, () => []);

    for (let idx = 0; idx < list.length; idx++) {
      const p = list[idx];
      const d = ebDims(p);
      const cx = p.x + d[0] * 0.5;
      const cy = p.y + d[1] * 0.5;
      const cz = p.z + d[2] * 0.5;
      const bx = Math.floor(cx / 2), by = Math.floor(cy / 3), bz = Math.floor(cz / 2);
      const kxy = `${bx},${by}`, kzy = `${bz},${by}`, kxz = `${bx},${bz}`;

      const onZ = (p.z <= xyMinZ.get(kxy) + 2) || (p.z + d[2] >= xyMaxZ.get(kxy) - 2);
      const onX = (p.x <= zyMinX.get(kzy) + 2) || (p.x + d[0] >= zyMaxX.get(kzy) - 2);
      const onY = (p.y <= xzMinY.get(kxz) + 3) || (p.y + d[1] >= xzMaxY.get(kxz) - 3);
      const exteriorFaces = (onX ? 1 : 0) + (onY ? 1 : 0) + (onZ ? 1 : 0);

      const vol = d[0] * (d[1] / 3) * d[2];
      const baseplateBonus = (d[0] >= 12 && d[2] >= 12 && d[1] <= 2) ? 650 : 0;
      const extBonus = exteriorFaces > 0 ? (420 + exteriorFaces * 85) : 0;
      const prio = EB_PART_PRIORITY[p.id] || 40;
      const sizeBonus = Math.min(200, Math.sqrt(vol) * 38);
      const score = baseplateBonus + extBonus + prio * 2 + sizeBonus;

      const sIdx = Math.min(sliceCount - 1, Math.max(0, Math.floor(((cy - globalMinY) / ySpan) * sliceCount)));
      slices[sIdx].push({ p, idx, score });
    }

    for (const sl of slices) sl.sort((a, b) => b.score - a.score || a.idx - b.idx);

    // Guarantee proportional coverage in EVERY vertical band (zero missing rocket stages or roofs!)
    const pickedSet = new Set();
    const picked = [];
    for (const sl of slices) {
      if (!sl.length) continue;
      const floorQuota = Math.min(sl.length, Math.max(10, Math.floor((sl.length / list.length) * maxParts * 0.72)));
      for (let i = 0; i < floorQuota && picked.length < maxParts; i++) {
        pickedSet.add(sl[i].idx);
        picked.push(sl[i]);
      }
    }
    // Fill remaining budget globally by highest exterior + structural score
    const rest = [];
    for (const sl of slices) {
      for (const item of sl) {
        if (!pickedSet.has(item.idx)) rest.push(item);
      }
    }
    rest.sort((a, b) => b.score - a.score || a.idx - b.idx);
    for (const item of rest) {
      if (picked.length >= maxParts) break;
      picked.push(item);
    }
    // Preserve clean bottom-to-top, stable build ordering
    picked.sort((a, b) => a.p.y - b.p.y || a.idx - b.idx);
    list = picked.map((x) => x.p);
  }

  // 3. Vehicle forward-axis alignment (+Z length for cars/trucks/buses/trains)
  if (target.alignHint === 'car' && list.length >= 4) {
    let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
    for (const p of list) {
      const d = ebDims(p);
      x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x + d[0]);
      z0 = Math.min(z0, p.z); z1 = Math.max(z1, p.z + d[2]);
    }
    if ((x1 - x0) > (z1 - z0) * 1.12) ebRotateParts90Y(list);
  }

  // 4. Center X & Z around 0 and ground flush at minY = 0
  let minY = Infinity, minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const p of list) {
    const d = ebDims(p);
    minY = Math.min(minY, p.y);
    minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x + d[0]);
    minZ = Math.min(minZ, p.z); maxZ = Math.max(maxZ, p.z + d[2]);
  }
  const ox = Math.round((minX + maxX) * 0.5);
  const oz = Math.round((minZ + maxZ) * 0.5);
  for (const p of list) {
    p.x -= ox;
    p.y -= minY;
    p.z -= oz;
    if (p.id === 'wing') {
      const d = ebDims(p);
      p.flip = (p.x + d[0] * 0.5) < 0 ? 1 : 0;
    }
  }

  return {
    id: target.id,
    name: target.name,
    author,
    category: target.category,
    source: target.url,
    rawCount: rawBricks.length,
    parts: list,
  };
}

async function expandOmrModelsFile() {
  const t0 = Date.now();
  const { ldrawColorToEverbrick } = await import('../js/opensets.js');
  const existing = JSON.parse(fs.readFileSync(OPTS.omrModelsPath, 'utf8'));
  if (!Array.isArray(existing.models) || existing.models.length < 40) {
    throw new Error(`Expected >= 40 existing OMR models in ${OPTS.omrModelsPath}`);
  }
  // CRITICAL COMPATIBILITY INVARIANT: preserve indices 0..39 EXACTLY untouched!
  const preserved40 = existing.models.slice(0, 40);
  const mpdCacheDir = path.join(OPTS.datCacheDir, 'mpd');
  await fsp.mkdir(mpdCacheDir, { recursive: true });

  console.log(`[omr-expand] Downloading ${OMR_V6_EXPANSION_TARGETS.length} official open-source LDraw OMR sets from library.ldraw.org...`);
  const mpdTexts = new Map();
  const neededDats = new Set();

  for (let i = 0; i < OMR_V6_EXPANSION_TARGETS.length; i += 6) {
    const batch = OMR_V6_EXPANSION_TARGETS.slice(i, i + 6);
    await Promise.all(batch.map(async (target) => {
      const localMpd = path.join(mpdCacheDir, `${target.id}.mpd`);
      const altLocal = path.join('/tmp/omr-expand-raw', `${target.id}.mpd`);
      let txt = null;
      if (fs.existsSync(localMpd) && fs.statSync(localMpd).size > 80) {
        txt = fs.readFileSync(localMpd, 'utf8');
      } else if (fs.existsSync(altLocal) && fs.statSync(altLocal).size > 80) {
        txt = fs.readFileSync(altLocal, 'utf8');
      } else {
        txt = await fetchText(target.url, 25000);
        if (!looksLikeLdraw(txt)) {
          throw new Error(`Failed to fetch valid LDraw MPD for ${target.id} from ${target.url}`);
        }
        await fsp.writeFile(localMpd, txt, 'utf8');
      }
      mpdTexts.set(target.id, txt);
      // Collect all referenced .dat files
      for (const raw of txt.split(/\r?\n/)) {
        const s = raw.trim();
        if (!s.startsWith('1 ')) continue;
        const tok = s.split(/\s+/);
        if (tok.length < 15) continue;
        const ref = tok.slice(14).join(' ').trim().toLowerCase().replace(/\\/g, '/');
        if (ref.endsWith('.dat')) {
          const base = ref.split('/').pop();
          if (!/^(stud|box|cyl|disc|ring|rect|edge|sticker)/i.test(base)) neededDats.add(base);
        }
      }
    }));
  }

  const datBoxes = await buildExactDatBoxResolver(neededDats, path.join(OPTS.datCacheDir, 'dats'));
  const expanded = [...preserved40];
  console.log('\n[omr-expand] Converted new open-source LDraw OMR sets (indices 40..63):');
  for (let i = 0; i < OMR_V6_EXPANSION_TARGETS.length; i++) {
    const target = OMR_V6_EXPANSION_TARGETS[i];
    const model = convertMpdToEverbrickModel(mpdTexts.get(target.id), target, datBoxes, ldrawColorToEverbrick);
    if (!model.parts.length) {
      throw new Error(`Zero parts parsed for ${target.id}`);
    }
    expanded.push(model);
    let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9, z0 = 1e9, z1 = -1e9;
    for (const p of model.parts) {
      const d = ebDims(p);
      x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x + d[0]);
      y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y + d[1]);
      z0 = Math.min(z0, p.z); z1 = Math.max(z1, p.z + d[2]);
    }
    const w = x1 - x0, hStuds = +((y1 - y0) * 0.4).toFixed(1), dep = z1 - z0;
    console.log(
      `  [${String(40 + i).padStart(2)}] ${model.id.padEnd(8)} ${model.category.padEnd(10)} raw=${String(model.rawCount).padStart(4)} kept=${String(model.parts.length).padStart(3)} dims=${String(w).padStart(3)}x${String(hStuds).padStart(5)}x${String(dep).padStart(3)} studs  ${model.name}`
    );
  }

  const outPayload = {
    source: 'LDraw Official Model Repository (CC-BY / CCAL 2.0)',
    generatedAt: new Date().toISOString(),
    total: expanded.length,
    models: expanded,
  };
  await fsp.writeFile(OPTS.omrModelsPath, JSON.stringify(outPayload), 'utf8');
  const bytes = fs.statSync(OPTS.omrModelsPath).size;
  const elapsed = ((Date.now() - t0) / 1000).toFixed(1);
  console.log(`\n[omr-expand] Wrote ${expanded.length} OMR sets (0..39 preserved + 40..${expanded.length - 1} new) to ${OPTS.omrModelsPath} (${(bytes / 1024).toFixed(1)} KB) in ${elapsed}s`);
}

async function main() {
  if (OPTS.expandOmrModels) {
    await expandOmrModelsFile();
    return;
  }
  const t0 = Date.now();
  await ensureCompleteLibrary();

  const ldconfigPath = path.join(LDRAW_DIR, 'LDConfig.ldr');
  const colors = parseLdConfig(ldconfigPath);
  console.log(`[ldconfig] Parsed ${colors.length} official LEGO colors from LDConfig.ldr`);

  const omrIndex = await harvestOmrIndex();
  const candidates = selectDiverseOmrSets(omrIndex, OPTS.targetSets);
  console.log(`[omr] Selected ${candidates.length} diverse OMR set candidates; downloading...`);

  const downloaded = await downloadOmrModels(candidates);
  console.log(`[omr] Verified & downloaded ${downloaded.length} real official OMR .mpd sets`);

  const omrPartFreq = new Map();
  const omrSetsOut = [];
  const categoryBreakdown = {};
  let totalBricks = 0;

  for (const item of downloaded) {
    const info = analyzeMpdQuick(item.raw_text);
    if (info.brick_count < 5) continue;
    totalBricks += info.brick_count;
    categoryBreakdown[item.category] = (categoryBreakdown[item.category] || 0) + 1;
    for (const [p, cnt] of info.unique_part_counts.entries()) {
      omrPartFreq.set(p, (omrPartFreq.get(p) || 0) + cnt);
    }
    omrSetsOut.push({
      id: item.set_number,
      slug: item.slug,
      name: item.name,
      title: info.title || item.name,
      theme: item.theme,
      year: item.year,
      category: item.category,
      author: info.author,
      source_url: item.mpd_url,
      file_bytes: item.file_bytes,
      submodel_count: info.submodel_count,
      brick_count: info.brick_count,
      unique_parts_count: info.unique_parts_count,
      bounds_studs: info.bounds_studs,
      palette_ldraw_codes: info.palette_ldraw_codes,
      top_parts: info.top_parts,
      sample_placements: info.sample_placements,
    });
  }

  console.log(`[parts] Scanning all official parts/*.dat in ${LDRAW_DIR}...`);
  const { library_stats, hero_list } = scanOfficialPartsLibrary(omrPartFreq);

  await fsp.writeFile(
    HERO_LIST_PATH,
    hero_list.map((h) => `${h.file}\t${h.domain}\t${h.material}\t${h.title}`).join('\n') + '\n',
    'utf8'
  );
  console.log(`[parts] Wrote ${hero_list.length} prioritized hero parts to ${HERO_LIST_PATH}`);

  // Keep curated catalog hero_parts list compact (220 showcase parts across all domains)
  // while hero-parts-list.txt drives the full 1,200-part native Pure-Blood GPU mesh pack.
  const catalogHeroParts = [];
  const domLimit = {
    food_produce: 55,
    doors_windows: 35,
    plants_animals: 30,
    vehicles_wheels: 30,
    minifigs_tools: 30,
    technic: 30,
    bricks: 25,
    slopes_wedges: 15,
    tiles_plates: 15,
  };
  const domSeen = {};
  for (const h of hero_list) {
    const cap = domLimit[h.domain] || 10;
    const cur = domSeen[h.domain] || 0;
    if (cur < cap) {
      catalogHeroParts.push(h);
      domSeen[h.domain] = cur + 1;
    }
  }

  const catalog = {
    schema: 'everbrick-ldraw-open-catalog/v1',
    generated_utc: new Date().toISOString(),
    license: 'CC-BY 4.0 (LDraw.org Official Library & Official Model Repository)',
    sources: {
      ldraw_library: 'https://library.ldraw.org/library/updates/complete.zip',
      ldconfig: 'https://library.ldraw.org/library/official/LDConfig.ldr',
      omr_directory: 'https://library.ldraw.org/omr/sets',
    },
    summary: {
      ldconfig_color_count: colors.length,
      omr_index_total_available: omrIndex.length,
      omr_sets_verified: omrSetsOut.length,
      omr_total_real_bricks: totalBricks,
      omr_unique_dat_parts_used: omrPartFreq.size,
      omr_category_breakdown: categoryBreakdown,
      hero_pack_parts_queued: hero_list.length,
    },
    library_stats,
    ldconfig_colors: colors,
    hero_parts: catalogHeroParts,
    omr_sets: omrSetsOut,
  };

  await fsp.mkdir(path.dirname(OPTS.outPath), { recursive: true });
  let jsonStr = JSON.stringify(catalog);
  const MAX_BYTES = 2_850_000;
  if (Buffer.byteLength(jsonStr, 'utf8') > MAX_BYTES) {
    // Trim sample_placements proportionally to stay strictly < 3 MB
    for (const s of catalog.omr_sets) {
      if (s.sample_placements.length > 40) {
        const next = [];
        for (let i = 0; i < 40; i++) {
          next.push(s.sample_placements[Math.floor((i * s.sample_placements.length) / 40)]);
        }
        s.sample_placements = next;
      }
    }
    jsonStr = JSON.stringify(catalog);
  }
  await fsp.writeFile(OPTS.outPath, jsonStr, 'utf8');
  const bytes = Buffer.byteLength(jsonStr, 'utf8');
  const elapsed = ((Date.now() - t0) / 1000).toFixed(1);

  console.log(`\n=== Everbrick Open LDraw Harvest Complete (${elapsed}s) ===`);
  console.log(`  Official LDConfig colors : ${colors.length}`);
  console.log(`  Official .dat parts      : ${library_stats.total_official_parts} parts + ${library_stats.total_subparts} subparts + ${library_stats.total_primitives} primitives (${library_stats.total_dat_files} total)`);
  console.log(`  Real OMR .mpd sets       : ${omrSetsOut.length} (${totalBricks.toLocaleString()} bricks, ${omrPartFreq.size} unique .dat parts)`);
  console.log(`  Categories               :`, JSON.stringify(categoryBreakdown));
  console.log(`  Catalog JSON             : ${OPTS.outPath} (${(bytes / 1024).toFixed(1)} KB)`);
}

main().catch((err) => {
  console.error('[fetch-ldraw-open] FATAL:', err);
  process.exit(1);
});
