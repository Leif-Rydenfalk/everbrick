import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

// Evaluate the actual scheduler without requiring a WebGL context.
const src=readFileSync(new URL('../js/world.js',import.meta.url),'utf8');
const scheduler=src.slice(src.indexOf('export class World'),src.indexOf('  take(budget)'));
const moduleSource='const THREE={Group:class {}};'+scheduler.replaceAll('import.meta.url',"'file:///js/world.js'")+'}';
const {World}=await import('data:text/javascript,'+encodeURIComponent(moduleSource));
let failAt=1;
const live=new Set();
globalThis.Worker=class {
  constructor(){ if(live.size===failAt) throw Error('worker limit'); live.add(this); }
  postMessage(m){ if(m.cx===2) throw Error('send failed'); }
  terminate(){ live.delete(this); }
};
const w=new World();
w.startWorkers(1);
assert.equal(live.size,0);
assert.equal(w.workers,null);
failAt=-1;
w.startWorkers(1,2);
w.ask(0,0);
const first=w.workers[0], late=first.onmessage, staleError=first.onerror;
late({data:{cx:0,cz:0}});
late({data:{cx:0,cz:0}});
assert.equal(w.done.length,1);
assert.equal(first.load,0);
w.startWorkers(1,1);
staleError();
late({data:{cx:0,cz:0}});
assert.equal(live.size,1);
assert.equal(w.done.length,0);
w.ask(1,0);
w.ask(2,0);
assert.equal(live.size,0);
assert.equal(w.jobs.size,0);
assert.equal(w.workers,null);
w.startWorkers(1,1);
w.ask(-1,-1);
w.workers[0].onmessageerror();
assert.equal(w.workers,null);
assert.equal(w.jobs.size,0);
console.log('worker recovery passed');
