import {engine} from './kernel.js';
const uint=n=>Number.isInteger(n) && n>=0 && n<=0xffffffff;
export class Replica {
  constructor(owner,count,apply) {
    this.owner=owner; this.count=count; this.apply=apply;
    this.clock=0; this.cells=new Map();
  }
  write(x,y,z,id) {
    const row=[x,y,z,id,this.clock+1,this.owner];
    return this.accept(row,true) ? row : null;
  }
  accept(row,local=false) {
    if(!Array.isArray(row) || row.length!==6) return false;
    const [x,y,z,id,t,owner]=row;
    if(!Number.isInteger(x)||!Number.isInteger(z)||Math.abs(x)>500000||Math.abs(z)>500000 ||
       !uint(y)||y>=100 || !uint(id) || !uint(t) || !uint(owner)) return false;
    const i=y*256+(z&15)*16+(x&15);
    if(engine.edit(0,1,i,id,this.count)!==1) return false;
    const key=x+','+y+','+z, prior=this.cells.get(key);
    // Deterministic final tie-break for an accidental identical tab stamp.
    const tied=prior && t===prior[4] && owner===prior[5];
    if(tied ? id<=prior[3] : !engine.newer(t,owner,prior?.[4]||0,prior?.[5]||0)) return false;
    this.clock=Math.max(this.clock,t);
    this.cells.set(key,row);
    if(!local) this.apply(x,y,z,id,i);
    return true;
  }
}
