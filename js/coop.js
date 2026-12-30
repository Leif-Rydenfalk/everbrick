import {H} from './util.js';
import {Replica} from './replica.js';
import {person,lookOf,animate,face} from './people.js';
import {M} from './worldgen.js';

const DEFAULT_ROOM = 'MAIN';
const ITEM_ICONS = {
  hammer: '🔨', brick: '🧱', dynamite: '🧨', c4: '💣',
  rocketlauncher: '🚀', railgun: '⚡', studshooter: '🔫',
  ultrahand: '🧲', seismic: '🌋', depth: '🌊', watercannon: '💦',
};
const DEFAULT_WARDROBE = {
  wardrobe_preset: 'builder', face_id: 0, torso_id: 0, hat_id: 1, gear_id: 2,
  skin_hex: 0xf7c92a, top_hex: 0x2358b8, low_hex: 0x1f3c7a, hat_hex: 0xf6b91c,
};

function sanitizeRoom(raw) {
  const s = String(raw ?? '').trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 24);
  return s || DEFAULT_ROOM;
}

function clampNum(v, lo, hi, fb = 0) {
  return Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : fb;
}

function readLocalWardrobe(game) {
  const cfg = game?.player?.man?.cfg;
  let stored = null;
  try {
    if (!cfg && typeof localStorage !== 'undefined') {
      stored = JSON.parse(localStorage.getItem('everbrick.minifig') || 'null');
    }
  } catch {}
  const src = cfg || stored || {};
  return {
    wardrobe_preset: String(src.id || DEFAULT_WARDROBE.wardrobe_preset).slice(0, 32),
    face_id: (src.face | 0) >= 0 ? (src.face | 0) : 0,
    torso_id: (src.torso | 0) >= 0 ? (src.torso | 0) : 0,
    hat_id: (src.hat | 0) >= 0 ? (src.hat | 0) : 1,
    gear_id: (src.gear | 0) >= 0 ? (src.gear | 0) : 2,
    skin_hex: Number.isInteger(src.skin) && src.skin > 0 ? src.skin : DEFAULT_WARDROBE.skin_hex,
    top_hex: Number.isInteger(src.top) && src.top > 0 ? src.top : DEFAULT_WARDROBE.top_hex,
    low_hex: Number.isInteger(src.low) && src.low > 0 ? src.low : DEFAULT_WARDROBE.low_hex,
    hat_hex: Number.isInteger(src.hatC) && src.hatC > 0 ? src.hatC : DEFAULT_WARDROBE.hat_hex,
  };
}

function readLocalName() {
  try {
    if (typeof location !== 'undefined') {
      const q = new URLSearchParams(location.search || '').get('name');
      if (q && q.trim()) return q.trim().slice(0, 24);
    }
    if (typeof localStorage !== 'undefined') {
      const saved = localStorage.getItem('everbrick.playerName');
      if (saved && saved.trim()) return saved.trim().slice(0, 24);
      const gen = 'Builder-' + (100 + Math.floor(Math.random() * 899));
      localStorage.setItem('everbrick.playerName', gen);
      return gen;
    }
  } catch {}
  return 'Builder';
}

// Resolve before loading a save. Only explicit room links enter co-op.
export function roomSession(url) {
  const local = /^#local-([1-9][0-9]{0,5})$/.exec(url.hash)?.[1];
  if (local) return { code: local, localOnly: true, seed: Number(local) };
  const query = new URLSearchParams(url.search).getAll('room');
  if (query.length > 1) return null;
  const raw = query[0] ?? /^#room-(.+)$/.exec(url.hash)?.[1];
  if (!raw || !/^[a-zA-Z0-9_-]{1,24}$/.test(raw)) return null;
  const code = raw.toUpperCase();
  // Stable across tabs and devices, independent of the player's saved seed.
  let seed = 5381;
  for (const ch of code) seed = (Math.imul(seed, 33) + ch.charCodeAt(0)) >>> 0;
  return { code, localOnly: false, seed: (seed & 0x7fffffff) || 1 };
}

export function getDefaultRoom() {
  return typeof location === 'undefined' ? DEFAULT_ROOM : roomSession(location)?.code ?? DEFAULT_ROOM;
}

export function resolveMpBase(opts = {}) {
  if (opts.localOnly) return null;
  if (typeof opts.baseUrl === 'string' && opts.baseUrl.trim()) {
    return opts.baseUrl.replace(/\/+$/, '');
  }
  try {
    if (typeof globalThis.EVERBRICK_MP_URL === 'string' && globalThis.EVERBRICK_MP_URL.trim()) {
      return globalThis.EVERBRICK_MP_URL.replace(/\/+$/, '');
    }
    if (typeof location === 'undefined' || !location?.protocol) return null;
    if (/^(https?|ce):$/i.test(location.protocol)) {
      return new URL('./mp', location.href).href;
    }
  } catch {}
  return null;
}

