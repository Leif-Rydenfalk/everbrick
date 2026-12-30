// One centre entry per body. Each coarser level doubles the cell edge so
// even large parts can only reach the 27 cells around a smaller neighbour.
// Query smaller -> larger, and break same-level ties by insertion order.
export function pairs(items,visit) {
  const levels=new Map();
  let active=false;
  for(const item of items) {
    if(item.got) continue;
    const b=item.b;
    if(!Number.isFinite(b.rad) || b.rad<=0) continue;
    active ||= !b.asleep;
    const edge=2**Math.max(0,Math.ceil(Math.log2(2*b.rad)));
    if(!levels.has(edge)) levels.set(edge,{bodies:[],bins:new Map()});
    const {bodies,bins}=levels.get(edge);
    const x=Math.floor(b.p.x/edge), y=Math.floor(b.p.y/edge), z=Math.floor(b.p.z/edge);
    const key=x+','+y+','+z;
    if(!bins.has(key)) bins.set(key,[]);
    bins.get(key).push(bodies.length);
    bodies.push(b);
  }
  if(!active) return;
  for(const [size,level] of levels) for(const [edge,target] of levels) {
    if(edge<size) continue;
    for(let i=0;i<level.bodies.length;i++) {
      const a=level.bodies[i];
      const x=Math.floor(a.p.x/edge),y=Math.floor(a.p.y/edge),z=Math.floor(a.p.z/edge);
      for(let u=x-1;u<=x+1;u++) for(let v=y-1;v<=y+1;v++) for(let w=z-1;w<=z+1;w++) {
        const bin=target.bins.get(u+','+v+','+w);
        if(!bin) continue;
        for(const j of bin) {
          if(edge===size && j>=i) continue;
          const b=target.bodies[j];
          if(a.asleep && b.asleep) continue;
          visit(a,b);
        }
      }
    }
  }
}
