// Automated Real-Time Pure-Blood Multiplayer Sync, Late-Joiner, 10-Way Stress & Fail-Closed Security Suite
// Runs on debian against the live everbrick-mp Pure-Blood server (default http://127.0.0.1:7842).
import assert from 'node:assert/strict';
import net from 'node:net';
import crypto from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { performance } from 'node:perf_hooks';

const BASE = (process.env.EVERBRICK_MP_URL || 'http://127.0.0.1:7842').replace(/\/+$/, '');
const parsedBase = new URL(BASE);
const HOST = parsedBase.hostname;
const PORT = Number(parsedBase.port || 7842);

// -----------------------------------------------------------------------------
// Zero-Dependency RFC-6455 Client (for deterministic Node v20 verification)
// -----------------------------------------------------------------------------
function encodeClientWsFrame(opcode, payloadBuf, { masked = true, rsv = 0, fin = true, forceLen = null } = {}) {
  const len = forceLen !== null ? forceLen : payloadBuf.length;
  const b0 = (fin ? 0x80 : 0) | ((rsv & 0x7) << 4) | (opcode & 0x0f);
  const maskBit = masked ? 0x80 : 0;
  let hdr;
  if (len < 126) {
    hdr = Buffer.from([b0, maskBit | len]);
  } else if (len <= 65535) {
    hdr = Buffer.alloc(4);
    hdr[0] = b0;
    hdr[1] = maskBit | 126;
    hdr.writeUInt16BE(len, 2);
  } else {
    hdr = Buffer.alloc(10);
    hdr[0] = b0;
    hdr[1] = maskBit | 127;
    hdr.writeBigUInt64BE(BigInt(len), 2);
  }
  if (!masked) return Buffer.concat([hdr, payloadBuf]);
  const mask = crypto.randomBytes(4);
  const body = Buffer.alloc(payloadBuf.length);
  for (let i = 0; i < payloadBuf.length; i++) body[i] = payloadBuf[i] ^ mask[i & 3];
  return Buffer.concat([hdr, mask, body]);
}

class RawWsClient {
  constructor(pathAndQuery) {
    this.pathAndQuery = pathAndQuery;
    this.sock = null;
    this.buf = Buffer.alloc(0);
    this.messages = [];
    this.waiters = [];
    this.closeCode = null;
    this.closed = false;
  }

