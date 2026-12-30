// Exercise the real BroadcastChannel transport in Node, without a WebGL scene.
import assert from 'node:assert/strict';
import {webcrypto} from 'node:crypto';
import {readFile} from 'node:fs/promises';
globalThis.crypto ||= webcrypto;
globalThis.document={addEventListener(){},getElementById(){return {};}};
globalThis.addEventListener=()=>{};
const open=[];
const Base=globalThis.BroadcastChannel;
globalThis.BroadcastChannel=class extends Base {
  constructor(name){super(name);open.push(this);}
};
const source=(await readFile(new URL('../js/coop.js',import.meta.url),'utf8'))
  .replace("import {person,lookOf,animate,face} from './people.js';",
    'const lookOf=x=>x,person=()=>({g:{position:vector()}}),animate=()=>{},face=()=>{};')
  .replace("import {M} from './worldgen.js';",'const M={length:80};')
  .replaceAll("from './","from '"+new URL('../js/',import.meta.url).href);
const {join}=await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));
globalThis.vector=()=>({set(){},clone:vector,fromArray(){},toArray:()=>[1,2,3],distanceTo:()=>0,lerp(){}});
function player(room){
  const blocks=new Map(), people=new Set();
  const world={chunk:()=>true,set(x,y,z,id,remote){
    assert(remote);blocks.set([x,y,z].join(','),id);return true;
  }};
  const step=join({world,player:{pos:vector(),man:{g:{rotation:{y:0}}}},sfx(){},
    view:{scene:{add:m=>people.add(m),remove:m=>people.delete(m)}}},room);
  return {step,blocks,people,world};
}
const wait=()=>new Promise(resolve=>setTimeout(resolve,100));
try {
  const a=player('10'),b=player('10'),other=player('11');
  a.world.onEdit(-15,34,2,1);a.step(.02);b.step(.02);
  await wait();
  assert.equal(b.blocks.get('-15,34,2'),1);
  assert.equal(b.people.size,1);
  const c=player('10');
  await wait();
  assert.equal(c.blocks.get('-15,34,2'),1);
  b.world.onEdit(-15,34,2,0);b.step(.02);
  await wait();
  assert.equal(a.blocks.get('-15,34,2'),0);
  assert.equal(c.blocks.get('-15,34,2'),0);
  assert.equal(other.blocks.size+other.people.size,0);
  console.log('PASS three peers, late join, pose, removal, separate local room');
} finally {for(const bus of open) bus.close();}
