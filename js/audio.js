// Everbrick • foreman/win-3939. One graph per page, unlocked by Start.
let ctx, bus, strikes, muffled, reflections, master, air, noise, beds, motor, paused = false;
export let muted = false;
const last = new Map(), voices = new Set();
const unit = x => Math.max(0, Math.min(1, x));
const random = (lo, hi) => lo + Math.random() * (hi - lo);
const target = (param, value, time = .08) => param.setTargetAtTime(value, ctx.currentTime, time);

function volume() {
  if (master) target(master.gain, muted || paused || document.hidden ? 0 : .65, .012);
}
export function setMuted(value) { muted = !!value; volume(); }
export function pauseAudio(value) { paused = value; volume(); }

function filter(type, hz, q) {
  const f = ctx.createBiquadFilter();
  f.type = type;
  f.frequency.value = hz;
  f.Q.value = q;
  return f;
}
function stereo(pan, destination = bus) {
  if (!ctx.createStereoPanner) return destination;
  const p = ctx.createStereoPanner();
  p.pan.value = Math.max(-1, Math.min(1, pan));
  p.connect(destination);
  return p;
}
function bed(hz, q, pan) {
  const source = ctx.createBufferSource(), gain = ctx.createGain();
  const band = filter('bandpass', hz, q);
  gain.gain.value = 0;
  source.buffer = noise;
  source.loop = true;
  const position = stereo(pan);
  source.connect(band).connect(gain).connect(position);
  source.start(0, random(0, noise.duration));
  return { gain: gain.gain, hz: band.frequency, pan: position.pan };
}
export function initAudio() {
  if (ctx) { ctx.resume?.().catch(() => {}); return; }
  const Audio = window.AudioContext || window.webkitAudioContext;
  if (!Audio) return;
  try {
    ctx = new Audio();
    buildGraph();
  } catch (error) {
    // The browser may have exhausted its hardware contexts. Start still works.
    ctx?.close?.().catch(() => {});
    ctx = master = null;
    console.warn('Everbrick audio unavailable',error.name);
  }
}
function buildGraph() {
  bus = ctx.createGain();
  air = filter('lowpass', 18000, -.5);
  master = ctx.createGain();
  master.gain.value = 0;
  bus.connect(air).connect(ctx.createDynamicsCompressor()).connect(master).connect(ctx.destination);
  noise = ctx.createBuffer(1, ctx.sampleRate * 4, ctx.sampleRate);
  const data = noise.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = random(-1, 1);
  beds = {
    gust: bed(320, .65, -.55), leaves: bed(2100, .8, .55),
    swell: bed(560, .55, -.4), foam: bed(3500, .8, .45),
    traffic: bed(150, .85, 0), bubbles: bed(250, 1.8, .1),
    exhaust: bed(180, 1.2, 0), jet: bed(1350, .54, 0),
    tyres: bed(840, .54, -.18), wake: bed(2100, .48, .18),
    passing: bed(240, 2.4, 0)
  };
  // Shared early reflections. Only transient effects feed this path.
  // Three slightly staggered taps keep a cave distinct from an open street.
  strikes = ctx.createGain();
  strikes.connect(bus);
  muffled = filter('lowpass', 990, -.5);
  muffled.connect(strikes);
  reflections = ctx.createGain();
  reflections.gain.value = 0;
  strikes.connect(filter('lowpass', 2850, -.5)).connect(reflections);
  for (const [seconds,level,side] of [[.031,.22,-.62],[.049,.16,.58],[.083,.095,-.17]]) {
    const delay = ctx.createDelay(.1), gain = ctx.createGain();
    delay.delayTime.value = seconds;
    gain.gain.value = level;
    reflections.connect(delay).connect(gain).connect(stereo(side));
  }
  document.addEventListener('visibilitychange', volume);
  volume();
}

