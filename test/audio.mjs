// foreman/win-3939 • isolated graph contract. Browser playback is a separate check.
import assert from 'node:assert/strict';
import { initAudio, fitBrick, play, setMuted, pauseAudio, landscape } from '../js/audio.js';

const delays=[];
let clock, visibility, sources = [], gains = [], filters = [], pans = [];
const param = () => ({
  value: 0,
  setValueAtTime(v,t) { assert.ok(Number.isFinite(v) && t >= 0); this.value = v; },
  setTargetAtTime(v,t,k) { assert.ok(k > 0); this.setValueAtTime(v,t); },
  linearRampToValueAtTime(v,t) { this.setValueAtTime(v,t); },
  exponentialRampToValueAtTime(v,t) { assert.ok(v > 0 && this.value > 0); this.setValueAtTime(v,t); }
});
class Node {
  connect(dest) { assert.ok(dest instanceof Node); return dest; }
  start(t=0,offset=0) { assert.ok(!this.buffer || offset < this.buffer.duration); this.at=t; }
  stop(t) { assert.ok(t > this.at); this.end=t; }
}
class Context {
  currentTime = 0;
  destination = new Node();
  sampleRate = 44100;
  constructor() { clock = this; }
  createDelay(max) { const delayTime=param(); delays.push(delayTime); return Object.assign(new Node(),{delayTime}); }
  createGain() { const gain=param(); gains.push(gain); return Object.assign(new Node(),{gain}); }
  createDynamicsCompressor() { return new Node(); }
  createBuffer(n,len,rate) { return {duration:len/rate,getChannelData:()=>new Float32Array(len)}; }
  createBufferSource() { const source=new Node(); sources.push(source); return source; }
  createBiquadFilter() { const frequency=param(); filters.push(frequency); return Object.assign(new Node(),{frequency,Q:param()}); }
  createStereoPanner() { const pan=param(); pans.push(pan); return Object.assign(new Node(),{pan}); }
  createOscillator() { return Object.assign(new Node(),{frequency:param()}); }
}
globalThis.document = { hidden:false, addEventListener(name,fn){ if(name==='visibilitychange') visibility=fn; } };
globalThis.window = { AudioContext:class {constructor(){throw new Error('device unavailable');}} };
assert.doesNotThrow(initAudio);
assert.equal(sources.length,0);
window.AudioContext=Context;
play('click');
assert.equal(sources.length,0);
initAudio();
const master=gains[1], loops=sources.length;
assert.ok(loops > 0);
const names='click snap pick clack fall step soft wood splash shot big boom jump talk win no hurt'.split(' ');
for (const name of names) {
  const count=sources.length;
  play(name,1,-.8);
  assert.ok(sources.length>count,name);
  const added=sources.slice(count);
  assert.ok(added.every(s=>s.end>s.at && s.end-clock.currentTime<2));
  play(name);
  assert.equal(sources.length,count+added.length);
  for (const s of added) s.onended();
  clock.currentTime+=2;
}
assert.ok(pans.some(p=>p.value===-.8));
const scene={speed:12,shore:1,city:1,cover:0,wet:false,rig:{ctl:{thr:1},flying:true}};
landscape(scene);
assert.ok(gains.slice(2,7).every(g=>g.value>0));
clock.currentTime+=1;
landscape({...scene,wet:true,rig:null});
assert.equal(filters[0].value,670);
assert.ok(gains.slice(2,7).every(g=>g.value===0));
assert.ok(gains[7].value>0);
assert.equal(gains[8].value,0);
setMuted(true);
assert.equal(master.value,0);
const count=sources.length;
play('boom');
assert.equal(sources.length,count);
pauseAudio(true); setMuted(false);
assert.equal(master.value,0);
pauseAudio(false);
assert.ok(master.value>0);
document.hidden=true; visibility(); assert.equal(master.value,0);
document.hidden=false; visibility();
const {spatial, soundscape, impactMixer, passingVehicle} = await import('../js/foley.js');
const pos={x:0,y:36,z:0,distanceTo:()=>4};
const player={pos,vel:{x:14,z:0,length:()=>14},ground:true,man:{ph:1.45}};
let bursts=0, ground=1;
const game={player,time:1,people:[{pos}],world:{get:()=>ground,water:()=>true},
  th:{air:1},fx:{burst(){bursts++;}},view:{cam:{position:pos,matrixWorld:{elements:[1,0,0]}}}};
