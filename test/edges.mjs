import assert from 'node:assert/strict';
import {meshChunk,tops,ID} from '../js/worldgen.js';
import {shapes} from '../js/terrain.js';
import {H} from '../js/util.js';

// Each pair shares one edge. Integrate the visible wall area independently
// from its endpoint heights, including pairs split across a chunk boundary.
const ids=shapes.get(ID.meadow);
const height=(d,x,z)=>[1,x,1-x,z,1-z][d]*H;
let wrong=0, collapsed=0, triangles=0, bytes=0;
for(const across of [false,true]) for(const axis of [0,2]) {
  for(let a=0;a<5;a++) for(let b=0;b<5;b++) {
    const edge=across?16:8, chunks=[];
    for(let i=0;i<=(+across);i++) {
      const d=new Uint8Array(25600);
      chunks.push({d,cx:axis===0?i:0,cz:axis===2?i:0});
    }
    const stride=axis===0?1:16, base=axis===0?128:8;
    chunks[0].d[256+base+(edge-1)*stride]=ids[a];
    chunks[+across].d[256+base+(edge%16)*stride]=ids[b];
    for(const c of chunks)c.top=tops(c.d);
    let area=0;
    for(const c of chunks) {
      const g=meshChunk(c,(i,j)=>chunks.find(q=>q.cx===c.cx+i && q.cz===c.cz+j));
      bytes+=Object.values(g).reduce((n,v)=>n+v.byteLength,0);
      triangles+=g.I.length/3;
      const p=g.P;
      for(let i=0;i<g.I.length;i+=3) {
        const [r,s,t]=[g.I[i]*3,g.I[i+1]*3,g.I[i+2]*3];
        const x=p[s]-p[r],y=p[s+1]-p[r+1],z=p[s+2]-p[r+2];
        const u=p[t]-p[r],v=p[t+1]-p[r+1],w=p[t+2]-p[r+2];
        const dot=(y*w-z*v)*g.N[r]+(z*u-x*w)*g.N[r+1]+(x*v-y*u)*g.N[r+2];
        if(dot<=0) collapsed++;
        if([r,s,t].every(k=>p[k+axis]+16*(c.cx+c.cz)===edge)) area+=dot/254;
      }
    }
    const diff=[0,1].map(t=>axis===0?height(a,1,t)-height(b,0,t):height(a,t,1)-height(b,t,0));
    const expected=diff[0]*diff[1]<0?H/2:(Math.abs(diff[0])+Math.abs(diff[1]))/2;
    if(Math.abs(area-expected)>1e-5) wrong++;
  }
}
console.log({wrong,collapsed,triangles,bytes});
assert.equal(wrong,0);
assert.equal(collapsed,0);

// An otherwise surrounded cube still needs a bottom face above a ramp.
for(const id of ids) {
  const d=new Uint8Array(25600), center=2*256+8*16+8;
  for(const off of [0,1,-1,16,-16,256]) d[center+off]=ID.meadow;
  d[center-256]=id;
  const g=meshChunk({cx:0,cz:0,d,top:tops(d)},()=>undefined);
  let underside=0;
  for(let i=0;i<g.I.length;i+=3) {
    if(g.I.subarray(i,i+3).every(k=>g.N[k*3+1]===-127 &&
        Math.abs(g.P[k*3+1]-2*H)<1e-5 && g.P[k*3]>=8 &&
        g.P[k*3]<=9 && g.P[k*3+2]>=8 && g.P[k*3+2]<=9)) underside++;
  }
  assert.equal(underside,id===ID.meadow?0:2);
}