// Very short filtered excitation and inharmonic shell resonances. Each strike
// shares one envelope and stereo position, including the delayed rebound.
function strike(at, pan, level, duration, hz, q, modes = [], blocked = false) {
  if (voices.size >= 48 || level < .001) return;
  const env = ctx.createGain(), end = at + duration;
  env.gain.setValueAtTime(0, at);
  env.gain.linearRampToValueAtTime(level, at + .0015);
  env.gain.exponentialRampToValueAtTime(.00001, end);
  env.connect(stereo(pan, blocked ? muffled : strikes));
  const source = ctx.createBufferSource();
  source.buffer = noise;
  source.connect(filter('bandpass', hz, q)).connect(env);
  source.onended = () => voices.delete(source);
  voices.add(source);
  source.start(at, random(0, noise.duration - duration));
  source.stop(end);
  for (const [freq, strength] of modes) {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.frequency.value = freq;
    g.gain.value = strength;
    o.connect(g).connect(env);
    o.start(at);
    o.stop(end);
  }
}
// Workbench volume is measured in single-stud bricks. More plastic lowers
// the shell resonance. A mirrored pair seats in two separate hand motions.
export function fitBrick(volume, paired = false, release = false) {
  if (!ctx || muted || paused || document.hidden) return;
  const weight = unit(Math.log2(1 + Math.max(0,volume))/6);
  const f = random(1160,1270) * (1 - .66*weight);
  const level = .28 + .21*weight;
  const now = ctx.currentTime;
  const count = paired ? 2 : 1;
  for (let i=0; i<count; i++) {
    const t = now + .039*i, side = paired ? (i ? .37 : -.37) : 0;
    const shell = f*(1+i*.047);
    if (release) {
      strike(t,side,.15,.083,2100,1.6);
      strike(t+.026,side,level,.06,3.8*shell,1,[[shell*1.35,.27],[shell*2.7,.16]]);
      strike(t+.045,side,.17,.035,5500,1.3);
    } else {
      strike(t,side,.23,.031,4300,1.8);
      strike(t+.011,side,level,.061+.052*weight,3.1*shell,1.2,
        [[shell,.4],[shell*2.14,.18],[shell*3.58,.12]]);
      strike(t+.016,side,.16+.15*weight,.095,380,.7,[[165+shell*.09,.3]]);
    }
  }
}

export function canPlay(name) {
  return !!ctx && !muted && !paused && !document.hidden && voices.size < 48 &&
    ctx.currentTime - (last.get(name) ?? -Infinity) >= .035;
}

export function play(name, vol = 1, pan = 0, blocked = false) {
  if (vol < .02 || !canPlay(name)) return;
  const now = ctx.currentTime;
  last.set(name, now);
  const r = random(.91, 1.09);
  const hit = (delay, level, length, hz, q = .8, modes, offset = 0) =>
    strike(now + delay, pan + offset, vol * level, length, hz, q, modes, blocked);
  const shell = (delay, level, size = 1, offset = 0) => {
    const f = 810 * r * size;
    hit(delay, level, .071 / size, f * 4.3, 1.3, [[f,.36],[f*2.32,.19],[f*3.71,.12]], offset);
  };
  switch (name) {
    case 'click': shell(0,.27,1.52); shell(.013,.48,.92); break;
    case 'pick': shell(0,.24,1.32); shell(.026,.12,1.8); break;
    case 'clack':
      shell(0,.39,1.27);
      shell(random(.003,.009),.3,.73,.045);
      break;
    case 'fall': shell(0,.52,.78); shell(.055,.19,1.12,.08); shell(.085,.08,1.18,.12); break;
    case 'snap':
      hit(0,.52,.065,4300); shell(.008,.44,.74);
      for (let i=0; i<4; i++) shell(.04 + i*random(.024,.043),.26/(1+i),random(.8,1.7),random(-.32,.32));
      break;
    case 'step': shell(0,.31,.59); shell(.038,.14,.95); break;
    case 'wood': hit(0,.45,.14,930,1,[[268*r,.42],[617*r,.22]]); shell(.031,.12); break;
    case 'soft': hit(0,.43,.14,420); hit(.024,.16,.17,3150); break;
    case 'splash': hit(0,.64,.31,510); hit(.034,.32,.45,2400);
      for (let i=0; i<5; i++) hit(random(.05,.26),.16,.09,random(900,4800),2,[],random(-.42,.42));
      break;
    case 'jump': hit(0,.28,.11,850); shell(.018,.19,.84); break;
    case 'talk': hit(0,.21,.17,580,3); hit(.086,.17,.16,1250,3); break;
    case 'no': case 'hurt': hit(0,.55,.18,310,1,[[145*r,.37]]); shell(.026,.25,.68); break;
    case 'win': [1,.79,1.28,1.54].forEach((size,i) => shell(i*.072,.31,size,i*.15-.22)); break;
    case 'shot': hit(0,.72,.098,3400); hit(.009,.8,.24,210,1,[[138*r,.34]]); break;
    case 'big': case 'boom': {
      const blast = name === 'boom';
      hit(0,.95,.12,2400); hit(.008,1.3,blast ? 1.25 : .45,115,.65,[[63*r,.33],[102*r,.19]]);
      hit(.036,.83,blast ? 1.7 : .54,450);
      for (let i=0; i<(blast ? 10 : 4); i++)
        shell(.055+i*random(.037,.092),.38/(1+i*.36),random(.54,1.4),random(-.68,.68));
      break;
    }
  }
}