function tick(expected) {
  game.time+=.2; clock.currentTime+=.2;
  const before=sources.length;
  soundscape(game,{meadow:1,plank:2},30,1.2);
  assert.equal(sources.length-before,expected);
  for(const s of sources.slice(before)) s.onended();
}
tick(0);
assert.ok(gains[4].value>0 && gains[6].value>0);
player.man.ph=1.6; tick(2); assert.equal(bursts,1);
tick(0);
ground=2; player.man.ph+=Math.PI; tick(2); assert.equal(bursts,1);
player.ground=false; player.man.ph+=Math.PI; tick(0);
player.ground=true; player.fell=9; tick(2);
player.swim=true; tick(7); assert.equal(bursts,2);
tick(0);
game.building={}; player.man.ph+=Math.PI; tick(0);
spatial(game,'click',{x:-4,y:36,z:0,distanceTo:()=>4});
assert.equal(pans.at(-1).value,-1);
for(const s of sources.slice(-2)) s.onended();
// Reject distant taps and preserve the coordinates of the loudest contact
// even when the solver mutates its temporary vector before the mix flush.
const vector = x => ({
  x,y:0,z:0,clone(){return vector(this.x);},copy(v){this.x=v.x;return this;},
  distanceTo(v){return Math.abs(this.x-v.x);},
  distanceToSquared(v){return (this.x-v.x)**2;}
});
game.view.cam.position=vector(0);
const mixer=impactMixer(game), at=vector(-5);
const prior=sources.length;
mixer.contact(at,8,7);
at.x=500; mixer.contact(at,16,14);
mixer.flush(); mixer.flush();
assert.equal(sources.length-prior,2);
assert.equal(pans.at(-2).value,-1);
for(const s of sources.slice(prior)) s.onended();
// A collapse arrives in solver order, with distant landings first.
let rays=0;
game.world.solidAt=()=>{rays++;return false;};
const falls=impactMixer(game,'fall');
function collapse() {
  rays=0;
  for(let i=0;i<256;i++) falls.offer(vector(-60),1);
  falls.offer(vector(10),.8);
  falls.flush();
  return rays;
}
clock.currentTime+=.25;
const startPile=sources.length;
const queries=collapse();
console.log('pile',queries,'wall samples, pan',pans.at(-3).value);
assert.equal(sources.length-startPile,3);
assert.equal(pans.at(-3).value,1);
assert.equal(queries,7);
assert.equal(collapse(),0,'cooldown skips occlusion');
clock.currentTime+=.25;
setMuted(true);
assert.equal(collapse(),0,'muted piles skip occlusion');
setMuted(false);
falls.flush();
assert.equal(sources.length-startPile,3,'no stale landing after unmute');
for(const s of sources.slice(startPile)) s.onended();
game.building=null; player.swim=false; player.fell=0;
player.man.ph+=Math.PI; ground=37;
clock.currentTime+=.25; game.time+=.25;
soundscape(game,{meadow:1},30,1.2,new Map([[1,[1,37]]]));
assert.equal(bursts,3,'grass slopes retain soft footsteps');
for(const s of sources.slice(-2)) s.onended();
clock.currentTime+=.25;
landscape({...scene,jet:true,rig:{grounded:2,s:{engines:[],wheels:[{},{}]}}});
assert.equal(gains[8].value,0,'unpowered cart has no exhaust');
assert.ok(gains[9].value>0 && gains[10].value>0);
clock.currentTime+=.25;
landscape({...scene,rig:{sub:.65,s:{engines:[{}]}}});
assert.equal(gains[9].value,0);
assert.equal(gains[10].value,0);
assert.ok(gains[11].value>0);
assert.deepEqual(delays.map(d=>d.value),[.031,.049,.083]);
const car = {alive:true,body:{p:vector(-12),v:{x:18,y:0,z:0,length:()=>18}}};
game.rigs=[car];
player.vel.x=0; player.vel.y=0;
const approach=passingVehicle(game);
car.body.p.x=12;
const departing=passingVehicle(game);
assert.equal(approach.pan,-1);
assert.equal(departing.pan,1);
assert.ok(approach.hz>departing.hz);
let probes=0;
game.world.solidAt=(x)=>{probes++; return x>5 && x<7;};
const behindWall=passingVehicle(game);
assert.ok(behindWall.level<departing.level && behindWall.hz<departing.hz);
assert.ok(probes>0 && probes<=20);
player.rig=car;
assert.equal(passingVehicle(game),undefined);
player.rig=null; car.body.p.x=100;
assert.equal(passingVehicle(game),undefined);
clock.currentTime+=.25;
landscape({...scene,passing:approach,cover:.8});
assert.equal(gains[14].value,.8);
assert.ok(gains[12].value>0);
assert.equal(pans[10].value,-1);
clock.currentTime+=.25;
landscape({...scene,passing:approach,vacuum:true,cover:1});
assert.equal(gains[12].value,0);
assert.equal(gains[14].value,0);
const benchStart=sources.length;
fitBrick(1);
const small=filters.at(-2).value;
fitBrick(64,true);
assert.ok(filters.at(-2).value<small*.55);
assert.equal(pans.at(-4).value,-.37);
assert.equal(pans.at(-1).value,.37);
assert.ok(sources.at(-3).at>sources.at(-6).at);
fitBrick(8,false,true);
assert.equal(sources.length-benchStart,12);
assert.equal(filters.at(-1).value,5500);
setMuted(true); fitBrick(8); setMuted(false);
assert.equal(sources.length-benchStart,12);
for(const s of sources.slice(benchStart)) s.onended();
const beforeStorm=sources.length;
for(let i=0;i<80;i++){ clock.currentTime+=.05; play('boom'); }
assert.equal(sources.length-beforeStorm,48);
console.log(names.length,'cues, stereo, wet mix, engine cutoff, mute, pause, visibility and stride, landing, spray, shore, city, Doppler, occlusion, reflections, workbench fit/release and voice cap passed');
