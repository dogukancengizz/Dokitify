'use strict';
// Discord Rich Presence: connects directly to the Discord desktop client over local IPC (no extra package required).
const net = require('net');
const crypto = require('crypto');

let cfg = { enabled: false, clientId: '' };
let sock = null;
let ready = false;
let connecting = false;
let timer = null;
let pending = null; // most recent activity to send (null = clear)
let statusCb = () => {};
let lastStatus = '';

function setStatus(s) {
  if (s !== lastStatus) { lastStatus = s; statusCb(s); }
}

function frame(op, payload) {
  const data = Buffer.from(JSON.stringify(payload), 'utf8');
  const buf = Buffer.alloc(8 + data.length);
  buf.writeInt32LE(op, 0);
  buf.writeInt32LE(data.length, 4);
  data.copy(buf, 8);
  return buf;
}

function pipePath(i) {
  return process.platform === 'win32' ? '\\\\?\\pipe\\discord-ipc-' + i : '/tmp/discord-ipc-' + i;
}

function tryConnect(i) {
  return new Promise((resolve) => {
    const s = net.connect(pipePath(i));
    const fail = () => { s.destroy(); resolve(null); };
    s.once('error', fail);
    s.once('connect', () => { s.removeListener('error', fail); resolve(s); });
  });
}

async function connect() {
  if (connecting || ready || !cfg.enabled || !/^\d{15,25}$/.test(cfg.clientId)) return;
  connecting = true;
  let s = null;
  for (let i = 0; i < 10 && !s; i++) s = await tryConnect(i);
  connecting = false;
  if (!s) { setStatus('no-discord'); schedule(); return; }

  sock = s;
  let buf = Buffer.alloc(0);
  s.on('data', (chunk) => {
    buf = Buffer.concat([buf, chunk]);
    while (buf.length >= 8) {
      const len = buf.readInt32LE(4);
      if (buf.length < 8 + len) break;
      const op = buf.readInt32LE(0);
      let msg = null;
      try { msg = JSON.parse(buf.slice(8, 8 + len).toString('utf8')); } catch (e) { /* malformed frame */ }
      buf = buf.slice(8 + len);
      if (op === 3) s.write(frame(4, msg || {})); // PING -> PONG
      if (msg && msg.evt === 'READY') { ready = true; setStatus('connected'); push(); }
      if (msg && msg.evt === 'ERROR') setStatus('error');
    }
  });
  const dead = () => {
    if (sock !== s) return; // an older socket closing must not disturb the current connection
    sock = null; ready = false;
    if (cfg.enabled) { setStatus('no-discord'); schedule(); }
  };
  s.on('close', dead);
  s.on('error', dead);
  s.write(frame(0, { v: 1, client_id: cfg.clientId }));
}

function schedule() {
  if (timer || !cfg.enabled) return;
  timer = setTimeout(() => { timer = null; connect(); }, 15000);
}

function clip(text) {
  let t = String(text || '').trim().slice(0, 120);
  if (t.length < 2) t = t + '  ';
  return t;
}

function push() {
  if (!ready || !sock) return;
  const activity = pending
    ? {
        type: 2,
        details: clip(pending.title),
        state: clip(pending.artist || '-'),
        timestamps: pending.start ? { start: pending.start, end: pending.end || undefined } : undefined,
        assets: pending.album ? { large_text: clip(pending.album) } : undefined,
        instance: false
      }
    : undefined;
  try {
    sock.write(frame(1, {
      cmd: 'SET_ACTIVITY',
      args: { pid: process.pid, activity },
      nonce: crypto.randomUUID()
    }));
  } catch (e) { /* the connection may have closed */ }
}

function disconnect() {
  if (timer) { clearTimeout(timer); timer = null; }
  if (sock) { try { sock.destroy(); } catch (e) { /* yok say */ } }
  sock = null;
  ready = false;
}

function configure(next) {
  const was = cfg;
  cfg = { enabled: !!next.enabled, clientId: String(next.clientId || '').trim() };
  if (!cfg.enabled) { disconnect(); setStatus('off'); return; }
  if (!/^\d{15,25}$/.test(cfg.clientId)) { disconnect(); setStatus('bad-id'); return; }
  if (was.clientId !== cfg.clientId) disconnect();
  setStatus(ready ? 'connected' : 'connecting');
  connect();
}

function setActivity(a) {
  pending = a || null;
  push();
}

function onStatus(cb) { statusCb = cb; }

module.exports = { configure, setActivity, onStatus, disconnect };