function engine(rig, speed) {
  const load = Math.abs(rig?.ctl?.thr || 0);
  const power = rig ? unit(speed/52 + load*.28 + (rig.boosting ? .33 : 0)) : 0;
  if (!motor && rig) {
    const gain = ctx.createGain(), body = filter('lowpass', 240, 1);
    gain.gain.value = 0;
    body.connect(gain).connect(bus);
    const pistons = [1, 1.51, 2.013].map(ratio => {
      const o = ctx.createOscillator();
      o.type = 'triangle';
      o.connect(body);
      o.start();
      return { freq:o.frequency, ratio };
    });
    motor = { gain:gain.gain, body:body.frequency, pistons };
  }
  if (!motor) return;
  const rpm = (rig?.flying ? 68 : 31) + power * 91;
  for (const p of motor.pistons) target(p.freq, rpm*p.ratio, .13);
  target(motor.body, 145 + power*520);
  target(motor.gain, rig ? .031 + load*.038 : 0);
  target(beds.exhaust.hz, rpm*(rig?.flying ? 8 : 3));
  target(beds.exhaust.gain, rig ? .11 + power*.24 : 0);
}

let nextMix = 0;
export function landscape({ rig, jet = false, passing, speed, wet, shore, city, cover, vacuum }) {
  if (!ctx || ctx.currentTime < nextMix) return;
  const t = ctx.currentTime;
  nextMix = t + .08;
  const rolling = rig?.grounded > 0 && rig.s?.wheels?.length;
  const wake = rig?.sub > .05 ? unit(rig.sub * 3) : 0;
  const motion = unit(speed / 29);
  const powered = rig && (!rig.s || rig.s.engines?.length || rig.s.lift > 0);
  engine(powered ? rig : null, speed);
  target(beds.jet.gain, jet ? .31 : 0, .045);
  target(beds.jet.hz, 900 + motion*950 + 85*Math.sin(t*18));
  target(beds.tyres.gain, rolling ? .14*motion*(1-wake) : 0);
  target(beds.tyres.hz, 460 + motion*960);
  target(beds.wake.gain, wake*motion*.31);
  target(beds.wake.hz, 850 + motion*1550);
  const gust = .65 + .22*Math.sin(t*.57) + .13*Math.sin(t*1.17);
  const wave = .54 + .3*Math.sin(t*1.31) + .16*Math.cos(t*2.72);
  const open = vacuum || wet ? 0 : 1 - unit(cover)*.94;
  const wind = open*(.09 + unit(speed/64)*.39)*gust;
  target(reflections.gain, wet || vacuum ? 0 : unit(cover), .16);
  target(beds.passing.gain, open*(passing?.level || 0), .095);
  if (passing) {
    target(beds.passing.hz, passing.hz, .06);
    if (beds.passing.pan) target(beds.passing.pan, passing.pan, .075);
  }
  target(air.frequency, wet ? 670 : vacuum ? 1150 : 18000);
  target(beds.gust.hz, 220 + gust*320);
  target(beds.gust.gain, wind,.35);
  target(beds.leaves.gain, wind*.26,.4);
  target(beds.swell.gain, open*shore*(.06 + .24*wave),.32);
  target(beds.foam.gain, open*shore*wave*wave*.105,.53);
  target(beds.traffic.gain, open*city*(.23 + .07*Math.sin(t*.83)),.56);
  target(beds.bubbles.gain, wet ? .18 + .08*wave : 0);
}
