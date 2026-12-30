import {pairs} from '../js/broadphase.js';
import assert from 'node:assert/strict';
const items=Array.from({length:620},(_,i)=>({b:{
  p:{x:i%31*2-30,y:(i*17)%7,z:Math.floor(i/31)*2-20},
  rad:[.5,.9,1.72,1.72,2.1,4.2][i%6],asleep:i%5===0,i
}}));
const key=(a,b)=>Math.min(a.i,b.i)*items.length+Math.max(a.i,b.i);
const seen=new Set();
pairs(items,(a,b)=>{
  assert(a!==b && (!a.asleep || !b.asleep));
  assert(!seen.has(key(a,b)));
  seen.add(key(a,b));
});
let overlaps=0;
for(const {b:a} of items) for(const {b} of items) {
  if(a.i>=b.i || a.asleep && b.asleep) continue;
  if(Math.hypot(a.p.x-b.p.x,a.p.y-b.p.y,a.p.z-b.p.z)<a.rad+b.rad) {
    overlaps++;assert(seen.has(key(a,b)));
  }
}
for(const {b} of items) b.asleep=true;
pairs(items,()=>assert.fail('sleeping pair'));
console.log({candidates:seen.size,overlaps,allPairs:items.length*(items.length-1)/2});
