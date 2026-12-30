// foreman/win-3939 • share simulation events with the sound and particle systems.
import { play, landscape, canPlay } from './audio.js';

function bearing(cam, at, distance) {
  const right = cam.matrixWorld.elements, p = cam.position;
  const dot = (at.x-p.x)*right[0] + (at.y-p.y)*right[1] + (at.z-p.z)*right[2];
  return Math.max(-1,Math.min(1,dot / Math.max(2,distance)));
}

// Skip the endpoints to avoid mistaking the source brick for a wall.
// Bound sampling so even a large collapse has predictable cost.
function obstructed(game, at, distance) {
  if (distance < 4 || !game.world?.solidAt) return false;
  const p = game.view.cam.position;
  const steps = Math.min(20, Math.ceil(distance));
  for (let i=2; i<steps-1; i++) {
    const t=i/steps;
    if (game.world.solidAt(p.x+(at.x-p.x)*t,p.y+(at.y-p.y)*t,p.z+(at.z-p.z)*t)) return true;
  }
  return false;
}

export function spatial(game, n, at, level = 1) {
  if (!canPlay(n)) return;
  if (!at) return play(n, level);
  const cam = game.view.cam, d = at.distanceTo(cam.position);
  const gain = level / (1 + d*d/900);
  if (gain < .02) return;
  const blocked = obstructed(game, at, d);
  play(n, gain * (blocked ? .45 : 1), bearing(cam,at,d), blocked);
}

// One moving emitter for the most audible vehicle. Its relative velocity
// controls the pitch as it approaches and recedes. Ignore the player's rig.
export function passingVehicle(game) {
  if (!game.rigs?.length) return;
  const cam = game.view.cam, pos = cam.position, P = game.player;
  let best = 0, source, speed;
  for (const rig of game.rigs) {
    if (!rig.alive || rig === P.rig) continue;
    const d2 = rig.body.p.distanceToSquared(pos);
    if (d2 > 80*80) continue;
    const v = rig.body.v.length();
    if (v < 1) continue;
    const gain = Math.min(1,v/14) / (1 + d2/225);
    if (gain > best) { best=gain; source=rig.body; speed=v; }
  }
  if (!source) return;
  const {p,v} = source, distance = p.distanceTo(pos);
  const closing = ((pos.x-p.x)*(v.x-P.vel.x) + (pos.y-p.y)*(v.y-P.vel.y)
    + (pos.z-p.z)*(v.z-P.vel.z)) / Math.max(1,distance);
  const shift = 1 / (1 - Math.max(-.22, Math.min(.22, closing/180)));
  const blocked = obstructed(game,p,distance);
  return {pan:bearing(cam,p,distance), level:best*(blocked ? .10 : .36),
    hz:(135 + 11*Math.min(50,speed))*shift*(blocked ? .55 : 1)};
}

// The contact solver reuses a temporary vector. Copy only the strongest
// perceived hit per simulation step so a large pile cannot bury nearby taps.
export function impactMixer(game, cue = 'clack') {
  let best = 0, power = 0;
  const point = game.view.cam.position.clone();
  function offer(at, energy) {
    const score = energy / (1 + at.distanceToSquared(game.view.cam.position) / 900);
    if (score <= Math.max(.02,best)) return;
    best = score;
    power = energy;
    point.copy(at);
  }
  return {
    offer,
    contact(at, speed, impulse) {
      offer(at, Math.min(1, Math.sqrt(speed * impulse) / 9));
    },
    flush() {
      if (best) spatial(game, cue, point, power);
      best = 0;
    }
  };
}

export function soundscape(game, ID, SEA, H, shapes) {
  const P = game.player, W = game.world, p = P.pos, rig = P.rig;
  const moving = !P.dead && !rig && !game.building;
  const stride = Math.floor(P.man.ph / Math.PI + .5);
  const step = game.stride !== undefined && game.stride !== stride;
  game.stride = stride;
  const speed = Math.hypot(P.vel.x, P.vel.z);
  const swim = moving && !!P.swim;
  const entry = swim && game.swimming === false;
  game.swimming = swim;
  const landing = P.ground && !game.onFloor && P.fell > 5;
  game.onFloor = P.ground;
  if (entry || (swim && !game.wet && step && speed > 1)) {
    play('splash', entry ? 1 : .35);
    game.fx.burst(p, entry ? 12 : 4, 0x9fe5fa, entry ? 6 : 3, .36, 0, .16, 15);
  } else if (moving && P.ground && !swim && (landing || (step && speed > .6))) {
    let ground = W.get(Math.floor(p.x),Math.floor((p.y-.04)/H),Math.floor(p.z));
    if (shapes) for (const [material, variants] of shapes) {
      if (variants.includes(ground)) { ground = material; break; }
    }
    const soft = ground === ID.fern || ground === ID.moss || ground === ID.ash || ground === ID.moonDust || ground === ID.meadow || ground === ID.earth || ground === ID.sand || ground === ID.snow;
    const wood = ground === ID.timber || ground === ID.plank || ground === ID.pine;
    const side = stride % 2 ? -.13 : .13;
    play(soft ? 'soft' : wood ? 'wood' : 'step', landing ? 1.35 : Math.min(1,speed/12+.18), side);
    if (soft && (landing || speed > 12))
      game.fx.burst(p, landing ? 6 : 2, ground === ID.snow ? 0xf3f6f7 : 0xcfc7b4, 2, .28, 0, .18, 5);
  }
  if (game.time < (game.nextSound || 0)) return;
  game.nextSound = game.time + .1;
  let city = 0, shore = 0;
  for (const npc of game.people) {
    if (!npc.hidden && !npc.out) city += Math.max(0,1-p.distanceTo(npc.pos)/46)*.26;
  }
  if (Math.abs(p.y-SEA*H) < 14) {
    for (const r of [0,5,12,22]) {
      if (W.water(p.x+r,SEA*H,p.z) || W.water(p.x-r,SEA*H,p.z) ||
          W.water(p.x,SEA*H,p.z+r) || W.water(p.x,SEA*H,p.z-r)) {
        shore = (1-r/28)*(1-Math.abs(p.y-SEA*H)/14);
        break;
      }
    }
  }
  const jet = moving && !P.ground && P.gs?.lift > 0 && game.input?.jump && P.fuel > 0;
  landscape({ jet, passing: passingVehicle(game), rig: !P.dead && !game.building && rig?.alive ? rig : null,
    speed: P.dead || game.building ? 0 : P.vel.length(), wet: game.wet, shore,
    city: Math.min(city,1), cover: game.dark || 0, vacuum: game.th.air === 0 || p.y > 155 });
}
