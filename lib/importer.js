'use strict';
// Scans MP3/WAV files and reads metadata. Original files are never modified.
const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const crypto = require('crypto');
const store = require('./store');

const EXT = new Set(['.mp3', '.wav', '.m4a', '.ogg', '.opus', '.flac', '.webm']);
let mmPromise = null;

function loadMM() {
  if (!mmPromise) {
    mmPromise = import('music-metadata').catch((e) => {
      store.log('music-metadata yuklenemedi', e);
      return null;
    });
  }
  return mmPromise;
}

const sha1 = (v) => crypto.createHash('sha1').update(v).digest('hex');

async function collect(paths, out, state, depth = 0) {
  if (depth > 40) return; // protects against directory loops
  for (const p of paths) {
    if (state.cancelled()) return;
    let st;
    try { st = await fsp.stat(p); } catch (e) { continue; }
    if (st.isDirectory()) {
      let entries = [];
      try { entries = await fsp.readdir(p, { withFileTypes: true }); } catch (e) { continue; }
      const children = entries.map((en) => path.join(p, en.name));
      await collect(children, out, state, depth + 1);
    } else if (EXT.has(path.extname(p).toLowerCase())) {
      out.push(p);
    }
  }
}

function saveCover(picture) {
  if (!picture || !picture.data || !picture.data.length) return null;
  const fmt = String(picture.format || '').toLowerCase();
  const ext = fmt.includes('png') ? 'png' : fmt.includes('webp') ? 'webp' : fmt.includes('gif') ? 'gif' : 'jpg';
  const name = sha1(picture.data).slice(0, 16) + '.' + ext;
  const target = path.join(store.dir('artwork'), name);
  if (!fs.existsSync(target)) fs.writeFileSync(target, picture.data);
  return name;
}

async function readSong(file) {
  const ext = path.extname(file).toLowerCase();
  const base = path.basename(file, path.extname(file));
  const mm = await loadMM();
  let meta = null;
  if (mm) {
    try { meta = await mm.parseFile(file, { duration: true }); } catch (e) { store.log('parse failed', file, e.message); }
  }
  const common = (meta && meta.common) || {};
  const fmt = (meta && meta.format) || {};
  let cover = null;
  try {
    const pic = mm && common.picture ? mm.selectCover(common.picture) : null;
    cover = saveCover(pic);
  } catch (e) { /* cover art could not be read */ }

  return {
    id: sha1(file.toLowerCase()).slice(0, 16),
    path: file,
    title: (common.title || base).trim(),
    artist: (common.artist || common.albumartist || '').trim(),
    album: (common.album || '').trim(),
    genre: ((common.genre && common.genre[0]) || '').trim(),
    year: common.year || null,
    tags: [],
    mood: '',
    cover,
    duration: fmt.duration || 0,
    format: ext.slice(1).toUpperCase(),
    bitrate: fmt.bitrate ? Math.round(fmt.bitrate / 1000) : null,
    sampleRate: fmt.sampleRate || null,
    channels: fmt.numberOfChannels || null,
    replayGain: common.replaygain_track_gain && typeof common.replaygain_track_gain.dB === 'number'
      ? common.replaygain_track_gain.dB : null,
    addedAt: Date.now()
  };
}

async function run({ paths, known }, send, isCancelled) {
  const knownSet = new Set((known || []).map((p) => String(p).toLowerCase()));
  const files = [];
  send('import:progress', { phase: 'scan', done: 0, total: 0 });
  await collect(paths, files, { cancelled: isCancelled });
  const todo = files.filter((f) => !knownSet.has(f.toLowerCase()));
  const skipped = files.length - todo.length;
  const total = todo.length;
  let done = 0;
  let added = 0;
  let batch = [];
  let lastSend = Date.now();

  const flush = (force) => {
    const now = Date.now();
    if (!force && now - lastSend < 300 && batch.length < 50) return;
    if (batch.length) send('import:songs', batch);
    batch = [];
    lastSend = now;
    send('import:progress', { phase: 'read', done, total });
  };

  for (const f of todo) {
    if (isCancelled()) break;
    try {
      batch.push(await readSong(f));
      added++;
    } catch (e) {
      store.log('import failed', f, e);
    }
    done++;
    flush(false);
  }
  flush(true);
  return { cancelled: isCancelled(), added, skipped, total };
}

module.exports = { run, readSong, EXT };
