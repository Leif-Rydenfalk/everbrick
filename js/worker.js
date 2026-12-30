// Builds chunks off the main thread in Blood WASM so the game never waits for the world.
// Register `onmessage` synchronously before dynamic imports so messages posted immediately
// after `new Worker(...)` are never dropped while `everbrick.wasm` instantiates.
const queue = [];
let handle = m => queue.push(m);
onmessage = e => handle(e.data);

const [{ genChunk, meshChunk, tops }, { setSeed }, { engineStats }] = await Promise.all([
  import('./worldgen.js'),
  import('./util.js'),
  import('./kernel.js'),
]);

const base = new Map();
const raw = (x, z) => {
  const k = x + ',' + z;
  let c = base.get(k);
  if (!c) {
    if (base.size > 260) base.delete(base.keys().next().value);
    base.set(k, c = genChunk(x, z));
  }
  return c;
};

function process(m) {
  if (m.seed !== undefined) { setSeed(m.seed); return; }
  const g0 = engineStats.chunksGen, gm0 = engineStats.genMsTotal;
  const m0 = engineStats.chunksMeshed, mm0 = engineStats.meshMsTotal;
  const get = (i, j) => {
    const c = raw(m.cx + i, m.cz + j), ed = m.edits && m.edits[i + ',' + j];
    if (!ed) return c;
    const d = c.d.slice();
    for (let q = 0; q < ed.length; q += 2) d[ed[q]] = ed[q + 1];
    return { ...c, d, top: tops(d) };
  };
  const near = {};
  const nb = (i, j) => near[i + ',' + j] ||= get(i, j), c = nb(0, 0), g = meshChunk(c, nb);
  const out = {
    cx: m.cx, cz: m.cz,
    d: c.d.slice(), hm: c.hm.slice(), th: c.th.slice(), top: c.top.slice(), g,
    telemetry: {
      genCount: engineStats.chunksGen - g0,
      genMs: engineStats.genMsTotal - gm0,
      meshCount: engineStats.chunksMeshed - m0,
      meshMs: engineStats.meshMsTotal - mm0
    }
  };
  postMessage(out, [out.d.buffer, out.hm.buffer, out.th.buffer, out.top.buffer, g.B.buffer, g.P.buffer, g.N.buffer, g.K.buffer, g.X.buffer, g.I.buffer, g.S.buffer]);
}

handle = process;
while (queue.length) process(queue.shift());
