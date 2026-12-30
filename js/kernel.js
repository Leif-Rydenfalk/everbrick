// Everbrick Blood WASM v2.0 Engine Loader & Zero-Alloc Linear-Memory Arenas.
// Runs identically on the browser main thread, Web Workers, and Node.js tests.
export const portable = {
  newer: (t,o,prev,author) => +(t>0 && o>0 && t<4294967294 && (t>prev || (t===prev && o>author))),
  extent: (x,y,z,w,h,d) => Math.abs(x)*w+Math.abs(y)*h+Math.abs(z)*d,
  part: (s,c,r,v) => s && s<=65535 && c<=63 && r<=3 && v<=255 ? (s | c<<16 | r<<22 | v<<24)>>>0 : 0,
  profile: (d,x,z) => 1.2*(d===1?x:d===2?1-x:d===3?z:d===4?1-z:1),
  impulse: (v,k,e,max) => v<0 && k>0 && max>0 ? Math.min(max,-v*(v < -2 ? 1+e : 1)/k) : 0,
  edit: (last,seq,i,m,count) => i<256 || i>=25600 || m>=count || !seq ? 0 : seq<=last ? 2 : seq-last>1 ? 3 : 1,
  bond: (n,c) => n>=3 && c%4 ? 3 : Math.min(n,2),
  batch: (d,r) => r>256 || d>r*r ? 0 : d<=9 ? 3 : d<=22 ? 2 : 1
};

export let engine = portable;
export let wasmReady = false;
export const engineStats = {
  mode: 'compat',
  version: 0,
  chunksGen: 0,
  genMsTotal: 0,
  chunksMeshed: 0,
  meshMsTotal: 0,
  looseSteps: 0,
  loosePairs: 0,
  looseContacts: 0,
  looseMsTotal: 0,
  lastMeshTris: 0,
  lastMeshStuds: 0
};

async function loadBytes() {
  const url = new URL('../engine/everbrick.wasm', import.meta.url);
  if (typeof location !== 'undefined') {
    const res = await fetch(url);
    if (!res.ok) throw Error(String(res.status));
    return await res.arrayBuffer();
  }
  const { readFile } = await import('node:fs/promises');
  return await readFile(url);
}

try {
  const bytes = await loadBytes();
  const { instance } = await WebAssembly.instantiate(bytes, {});
  const api = instance.exports;
  api.__wasm_call_ctors?.();
  if (Object.keys(portable).some(k => typeof api[k] !== 'function')) throw Error('engine ABI');
  engine = api;
  if (typeof api.eb_engine_version === 'function') {
    engineStats.version = api.eb_engine_version() >>> 0;
    wasmReady = engineStats.version >= 200;
    engineStats.mode = wasmReady ? 'blood-wasm' : 'blood-v1';
  }
} catch (e) {
  if (typeof location !== 'undefined') console.warn('Everbrick compatibility mode', e.message);
}

// Persistent typed linear-memory scratch slots (re-wrapped cleanly if WASM memory grows).
const slots = new Map();
export function wasmBuf(key, Ctor, len) {
  if (!wasmReady) return null;
  let slot = slots.get(key);
  const bytes = len * Ctor.BYTES_PER_ELEMENT;
  if (!slot || slot.len < len) {
    if (slot) engine.blood_free(slot.ptr, slot.bytes);
    const align = Math.max(8, Ctor.BYTES_PER_ELEMENT);
    const ptr = engine.blood_alloc(bytes, align) >>> 0;
    if (!ptr) throw Error(`WASM alloc failed for ${key} (${bytes} B)`);
    slot = { ptr, len, bytes, view: new Ctor(engine.memory.buffer, ptr, len) };
    slots.set(key, slot);
  }
  if (slot.view.buffer !== engine.memory.buffer) {
    slot.view = new Ctor(engine.memory.buffer, slot.ptr, slot.len);
  }
  return slot;
}
