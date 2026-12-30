// Access just the ZIP directory and the dependencies of the selected design.
// No extraction to disk, network resolution or texture requests.
const decoder=new TextDecoder();
async function view(file,start,n) {
  if(start<0 || start+n>file.size) throw Error('Truncated library');
  return new DataView(await file.slice(start,start+n).arrayBuffer());
}
export async function catalogue(file) {
  const size=Math.min(file.size,65557), tail=await view(file,file.size-size,size);
  let i=size-22;
  while(i>=0 && tail.getUint32(i,true)!==0x06054b50) i--;
  if(i<0) throw Error('Choose an LDraw complete.zip archive');
  const bytes=tail.getUint32(i+12,true);
  if(bytes>32*1024*1024) throw Error('Unsupported ZIP directory');
  const dir=await view(file,tail.getUint32(i+16,true),bytes);
  const files=new Map(), ids=[];
  for(let p=0;p<bytes;) {
    if(dir.getUint32(p,true)!==0x02014b50) throw Error('Invalid directory');
    const n=dir.getUint16(p+28,true);
    const path=decoder.decode(new Uint8Array(dir.buffer,p+46,n)).toLowerCase().replace(/^ldraw\//,'');
    if(path.endsWith('.dat')) {
      files.set(path,p);
      if(/^parts\/[a-z0-9._-]+\.dat$/.test(path)) ids.push(path.slice(6,-4));
    }
    p+=46+n+dir.getUint16(p+30,true)+dir.getUint16(p+32,true);
  }
  if(!ids.length) throw Error('No LDraw parts found');
  ids.sort();
  async function read(name, remaining=8000000) {
    name=name.toLowerCase().replaceAll('\\','/');
    const p=files.get('parts/'+name) ?? files.get('p/'+name) ?? files.get(name);
    if(p===undefined) throw Error('Missing '+name);
    const o=dir.getUint32(p+42,true), header=await view(file,o,30);
    const start=o+30+header.getUint16(26,true)+header.getUint16(28,true);
    const compressed=dir.getUint32(p+20,true), length=dir.getUint32(p+24,true);
    if(length>remaining || Math.max(compressed,length)>8*1024*1024) throw Error('Oversize part');
    const raw=new Uint8Array((await view(file,start,compressed)).buffer);
    const method=dir.getUint16(p+10,true);
    if(method===0) {
      if(compressed!==length) throw Error('Invalid stored part');
      return decoder.decode(raw);
    }
    if(method!==8) throw Error('Unsupported compression');
    const {inflateSync}=await import('three/addons/libs/fflate.module.js');
    return decoder.decode(inflateSync(raw,{out:new Uint8Array(length)}));
  }
  return {ids,read};
}
