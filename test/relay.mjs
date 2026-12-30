import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { setImmediate as tick } from 'node:timers/promises';

// Exercise the real transport and edit hooks without loading the renderer.
const source = readFileSync(new URL('../js/coop.js', import.meta.url), 'utf8');
const stub = `const M = [], Replica = class {
  write(x,y,z,id) { return [x,y,z,id,1,7]; }
};`;
const { CoopClient } = await import('data:text/javascript;base64,' +
  Buffer.from(stub + source.replace(/^import .*$/gm, '')).toString('base64'));

let now = 0, failure = 0, blasts = 0, mutations = 0;
const sockets = [], requests = [];
globalThis.performance = { now: () => now };
globalThis.BroadcastChannel = undefined;
globalThis.WebSocket = class {
  constructor() { sockets.push(this); this.frames = []; }
  send(body) { this.frames.push(JSON.parse(body)); }
  close() { this.closed = true; }
  receive(msg) { this.onmessage({data: JSON.stringify(msg)}); }
};
globalThis.fetch = async (url, opts) => {
  requests.push({url, ...JSON.parse(opts.body)});
  return {ok: failure !== 503, json: async () => ({ok: failure !== 400})};
};
function client(baseUrl) {
  const game = {world:{}, player:{pos:{clone:()=>({})}},
    explode:()=>mutations++, fx:{boom:()=>blasts++}};
  return new CoopClient(game,'ROOM',{baseUrl, playerId:'p1', who:7, name:'Test'});
}
const a = client('https://relay.invalid/mp');
for (let i=0; i<10; i++) {
  now += 50;
  a.connectWs();
  await a.pushNetFrame();
}
assert.equal(sockets.length,1,'slow handshake was restarted');
assert.equal(requests.length,0);
const ws = sockets[0];
ws.readyState = 1;
ws.receive({ok:true,kind:'welcome'});
assert.equal(ws.frames.length,1);
a.world.onEdit(1,2,3,4);
a.pushNetFrame();
ws.receive({ok:true,bricks:[{x:1,y:2,z:3,id:4,clock:1,owner:7,by:'p1'}]});
a.world.onEdit(2,2,3,5);
a.pushNetFrame();
ws.onclose();
await tick();
ws.receive({ok:true,kind:'welcome',seq:999});
assert.equal(a.serverSeq,0);
await a.pushNetFrame();
assert.deepEqual(requests.at(-1).bricks,[[2,2,3,5,1,7]]);
a.applyRemoteEvent({kind:'EXPLOSION_BLAST',x:1,y:1,z:1,radius:5},false);
assert.equal(blasts,1);
assert.equal(mutations,0);

now += 2100;
a.connectWs();
const upgrade = sockets.at(-1);
assert.notEqual(upgrade,ws);
upgrade.readyState = 1;
upgrade.receive({ok:true,kind:'welcome',seq:7});
ws.onclose();
assert.equal(a.wsOpen,true);
assert.equal(a.httpJoined,false);
assert.equal(a.serverSeq,7);
assert.equal(upgrade.frames.length,1);
requests.length = 0;
const b = client('ce://everbrick/mp');
await tick();
for (let i=0;i<400;i++) b.world.onEdit(i,2,3,4);
b.pendingNetEvents.push({kind:'C4_PLANT'});
for (failure of [503,400]) {
  b.connectWs();
  const sending = b.pushNetFrame();
  b.world.onEdit(0,2,3,0);
  await sending;
  const count = requests.length;
  await b.pushNetFrame();
  assert.equal(requests.length,count,'failed join loop');
  now += 2100;
  failure = 0;
  await b.pushNetFrame();
}
const start = requests.length;
for (let n=0;n<4;n++) {
  b.connectWs();
  await b.pushNetFrame();
}
const accepted = requests.slice(start);
assert.ok(accepted.every(r => r.url.endsWith('/sync') && r.bricks.length<=128));
const rows = accepted.flatMap(r=>r.bricks);
assert.equal(rows.length,400);
assert.equal(new Set(rows.map(r=>r[0])).size,400);
assert.equal(rows.find(r=>!r[0])[3],0);
assert.deepEqual(accepted.flatMap(r=>r.events),[{kind:'C4_PLANT'}]);
for (let i=0;i<32;i++) b.sendEvent({kind:'C4_PLANT', payload:'界'.repeat(1024)});
let delivered = 0;
while (b.pendingNetEvents.length) {
  const prior = b.pendingNetEvents.length;
  await b.pushNetFrame();
  assert.ok(b.pendingNetEvents.length < prior);
  assert.ok(Buffer.byteLength(JSON.stringify(requests.at(-1))) < 65536);
  delivered += requests.at(-1).events.length;
}
assert.equal(delivered,32);
b.serverSeq = b.lastEventSeq = 500;
globalThis.fetch = async url => ({ok:true, json:async()=>({
  ok:true, kind:url.endsWith('/join')?'welcome':'delta', seq:1,
})});
await b.pushNetFrame();
assert.equal(b.httpJoined,false);
await b.pushNetFrame();
assert.equal(b.httpJoined,true);
assert.equal(b.serverSeq,1);
assert.equal(b.lastEventSeq,0);
console.log('PASS UTF-8 limit, restart, slow handshake, upgrade, stale socket, replay, blast, HTTP retries, 400 edits, deletion');
