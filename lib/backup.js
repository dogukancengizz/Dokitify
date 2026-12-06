'use strict';
// Portable JSON export/import for profiles, library metadata, playlists and optional audio files.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const store = require('./store');

const FORMAT = 'dokitify-backup';
const ALL_SECTIONS = ['library', 'profile', 'playlists', 'favorites', 'stats', 'history', 'comments', 'settings', 'lyrics'];
const AUDIO_MAX_BYTES = 1024 * 1024 * 1024;          // single imported audio file
// Base64 grows data by 1/3 and the whole backup is one JSON string (V8 limit ~512 MB), so keep exports below this.
const AUDIO_EXPORT_MAX_BYTES = 350 * 1024 * 1024;

function readArtwork() {
  const out = {};
  const d = store.dir('artwork');
  for (const name of fs.readdirSync(d)) {
    try { out[name] = fs.readFileSync(path.join(d, name)).toString('base64'); } catch (e) { /* skip */ }
  }
  return out;
}

function selectedUser(user, sections) {
  const out = { version: user.version || 1 };
  if (sections.includes('settings')) out.settings = user.settings || {};
  const profile = {};
  if (sections.includes('profile')) {
    ['name', 'bio', 'avatar'].forEach((k) => { if (user.profile && k in user.profile) profile[k] = user.profile[k]; });
  }
  if (sections.includes('favorites')) {
    profile.allTime = (user.profile && user.profile.allTime) || [];
    profile.current = (user.profile && user.profile.current) || [];
  }
  if (Object.keys(profile).length) out.profile = profile;
  ['playlists', 'stats', 'history', 'comments'].forEach((k) => {
    if (sections.includes(k)) out[k] = user[k] || (k === 'stats' ? { songs: {}, totalSeconds: 0, totalPlays: 0 } : k === 'comments' ? {} : []);
  });
  return out;
}

function pack(opts) {
  opts = opts || {};
  const sections = Array.isArray(opts.sections) ? Array.from(new Set(opts.sections.filter((x) => ALL_SECTIONS.includes(x)))) : ALL_SECTIONS.slice();
  const payload = {
    format: FORMAT,
    version: 2,
    createdAt: new Date().toISOString(),
    sections,
    sourceProfile: store.listProfiles().find((p) => p.active) || null
  };
  if (sections.includes('library')) payload.library = store.load('library') || { version: 1, songs: [] };
  if (sections.some((k) => !['library', 'lyrics'].includes(k))) payload.user = selectedUser(store.load('user') || {}, sections);
  if (sections.includes('lyrics')) payload.lyrics = store.load('lyrics') || { items: {} };
  payload.artwork = opts.withArtwork ? readArtwork() : {};

  if (opts.includeAudio && payload.library && Array.isArray(payload.library.songs)) {
    payload.audio = {};
    let total = 0;
    for (const song of payload.library.songs) {
      if (!song || typeof song.path !== 'string') continue;
      let stat;
      try { stat = fs.statSync(song.path); } catch (e) { continue; }
      if (!stat.isFile()) continue;
      total += stat.size;
      if (total > AUDIO_EXPORT_MAX_BYTES) throw new Error('audio-export-size-limit');
      const ext = path.extname(song.path).toLowerCase();
      payload.audio[song.id] = {
        name: path.basename(song.path).slice(0, 180),
        ext: /^\.(mp3|wav|m4a|ogg|opus|flac|webm)$/.test(ext) ? ext : '.m4a',
        data: fs.readFileSync(song.path).toString('base64')
      };
    }
  }
  return payload;
}

function write(filePath, opts) {
  if (typeof opts === 'boolean') opts = { withArtwork: opts };
  const payload = pack(opts || {});
  let json = JSON.stringify(payload);
  const tmp = filePath + '.tmp';
  fs.writeFileSync(tmp, json, 'utf8');
  fs.renameSync(tmp, filePath);
  const bytes = Buffer.byteLength(json);
  json = null;
  return { bytes, sections: payload.sections };
}