  connect() {
    return new Promise((resolve, reject) => {
      const key = crypto.randomBytes(16).toString('base64');
      const expectedAccept = crypto
        .createHash('sha1')
        .update(key + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11')
        .digest('base64');

      const sock = net.createConnection({ host: HOST, port: PORT });
      sock.setNoDelay(true);
      this.sock = sock;
      let upgraded = false;

      const timer = setTimeout(() => {
        sock.destroy();
        reject(new Error('WS handshake timeout'));
      }, 4000);

      sock.on('connect', () => {
        const req = [
          `GET ${this.pathAndQuery} HTTP/1.1`,
          `Host: ${HOST}:${PORT}`,
          'Upgrade: websocket',
          'Connection: Upgrade',
          `Sec-WebSocket-Key: ${key}`,
          'Sec-WebSocket-Version: 13',
          '',
          '',
        ].join('\r\n');
        sock.write(req);
      });

      sock.on('data', chunk => {
        this.buf = Buffer.concat([this.buf, chunk]);
        if (!upgraded) {
          const idx = this.buf.indexOf('\r\n\r\n');
          if (idx === -1) return;
          const hdrStr = this.buf.subarray(0, idx).toString('utf8');
          this.buf = this.buf.subarray(idx + 4);
          if (!hdrStr.startsWith('HTTP/1.1 101')) {
            clearTimeout(timer);
            reject(new Error('Expected 101 Switching Protocols, got: ' + hdrStr.split('\r\n')[0]));
            return;
          }
          const m = hdrStr.match(/sec-websocket-accept:\s*([^\r\n]+)/i);
          if (!m || m[1].trim() !== expectedAccept) {
            clearTimeout(timer);
            reject(new Error('Invalid Sec-WebSocket-Accept header'));
            return;
          }
          upgraded = true;
          clearTimeout(timer);
          this._drainFrames();
          resolve(this);
          return;
        }
        this._drainFrames();
      });

      sock.on('close', () => {
        this.closed = true;
        this._flushWaiters();
      });
      sock.on('error', err => {
        if (!upgraded) {
          clearTimeout(timer);
          reject(err);
        }
      });
    });
  }

  _drainFrames() {
    while (this.buf.length >= 2) {
      const b0 = this.buf[0];
      const b1 = this.buf[1];
      const opcode = b0 & 0x0f;
      const masked = (b1 & 0x80) !== 0;
      let plen = b1 & 0x7f;
      let off = 2;
      if (plen === 126) {
        if (this.buf.length < 4) return;
        plen = this.buf.readUInt16BE(2);
        off = 4;
      } else if (plen === 127) {
        if (this.buf.length < 10) return;
        plen = Number(this.buf.readBigUInt64BE(2));
        off = 10;
      }
      if (masked) off += 4;
      if (this.buf.length < off + plen) return;
      const payload = this.buf.subarray(off, off + plen);
      this.buf = this.buf.subarray(off + plen);

      if (opcode === 0x1) {
        const msg = JSON.parse(payload.toString('utf8'));
        this.messages.push({ msg, at: performance.now() });
        this._flushWaiters();
      } else if (opcode === 0x9) {
        // Respond to server Ping with Pong
        this.sock.write(encodeClientWsFrame(0xA, payload));
      } else if (opcode === 0x8) {
        this.closeCode = payload.length >= 2 ? payload.readUInt16BE(0) : 1005;
        this.closed = true;
        this._flushWaiters();
      }
    }
  }

  _flushWaiters() {
    const keep = [];
    for (const w of this.waiters) {
      const idx = this.messages.findIndex(entry => w.pred(entry.msg));
      if (idx !== -1) {
        const hit = this.messages.splice(idx, 1)[0];
        clearTimeout(w.timer);
        w.resolve(hit);
      } else if (this.closed && w.rejectOnClose) {
        clearTimeout(w.timer);
        w.reject(new Error('WS closed before matching message (code=' + this.closeCode + ')'));
      } else {
        keep.push(w);
      }
    }
    this.waiters = keep;
  }

  waitFor(pred, timeoutMs = 3000, rejectOnClose = true) {
    const idx = this.messages.findIndex(entry => pred(entry.msg));
    if (idx !== -1) {
      return Promise.resolve(this.messages.splice(idx, 1)[0]);
    }
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.waiters = this.waiters.filter(w => w.timer !== timer);
        reject(new Error('Timed out waiting for WS message'));
      }, timeoutMs);
      this.waiters.push({ pred, resolve, reject, timer, rejectOnClose });
    });
  }

  sendJson(obj) {
    const buf = Buffer.from(JSON.stringify(obj), 'utf8');
    this.sock.write(encodeClientWsFrame(0x1, buf));
  }

  sendRaw(buf) {
    this.sock.write(buf);
  }

  close() {
    if (!this.sock) return;
    try {
      const codeBuf = Buffer.alloc(2);
      codeBuf.writeUInt16BE(1000, 0);
      this.sock.write(encodeClientWsFrame(0x8, codeBuf));
    } catch {}
    this.sock.end();
  }
}

function pct(sorted, p) {
  if (!sorted.length) return 0;
  const idx = Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length));
  return sorted[idx];
}