function toWsUrl(baseUrl, params) {
  if (!baseUrl || !/^https?:\/\//i.test(baseUrl)) return null;
  const wsBase = baseUrl.replace(/^https:/i, 'wss:').replace(/^http:/i, 'ws:');
  const qs = new URLSearchParams(params).toString();
  return `${wsBase}/ws?${qs}`;
}

export async function createPrivateRoom(baseUrl) {
  const base = baseUrl || resolveMpBase();
  if (!base || typeof fetch !== 'function') {
    const code = Math.random().toString(36).slice(2, 6).toUpperCase();
    return { ok: true, room: code, join_query: '?room=' + code, offline: true };
  }
  const r = await fetch(`${base}/room/create`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
  if (!r.ok) throw new Error('createPrivateRoom failed: ' + r.status);
  return await r.json();
}

function makeLookFromPeer(peerData, fallbackWho) {
  const base = lookOf(peerData?.who || fallbackWho || 1);
  if (!base || typeof base !== 'object') return base;
  return {
    ...base,
    skin: peerData?.skin_hex > 0 ? peerData.skin_hex : base.skin,
    top: peerData?.top_hex > 0 ? peerData.top_hex : base.top,
    low: peerData?.low_hex > 0 ? peerData.low_hex : base.low,
    hatC: peerData?.hat_hex > 0 ? peerData.hat_hex : base.hatC,
    hat: Number.isInteger(peerData?.hat_id) ? (peerData.hat_id % 8) : base.hat,
  };
}

function wardrobeSig(d) {
  return [d?.wardrobe_preset, d?.skin_hex, d?.top_hex, d?.low_hex, d?.hat_hex, d?.hat_id].join(':');
}

function ensureTagLayer() {
  if (typeof document === 'undefined' || !document.body || typeof document.createElement !== 'function') return null;
  let layer = document.getElementById('eb-mp-tags');
  if (!layer) {
    layer = document.createElement('div');
    layer.id = 'eb-mp-tags';
    layer.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:12;overflow:hidden;';
    document.body.appendChild(layer);
  }
  return layer;
}

function makePeerTagEl(name, itemId) {
  const layer = ensureTagLayer();
  if (!layer) return null;
  const el = document.createElement('div');
  el.style.cssText = [
    'position:absolute;top:0;left:0;transform:translate(-50%,-100%);',
    'padding:2px 8px;border-radius:999px;font:600 12px/1.3 system-ui,-apple-system,sans-serif;',
    'color:#fff;background:rgba(15,29,40,0.82);border:1px solid rgba(255,255,255,0.22);',
    'white-space:nowrap;text-shadow:0 1px 2px rgba(0,0,0,0.6);display:none;',
  ].join('');
  const icon = ITEM_ICONS[itemId] || '🧱';
  el.textContent = `${name || 'Builder'} · ${icon}`;
  layer.appendChild(el);
  return el;
}

function updatePeerTagScreen(el, pos, cam) {
  if (!el || !cam?.projectionMatrix || !pos?.clone) return;
  try {
    const p = pos.clone();
    p.y = (p.y || 0) + 5.35;
    if (typeof p.project !== 'function') return;
    p.project(cam);
    if (p.z > 1 || p.z < -1 || !Number.isFinite(p.x) || !Number.isFinite(p.y)) {
      el.style.display = 'none';
      return;
    }
    const w = globalThis.innerWidth || 1024;
    const h = globalThis.innerHeight || 768;
    const sx = (p.x * 0.5 + 0.5) * w;
    const sy = (-p.y * 0.5 + 0.5) * h;
    if (sx < -80 || sx > w + 80 || sy < -40 || sy > h + 40) {
      el.style.display = 'none';
      return;
    }
    el.style.display = 'block';
    el.style.left = `${sx.toFixed(1)}px`;
    el.style.top = `${sy.toFixed(1)}px`;
  } catch {
    el.style.display = 'none';
  }
}

export class CoopClient {
  constructor(game, room, opts = {}) {
    this.game = game;
    this.rawRoom = String(room || DEFAULT_ROOM);
    this.room = sanitizeRoom(this.rawRoom);
    this.opts = opts;
    this.baseUrl = resolveMpBase(opts);
    this.who = (opts.who | 0) > 0 ? (opts.who >>> 0) : (crypto.getRandomValues(new Uint32Array(1))[0] || 1);
    this.session = opts.playerId || crypto.getRandomValues(new Uint32Array(4)).join('-');
    this.name = opts.name || readLocalName();

    this.peers = new Map();
    this.world = game.world;
    this.editAt = game.player.pos.clone();
    this.audibleEdit = false;
    this.replayingRemote = false;

    this.serverSeq = 0;
    this.lastEventSeq = 0;
    this.transport = this.baseUrl ? 'connecting' : 'local';
    this.rttMs = 0;
    this.ws = null;
    this.wsOpen = false;
    this.wsBackoffMs = 2000;
    this.nextWsAttemptAt = 0;
    this.httpInFlight = false;
    this.httpJoined = false;
    this.disposed = false;
    this.nextLocalSend = 0;
    this.nextNetSend = 0;
    this.lastPoseSent = null;
    this.lastRigSyncAt = 0;

    this.pendingLocal = new Map();
    this.pendingNetBricks = new Map();
    this.awaitingBricks = new Map();
    this.nextHttpAttemptAt = 0;
    this.pendingNetEvents = [];

    this.state = new Replica(this.who, M.length, (x, y, z, id, i) => {
      const cx = x >> 4, cz = z >> 4;
      if (this.world.chunk(cx, cz)) {
        if (this.world.set(x, y, z, id, true) && this.audibleEdit) {
          this.game.sfx?.(id ? 'click' : 'snap', this.editAt.set(x + .5, (y + .5) * H, z + .5), .58);
        }
      } else {
        const key = cx + ',' + cz;
        if (!this.world.edits.has(key)) this.world.edits.set(key, new Map());
        this.world.edits.get(key).set(i, id);
        if ((x & 15) === 0) this.world.mark(cx - 1, cz);
        if ((x & 15) === 15) this.world.mark(cx + 1, cz);
        if ((z & 15) === 0) this.world.mark(cx, cz - 1);
        if ((z & 15) === 15) this.world.mark(cx, cz + 1);
      }
    });

    // Chain onto world.onEdit cleanly
    const prevOnEdit = this.world.onEdit;
    this.world.onEdit = (...args) => {
      prevOnEdit?.(...args);
      const row = this.state.write(...args);
      if (row) {
        this.pendingLocal.set(args.slice(0, 3).join(','), row);
        if (this.baseUrl) {
          this.pendingNetBricks.set(args.slice(0, 3).join(','), row);
        }
      }
    };

    // Hook game.explode non-invasively so explosions/dynamite/C4 sync automatically!
    if (this.baseUrl && typeof this.game.explode === 'function' && !this.game.__ebCoopExplodeWrapped) {
      const origExplode = this.game.explode.bind(this.game);
      this.game.__ebCoopExplodeWrapped = true;
      this.game.explode = (p, r, dmg, by) => {
        origExplode(p, r, dmg, by);
        if (!this.replayingRemote && p && Number.isFinite(p.x)) {
          this.sendEvent({
            kind: 'EXPLOSION_BLAST',
            x: p.x, y: p.y, z: p.z,
            radius: clampNum(r, 1, 64, 4.5),
            power: clampNum(dmg, 1, 200, 38),
            payload: 'blast',
          });
        }
      };
    }

    // Hook game.addRig non-invasively so spawned vehicles sync across devices!
    if (this.baseUrl && typeof this.game.addRig === 'function' && !this.game.__ebCoopRigWrapped) {
      const origAddRig = this.game.addRig.bind(this.game);
      this.game.__ebCoopRigWrapped = true;
      this.game.addRig = (spec, pos, yaw, team) => {
        const rig = origAddRig(spec, pos, yaw, team);
        if (!this.replayingRemote && rig && pos && spec?.name) {
          rig.__mpId = rig.__mpId || `${this.session.slice(0, 8)}-${Date.now().toString(36)}`;
          if (team === 'folk' && !spec.isOpenSet) {
            this.sendEvent({
              kind: 'SPAWN_RIG',
              name: String(spec.name).slice(0, 32),
              rig_id: rig.__mpId,
              x: pos.x, y: pos.y, z: pos.z,
              yaw: clampNum(yaw, -100, 100, 0),
              payload: String(spec.kind || 'ground'),
            });
          }
        }
        return rig;
      };
    }

    // Local BroadcastChannel mirror (instant 0ms same-device tab sync + preserves room.mjs / audio-coop.mjs!)
    this.bus = typeof BroadcastChannel === 'function' ? new BroadcastChannel((this.baseUrl ? 'everbrick.net.' : 'everbrick.v1.') + this.room) : null;
    if (this.bus) {
      this.bus.onmessage = ({ data: m }) => this.onBroadcastMessage(m);
      this.sendLocal({ hello: true });
    }

    this._onVis = () => {
      if (typeof document !== 'undefined' && !document.hidden) {
        this.sendLocal({ hello: true });
        if (this.baseUrl && !this.wsOpen) this.connectWs();
      }
    };
    this._onHide = () => {
      this.sendLocal({ bye: true });
      this.sendNetLeave();
    };
    this._onShow = () => this.sendLocal({ hello: true });
    if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
      document.addEventListener('visibilitychange', this._onVis);
    }
    if (typeof addEventListener === 'function') {
      addEventListener('pagehide', this._onHide);
      addEventListener('pageshow', this._onShow);
    }

    if (this.baseUrl) {
      this.connectNetwork();
    }
  }

  sendLocal(data) {
    try {
      this.bus?.postMessage({ ...data, who: this.who, session: this.session });
    } catch {}
  }

  flushLocal(rows, to) {
    let batch = [];
    for (const row of rows) {
      batch.push(row);
      if (batch.length === 128) {
        this.sendLocal({ rows: batch, to });
        batch = [];
      }
    }
    if (batch.length) this.sendLocal({ rows: batch, to });
  }

  sendEvent(ev) {
    if (!ev || !ev.kind) return;
    const clean = {
      kind: String(ev.kind).toUpperCase().slice(0, 64),
      name: String(ev.name || this.name).slice(0, 32),
      rig_id: String(ev.rig_id || '').slice(0, 48),
      x: clampNum(ev.x, -500000, 500000, 0),
      y: clampNum(ev.y, -500000, 500000, 0),
      z: clampNum(ev.z, -500000, 500000, 0),
      vx: clampNum(ev.vx, -5000, 5000, 0),
      vy: clampNum(ev.vy, -5000, 5000, 0),
      vz: clampNum(ev.vz, -5000, 5000, 0),
      yaw: clampNum(ev.yaw, -100, 100, 0),
      pitch: clampNum(ev.pitch, -10, 10, 0),
      radius: clampNum(ev.radius, 0, 128, 4.5),
      power: clampNum(ev.power, 0, 1000, 35),
      payload: String(ev.payload || '').slice(0, 1024),
    };
    this.pendingNetEvents.push(clean);
    if (this.pendingNetEvents.length > 64) this.pendingNetEvents.shift();
    if (this.wsOpen) this.pushNetFrame();
  }

  removePeer(id) {
    const peer = this.peers.get(id);
    if (peer) {
      this.game.view?.scene?.remove?.(peer.man.g);
      peer.tagEl?.remove?.();
      this.peers.delete(id);
    }
  }

  upsertPeer(id, data, source) {
    if (!id || id === this.session) return;
    const x = data.x, y = data.y, z = data.z;
    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) return;
    if (Math.abs(x) >= 500001 || Math.abs(y) >= 500001 || Math.abs(z) >= 500001) return;

    let p = this.peers.get(id);
    const sig = wardrobeSig(data);
    if (!p) {
      if (this.peers.size >= 31) return;
      const man = person(makeLookFromPeer(data, data.who));
      man.g.position.fromArray([x, y, z]);
      // Scale remote players to 1:1 Adult LEGO Minifigure stature (~5.0 studs) in browser!
      if (typeof document !== 'undefined' && typeof HTMLCanvasElement !== 'undefined' && man.g.scale?.set) {
        man.g.scale.set(1.85, 1.85, 1.85);
      }
      const tagEl = makePeerTagEl(data.name, data.equipped_item_id);
      p = {
        id,
        man,
        source,
        wardrobeSig: sig,
        name: data.name || 'Builder',
        equipped: data.equipped_item_id || 'hammer',
        animState: data.anim_state || 'idle',
        rigId: data.rig_id || '',
        target: man.g.position.clone(),
        vx: 0, vy: 0, vz: 0,
        yaw: data.yaw || 0,
        pitch: data.pitch || 0,
        time: performance.now(),
        tagEl,
      };
      this.peers.set(id, p);
      this.game.view?.scene?.add?.(man.g);
    } else if (source === 'net' && sig !== p.wardrobeSig && typeof document !== 'undefined' && typeof HTMLCanvasElement !== 'undefined') {
      // Remote player changed Wardrobe outfit -> hot-swap Adult Minifig look live!
      const oldPos = p.man.g.position.clone();
      const oldYaw = p.man.g.rotation?.y || 0;
      this.game.view?.scene?.remove?.(p.man.g);
      const nextMan = person(makeLookFromPeer(data, data.who));
      nextMan.g.position.copy?.(oldPos) || nextMan.g.position.fromArray?.([x, y, z]);
      if (nextMan.g.rotation) nextMan.g.rotation.y = oldYaw;
      if (nextMan.g.scale?.set) nextMan.g.scale.set(1.85, 1.85, 1.85);
      this.game.view?.scene?.add?.(nextMan.g);
      p.man = nextMan;
      p.wardrobeSig = sig;
    }

    p.source = source === 'net' ? 'net' : p.source;
    p.time = performance.now();
    p.target.fromArray([x, y, z]);
    p.vx = clampNum(data.vx, -500, 500, 0);
    p.vy = clampNum(data.vy, -500, 500, 0);
    p.vz = clampNum(data.vz, -500, 500, 0);
    p.yaw = Number.isFinite(data.yaw) ? data.yaw : p.yaw;
    p.pitch = Number.isFinite(data.pitch) ? data.pitch : p.pitch;
    p.animState = data.anim_state || p.animState;
    p.rigId = data.rig_id || '';
    if (data.name && data.name !== p.name) p.name = data.name;
    if (data.equipped_item_id) p.equipped = data.equipped_item_id;
    if (p.tagEl) {
      const icon = ITEM_ICONS[p.equipped] || '🧱';
      const label = p.rigId ? `${p.name} · 🚗` : `${p.name} · ${icon}`;
      if (p.tagEl.textContent !== label) p.tagEl.textContent = label;
    }
  }

  onBroadcastMessage(m) {
    if (!m || (m.to && m.to !== this.who) || m.session === this.session || typeof m.session !== 'string' || m.session.length > 48 || !Number.isInteger(m.who) || m.who <= 0 || m.who > 0xffffffff) return;
    if (m.hello) this.flushLocal(this.state.cells.values(), m.who);
    if (m.bye) this.removePeer(m.session);
    if (Array.isArray(m.rows) && m.rows.length <= 128) {
      this.audibleEdit = !m.to;
      try {
        for (const row of m.rows) this.state.accept(row);
      } finally {
        this.audibleEdit = false;
      }
    }
    if (!Array.isArray(m.pose) || m.pose.length !== 4 || !m.pose.every(v => Number.isFinite(v) && Math.abs(v) < 500001)) return;
    this.upsertPeer(m.session, {
      who: m.who,
      x: m.pose[0], y: m.pose[1], z: m.pose[2], yaw: m.pose[3],
      name: m.name || 'Local Peer',
    }, 'local');
  }

  connectNetwork() {
    if (!this.baseUrl || this.disposed) return;
    if (typeof WebSocket === 'function' && /^https?:\/\//i.test(this.baseUrl)) {
      this.connectWs();
    } else {
      this.transport = 'http';
      this.httpJoin();
    }
  }

  connectWs() {
    if (!this.baseUrl || this.disposed || this.ws || this.httpInFlight) return;
    const now = performance.now();
    if (now < this.nextWsAttemptAt) return;
    if (typeof WebSocket !== 'function' || !/^https?:\/\//i.test(this.baseUrl)) {
      this.httpJoin();
      return;
    }
    const w = readLocalWardrobe(this.game);
    const url = toWsUrl(this.baseUrl, {
      room: this.room,
      name: this.name,
      who: String(this.who),
      player_id: this.session,
      wardrobe: w.wardrobe_preset,
      item: this.game?.tool || 'hammer',
    });
    if (!url) {
      this.transport = 'http';
      this.httpJoin();
      return;
    }

    let ws;
    let timer;
    const fail = () => {
      clearTimeout(timer);
      if (this.disposed || (ws && this.ws !== ws)) return;
      this.ws = null;
      this.wsOpen = false;
      try { ws?.close(); } catch {}
      for (const [key, row] of this.awaitingBricks) {
        if (!this.pendingNetBricks.has(key)) this.pendingNetBricks.set(key, row);
      }
      this.awaitingBricks.clear();
      this.transport = this.httpJoined ? 'http' : 'offline';
      this.nextWsAttemptAt = performance.now() + this.wsBackoffMs;
      this.wsBackoffMs = Math.min(30000, this.wsBackoffMs * 2);
      this.httpJoin();
    };
    try { ws = new WebSocket(url); } catch { fail(); return; }
    this.ws = ws;
    timer = setTimeout(fail, 2500);
    ws.onerror = ws.onclose = fail;
    ws.onmessage = ev => {
      if (this.disposed || this.ws !== ws) return;
      let msg;
      try { msg = JSON.parse(ev.data); } catch { fail(); return; }
      if (msg?.ok !== true || (!this.wsOpen && msg.kind !== 'welcome')) {
        fail();
        return;
      }
      const first = !this.wsOpen;
      clearTimeout(timer);
      this.httpJoined = false;
      this.wsOpen = true;
      this.wsBackoffMs = 2000;
      this.transport = 'ws';
      this.handleServerDelta(msg);
      if (first) this.pushNetFrame();
    };
  }

  httpJoin() {
    if (this.httpJoined || this.httpInFlight || this.ws || this.disposed ||
        !this.baseUrl || typeof fetch !== 'function' || performance.now() < this.nextHttpAttemptAt) return;
    return this.postFrame('join', {
      room: this.room, player_id: this.session, who: this.who, name: this.name,
      ...readLocalWardrobe(this.game), equipped_item_id: this.game?.tool || 'hammer',
    });
  }

  restoreFrame(payload) {
    for (const row of payload.bricks) {
      const key = row.slice(0, 3).join(',');
      if (!this.pendingNetBricks.has(key)) this.pendingNetBricks.set(key, row);
    }
    this.pendingNetEvents.unshift(...payload.events);
  }

  async postFrame(op, payload) {
    this.httpInFlight = true;
    const t0 = performance.now();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    let data;
    try {
      const r = await fetch(this.baseUrl + '/' + op, {
        method: 'POST', signal: controller.signal,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (!r.ok) throw new Error('Relay unavailable');
      data = await r.json();
      if (data?.ok !== true) throw new Error('Frame rejected');
    } catch {
      if (op === 'sync') this.restoreFrame(payload);
      this.httpJoined = false;
      this.transport = 'offline';
      this.nextHttpAttemptAt = performance.now() + 2000;
      return;
    } finally {
      clearTimeout(timer);
      this.httpInFlight = false;
    }
    if (this.disposed) return;
    this.rttMs = Math.round(performance.now() - t0);
    // A restarted server may have built a delta from an obsolete cursor.
    // Request its full snapshot before processing any more incremental frames.
    this.httpJoined = !(op === 'sync' && Number.isInteger(data.seq) && data.seq < this.serverSeq);
    this.transport = 'http';
    if (!this.httpJoined) return;
    this.handleServerDelta(data);
  }

  buildSyncPayload() {
    const P = this.game.player;
    const pos = P?.pos?.toArray ? P.pos.toArray() : [24.5, 34, 20.5];
    const vel = P?.vel?.toArray ? P.vel.toArray() : [0, 0, 0];
    const yaw = P?.man?.g?.rotation?.y ?? P?.yaw ?? 0;
    const pitch = P?.pitch ?? 0;
    const spd = Math.hypot(vel[0] || 0, vel[2] || 0);
    const animState = P?.rig ? 'sit' : (Math.abs(vel[1] || 0) > 1.5 ? 'jump' : (spd > 8 ? 'run' : (spd > 0.4 ? 'walk' : 'idle')));
    const w = readLocalWardrobe(this.game);
    const bricks = [];
    for (const [key, row] of this.pendingNetBricks) {
      bricks.push(row);
      this.pendingNetBricks.delete(key);
      if (bricks.length === 128) break;
    }
    // Leave room inside the 64 KiB input cap for 128 brick tuples, pose and rig.
    let budget = 40960;
    let count = 0;
    if (this.pendingNetEvents.length) {
      const encoder = new TextEncoder();
      for (const event of this.pendingNetEvents) {
        budget -= encoder.encode(JSON.stringify(event)).length + 1;
        if (budget < 0) break;
        if (++count === 32) break;
      }
    }
    const events = this.pendingNetEvents.splice(0, count);

    // Sync active driven vehicle position at ~10 Hz
    const now = performance.now();
    if (P?.rig?.body?.p && now - this.lastRigSyncAt >= 100) {
      this.lastRigSyncAt = now;
      const rp = P.rig.body.p, rv = P.rig.body.v;
      P.rig.__mpId = P.rig.__mpId || `${this.session.slice(0, 8)}-rig`;
      events.push({
        kind: 'VEHICLE_SYNC',
        name: String(P.rig.name || 'Vehicle').slice(0, 32),
        rig_id: P.rig.__mpId,
        x: rp.x, y: rp.y, z: rp.z,
        vx: rv?.x || 0, vy: rv?.y || 0, vz: rv?.z || 0,
        yaw: typeof P.rig.yaw === 'function' ? P.rig.yaw() : yaw,
        pitch: 0,
        radius: 0,
        power: 0,
        payload: String(P.rig.kind || 'ground'),
      });
    }

    return {
      type: 'sync',
      room: this.room,
      player_id: this.session,
      who: this.who,
      name: this.name,
      since_seq: this.serverSeq,
      x: pos[0], y: pos[1], z: pos[2],
      vx: vel[0] || 0, vy: vel[1] || 0, vz: vel[2] || 0,
      yaw, pitch,
      anim_state: animState,
      ...w,
      equipped_item_id: String(this.game?.tool || 'hammer').slice(0, 32),
      rig_id: P?.rig?.__mpId || '',
      bricks,
      events,
    };
  }

  pushNetFrame() {
    if (!this.baseUrl || this.disposed || this.httpInFlight) return;
    if (this.ws) {
      if (!this.wsOpen || this.ws.readyState !== 1) return;
      if (this.awaitingBricks.size && performance.now() - this.firstUnackedAt > 5000) {
        this.ws.onerror();
        return;
      }
      if (this.ws.bufferedAmount > 262144) return;
      const payload = this.buildSyncPayload();
      this.lastSentAt = performance.now();
      try {
        this.ws.send(JSON.stringify(payload));
        if (!this.awaitingBricks.size) this.firstUnackedAt = this.lastSentAt;
        for (const row of payload.bricks) this.awaitingBricks.set(row.slice(0, 3).join(','), row);
      } catch {
        this.restoreFrame(payload);
        this.ws.onerror();
      }
      return;
    }
    if (!this.httpJoined) return this.httpJoin();
    return this.postFrame('sync', this.buildSyncPayload());
  }

  sendNetLeave() {
    if (!this.baseUrl) return;
    try {
      if (this.wsOpen && this.ws?.readyState === 1) {
        this.ws.send(JSON.stringify({ type: 'leave', room: this.room, player_id: this.session, leave: true }));
      } else if (typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function') {
        navigator.sendBeacon(
          `${this.baseUrl}/leave`,
          new Blob([JSON.stringify({ room: this.room, player_id: this.session, leave: true })], { type: 'application/json' })
        );
      }
    } catch {}
  }

  handleServerDelta(msg) {
    if (!msg || !msg.ok) return;
    if (this.lastSentAt) {
      const dt = Math.round(performance.now() - this.lastSentAt);
      if (dt >= 0 && dt < 5000) this.rttMs = this.rttMs ? Math.round(this.rttMs * 0.7 + dt * 0.3) : dt;
      this.lastSentAt = 0;
    }
    if (msg.kind === 'welcome' && Number.isInteger(msg.seq) && msg.seq < this.serverSeq) {
      this.serverSeq = msg.seq;
      this.lastEventSeq = 0;
    } else if (Number.isInteger(msg.seq) && msg.seq > this.serverSeq) {
      this.serverSeq = msg.seq;
    }

    // 1. Apply remote brick deltas (silent on welcome/full_sync, audible on live edits!)
    if (Array.isArray(msg.bricks) && msg.bricks.length) {
      this.audibleEdit = !msg.full_sync && msg.kind !== 'welcome';
      try {
        for (const b of msg.bricks) {
          // A server echo or a winning concurrent write resolves this coordinate.
          const key = [b.x, b.y, b.z].join(',');
          const sent = this.awaitingBricks.get(key);
          if (sent && (b.clock > sent[4] || (b.clock === sent[4] &&
              (b.owner > sent[5] || (b.owner === sent[5] && b.id >= sent[3]))))) {
            this.awaitingBricks.delete(key);
            this.firstUnackedAt = performance.now();
          }
          if (b.by === this.session) continue;
          const row = [b.x | 0, b.y | 0, b.z | 0, b.id >>> 0, (b.clock || b.seq || 1) >>> 0, (b.owner || 1) >>> 0];
          this.state.accept(row);
        }
      } finally {
        this.audibleEdit = false;
      }
    }

    // 2. Apply remote shared world events (vehicles, dynamite, C4, explosions, asteroids, tsunami, toasts!)
    if (Array.isArray(msg.events) && msg.events.length) {
      const isHistory = msg.kind === 'welcome';
      for (const ev of msg.events) {
        if (ev.seq <= this.lastEventSeq) continue;
        this.lastEventSeq = ev.seq;
        if (ev.by === this.session) continue;
        this.applyRemoteEvent(ev, isHistory);
      }
    }

    // 3. Reconcile active room players
    if (Array.isArray(msg.players)) {
      const seen = new Set();
      for (const pl of msg.players) {
        if (!pl.player_id || pl.player_id === this.session) continue;
        seen.add(pl.player_id);
        this.upsertPeer(pl.player_id, pl, 'net');
      }
      for (const [id, p] of this.peers) {
        if (p.source === 'net' && !seen.has(id)) {
          this.removePeer(id);
        }
      }
    }
  }

  applyRemoteEvent(ev, isHistory) {
    this.replayingRemote = true;
    try {
      const pt = this.editAt.clone ? this.editAt.clone().set(ev.x, ev.y, ev.z) : { x: ev.x, y: ev.y, z: ev.z };
      if (ev.kind === 'EXPLOSION_BLAST' || ev.kind === 'C4_DETONATE' || ev.kind === 'ASTEROID_IMPACT') {
        if (!isHistory) {
          // Terrain already arrived as ordered brick deltas. Only replay the effects.
          const radius = clampNum(ev.radius, 1, 32, 5);
          this.game.sfx?.(radius > 3 ? 'boom' : 'snap', pt);
          this.game.fx?.boom?.(pt, radius);
          this.game.brickFx?.emitLegoExplosion?.(pt, radius, Math.min(1.4, .75 + radius * .1));
          if (ev.kind === 'ASTEROID_IMPACT') {
            this.game.toast?.('☄️ Asteroid Impact!', `${ev.name || 'Friend'} called an asteroid strike!`);
          }
        }
      } else if (ev.kind === 'DYNAMITE_THROW' || ev.kind === 'C4_PLANT') {
        if (!isHistory) {
          this.game.sfx?.('click', pt, 0.7);
          this.game.toast?.(ev.kind === 'DYNAMITE_THROW' ? '🧨 Dynamite!' : '💣 C4 Planted!', `${ev.name || 'Friend'} armed explosives nearby`);
        }
      } else if (ev.kind === 'TSUNAMI_WAVE') {
        if (!isHistory) {
          this.game.sfx?.('boom', pt, 0.85);
          this.game.toast?.('🌊 Tsunami Wave!', `${ev.name || 'Friend'} triggered a giant harbor wave!`);
        }
      } else if (ev.kind === 'VEHICLE_SYNC' && ev.rig_id && Array.isArray(this.game.rigs)) {
        const rig = this.game.rigs.find(r => r.__mpId === ev.rig_id);
        if (rig && rig !== this.game.player?.rig && rig.body?.p) {
          rig.body.p.set(ev.x, ev.y, ev.z);
          if (rig.body.v) rig.body.v.set(ev.vx || 0, ev.vy || 0, ev.vz || 0);
        }
      } else if (ev.kind === 'CHAT_TOAST' && ev.payload && !isHistory) {
        this.game.toast?.(`💬 ${ev.name || 'Friend'}`, ev.payload);
      }
    } catch {}
    finally {
      this.replayingRemote = false;
    }
  }

  updateHud() {
    if (typeof document === 'undefined' || typeof document.getElementById !== 'function') return;
    const el = document.getElementById('online');
    if (!el) return;
    const count = this.peers.size + 1;
    if (!this.baseUrl) {
      el.textContent = 'Local room ' + this.rawRoom + ' · ' + count + ' playing';
      return;
    }
    const modeTag = this.transport === 'ws'
      ? `WS ${this.rttMs}ms`
      : (this.transport === 'http' ? `HTTP ${this.rttMs}ms` : this.transport);
    const labelEl = el.querySelector?.('.eb-coop-label');
    const txt = `🌐 ${this.room} · ${count} playing · ${modeTag}`;
    if (labelEl) {
      labelEl.textContent = txt;
    } else {
      el.textContent = txt;
    }
  }

  step(dt) {
    if (this.disposed) return;
    const now = performance.now();

    // Local BroadcastChannel tick (~12.5 Hz)
    if (now >= this.nextLocalSend) {
      this.nextLocalSend = now + 80;
      this.flushLocal(this.pendingLocal.values());
      this.pendingLocal.clear();
      const P = this.game.player;
      if (P?.pos?.toArray) {
        this.sendLocal({ pose: [...P.pos.toArray(), P.man?.g?.rotation?.y || 0], name: this.name });
      }
      this.updateHud();
    }

    // Pure-Blood Network tick (20 Hz = 50 ms!)
    if (this.baseUrl && now >= this.nextNetSend) {
      this.nextNetSend = now + 50;
      if (!this.wsOpen && now >= this.nextWsAttemptAt) {
        this.connectWs();
      }
      this.pushNetFrame();
    }

    // 60 FPS Smooth Remote Player Interpolation + Velocity Dead-Reckoning + Name Tags
    const cam = this.game.view?.cam;
    for (const [id, p] of this.peers) {
      const staleLimit = p.source === 'net' ? 12000 : 5000;
      if (now - p.time > staleLimit) {
        this.removePeer(id);
        continue;
      }
      const pos = p.man.g.position;
      const ageS = Math.min(0.14, Math.max(0, (now - p.time) / 1000));
      let tx = p.target.x ?? 0, ty = p.target.y ?? 0, tz = p.target.z ?? 0;
      if (p.source === 'net' && Number.isFinite(p.vx)) {
        tx += p.vx * ageS;
        ty += p.vy * ageS;
        tz += p.vz * ageS;
      }
      const pred = p.target.clone ? p.target.clone() : p.target;
      if (pred.set) pred.set(tx, ty, tz);
      const dist = pos.distanceTo ? pos.distanceTo(pred) : 0;
      const speed = Math.min(12, Math.max(Math.hypot(p.vx || 0, p.vz || 0), dist * 12));
      if (dist > 40 && pos.copy) {
        pos.copy(pred);
      } else {
        pos.lerp(pred, 1 - Math.exp(-dt * 14));
      }
      face(p.man, p.yaw, dt, 12);
      animate(p.man, dt, {
        speed,
        air: p.animState === 'jump' || p.animState === 'fly',
        sit: p.animState === 'sit',
        climb: p.animState === 'climb',
        pitch: p.pitch || 0,
      });
      if (p.tagEl && cam) updatePeerTagScreen(p.tagEl, pos, cam);
    }
  }

  getState() {
    return {
      room: this.room,
      playerId: this.session,
      who: this.who,
      name: this.name,
      transport: this.transport,
      wsOpen: this.wsOpen,
      rttMs: this.rttMs,
      seq: this.serverSeq,
      peerCount: this.peers.size,
      baseUrl: this.baseUrl,
    };
  }

  disconnect() {
    if (this.disposed) return;
    this.disposed = true;
    this.sendLocal({ bye: true });
    this.sendNetLeave();
    try { this.ws?.close?.(); } catch {}
    try { this.bus?.close?.(); } catch {}
    for (const id of [...this.peers.keys()]) this.removePeer(id);
    if (typeof document !== 'undefined' && typeof document.removeEventListener === 'function') {
      document.removeEventListener('visibilitychange', this._onVis);
    }
    if (typeof removeEventListener === 'function') {
      removeEventListener('pagehide', this._onHide);
      removeEventListener('pageshow', this._onShow);
    }
  }
}

export function join(game, room, opts = {}) {
  if (game?.__ebCoop && !opts.forceNew) {
    return game.__ebCoop;
  }
  const client = new CoopClient(game, room || getDefaultRoom(), opts);
  const stepFn = dt => client.step(dt);
  stepFn.client = client;
  stepFn.sendEvent = ev => client.sendEvent(ev);
  stepFn.getState = () => client.getState();
  stepFn.disconnect = () => {
    client.disconnect();
    if (game && game.__ebCoop === stepFn) game.__ebCoop = null;
  };
  stepFn.createPrivateRoom = () => createPrivateRoom(client.baseUrl);
  if (game) game.__ebCoop = stepFn;
  return stepFn;
}

// -----------------------------------------------------------------------------
export async function setupRooms(session) {
  const local = document.getElementById('local');
  const input = document.getElementById('room');
  const hint = document.getElementById('online');
  const enter = localOnly => {
    const url = new URL(location.href);
    url.hash = '';
    url.searchParams.delete('room');
    url.searchParams.delete('mp');
    if (!session) {
      const code = input.value.trim().toUpperCase();
      if (!(localOnly ? /^[1-9][0-9]{0,5}$/ : /^[A-Z0-9_-]{1,24}$/).test(code)) {
        hint.textContent = localOnly ? 'Enter a number from 1 to 999999.' : 'Enter a friend code or MAIN for the lobby.';
        input.focus();
        return;
      }
      if (localOnly) url.hash = 'local-' + code;
      else url.searchParams.set('room', code);
    }
    if (url.search === location.search) {
      history.replaceState(null, '', url.href);
      location.reload();
    } else location.replace(url.href);
  };
  local.onclick = () => enter(true);
  if (session?.localOnly) return;
  const base = resolveMpBase();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    if (!base) throw Error('Missing relay');
    const response = await fetch(base + '/health', {cache:'no-store', signal:controller.signal});
    const info = response.ok && await response.json();
    if (!info?.ok || info.default_room !== DEFAULT_ROOM) throw Error('Relay unavailable');
    if (session) return;
    input.inputMode = 'text';
    input.maxLength = 24;
    input.placeholder = 'Room code';
    input.setAttribute('aria-label', 'Room code');
    const online = document.createElement('button');
    online.type = 'button';
    online.textContent = 'Join online';
    online.onclick = () => enter(false);
    local.parentElement.style.flexWrap = 'wrap';
    local.after(online);
    hint.textContent = 'Enter MAIN for the lobby, a friend code for online play or a number for local play. Only solo worlds save.';
  } catch {
    if (session) hint.textContent = 'Room ' + session.code + ' is offline. Reconnecting when you start. Your solo save is safe.';
  } finally { clearTimeout(timer); }
}

// main.js owns startup and the frame loop. No timers or implicit lobby.
export function startCoop(game, session) {
  if (!session) return null;
  const step = join(game, session.code, { localOnly: session.localOnly });
  if (typeof window !== 'undefined' && window.EB_COOP) {
    window.EB_COOP.active = step;
    if (!session.localOnly) enhanceOnlineBadge(step);
  }
  return step;
}

if (typeof window !== 'undefined') {
  window.EB_COOP = {
    join,
    CoopClient,
    resolveMpBase,
    createPrivateRoom,
    getDefaultRoom,
    active: null,
    switchRoom(code) {
      const clean = sanitizeRoom(code);
      const u = new URL(location.href);
      u.searchParams.set('room', clean);
      u.hash = '';
      location.href = u.toString();
    },
  };

}

function enhanceOnlineBadge(stepFn) {
    const el = document.getElementById('online');
    if (!el || el.dataset.ebEnhanced) return;
    el.dataset.ebEnhanced = '1';
    el.style.pointerEvents = 'auto';
    el.style.display = 'flex';
    el.style.alignItems = 'center';
    el.style.gap = '6px';
    el.textContent = '';

    const lbl = document.createElement('span');
    lbl.className = 'eb-coop-label';
    lbl.textContent = `🌐 ${stepFn.client.room} · 1 playing`;
    el.appendChild(lbl);

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = '+ Room';
    btn.title = 'Create private 4-character friend room code';
    btn.style.cssText = 'border:0;border-radius:6px;padding:3px 7px;background:#f6b91c;color:#111;font:700 11px system-ui,sans-serif;cursor:pointer;';
    btn.onclick = async e => {
      e.stopPropagation();
      btn.disabled = true;
      btn.textContent = '…';
      try {
        const res = await createPrivateRoom(stepFn.client.baseUrl);
        if (res?.ok && /^[A-Z0-9]{4}$/.test(res.room) && !res.offline) {
          const shareUrl = new URL(location.href);
          shareUrl.searchParams.set('room', res.room);
          shareUrl.hash = '';
          try { await navigator.clipboard?.writeText?.(shareUrl.toString()); } catch {}
          window.G?.toast?.(`🔑 Room ${res.room} Ready!`, `Share ?room=${res.room} with friends — joining now!`);
          location.href = shareUrl.toString();
        } else throw Error("Room unavailable");
      } catch {
        window.G?.toast?.('Room unavailable', 'Try again when the multiplayer service reconnects.');
        btn.disabled = false;
        btn.textContent = '+ Room';
      }
    };
    el.appendChild(btn);
    if (el.parentElement !== document.body) document.body.appendChild(el);
  }
