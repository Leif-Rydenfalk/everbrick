// Run with node test/mechanics-zero-clip.mjs after installing the locked three dependency.
import assert from 'node:assert/strict';
import { Vector3, Quaternion, Euler, Scene, ShaderLib } from 'three';
import { Body, boxPts } from '../js/physics.js';
import { rng } from '../js/util.js';
import { solveLoose, solveRigVsRig, collide, resolveOBBContact } from '../js/contacts.js';
import {
  MechanismWorld, GearMesh, BACKLASH, SlipClutch24, WormGear,
  solveDifferential, rackTravel, pitchRadius, pistonPosition
} from '../js/mechanisms.js';
import { BrickFxEngine } from '../js/brick_fx.js';

const vec = (x=0,y=0,z=0) => new Vector3(x,y,z);
const brick = (x,y,z,half=[.5,.5,.5],m=1) => new Body(vec(x,y,z),m,half,boxPts(...half));
const near = (x,y,eps=1e-8) => assert.ok(Math.abs(x-y)<=eps, x+' != '+y+' +/- '+eps);
const metrics = {};
let nonFinite = 0;
function finite(array) {
  for (let k=0;k<array.length;k++) if (!Number.isFinite(array[k])) nonFinite++;
}
function checkPose(b) {
  for (const v of [b.p,b.q,b.v,b.w]) finite(v.toArray());
  near(b.q.length(),1);
}

// Independent oracle: project the eight actual corners, not the solver's
// support-radius calculation. Include pairs separated only on an edge axis.
function overlap(a,b) {
  const basis = [vec(1),vec(0,1),vec(0,0,1)];
  const axesA = basis.map(v=>v.clone().applyQuaternion(a.q));
  const axesB = basis.map(v=>v.clone().applyQuaternion(b.q));
  const axes = [...axesA,...axesB];
  for (const u of axesA) for (const v of axesB) axes.push(vec().crossVectors(u,v));
  const corners = box=>box.pts.map(v=>v.clone().applyQuaternion(box.q).add(box.p));
  const ca=corners(a), cb=corners(b);
  let min=Infinity, faces=Infinity;
  for (let k=0;k<axes.length;k++) {
    const n=axes[k];
    if (n.lengthSq()<1e-20) continue;
    n.normalize();
    const x=ca.map(v=>v.dot(n)), y=cb.map(v=>v.dot(n));
    min=Math.min(min,Math.max(...x)-Math.min(...y),Math.max(...y)-Math.min(...x));
    if (k===5) faces=min;
  }
  return {min,faces};
}
{
  const random=rng(12683);
  let edgeOnly=0, contacts=0;
  for (let i=0;i<500;i++) {
    const a=brick(0,0,0,[1.25,.25,.3]);
    const b=brick(random()*3-1.5,random()*2-1,random()*2-1,[1.1,.2,.4]);
    for (const box of [a,b]) box.q.setFromEuler(new Euler(random()*3,random()*3,random()*3));
    const {min,faces}=overlap(a,b);
    if (min<0 && faces>0) edgeOnly++;
    const hit=resolveOBBContact(a,b);
    assert.equal(hit,min>=0,'rotated OBB classification '+i);
    if (hit) {
      contacts++;
      assert.ok(overlap(a,b).min<.0002);
      near(a.v.lengthSq()+b.v.lengthSq()+a.w.lengthSq()+b.w.lengthSq(),0);
    }
    checkPose(a); checkPose(b);
  }
  assert.ok(edgeOnly>0 && contacts>0);
  metrics.oriented={pairs:500,contacts,edgeOnly};
}

