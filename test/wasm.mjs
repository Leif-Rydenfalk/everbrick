import {readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {portable} from '../js/kernel.js';
const module=new WebAssembly.Module(await readFile(new URL('../engine/everbrick.wasm',import.meta.url)));
assert.equal(WebAssembly.Module.imports(module).length,0);
const e=new WebAssembly.Instance(module,{}).exports;
e.__wasm_call_ctors?.();
console.log(Object.keys(e));
for(let i=0;i<1000;i++) {
  for(const [op,args] of Object.entries({
    part:[i*65,i%64,i%4,i%256],profile:[i%5,(i%11)/10,(i%8)/7],
    impulse:[i-750,i%5,.25,12],edit:[i,i+1,i*30,i%81,80],batch:[i,9],
    newer:[i,3,i,2],extent:[-.5,1,0,i,.6,1.5],bond:[i%4,i]
  })) {
    const actual=e[op](...args);
    assert.equal(op==='part'?actual>>>0:actual,portable[op](...args),op);
  }
}
console.log('PASS 8000 browser ABI comparisons');
const ptr=e.blood_alloc(256,16)>>>0;
assert(ptr);
const pair=new Float64Array(e.memory.buffer,ptr,32);
pair.set([1.75,0,0, 1.5,.6,.5, 1.5,.6,.5,
  1,0,0, 0,1,0, 0,0,1, 0,0,-1, 0,1,0, 1,0,0]);
assert.equal(e.contact(ptr,32),1);
assert.deepEqual([...pair.slice(27,31)],[1,0,0,.25]);
pair[0]=2.1;
assert.equal(e.contact(ptr,32),0);
assert.equal(e.contact(ptr,31),0);
e.blood_free(ptr,256);
console.log('PASS rotated 3x1 contact, separation and short buffer');
// Separated measurements: the packed world, the streamed region, contacts.
const records=new Uint32Array(2_000_000);
const t0=performance.now();
for(let i=0;i<records.length;i++) records[i]=e.part(1+i%25235,i%64,i%4,i%256);
const t1=performance.now();
let visible=0, near=0;
for(let z=-50;z<50;z++) for(let x=-50;x<50;x++) {
  const level=e.batch(x*x+z*z,9);
  if(level) visible+=200;
  if(level>=2) near+=200;
}
assert.equal(visible,50600);
assert.equal(near,13800);
assert.equal(records[0],1);
assert.equal(records.at(-1)&65535,1+1999999%25235);
console.log({descriptorBytes:records.byteLength,packMs:(t1-t0).toFixed(1),visible,near});
