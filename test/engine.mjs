import assert from 'node:assert/strict';
import {engine} from '../js/kernel.js';
import {ramp,courses} from '../js/terrain.js';
import {genChunk,meshChunk,M,flags,clearCaches} from '../js/worldgen.js';
import {setSeed} from '../js/util.js';
setSeed(3939); clearCaches();
const rooms=new Map();
function chunk(x,z) {
  const key=x+','+z;
  if(!rooms.has(key)) rooms.set(key,genChunk(x,z));
  return rooms.get(key);
}
let slopes=0, triples=0, triangles=0, degenerate=0, bytes=0;
for(const [x,z] of [[0,1],[1,1],[-32,-11],[29,7],[-34,11],[0,-30],[3,31]]) {
  const c=chunk(x,z),g=meshChunk(c,(i,j)=>chunk(x+i,z+j));
  assert.equal(g.N.length,g.P.length);
  assert.equal(g.B.length*3,g.P.length);
  assert.ok(g.P.every(Number.isFinite));
  assert.ok(g.I.every(i=>i<g.B.length));
  assert.deepEqual(genChunk(x,z).d,c.d);
  const runs=courses(c,M.map((_,i)=>flags(i)));
  for(let k=0;k<256;k++) {
    const y=c.top[k],id=c.d[y*256+k];
    if(ramp[id]) slopes++;
    if(runs[k]===48) {
      triples++;
      const step=y%2?16:1;
      assert.equal(runs[k+2*step],50);
      assert.equal(c.d[y*256+k+step],id);
    }
  }
  triangles+=g.I.length/3;
  for(const a of Object.values(g)) bytes+=a.byteLength;
  for(let i=0;i<g.I.length;i+=3) {
    const [a,b,c]=[g.I[i]*3,g.I[i+1]*3,g.I[i+2]*3], p=g.P;
    const x=p[b]-p[a],y=p[b+1]-p[a+1],z=p[b+2]-p[a+2];
    const u=p[c]-p[a],v=p[c+1]-p[a+1],w=p[c+2]-p[a+2];
    const area=(y*w-z*v)*g.N[a]+(z*u-x*w)*g.N[a+1]+(x*v-y*u)*g.N[a+2];
    if(area<=0) degenerate++;
  }
}
assert.ok(slopes>0 && triples>0);
assert.equal(degenerate,0);
assert.equal(engine.impulse(-4,2,.5,20),3);
assert.equal(engine.edit(1,1,300,1,M.length),2);
assert.equal(engine.edit(1,3,300,1,M.length),3);
const handles=new Uint32Array(2_000_000);
for(let i=0;i<handles.length;i++) handles[i]=engine.part(1+i%65535,i%64,i%4,i%256);
for(let i=0;i<handles.length;i+=199) assert.equal(handles[i]&65535,1+i%65535);
console.log({slopes,triples,triangles,degenerate,bytes,descriptorBytes:handles.byteLength});