function validate(obj) {
  if (!obj || obj.format !== FORMAT || typeof obj.version !== 'number') return false;
  if (obj.library && (typeof obj.library !== 'object' || !Array.isArray(obj.library.songs))) return false;
  if (obj.user && typeof obj.user !== 'object') return false;
  if (obj.lyrics && typeof obj.lyrics !== 'object') return false;
  if (obj.audio && typeof obj.audio !== 'object') return false;
  return true;
}

function clone(o) { return JSON.parse(JSON.stringify(o)); }
function uniqueById(current, incoming) {
  const out = Array.isArray(current) ? current.slice() : [];
  const ids = new Set(out.map((x) => x && x.id).filter(Boolean));
  const media = new Set(out.flatMap((x) => [x && x.ytId ? 'yt:' + x.ytId : '', x && x.path ? 'path:' + x.path : '']).filter(Boolean));
  (Array.isArray(incoming) ? incoming : []).forEach((raw) => {
    if (!raw || !raw.id) return;
    const k = raw.ytId ? 'yt:' + raw.ytId : raw.path ? 'path:' + raw.path : '';
    if (ids.has(raw.id) || (k && media.has(k))) return;
    out.push(raw); ids.add(raw.id); if (k) media.add(k);
  });
  return out;
}

function mergeStats(a, b) {
  const out = clone(a || { songs: {}, totalSeconds: 0, totalPlays: 0 });
  out.songs = out.songs || {};
  Object.entries((b && b.songs) || {}).forEach(([id, rawValue]) => {
    const value = rawValue || {};
    const old = out.songs[id] || { plays: 0, seconds: 0, last: 0 };
    out.songs[id] = {
      plays: (Number(old.plays) || 0) + (Number(value.plays) || 0),
      seconds: (Number(old.seconds) || 0) + (Number(value.seconds) || 0),
      last: Math.max(Number(old.last) || 0, Number(value.last) || 0)
    };
  });
  out.totalSeconds = (Number(out.totalSeconds) || 0) + (Number(b && b.totalSeconds) || 0);
  out.totalPlays = (Number(out.totalPlays) || 0) + (Number(b && b.totalPlays) || 0);
  return out;
}

function mergeUser(current, incoming, mode) {
  const out = clone(current || {});
  const src = incoming || {};
  if (mode === 'replace') {
    Object.keys(src).forEach((k) => {
      // A partial profile (e.g. favorites only) must not wipe name, bio and avatar.
      if (k === 'profile' && src.profile && typeof src.profile === 'object') out.profile = Object.assign({}, out.profile || {}, clone(src.profile));
      else out[k] = clone(src[k]);
    });
    return out;
  }
  // Merge mode keeps the local identity and preferences, while combining portable content.
  out.version = Math.max(Number(out.version) || 1, Number(src.version) || 1);
  out.profile = out.profile || {};
  if (!out.profile.name && src.profile && src.profile.name) out.profile.name = src.profile.name;
  if (!out.profile.bio && src.profile && src.profile.bio) out.profile.bio = src.profile.bio;
  if (!out.profile.avatar && src.profile && src.profile.avatar) out.profile.avatar = src.profile.avatar;
  for (const key of ['allTime', 'current']) {
    out.profile[key] = Array.from(new Set([...(out.profile[key] || []), ...((src.profile && src.profile[key]) || [])]));
  }
  out.playlists = uniqueById(out.playlists, src.playlists);
  out.history = [...(out.history || []), ...(Array.isArray(src.history) ? src.history : [])].filter(Boolean).sort((a, b) => (a.ts || 0) - (b.ts || 0)).slice(-20000);
  out.stats = mergeStats(out.stats, src.stats);
  out.comments = out.comments || {};
  Object.entries(src.comments || {}).forEach(([songId, entries]) => {
    out.comments[songId] = uniqueById(out.comments[songId], entries);
  });
  return out;
}

