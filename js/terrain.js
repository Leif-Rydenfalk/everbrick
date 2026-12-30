import { engine, wasmReady, wasmBuf } from './kernel.js';
export const directions = [[0,0],[1,0],[-1,0],[0,1],[0,-1]];
export const ramp = [];
export const shapes = new Map();
export function registerTerrain(M,ID) {
  for (const id of [ID.meadow,ID.fern,ID.moss,ID.sand,ID.redRock,ID.stone,ID.snow,ID.ash,ID.moonDust]) {
    const [name,color,flags] = M[id], variants = [id];
    for(let d=1;d<=4;d++) {
      variants.push(M.length);
      ramp[M.length]=d;
      M.push([name+' slope',color,{...flags,s:1,t:1}]);
    }
    shapes.set(id,variants);
  }
}
// Freeze the profile into the generated material. Digging or rebuilding a
// neighbour must not rotate a slope, including when a chunk is streamed again.
export function grade(d,hm,ox,oz,heightAt) {
  const height=(x,z)=> x<0 || z<0 || x>=16 || z>=16 ? heightAt(ox+x,oz+z) : hm[z*16+x];
  for(let k=0;k<256;k++) {
    const x=k%16,z=k>>4,y=hm[k],i=y*256+k, variants=shapes.get(d[i]);
    if(!variants || d[i+256] || !d[i-256]) continue;
    for(let j=1;j<=4;j++) {
      const [a,b]=directions[j];
      if(height(x-a,z-b)===y-1 && height(x+a,z+b)>=y) {
        d[i]=variants[j]; break;
      }
    }
  }
}
// One byte per exposed stud. High nibble is length, low nibble offset.
// Delegates directly to Blood WASM `eb_courses` when compiled engine is active.
export function courses(c,flags) {
  if (wasmReady && typeof engine.eb_courses === 'function') {
    const dSlot = wasmBuf('c_d', Uint8Array, 25600);
    const tSlot = wasmBuf('c_t', Uint8Array, 256);
    const bSlot = wasmBuf('c_b', Uint8Array, 256);
    dSlot.view.set(c.d);
    tSlot.view.set(c.top);
    if (engine.eb_courses(c.cx | 0, c.cz | 0, dSlot.ptr, 25600, tSlot.ptr, 256, bSlot.ptr, 256)) {
      return bSlot.view.slice();
    }
  }
  const out=new Uint8Array(256);
  for(let k=0;k<256;k++) {
    if(out[k]) continue;
    const y=c.top[k],i=y*256+k,id=c.d[i];
    if(!id || !flags[id].t || flags[id].g || flags[id].h===99 || ramp[id]) continue;
    const step=y%2?16:1, left=16-(y%2?k>>4:k%16);
    let len=1;
    while(len<3 && len<left && c.top[k+step*len]===y && c.d[i+step*len]===id) len++;
    len=engine.bond(len,(y%2?k%16+c.cx*16:(k>>4)+c.cz*16)+y);
    for(let n=0;n<len;n++) out[k+n*step]=(len<<4)|n;
  }
  return out;
}

// Return the same footprint the shader sees, even when aimed at the last stud.
export function footprint(c,x,y,z,flags) {
  const k=(z&15)*16+(x&15);
  if(!c || c.top[k]!==y) return null;
  const code=(c.bond ||= courses(c,flags))[k], length=code>>4;
  if(length<2) return null;
  const dx=1-(y&1), dz=y&1, off=code&15;
  return {x:x-dx*off,z:z-dz*off,dx,dz,length,w:1+dx*(length-1),l:1+dz*(length-1)};
}
