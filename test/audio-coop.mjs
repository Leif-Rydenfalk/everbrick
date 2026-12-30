// foreman/win-3939 • real room and Replica code, no browser or graphics required.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const source = await readFile(new URL('../js/coop.js', import.meta.url),'utf8');
const fixture = source
  .replace("import {person,lookOf,animate,face} from './people.js';",'')
  .replace("import {M} from './worldgen.js';",'const M={length:64};')
  .replaceAll("from './","from '"+new URL('../js/', import.meta.url).href);
const {join} = await import('data:text/javascript;base64,'+Buffer.from(fixture).toString('base64'));
let channel, hello, id=0;
globalThis.BroadcastChannel=class {
  constructor(){channel=this;}
  postMessage(msg){hello=msg;}
};
Object.defineProperty(globalThis,'crypto',{value:{getRandomValues:a=>a.fill(77)}});
globalThis.document={addEventListener(){}};
globalThis.addEventListener=()=>{};
const events=[];
const world={
  edits:new Map(),chunk:x=>x===0,mark(){},
  set(x,y,z,next,remote){assert.ok(remote);if(id===next)return false;id=next;return true;}
};
join({world,player:{pos:{clone:()=>({set:(...coords)=>coords})}},
  sfx:(name,point)=>events.push([name,point])}, 'audio-test');
function receive(t, material, fields={}, x=2) {
  channel.onmessage({data:{who:88,session:'other',rows:[[x,7,3,material,t,88]],...fields}});
}
receive(1,1,{to:hello.who}); // the room history applies silently
assert.equal(id,1);
receive(2,2,{to:99});
receive(2,2,{session:hello.session});
receive(2,2,{},34); // an unloaded chunk
receive(2,1); // accepted clock, unchanged material
assert.equal(events.length,0);
receive(3,2);
receive(3,2);
receive(2,0);
receive(4,0);
assert.deepEqual(events,[['click',[2.5,9,3.5]],['snap',[2.5,9,3.5]]]);
console.log('Live placement and removal audible once. History, duplicates, stale, unloaded, self and misaddressed edits silent.');