function extractAudio(obj) {
  const map = obj.audio || {};
  const importedDir = path.join(store.dir('downloads'), 'Imported Media');
  fs.mkdirSync(importedDir, { recursive: true });
  const updated = new Map();
  for (const [id, item] of Object.entries(map)) {
    if (!item || typeof item.data !== 'string' || !/^\.(mp3|wav|m4a|ogg|opus|flac|webm)$/i.test(item.ext || '')) continue;
    const bytes = Buffer.from(item.data, 'base64');
    if (!bytes.length || bytes.length > AUDIO_MAX_BYTES) continue;
    const safeName = String(item.name || 'audio' + item.ext).replace(/[\\/:*?"<>|]/g, '_').slice(-120);
    const filename = Date.now() + '-' + crypto.randomBytes(3).toString('hex') + '-' + safeName;
    const target = path.join(importedDir, filename);
    fs.writeFileSync(target, bytes);
    updated.set(id, target);
  }
  return updated;
}

function restore(filePath, mode) {
  mode = mode === 'merge' ? 'merge' : 'replace';
  let obj;
  try { obj = JSON.parse(fs.readFileSync(filePath, 'utf8')); } catch (e) { return { error: 'invalid' }; }
  if (!validate(obj)) return { error: 'invalid' };
  try { write(path.join(store.dir('backups'), 'before-restore-' + Date.now() + '.json'), { withArtwork: false }); } catch (e) { store.log(e); }

  const currentLibrary = store.load('library') || { version: 1, songs: [] };
  const currentUser = store.load('user') || {};
  const currentLyrics = store.load('lyrics') || { items: {} };
  const mediaPaths = obj.library ? extractAudio(obj) : new Map();

  if (obj.library) {
    const importedSongs = clone(obj.library.songs).filter((s) => s && typeof s === 'object');
    importedSongs.forEach((s) => { if (mediaPaths.has(s.id)) { s.path = mediaPaths.get(s.id); s.missing = false; } });
    const next = mode === 'merge' ? uniqueById(currentLibrary.songs, importedSongs) : importedSongs;
    store.saveSync('library', JSON.stringify({ version: 1, songs: next }));
  }
  if (obj.user) {
    const nextUser = mergeUser(currentUser, obj.user, mode);
    store.saveSync('user', JSON.stringify(nextUser));
  }
  if (obj.lyrics) {
    const incoming = obj.lyrics.items || {};
    const next = mode === 'merge' ? Object.assign({}, currentLyrics.items || {}, incoming) : incoming;
    store.saveSync('lyrics', JSON.stringify({ items: next }));
  }

  const art = obj.artwork || {};
  for (const name of Object.keys(art)) {
    if (!/^[A-Za-z0-9_-]+\.(jpg|png|webp|gif)$/.test(name)) continue;
    try { fs.writeFileSync(path.join(store.dir('artwork'), name), Buffer.from(art[name], 'base64')); } catch (e) { /* skip */ }
  }
  return { ok: true, mode, importedAudio: mediaPaths.size, sections: obj.sections || ALL_SECTIONS };
}

function autoBackup() {
  try {
    const day = new Date().toISOString().slice(0, 10);
    const profile = (store.listProfiles().find((p) => p.active) || {}).id || 'user-1';
    const target = path.join(store.dir('backups'), 'auto-' + profile + '-' + day + '.json');
    if (!fs.existsSync(target) && (store.load('user') || store.load('library'))) write(target, { withArtwork: false });
    const dir = store.dir('backups');
    const autos = fs.readdirSync(dir).filter((f) => /^auto-.*\.json$/.test(f))
      .map((f) => ({ f, t: fs.statSync(path.join(dir, f)).mtimeMs })).sort((a, b) => a.t - b.t);
    while (autos.length > 20) fs.unlinkSync(path.join(dir, autos.shift().f));
  } catch (e) { store.log('autobackup failed', e); }
}

module.exports = { write, restore, autoBackup, ALL_SECTIONS };