// Two columns tested separately, with and without initial gaps. Check
// penetration EVERY tick, including the first landing and sleep transition.
function stack(gap) {
  const boxes=[brick(0,-.5,0,[8,.5,8],Infinity)];
  for (let i=0;i<20;i++) {
    const b=brick(0,.5+i*(1+gap),0);
    b.canSleep=true;
    boxes.push(b);
  }
  let maxPenetration=0, passes=0;
  const start=performance.now();
  for (let tick=0;tick<360;tick++) {
    for (let i=1;i<=20;i++) if (!boxes[i].asleep) boxes[i].v.y-=24/60;
    solveRigVsRig(boxes,1/60);
    for (let i=1;i<=20;i++) {
      const b=boxes[i], lower=boxes[i-1];
      checkPose(b);
      // A flat stack must remain flat for the measured Y intervals to be valid.
      near(b.q.angleTo(new Quaternion()),0,1e-6);
      near(b.p.x,0,1e-6); near(b.p.z,0,1e-6);
      maxPenetration=Math.max(maxPenetration,lower.p.y+1-b.p.y);
      if (b.p.y<=lower.p.y) passes++;
    }
  }
  const elapsedMs=performance.now()-start;
  const asleep=boxes.filter(b=>b.asleep).length;
  assert.ok(maxPenetration<.01,'stack penetration '+maxPenetration);
  assert.equal(passes,0);
  assert.equal(asleep,20,'stack sleepers');
  boxes.shift();
  const height=boxes.at(-1).p.y;
  for (let tick=0;tick<48;tick++) {
    for (const b of boxes) if (!b.asleep) b.v.y-=24/60;
    solveRigVsRig(boxes,1/60);
  }
  assert.ok(boxes.every(b=>!b.asleep) && boxes.at(-1).p.y<height-.01,
    'upper bricks must fall after the support is removed');
  return {gap,maxPenetration,passes,asleep,elapsedMs};
}
metrics.stack=[stack(0),stack(.001)];

{
  const shot=brick(-1,0,0,[.1,.1,.1]);
  const wall=brick(0,0,0,[.02,3,3],Infinity);
  shot.v.x=120;
  const hits=solveRigVsRig([{body:shot},{body:wall,kin:true}],1/60);
  assert.ok(hits>0 && shot.p.x<=-.119 && shot.v.x<=0);
  near(wall.p.lengthSq(),0);
  checkPose(shot);
  metrics.ccd={speed:120,wallThickness:.04,hits,x:shot.p.x,vx:shot.v.x,tunnels:0};

  const a=brick(-.4,.15,0),b=brick(.5,0,0);
  a.v.set(6,0,3);
  let events=0;
  assert.equal(collide(a,b,(p,speed,j)=>{
    assert.ok(speed>=6 && j>0 && Number.isFinite(p.x));
    events++;
  }),true);
  assert.equal(events,1);
  near(a.v.x+b.v.x,6);
  near(a.v.z+b.v.z,3);
  assert.ok(a.v.z<3 && b.v.z>0 && b.w.length()>0);
  assert.ok(Math.abs(b.v.z)<=b.mu*b.v.x+1e-6,'Coulomb cone');
}

// Exercise the same hook order as Game.update, including the real loose
// integrator, an already advanced rig, and the post-tower mesh write.
{
  const world={solid:()=>false};
  const game={world,rigs:[],loose:[],towers:[],brickFx:new BrickFxEngine(new Scene(),true)};
  game.mechanisms=new MechanismWorld(game);
  const shot=brick(-1,0,0,[.1,.1,.1]);
  shot.v.x=120;
  game.loose.push({b:shot});
  game.rigs.push({body:brick(0,0,0,[.02,2,2]),kin:true});
  const dt=1/60;
  let impacts=0;
  game.mechanisms.step(dt);
  solveLoose(game.loose,()=>impacts++);
  shot.step(dt,world,0);
  assert.ok(shot.p.x>0,'unconstrained integration must cross the thin rig');
  game.brickFx.step(dt,world);
  assert.ok(shot.p.x<-.119 && shot.v.x<=0 && impacts===1,'live CCD or callback');
  game.rigs.length=game.loose.length=0;
  const tower=brick(-1,1,0,[.45,.6,.5]);
  game.towers.push({b:tower,off:[vec()]});
  tower.v.x=120;
  world.solid=x=>x===0;
  game.mechanisms.step(dt);
  tower.p.addScaledVector(tower.v,dt);
  game.brickFx.step(dt,world);
  assert.ok(tower.p.x<=-.449 && tower.v.x<=0,'tower crossed voxel wall');
  game.towers.length=0;
  const sleeper=brick(0,.5,0);
  sleeper.canSleep=sleeper.asleep=true;
  game.loose.push({b:sleeper});
  world.solid=()=>false;
  for (let i=0;i<8;i++) {
    game.mechanisms.step(dt);
    solveLoose(game.loose);
    game.brickFx.step(dt,world);
  }
  assert.ok(!sleeper.asleep,'removed terrain must wake sleepers');
  game.mechanisms.dispose();
  metrics.live={impacts,shotX:shot.p.x,towerX:tower.p.x,woke:!sleeper.asleep};
}

