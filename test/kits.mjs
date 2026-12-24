import {KITS,makeKit} from '../js/kits.js'; import {train,judge,stats,connected,overlap} from '../js/rules.js'; import {buildGeometry} from '../js/parts.js';
const m=train(); console.log('kits',m.kits,'parts',m.total,'held-out',(m.hit/m.tested*100).toFixed(1)+'%');
for(const id in KITS){const k=makeKit(id,55);const want=k.parts.map(p=>p.fn);const con=connected(k.parts).size;let ov=[];k.parts.forEach((a,i)=>k.parts.forEach((b,j)=>{if(j>i&&overlap(a,b))ov.push(a.id+'/'+b.id)}));
judge(k.parts);const miss=k.parts.map((p,i)=>p.fn!==want[i]?p.id+':'+want[i]+'>'+p.fn:0).filter(Boolean);const s=stats(k.parts);
console.log(id.padEnd(9),'n',k.parts.length,'con',con,'m',s.mass.toFixed(0),'acc',s.acc.toFixed(0),'lift',s.liftR.toFixed(2),'wing',s.wingR.toFixed(2),'whl',s.wheels.length,'gun',s.guns.map(g=>g.dmg.toFixed(0)).join(),'boat',s.boat, 'tri',buildGeometry(k.parts).attributes.position.count/3|0, ov.join(' ')?'OV '+ov.join(' '):'',miss.join(' '))}