async function httpJson(path, method = 'GET', body = null) {
  const t0 = performance.now();
  const r = await fetch(`${BASE}${path}`, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : {},
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await r.text();
  const ms = performance.now() - t0;
  let json = null;
  try { json = JSON.parse(text); } catch {}
  return { status: r.status, headers: r.headers, json, text, ms };
}

function rawTcpExchange(payloadBuf, waitMs = 300) {
  return new Promise(resolve => {
    const sock = net.createConnection({ host: HOST, port: PORT });
    let out = Buffer.alloc(0);
    const done = () => {
      try { sock.destroy(); } catch {}
      resolve(out.toString('utf8'));
    };
    const t = setTimeout(done, waitMs);
    sock.on('connect', () => sock.write(payloadBuf));
    sock.on('data', d => { out = Buffer.concat([out, d]); });
    sock.on('end', () => { clearTimeout(t); done(); });
    sock.on('error', () => { clearTimeout(t); done(); });
  });
}

// -----------------------------------------------------------------------------
// Test Suite Execution
// -----------------------------------------------------------------------------
const results = {};

// 1. Health, CORS, Prefix Stripping & Room Creation
{
  const h = await httpJson('/health');
  assert.equal(h.status, 200, 'GET /health must return 200');
  assert.equal(h.json.ok, true);
  assert.equal(h.json.default_room, 'MAIN');
  assert.equal(h.headers.get('access-control-allow-origin'), '*');

  // Prefix-stripped path must also work cleanly (for ./mp/ reverse proxy!)
  const hMp = await httpJson('/mp/health');
  assert.equal(hMp.status, 200);
  assert.equal(hMp.json.ok, true);

  // Private 4-char friend room creation
  const cr = await httpJson('/room/create', 'POST', {});
  assert.equal(cr.status, 200);
  assert.equal(cr.json.ok, true);
  assert.match(cr.json.room, /^[A-Z0-9]{4}$/);

  const rms = await httpJson('/rooms');
  assert.equal(rms.status, 200);
  assert.ok(rms.json.rooms.some(r => r.room === 'MAIN'));
  assert.ok(rms.json.rooms.some(r => r.room === cr.json.room));
  results.health_and_rooms = { status: h.status, engine: h.json.engine, private_room: cr.json.room, health_ms: +h.ms.toFixed(2) };
  console.log('PASS 1/6 Health, CORS, prefix stripping & private room code:', cr.json.room);
}

// 2. 2-Client WebSocket + HTTP /sync Handshake & < 15 ms Round-Trip
{
  const room = 'RT' + Date.now().toString(36).slice(-4).toUpperCase();
  const wsA = await new RawWsClient(`/ws?room=${room}&name=Alice&player_id=alice-rt&who=101`).connect();
  const wA = await wsA.waitFor(m => m.kind === 'welcome');
  assert.equal(wA.msg.room, room);

  const wsB = await new RawWsClient(`/ws?room=${room}&name=Bob&player_id=bob-rt&who=202`).connect();
  const wB = await wsB.waitFor(m => m.kind === 'welcome');
  assert.equal(wB.msg.players.length, 2);

  // Also join HTTP /sync client C in the exact same room (cross-transport test!)
  const httpJoin = await httpJson('/join', 'POST', {
    room, player_id: 'carol-http', who: 303, name: 'Carol', wardrobe_preset: 'knight', equipped_item_id: 'c4',
  });
  assert.equal(httpJoin.status, 200);
  assert.equal(httpJoin.json.players.length, 3);

  // Measure 20 real-time WS pose round-trips Alice -> Server -> Bob
  const rtts = [];
  for (let i = 1; i <= 20; i++) {
    const targetX = 100 + i * 2.5;
    const t0 = performance.now();
    wsA.sendJson({
      type: 'sync', x: targetX, y: 36.2, z: -12.0, vx: 4.5, vy: 0, vz: 0,
      yaw: 0.75, pitch: -0.05, anim_state: 'run',
      wardrobe_preset: 'spaceman', face_id: 9, torso_id: 1, hat_id: 2, equipped_item_id: 'dynamite',
    });
    const hit = await wsB.waitFor(m =>
      Array.isArray(m.players) && m.players.some(p => p.player_id === 'alice-rt' && Math.abs(p.x - targetX) < 0.01)
    );
    rtts.push(hit.at - t0);
  }
  rtts.sort((a, b) => a - b);
  const wsP50 = pct(rtts, 50);
  const wsP95 = pct(rtts, 95);
  assert.ok(wsP95 < 15, `Expected 2-client WS round-trip p95 < 15ms, got ${wsP95.toFixed(2)}ms`);

  // Verify HTTP /sync client sees Alice's latest position & wardrobe immediately!
  const httpSync = await httpJson('/sync', 'POST', {
    room, player_id: 'carol-http', since_seq: 0,
    x: 55.0, y: 35.0, z: 22.0, yaw: 1.2, anim_state: 'walk',
  });
  assert.equal(httpSync.status, 200);
  const aliceFromHttp = httpSync.json.players.find(p => p.player_id === 'alice-rt');
  assert.ok(aliceFromHttp && Math.abs(aliceFromHttp.x - 150) < 0.01);
  assert.equal(aliceFromHttp.wardrobe_preset, 'spaceman');
  assert.equal(aliceFromHttp.equipped_item_id, 'dynamite');

  // Verify WS Client B receives Carol's HTTP /sync pose push automatically!
  const carolSeenByWs = await wsB.waitFor(m =>
    Array.isArray(m.players) && m.players.some(p => p.player_id === 'carol-http' && Math.abs(p.x - 55.0) < 0.01)
  );
  assert.ok(carolSeenByWs);

  wsA.close();
  wsB.close();
  await httpJson('/leave', 'POST', { room, player_id: 'carol-http', leave: true });
  results.two_client_rt = { ws_p50_ms: +wsP50.toFixed(2), ws_p95_ms: +wsP95.toFixed(2), http_sync_ms: +httpSync.ms.toFixed(2) };
  console.log(`PASS 2/6 2-client WS + HTTP /sync cross-transport: WS p50=${wsP50.toFixed(2)}ms, p95=${wsP95.toFixed(2)}ms (<15ms), HTTP=${httpSync.ms.toFixed(2)}ms`);
}

// 3. Late-Joiner World Sync: 50/50 Bricks + Dynamite & Explosion Events
{
  const room = 'LATE' + Date.now().toString(36).slice(-4).toUpperCase();
  const wsA = await new RawWsClient(`/ws?room=${room}&name=BuilderA&player_id=late-a&who=501`).connect();
  await wsA.waitFor(m => m.kind === 'welcome');

  const bricks50 = [];
  for (let i = 0; i < 50; i++) {
    bricks50.push([10 + i, 35 + (i % 4), -20 + (i % 7), 1 + (i % 15), i + 1, 501]);
  }
  wsA.sendJson({
    type: 'sync',
    x: 30, y: 38, z: -15, yaw: 0.4, anim_state: 'idle', equipped_item_id: 'dynamite',
    bricks: bricks50,
    events: [
      { kind: 'DYNAMITE_THROW', x: 32, y: 39, z: -15, vx: 12, vy: 6, vz: 0, radius: 4.5, power: 34, payload: 'fuse=1.5' },
      { kind: 'EXPLOSION_BLAST', x: 44, y: 36, z: -15, radius: 6.2, power: 52, payload: 'dynamite_boom' },
    ],
  });
  await wsA.waitFor(m => m.seq >= 52);

  // Late Joiner B connects via WebSocket AFTER all 50 bricks & blast events!
  const wsB = await new RawWsClient(`/ws?room=${room}&name=LateJoinerB&player_id=late-b&who=502`).connect();
  const welcomeB = await wsB.waitFor(m => m.kind === 'welcome');
  assert.equal(welcomeB.msg.full_sync, true);
  assert.equal(welcomeB.msg.bricks.length, 50, `Expected 50/50 bricks on late WS join, got ${welcomeB.msg.bricks.length}`);
  const brickMapB = new Map(welcomeB.msg.bricks.map(b => [`${b.x},${b.y},${b.z}`, b.id]));
  for (const [x, y, z, id] of bricks50) {
    assert.equal(brickMapB.get(`${x},${y},${z}`), id, `Missing brick at ${x},${y},${z}`);
  }
  assert.ok(welcomeB.msg.events.some(e => e.kind === 'DYNAMITE_THROW'), 'Late joiner missing DYNAMITE_THROW');
  assert.ok(welcomeB.msg.events.some(e => e.kind === 'EXPLOSION_BLAST'), 'Late joiner missing EXPLOSION_BLAST');

  // Late Joiner C connects via HTTP /join AFTER all 50 bricks & blast events!
  const httpLate = await httpJson('/join', 'POST', { room, player_id: 'late-c', who: 503, name: 'LateHttpC' });
  assert.equal(httpLate.status, 200);
  assert.equal(httpLate.json.bricks.length, 50);
  assert.ok(httpLate.json.events.some(e => e.kind === 'DYNAMITE_THROW'));
  assert.ok(httpLate.json.events.some(e => e.kind === 'EXPLOSION_BLAST'));

  wsA.close();
  wsB.close();
  await httpJson('/leave', 'POST', { room, player_id: 'late-c', leave: true });
  results.late_joiner = { bricks_synced: welcomeB.msg.bricks.length, events_synced: welcomeB.msg.events.length };
  console.log('PASS 3/6 Late-joiner world sync: 50/50 bricks + DYNAMITE_THROW + EXPLOSION_BLAST received on both WS & HTTP!');
}

// 4. 10-Way Concurrent Stress Test (10 simultaneous players @ 20 Hz moving/building/blasting)
{
  const room = 'STRS' + Date.now().toString(36).slice(-4).toUpperCase();
  const wsClients = [];
  const httpPeers = [];
  const latencies = [];
  let httpErrors = 0;

  // 6 WebSocket peers + 4 HTTP /sync peers = 10 concurrent players in same room!
  for (let i = 0; i < 6; i++) {
    const c = await new RawWsClient(`/ws?room=${room}&name=WsPeer${i}&player_id=stress-ws-${i}&who=${700 + i}`).connect();
    await c.waitFor(m => m.kind === 'welcome');
    wsClients.push({ id: `stress-ws-${i}`, who: 700 + i, client: c, seq: 0 });
  }
  for (let i = 0; i < 4; i++) {
    const pid = `stress-http-${i}`;
    const j = await httpJson('/join', 'POST', { room, player_id: pid, who: 800 + i, name: `HttpPeer${i}` });
    assert.equal(j.status, 200);
    httpPeers.push({ id: pid, who: 800 + i, seq: j.json.seq });
  }

  // Run 40 ticks at 20 Hz (50ms interval = 2.0s -> 400 concurrent player updates + 100 bricks + 20 blasts!)
  const TICKS = 40;
  for (let tick = 0; tick < TICKS; tick++) {
    const tickStart = performance.now();
    // 6 WS clients send simultaneously
    for (let i = 0; i < wsClients.length; i++) {
      const p = wsClients[i];
      const bricks = (tick % 4 === 0) ? [[200 + i * 20 + tick, 36, 10 + i, 3 + i, tick + 1, p.who]] : [];
      const events = (tick % 10 === 0 && i === 0) ? [{ kind: 'EXPLOSION_BLAST', x: 200 + tick, y: 36, z: 10, radius: 5, power: 40, payload: `t${tick}` }] : [];
      p.client.sendJson({
        type: 'sync',
        x: 20 + i * 5 + tick * 0.5, y: 35, z: -10 + i * 3,
        vx: 5, vy: 0, vz: 0, yaw: tick * 0.1, anim_state: 'run',
        bricks, events,
      });
    }
    // 4 HTTP clients sync concurrently in parallel
    await Promise.all(httpPeers.map(async (p, i) => {
      const bricks = (tick % 5 === 0) ? [[400 + i * 20 + tick, 36, -10 - i, 9 + i, tick + 1, p.who]] : [];
      const r = await httpJson('/sync', 'POST', {
        room, player_id: p.id, who: p.who, since_seq: p.seq,
        x: -20 - i * 5 - tick * 0.5, y: 35, z: 15 + i * 2,
        vx: -5, vy: 0, vz: 0, yaw: -tick * 0.1, anim_state: 'walk',
        bricks,
      });
      if (r.status !== 200 || !r.json?.ok) httpErrors++;
      else {
        p.seq = r.json.seq;
        latencies.push(r.ms);
      }
    }));

    const elapsed = performance.now() - tickStart;
    if (elapsed < 50) await new Promise(r => setTimeout(r, 50 - elapsed));
  }

  // Verify ALL 10 players stayed registered & converged on room state with 0 errors
  const verify = await httpJson('/sync', 'POST', { room, player_id: 'stress-http-0', since_seq: 0 });
  assert.equal(verify.status, 200);
  assert.equal(verify.json.players.length, 10, `Expected all 10 peers active, got ${verify.json.players.length}`);
  assert.equal(httpErrors, 0, `Expected 0 HTTP errors under 10-way stress, got ${httpErrors}`);
  assert.ok(verify.json.bricks.length >= 90, `Expected >=90 synced bricks, got ${verify.json.bricks.length}`);

  latencies.sort((a, b) => a - b);
  const stressP50 = pct(latencies, 50);
  const stressP95 = pct(latencies, 95);
  const stressP99 = pct(latencies, 99);
  assert.ok(stressP95 < 15, `Expected 10-way stress p95 < 15ms, got ${stressP95.toFixed(2)}ms`);

  for (const p of wsClients) {
    assert.equal(p.client.closed, false, `WS peer ${p.id} dropped unexpectedly!`);
    p.client.close();
  }
  for (const p of httpPeers) {
    await httpJson('/leave', 'POST', { room, player_id: p.id, leave: true });
  }
  results.stress_10way = {
    peers: 10,
    ticks: TICKS,
    bricks_converged: verify.json.bricks.length,
    errors: httpErrors,
    p50_ms: +stressP50.toFixed(2),
    p95_ms: +stressP95.toFixed(2),
    p99_ms: +stressP99.toFixed(2),
  };
  console.log(`PASS 4/6 10-way 20Hz stress test: 10/10 peers, ${verify.json.bricks.length} bricks, 0 errors, p50=${stressP50.toFixed(2)}ms p95=${stressP95.toFixed(2)}ms p99=${stressP99.toFixed(2)}ms (<15ms)!`);
}

// 5. Fail-Closed Negative Security & Malformed/Oversized Frame Resilience
{
  // 5a. Raw binary garbage over TCP
  await rawTcpExchange(Buffer.from([0xff, 0x00, 0xde, 0xad, 0xbe, 0xef, 0x0d, 0x0a, 0x0d, 0x0a]));

  // 5b. Invalid HTTP verb/version
  const badHttp = await rawTcpExchange(Buffer.from('BADVERB / HTTP/9.9\r\nHost: x\r\n\r\n'));
  assert.ok(badHttp.includes('400 Bad Request'), `Expected 400 on malformed HTTP, got: ${badHttp.slice(0, 80)}`);

  // 5c. Oversized > 64 KB HTTP POST body -> 413 Payload Too Large
  const bigBody = JSON.stringify({ room: 'SEC', player_id: 'x', name: 'A'.repeat(70000) });
  const bigResp = await fetch(`${BASE}/sync`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: bigBody,
  });
  assert.equal(bigResp.status, 413, `Expected 413 for >64KB HTTP body, got ${bigResp.status}`);

  // 5d. Out-of-bounds coordinates -> 400 Bad Request
  const oob = await httpJson('/sync', 'POST', { room: 'SEC', player_id: 'oob', x: 9999999, y: 1, z: 1 });
  assert.equal(oob.status, 400);

  // 5e. Unmasked client WebSocket frame -> server closes cleanly (1002)
  const wsUnmasked = await new RawWsClient('/ws?room=SEC&name=Bad1&player_id=bad-unmasked').connect();
  await wsUnmasked.waitFor(m => m.kind === 'welcome');
  wsUnmasked.sendRaw(encodeClientWsFrame(0x1, Buffer.from('{"x":1}'), { masked: false }));
  await new Promise(r => setTimeout(r, 80));
  assert.equal(wsUnmasked.closed, true, 'Unmasked WS client frame must be rejected & closed');

  // 5f. Non-zero RSV bits -> server closes cleanly (1002)
  const wsRsv = await new RawWsClient('/ws?room=SEC&name=Bad2&player_id=bad-rsv').connect();
  await wsRsv.waitFor(m => m.kind === 'welcome');
  wsRsv.sendRaw(encodeClientWsFrame(0x1, Buffer.from('{}'), { masked: true, rsv: 4 }));
  await new Promise(r => setTimeout(r, 80));
  assert.equal(wsRsv.closed, true, 'Non-zero RSV WS frame must be rejected & closed');

  // 5g. Oversized > 64 KB WebSocket frame -> server rejects with 1009 & closes cleanly
  const wsHuge = await new RawWsClient('/ws?room=SEC&name=Bad3&player_id=bad-huge').connect();
  await wsHuge.waitFor(m => m.kind === 'welcome');
  wsHuge.sendRaw(encodeClientWsFrame(0x1, Buffer.alloc(70000, 65), { masked: true }));
  await new Promise(r => setTimeout(r, 100));
  assert.equal(wsHuge.closed, true, 'Oversized >64KB WS frame must be rejected & closed');

  // 5h. Malformed JSON inside valid WS text frame -> server stays alive (0 crashes!)
  const wsBadJson = await new RawWsClient('/ws?room=SEC&name=Bad4&player_id=bad-json').connect();
  await wsBadJson.waitFor(m => m.kind === 'welcome');
  wsBadJson.sendRaw(encodeClientWsFrame(0x1, Buffer.from('{broken json!!!'), { masked: true }));
  const errFrame = await wsBadJson.waitFor(m => m.ok === false && m.error === 'InvalidJson');
  assert.equal(errFrame.msg.error, 'InvalidJson');
  wsBadJson.close();

  // Final server health check proves 0 crashes & rejected frames accounted for!
  const finalH = await httpJson('/health');
  assert.equal(finalH.status, 200);
  assert.equal(finalH.json.ok, true);
  assert.ok(finalH.json.rejected_frames >= 5, `Expected rejected_frames >= 5, got ${finalH.json.rejected_frames}`);
  results.negative_security = {
    final_health_status: finalH.status,
    rejected_frames_recorded: finalH.json.rejected_frames,
    uptime_ms: finalH.json.uptime_ms,
  };
  console.log(`PASS 5/6 Negative security & malformed/oversized frames: server 200 OK, 0 crashes, rejected_frames=${finalH.json.rejected_frames}!`);
}