{
  const dt=1/240;
  assert.deepEqual([8,12,16,20,24,36,40].map(pitchRadius),[.5,.75,1,1.25,1.5,2.25,2.5]);
  near(BACKLASH,Math.PI/120);
  for (const sign of [-1,1]) {
    const g=new GearMesh(8,24);
    g.a.angle=sign*.99*BACKLASH; g.step(dt);
    near(g.torqueA,0); near(g.b.omega,0);
    g.a.angle=sign*1.1*BACKLASH; g.step(dt);
    assert.ok(sign*g.torqueA<0 && sign*g.b.omega<0);
    near(g.torqueB/g.torqueA,3);
  }
  const gear=new GearMesh(8,24);
  gear.a.locked=true;
  gear.a.omega=6;
  for (let k=0;k<240;k++) gear.step(dt,0,.1);
  near(gear.b.omega,-2,1e-5);
  near(gear.torqueB,-.1,1e-5);
  near(gear.torqueB/gear.torqueA,3);
  near(gear.torqueA*gear.a.omega+gear.torqueB*gear.b.omega,0,1e-5);

  const clutch=new SlipClutch24();
  clutch.rim.locked=true;
  clutch.step(dt,3.1);
  assert.ok(!clutch.slipping);
  near(clutch.hub.omega,0);
  clutch.step(dt,4);
  near(clutch.torque,3.2);
  assert.ok(clutch.slipping && clutch.hub.omega>0);
  const worm=new WormGear();
  worm.input.omega=24; worm.step(dt);
  near(worm.output.omega,-1);
  const reverse=new WormGear();
  for (let k=0;k<120;k++) reverse.step(dt,0,k<60 ? 10 : -10);
  assert.equal(reverse.input.omega,0); assert.equal(reverse.input.angle,0);
  const carrier={omega:0,locked:true}, left={omega:1,locked:true}, right={omega:0,inertia:1};
  solveDifferential(carrier,left,right);
  assert.equal(right.omega,-1);
  const travel=rackTravel(8,Math.PI*2),stroke=pistonPosition(0)-pistonPosition(Math.PI);
  near(travel,Math.PI); near(stroke,1.5);
  metrics.mechanics={speedRatio:gear.a.omega/gear.b.omega,torqueRatio:gear.torqueB/gear.torqueA,
    backlashDeg:BACKLASH*180/Math.PI,slipNcm:clutch.torque,wormRatio:worm.input.omega/worm.output.omega,
    backdrive:reverse.input.omega,reversal:right.omega,travel,stroke};
}

{
  const game={loose:[],scene:new Scene()};
  const world=new MechanismWorld(game);
  const {gearTrain,linkage:d}=world.spawnPlazaShowcase(0,0,0);
  const a=gearTrain.bricks[3].body, b=gearTrain.bricks[4].body;
  const mesh=gearTrain.joints[4].mesh;
  let min=Infinity,max=-Infinity;
  for (let i=0;i<320;i++) {
    world.step(1/120);
    const y=d.piston.position.y;
    min=Math.min(min,y); max=Math.max(max,y);
    near(Math.hypot(d.crank.position.x,y-d.crank.position.y),2.5);
    near(rackTravel(8,d.pinion.rotation.z),2.5-y);
    near(d.left.omega+d.right.omega,2*d.carrier.omega);
  }
  near(max-min,1.5,.002);
  assert.ok(d.rack.parent===d.piston && d.worm.input.angle>0 && d.worm.output.angle<0);
  near(a.w.z,6,.05); near(b.w.z,-2,.05);
  const obstruction=brick(0,0,0,[.18,.18,.18]);
  obstruction.p.lerpVectors(a.p,b.p,.25);
  game.loose.push({b:obstruction});
  world.step(1/120);
  assert.ok(mesh.jammed);
  near(a.w.z,0); near(b.w.z,0);
  obstruction.p.copy(d.nip);
  world.step(1/120);
  assert.ok(d.clutch.slipping);
  near(Math.abs(d.clutch.torque),3.2); near(d.carrier.omega,0);
  game.loose.length=0;
  for (let i=0;i<240;i++) world.step(1/120);
  assert.ok(!mesh.jammed);
  near(a.w.z,6,.05); near(b.w.z,-2,.05);
  metrics.plaza={stroke:max-min,jammed:true,slipped:true,restarted:[a.w.z,b.w.z]};
  world.dispose();
}

