'use strict';
// Local data store with atomic writes, backup copies and independent user workspaces.
const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const crypto = require('crypto');

const FILES = { library: 'library.json', user: 'user.json', lyrics: 'lyrics.json' };
let ROOT = null;
let PROFILE_META = { active: 'user-1', profiles: [{ id: 'user-1', name: 'User 1', createdAt: Date.now() }] };
const seq = {};
const written = {};
const chains = {};
const lastBak = {};

const profileFile = () => path.join(ROOT, 'profiles.json');
const profileDir = (id) => path.join(ROOT, 'profiles', id);
const activeDbDir = () => path.join(profileDir(PROFILE_META.active), 'db');

function saveProfileMeta() {
  try {
    const f = profileFile();
    const tmp = f + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(PROFILE_META, null, 2), 'utf8');
    fs.renameSync(tmp, f);
  } catch (e) { log('profiles metadata save failed', e); }
}

function readProfileMeta() {
  try {
    const p = JSON.parse(fs.readFileSync(profileFile(), 'utf8'));
    if (p && Array.isArray(p.profiles) && p.profiles.length) {
      PROFILE_META.profiles = p.profiles.filter((x) => x && /^[a-z0-9-]{3,48}$/i.test(x.id) && typeof x.name === 'string');
      if (!PROFILE_META.profiles.length) throw new Error('empty profiles');
      PROFILE_META.active = PROFILE_META.profiles.some((x) => x.id === p.active) ? p.active : PROFILE_META.profiles[0].id;
      return;
    }
  } catch (e) { /* first run or malformed metadata */ }
  PROFILE_META = { active: 'user-1', profiles: [{ id: 'user-1', name: 'User 1', createdAt: Date.now() }] };
}

function ensureProfile(id) {
  fs.mkdirSync(path.join(profileDir(id), 'db'), { recursive: true });
}

function init(root) {
  ROOT = root;
  ['artwork', 'backups', 'logs', 'bin', 'downloads', 'profiles'].forEach((d) => fs.mkdirSync(path.join(root, d), { recursive: true }));
  readProfileMeta();
  ensureProfile(PROFILE_META.active);
  // V1/V2 compatibility: migrate the old flat db/ folder into User 1 once.
  const legacy = path.join(root, 'db');
  const target = activeDbDir();
  try {
    if (fs.existsSync(legacy) && fs.readdirSync(target).length === 0) {
      fs.cpSync(legacy, target, { recursive: true, force: false });
    }
  } catch (e) { log('legacy db migration', e); }
  PROFILE_META.profiles.forEach((p) => ensureProfile(p.id));
  saveProfileMeta();
  try {
    const lf = path.join(root, 'logs', 'app.log');
    if (fs.existsSync(lf) && fs.statSync(lf).size > 1024 * 1024) fs.writeFileSync(lf, '');
  } catch (e) { /* non-critical */ }
}

const root = () => ROOT;
const dir = (name) => name === 'db' ? activeDbDir() : path.join(ROOT, name);

function listProfiles() {
  return PROFILE_META.profiles.map((p) => ({ id: p.id, name: p.name, createdAt: p.createdAt, active: p.id === PROFILE_META.active }));
}

function createProfile(name) {
  const clean = String(name || '').trim().replace(/[\\/:*?"<>|]/g, '').slice(0, 40);
  if (!clean) throw new Error('invalid-profile-name');
  if (PROFILE_META.profiles.length >= 20) throw new Error('profile-limit');
  const base = clean.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 24) || 'user';
  let id = base + '-' + crypto.randomBytes(3).toString('hex');
  while (PROFILE_META.profiles.some((p) => p.id === id)) id = base + '-' + crypto.randomBytes(3).toString('hex');
  const item = { id, name: clean, createdAt: Date.now() };
  PROFILE_META.profiles.push(item);
  ensureProfile(id);
  saveProfileMeta();
  return { ...item, active: false };
}

async function flush() {
  await Promise.all(Object.values(chains));
}

async function switchProfile(id) {
  if (!PROFILE_META.profiles.some((p) => p.id === id)) throw new Error('profile-not-found');
  // Finish writes in the old workspace before changing the active database path.
  await flush();
  PROFILE_META.active = id;
  ensureProfile(id);
  Object.keys(seq).forEach((k) => { seq[k] = 0; written[k] = 0; chains[k] = Promise.resolve(); });
  saveProfileMeta();
  return listProfiles();
}

function file(key) {
  if (!FILES[key]) throw new Error('Invalid store key: ' + key);
  return path.join(activeDbDir(), FILES[key]);
}

function log(...args) {
  try {
    const text = args.map((a) => (a && a.stack ? a.stack : String(a))).join(' ');
    fs.appendFileSync(path.join(dir('logs'), 'app.log'), '[' + new Date().toISOString() + '] ' + text + '\n');
  } catch (e) { /* ignore logging failures */ }
}

function load(key) {
  const f = file(key);
  for (const p of [f, f + '.bak']) {
    try {
      const text = fs.readFileSync(p, 'utf8');
      if (text.trim()) return JSON.parse(text);
    } catch (e) { if (e.code !== 'ENOENT') log('load failed', p, e); }
  }
  return null;
}

async function writeAtomic(key, json, mySeq) {
  const f = file(key);
  const tmp = f + '.tmp';
  const fh = await fsp.open(tmp, 'w');
  try { await fh.writeFile(json, 'utf8'); await fh.sync(); } finally { await fh.close(); }
  if ((written[key] || 0) > mySeq) { await fsp.unlink(tmp).catch(() => {}); return; }
  const now = Date.now();
  if (fs.existsSync(f) && now - (lastBak[key] || 0) > 60000) {
    await fsp.copyFile(f, f + '.bak').catch(() => {}); lastBak[key] = now;
  }
  await fsp.rename(tmp, f);
  written[key] = mySeq;
}

function save(key, json) {
  const mySeq = (seq[key] = (seq[key] || 0) + 1);
  chains[key] = (chains[key] || Promise.resolve()).then(() => writeAtomic(key, json, mySeq)).catch((e) => log('save failed', key, e));
  return chains[key];
}

function saveSync(key, json) {
  const mySeq = (seq[key] = (seq[key] || 0) + 1);
  const f = file(key); const tmp = f + '.sync.tmp';
  const fd = fs.openSync(tmp, 'w');
  try { fs.writeSync(fd, json, null, 'utf8'); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
  fs.renameSync(tmp, f); written[key] = mySeq;
}

module.exports = { init, root, dir, file, load, save, saveSync, flush, log, FILES, listProfiles, createProfile, switchProfile };