// 6. Real js/coop.js Drop-In Client Live End-to-End Sync Against Pure-Blood Server
{
  const prevCrypto = globalThis.crypto;
  globalThis.crypto ||= crypto.webcrypto;
  const prevDoc = globalThis.document;
  globalThis.document = { addEventListener() {}, removeEventListener() {}, getElementById() { return {}; } };
  const prevAdd = globalThis.addEventListener;
  const prevRem = globalThis.removeEventListener;
  globalThis.addEventListener = () => {};
  globalThis.removeEventListener = () => {};

  const coopSrc = (await readFile(new URL('../js/coop.js', import.meta.url), 'utf8'))
    .replace("import {person,lookOf,animate,face} from './people.js';",
      'const lookOf=x=>({skin:0xf7c92a,top:0x2358b8,low:0x1f3c7a,hat:1,hatC:0xf6b91c,seed:x}),person=L=>({L,g:{position:makeVec(),rotation:{y:0},scale:{set(){}}}}),animate=()=>{},face=()=>{};')
    .replace("import {M} from './worldgen.js';", 'const M={length:80};')
    .replaceAll("from './", "from '" + new URL('../js/', import.meta.url).href);

  globalThis.makeVec = (x = 0, y = 0, z = 0) => {
    const v = {
      x, y, z,
      set(nx, ny, nz) { v.x = nx; v.y = ny; v.z = nz; return v; },
      clone() { return globalThis.makeVec(v.x, v.y, v.z); },
      copy(o) { v.x = o.x; v.y = o.y; v.z = o.z; return v; },
      fromArray(a) { v.x = a[0]; v.y = a[1]; v.z = a[2]; return v; },
      toArray() { return [v.x, v.y, v.z]; },
      distanceTo(o) { return Math.hypot(v.x - o.x, v.y - o.y, v.z - o.z); },
      lerp(o, t) { v.x += (o.x - v.x) * t; v.y += (o.y - v.y) * t; v.z += (o.z - v.z) * t; return v; },
    };
    return v;
  };

  const { join } = await import('data:text/javascript;base64,' + Buffer.from(coopSrc).toString('base64'));
  const room = 'COOP' + Date.now().toString(36).slice(-4).toUpperCase();

  function makeMockGame(startPos) {
    const blocks = new Map(), sceneAdded = new Set(), blasts = [], toasts = [];
    const world = {
      edits: new Map(),
      chunk: () => true,
      mark() {},
      set(x, y, z, id, remote) {
        assert.equal(remote, true);
        blocks.set(`${x},${y},${z}`, id);
        return true;
      },
    };
    const game = {
      world,
      tool: 'dynamite',
      player: {
        pos: globalThis.makeVec(...startPos),
        vel: globalThis.makeVec(2, 0, 0),
        yaw: 0.5,
        pitch: 0,
        man: { g: { rotation: { y: 0.5 } }, cfg: { id: 'spaceman', skin: 0xf7c92a, top: 0x2358b8, low: 0x2358b8, hatC: 0x2358b8, face: 9, torso: 1, hat: 2, gear: 1 } },
      },
      view: { scene: { add: m => sceneAdded.add(m), remove: m => sceneAdded.delete(m) } },
      sfx() {},
      toast(a, b) { toasts.push([a, b]); },
      fx: { boom(p, r) { blasts.push({ x: p.x, y: p.y, z: p.z, r, dmg: 0, fxOnly: true }); } },
      explode(p, r, dmg) { blasts.push({ x: p.x, y: p.y, z: p.z, r, dmg }); },
    };
    return { game, blocks, sceneAdded, blasts, toasts };
  }

  const gA = makeMockGame([10, 35, 10]);
  const gB = makeMockGame([20, 35, 20]);
  // Disable local BroadcastChannel by passing distinct rooms? No — test pure network path by stubbing BroadcastChannel!
  const prevBC = globalThis.BroadcastChannel;
  globalThis.BroadcastChannel = undefined;
  const stepA = join(gA.game, room, { baseUrl: BASE, name: 'iPad-Leif', playerId: 'coop-a-' + room, who: 901 });
  const stepB = join(gB.game, room, { baseUrl: BASE, name: 'Mac-Friend', playerId: 'coop-b-' + room, who: 902 });

  // Wait for join, then place bricks + trigger explosion on A -> step both -> verify B receives them over Pure-Blood server!
  await new Promise(r => setTimeout(r, 120));
  gA.game.world.onEdit(12, 36, 14, 5);
  gA.game.world.onEdit(13, 36, 14, 9);
  gA.game.explode(globalThis.makeVec(15, 36, 15), 5.5, 42, null);

  for (let i = 0; i < 6; i++) {
    stepA(0.05);
    stepB(0.05);
    await new Promise(r => setTimeout(r, 60));
  }

  assert.equal(gB.blocks.get('12,36,14'), 5, 'coop.js client B must receive brick 1 via Pure-Blood server');
  assert.equal(gB.blocks.get('13,36,14'), 9, 'coop.js client B must receive brick 2 via Pure-Blood server');
  assert.equal(gB.sceneAdded.size, 1, 'coop.js client B must spawn remote Adult Minifig for A');
  assert.ok(gB.blasts.length >= 1, 'coop.js client B must replay remote EXPLOSION_BLAST');

  stepA.disconnect();
  stepB.disconnect();
  globalThis.BroadcastChannel = prevBC;
  globalThis.document = prevDoc;
  globalThis.addEventListener = prevAdd;
  globalThis.removeEventListener = prevRem;
  if (!prevCrypto) delete globalThis.crypto;
  delete globalThis.makeVec;

  results.coop_js_live_e2e = {
    bricks_received: gB.blocks.size,
    remote_minifigs: gB.sceneAdded.size,
    remote_blasts: gB.blasts.length,
    transport_A: stepA.getState().transport,
    transport_B: stepB.getState().transport,
  };
  console.log('PASS 6/6 js/coop.js drop-in client live E2E sync over Pure-Blood server (bricks + remote minifig + explosion blast)!');
}

console.log('\n=== MULTIPLAYER BLOOD VERIFICATION SUMMARY ===');
console.log(JSON.stringify(results, null, 2));
