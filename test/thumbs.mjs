import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import assert from 'node:assert/strict';

// Exercise the actual game handlers with WebKit losing pointer capture.
const source=readFileSync(new URL('../js/main.js',import.meta.url),'utf8');
const handlers=source.slice(source.indexOf('const T = new Map()'),source.indexOf("  $('out').addEventListener"));
assert.ok(handlers.includes("c.addEventListener('touchstart'"));
function element(k) {
  return Object.assign(new EventTarget(),{dataset:{k},hidden:true,
    classList:{add(){},remove(){}},style:{},firstElementChild:{style:{}},
    setPointerCapture(){throw Error('capture unavailable')}});
}
const win=element(),c=element(),fire=element('fire'),alt=element('alt'),stick=element();
const I={fire:0,alt:0},P={yaw:0,pitch:0};
const document=Object.assign(element(),{querySelectorAll:s=>s.includes('button')?[fire,alt]:[]});
const context={window:win,document,addEventListener:win.addEventListener.bind(win),
  paused:false,labOpen:false,wardrobeOpen:false,invOpen:false,
  $:id=>id==='c'?c:stick,I,P,bench:{},started:true,map:false,g:{on(){}},
  down:new Set(),axes(){I.x=I.z=0},touchOn(){},innerWidth:1024,innerHeight:768,
  clamp:(v,a,b)=>Math.max(a,Math.min(v,b))};
runInNewContext(handlers+'}',context);
const send=(to,type,id,x=0,y=0)=>to.dispatchEvent(Object.assign(new Event(type),{
  pointerId:id,clientX:x,clientY:y,changedTouches:[{identifier:id,clientX:x,clientY:y}]}));
send(c,'touchstart',1,100,500);
send(c,'touchmove',1,100,420);
send(fire,'pointerdown',2,800,400);
send(alt,'pointerdown',3);
send(win,'pointermove',2,850,400);
send(win,'pointerup',2);
send(win,'pointercancel',3);
assert.deepEqual([I.fire,I.alt,I.z,I.run,P.yaw],[0,0,1,true,-.325]);
send(c,'touchcancel',1);
assert.equal(I.z,0);
send(fire,'pointerdown',4);
send(fire,'pointerdown',5);
send(win,'pointerup',4);
assert.equal(I.fire,1);
send(fire,'lostpointercapture',5);
assert.equal(I.fire,0);
send(alt,'pointerdown',6);
send(win,'pagehide',6);
assert.equal(I.alt,0);
for(const flag of ['paused','labOpen','invOpen','wardrobeOpen','map']) {
  context[flag]=true;
  send(fire,'pointerdown',7);
  assert.equal(I.fire,0,flag);
  context[flag]=false;
}
send(c,'touchstart',10,100,500);
send(c,'touchmove',10,100,420);
send(c,'touchstart',8,600,300);
send(c,'touchstart',9,720,300);
send(c,'touchmove',9,770,300);
assert.equal(P.camZoom,-2.75);
assert.equal(I.z,1);
send(c,'touchmove',10,180,500);
assert.deepEqual([I.x,I.z+0],[1,0]);
assert.equal(P.yaw,-.325);
send(c,'touchcancel',9);
send(c,'touchmove',8,650,300);
assert.equal(P.yaw,-.65);
send(c,'touchcancel',10);
assert.equal(I.run,false);
send(c,'touchend',8);
console.log('thumbs passed');