function checkFX(fx) {
  for (const pool of [fx.smoke,fx.fire,fx.sparks,fx.debris]) {
    finite(pool.mesh.instanceMatrix.array);
    finite(pool.mesh.instanceColor.array);
    for (const k of ['px','py','pz','rx','ry','rz','vx','vy','vz']) finite(pool[k]);
  }
  finite(fx.smoke.mesh.geometry.attributes.blastCore.array);
}

function effects() {
  const pos=vec(0,.1,0), dt=1/60;
  const world={solid:(x,y)=>y<0};
  const scene=new Scene(), fx=new BrickFxEngine(scene,true);
  const shader={...ShaderLib.standard};
  fx.smoke.mesh.material.onBeforeCompile(shader);
  assert.ok(shader.vertexShader.includes('attribute vec4 blastCore'));
  assert.ok(shader.fragmentShader.includes('float smokeRadiance') && shader.fragmentShader.includes('smokeRim'));
  assert.equal(scene.children.filter(o=>o.isInstancedMesh).length,4);
  fx.emitLegoExplosion(pos,4,1);
  fx.step(dt,world);
  const firstRadius=fx.sparks.px[0], core=fx.smoke.mesh.geometry.attributes.blastCore;
  const hot=core.getW(0);
  for (let k=0;k<6;k++) fx.step(dt,world);
  assert.ok(fx.sparks.px[0]>firstRadius && hot>core.getW(0));
  const front=fx.stats.shockwaveStuds, dust=fx.stats.dustStuds;
  assert.ok(front>0 && dust>0);
  for (let k=0;k<105;k++) fx.step(dt,world);
  near(core.getW(0),0);
  fx.emitCrashSparks(pos,18);
  for (let k=0;k<6;k++) fx.step(dt,world);
  assert.ok(fx.stats.shockwaveStuds>0 && fx.stats.dustStuds>0);
  checkFX(fx);
  const fragments=new BrickFxEngine(new Scene(),true), b=fragments.debris;
  fragments.emitDetachedBrick(vec(0,3,0),vec(1,-20,0),0xff5533);
  let bounced=false;
  for (let i=0;i<2100;i++) {
    fragments.step(dt,world);
    if (b.vy[0]>0) bounced=true;
    assert.equal(b.alive[0],1);
  }
  assert.ok(bounced && b.asleep[0] && b.py[0]>=.55);
  const restY=b.py[0], cap=b.cap;
  for (let i=0;i<cap;i++) fragments.emitDetachedBrick(vec(i*2,4,1),vec(),0xffffff);
  fragments.step(dt,world);
  assert.equal(b.mesh.count,cap+1);
  near(b.py[0],restY);
  for (let i=0;i<10;i++) fragments.step(dt,{solid:()=>false});
  assert.ok(!b.asleep[0] && b.py[0]<restY);
  checkFX(fragments);
  metrics.fx={front,dust,bounced,restY,retained:cap+1,step:[]};
  // Time the whole public step, excluding emission and test assertions.
  // Three equal mobile workloads with separate pools and a warm-up period.
  for (let trial=0;trial<3;trial++) {
    const engine=new BrickFxEngine(new Scene(),true), times=[];
    let peak=0;
    for (let i=0;i<840;i++) {
      if (!(i%120)) {
        for (let k=0;k<3;k++) engine.emitLegoExplosion(pos,4,1);
        engine.emitCrashSparks(pos,18);
      }
      const start=performance.now();
      engine.step(dt,world);
      const elapsed=performance.now()-start;
      if (i>=240) times.push(elapsed);
      peak=Math.max(peak,engine.stats.active);
    }
    checkFX(engine);
    times.sort((a,b)=>a-b);
    const mean=times.reduce((a,b)=>a+b)/times.length;
    metrics.fx.step.push({frames:times.length,peak,mean,p50:times[300],p95:times[570],max:times.at(-1)});
  }
}
const random=Math.random;
try { Math.random=rng(6006); effects(); } finally { Math.random=random; }
metrics.nonFinite=nonFinite;
console.log(JSON.stringify(metrics,null,2));
assert.equal(nonFinite,0);
const trials=metrics.fx.step.map(t=>t.mean).sort((a,b)=>a-b);
assert.ok(trials[1]<1,'median trial mean step must be below 1 ms, measured '+trials[1]);
console.log('PASS mechanics-zero-clip');
