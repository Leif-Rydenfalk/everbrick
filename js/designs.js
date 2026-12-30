import * as THREE from 'three';
import {catalogue} from './library.js';
export const designs=new Map();
// Built-in equivalents keep common design numbers usable offline. The ZIP
// takes precedence for details such as grooves, tubes and printed faces.
export const standard=new Map();
for(const [family,h,rows] of [
  ['brick',3,[[1,'3005 3004 3622 3010 - 3009 - 3008'],[2,'- 3003 3002 3001']]],
  ['plate',1,[[1,'3024 3023b 3623 3710 - 3666 - 3460'],[2,'- 3022 3021 3020 - 3795']]],
  ['tile',1,[[1,'3070b 3069b 63864 2431 - 6636 - 4162'],[2,'- 3068b']]],
  ['slope',3,[[1,'- 3040b'],[2,'- 3039']]]
]) for(const [w,row] of rows) row.split(' ').forEach((id,i)=>{
  if(id!=='-') standard.set(id,{family,s:[w,h,i+1],name:family+' '+w+'×'+(i+1)});
});
let library, index, busy=false, cachedBytes=0;
const numberList=()=>index ||= fetch(new URL('../engine/catalog.json',import.meta.url)).then(r=>r.json());
async function design(id) {
  if(designs.has(id)) return designs.get(id);
  const {LDrawLoader}=await import('three/addons/loaders/LDrawLoader.js');
  const loader=new LDrawLoader(), archive=library;
  // Lines aren't copied to the filled batch. Initialise the r170 colour table
  // so conditional edges and the default colour still parse correctly.
  loader.setConditionalLineMaterial(THREE.LineBasicMaterial);
  loader.setMaterials([]);
  loader.smoothNormals=false;
  let files=0, bytes=0, vertices=0, chain=Promise.resolve(), failure;
  const read=name=>{
    const next=chain.then(async()=>{
      if(++files>512) throw Error('Too many dependencies');
      const text=await archive.read(name,6000000-bytes);
      bytes+=text.length;
      return text;
    });
    chain=next;
    next.catch(e=>{failure=e;});
    return next;
  };
  loader.partsCache.parseCache.fetchData=read;
  const text=await read(id+'.dat');
  const group=await new Promise((ok,fail)=>loader.parse(text,ok,fail));
  if(failure) throw failure;
  group.rotation.x=Math.PI;
  group.scale.setScalar(1/20);
  group.updateMatrixWorld(true);
  const parts=[], bounds=new THREE.Box3();
  group.traverse(m=>{
    if(!m.isMesh) return;
    vertices+=m.geometry.index?.count??m.geometry.attributes.position.count;
    if(vertices>180000 || cachedBytes+vertices*24>32*1024*1024) throw Error('CAD geometry exceeds the session memory budget');
    const g=m.geometry.index?m.geometry.toNonIndexed():m.geometry.clone();
    g.applyMatrix4(m.matrixWorld);
    g.computeBoundingBox(); bounds.union(g.boundingBox);
    parts.push(g);
  });
  if(!parts.length) throw Error('Part has no solid geometry');
  const size=bounds.getSize(new THREE.Vector3()), center=bounds.getCenter(new THREE.Vector3());
  const s=[size.x,size.y/.4,size.z].map(v=>Math.max(1,Math.round(v)));
  if(!s.every(Number.isFinite)) throw Error('Invalid dimensions');
  for(const g of parts) g.translate(-center.x,-bounds.min.y-s[1]*.2,-center.z);
  const data={parts,s,name:text.split(/\r?\n/,1)[0].slice(2)};
  cachedBytes+=vertices*24;
  designs.set(id,data);
  return data;
}
export function libraryPanel(el,bench) {
  el.innerHTML='<div class="library"><label>LDraw complete.zip<input type="file" accept=".zip"></label><a href="https://library.ldraw.org/updates" target="_blank" rel="noopener noreferrer">Get LDraw parts</a><input type="search" placeholder="Design number, e.g. 3622" aria-label="Design number"><output></output><div class="list"></div></div>';
  const [file,q]=el.querySelectorAll('input'), msg=el.querySelector('output'), list=el.querySelector('.list');
  let page=0, bundled;
  function show() {
    list.replaceChildren();
    if(!library && !bundled) { msg.textContent='Choose complete.zip from Files.'; return; }
    const term=q.value.trim().toLowerCase().replaceAll('x','×');
    const ids=(library||bundled).ids.filter(id=>id.startsWith(q.value.trim().toLowerCase()) ||
      standard.get(id)?.name.includes(term));
    ids.sort((a,b)=>Number(standard.has(b))-Number(standard.has(a)));
    msg.textContent=ids.length+' entries'+(library?'':' · Load complete.zip for geometry');
    function button(text,action) {
      const b=document.createElement('button'); b.textContent=text; b.onclick=action; list.append(b);
    }
    if(page) button('Previous',()=>{page--;show();});
    for(const id of ids.slice(page*32,page*32+32)) button(standard.has(id)?id+' · '+standard.get(id).name:id,async()=>{
      if(!library && standard.has(id)) {
        const part=standard.get(id);
        bench.design=id; bench.id=part.family; bench.f=0; bench.erase=false;
        bench._k=null; msg.textContent='Built-in '+part.name;
        return;
      }
      if(!library) { q.value=id; file.click(); return; }
      if(busy) return;
      busy=true; file.disabled=true;
      msg.textContent='Loading '+id;
      try {
        const part=await design(id);
        if(!el.contains(msg)) return;
        bench.design=id; bench.id=standard.get(id)?.family||'brick'; bench.f=0; bench.erase=false;
        bench._k=null; bench.refresh(); msg.textContent=id+' · '+part.name;
      } catch(e) { msg.textContent=e.message; } finally {busy=false; file.disabled=false;}
    });
    if((page+1)*32<ids.length) button('Next',()=>{page++;show();});
  }
  file.onchange=async()=>{
    if(!file.files[0]) return;
    try { library=await catalogue(file.files[0]); page=0;show(); }
    catch(e) { msg.textContent=e.message; }
  };
  if(!library) numberList().then(data=>{bundled=data; show();}).catch(()=>{index=null;});
  q.oninput=()=>{page=0;show();}; show();
}
