'use strict';
// yt-dlp engine: downloads, verifies and updates itself, then downloads audio from YouTube.
// Goal: keep the app working when YouTube changes. The engine is updated independently
// from the app using official yt-dlp releases and SHA-256 verification; the previous version is kept as a backup.
const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const crypto = require('crypto');
const { spawn } = require('child_process');
const store = require('./store');

const CHECK_EVERY = 6 * 60 * 60 * 1000;   // additional check every six hours while the app is open
const MIN_GAP = 20 * 60 * 1000;           // gereksiz kontrolleri engelle
const REPOS = { stable: 'yt-dlp/yt-dlp', nightly: 'yt-dlp/yt-dlp-nightly-builds' };
// Common yt-dlp errors after YouTube changes; update the engine and retry once for these errors.
const BROKEN = /unable to extract|nsig|player response|http error 403|requested format is not available|unable to download (webpage|video data)|sign in to confirm|precondition check failed|signature extraction/i;
const BROWSERS = ['chrome', 'edge', 'firefox', 'brave', 'opera', 'vivaldi', 'chromium', 'safari'];

let cfg = { auto: true, channel: 'stable', dir: '', cookies: '', lastCheck: 0, latest: '' };
let st = { state: 'init', version: '', latest: '', error: '', progress: 0 };
let notify = () => {};
let running = 0;           // active search/download count; updates wait until these operations finish
let busy = null;           // allow only one update at a time
let timer = null;
const jobs = new Map();    // id -> { child, cancelled }
const queue = [];
let active = 0;
const MAX_PARALLEL = 2;
const searchCache = new Map();
const streamCache = new Map();
let globalDiscoverCache = { at: 0, items: [] };

const cfgFile = () => path.join(store.dir('bin'), 'config.json');
function loadCfg() {
  try { Object.assign(cfg, JSON.parse(fs.readFileSync(cfgFile(), 'utf8'))); } catch (e) { /* first launch */ }
  if (!REPOS[cfg.channel]) cfg.channel = 'stable';
  if (cfg.cookies && !BROWSERS.includes(cfg.cookies)) cfg.cookies = '';
}
function saveCfg() { try { fs.writeFileSync(cfgFile(), JSON.stringify(cfg)); } catch (e) { store.log('ytdlp cfg', e); } }

function assetName() {
  if (process.platform === 'win32') return 'yt-dlp.exe';
  if (process.platform === 'darwin') return 'yt-dlp_macos';
  return process.arch === 'arm64' ? 'yt-dlp_linux_aarch64' : 'yt-dlp_linux';
}
const exePath = () => path.join(store.dir('bin'), assetName());
const downloadsDir = () => {
  const d = cfg.dir && path.isAbsolute(cfg.dir) ? cfg.dir : store.dir('downloads');
  try { fs.mkdirSync(d, { recursive: true }); } catch (e) { return store.dir('downloads'); }
  return d;
};

function setState(patch) { st = Object.assign({}, st, patch); notify(status()); }
function status() {
  return {
    state: st.state, version: st.version, latest: st.latest, error: st.error, progress: st.progress,
    auto: cfg.auto, channel: cfg.channel, cookies: cfg.cookies, dir: downloadsDir(), lastCheck: cfg.lastCheck,
    platform: process.platform
  };
}

// ---------- Helpers ----------
async function http(url, { json, buffer, onProgress, timeout = 30000 } = {}) {
  const ctl = new AbortController();
  let to = setTimeout(() => ctl.abort(), timeout);
  try {
    const res = await fetch(url, { signal: ctl.signal, headers: { 'User-Agent': 'Dokitify', Accept: json ? 'application/vnd.github+json' : '*/*' }, redirect: 'follow' });
    if (!res.ok) throw new Error('http ' + res.status);
    if (json) return await res.json();
    if (!buffer) return await res.text();
    const total = Number(res.headers.get('content-length')) || 0;
    const chunks = [];
    let got = 0;
    const reader = res.body.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(Buffer.from(value));
      got += value.length;
      clearTimeout(to); to = setTimeout(() => ctl.abort(), timeout);
      if (onProgress && total) onProgress(got / total);
    }
    return Buffer.concat(chunks);
  } finally { clearTimeout(to); }
}

function run(exe, args, { timeout = 20000, onLine, onProc } = {}) {
  return new Promise((resolve) => {
    let out = ''; let err = ''; let rest = '';
    let child;
    try { child = spawn(exe, args, { windowsHide: true }); } catch (e) { return resolve({ code: -1, out, err: String(e.message || e) }); }
    if (onProc) onProc(child);
    const to = timeout ? setTimeout(() => { try { child.kill(); } catch (e) { /* bitti */ } }, timeout) : null;
    child.stdout.on('data', (d) => {
      const s = d.toString('utf8'); out += s;
      if (onLine) { rest += s; let i; while ((i = rest.indexOf('\n')) >= 0) { onLine(rest.slice(0, i).replace(/\r$/, '')); rest = rest.slice(i + 1); } }
    });
    child.stderr.on('data', (d) => { err += d.toString('utf8'); if (err.length > 20000) err = err.slice(-20000); });
    child.on('error', (e) => { if (to) clearTimeout(to); resolve({ code: -1, out, err: err + String(e.message || e) }); });
    child.on('close', (code) => { if (to) clearTimeout(to); if (onLine && rest) onLine(rest); resolve({ code, out, err }); });
  });
}

async function versionOf(exe) {
  const r = await run(exe, ['--version'], { timeout: 25000 });
  const v = r.out.trim().split(/\s+/)[0];
  return r.code === 0 && /^\d{4}\.\d{2}\.\d{2}/.test(v) ? v : '';
}
const cmpVer = (a, b) => {
  const x = String(a).split('.').map(Number); const y = String(b).split('.').map(Number);
  for (let i = 0; i < Math.max(x.length, y.length); i++) { const d = (x[i] || 0) - (y[i] || 0); if (d) return d; }
  return 0;
};

// ---------- Installation and updates ----------
async function install(tag, repo) {
  const name = assetName();
  const base = 'https://github.com/' + repo + '/releases/download/' + encodeURIComponent(tag) + '/';
  setState({ state: 'updating', progress: 0, error: '' });
  const sums = await http(base + 'SHA2-256SUMS');
  const line = sums.split('\n').map((l) => l.trim().split(/\s+/)).find((p) => p[1] && p[1].replace(/^\*/, '') === name);
  if (!line) throw new Error('no-checksum');
  const buf = await http(base + name, { buffer: true, timeout: 60000, onProgress: (p) => setState({ progress: p }) });
  if (crypto.createHash('sha256').update(buf).digest('hex') !== line[0].toLowerCase()) throw new Error('checksum-mismatch');
  const exe = exePath(); const tmp = exe + '.new'; const bak = exe + '.bak';
  await fsp.writeFile(tmp, buf);
  if (process.platform !== 'win32') await fsp.chmod(tmp, 0o755);
  const v = await versionOf(tmp);
  if (!v) { await fsp.unlink(tmp).catch(() => {}); throw new Error('bad-binary'); }
  if (fs.existsSync(exe)) await fsp.copyFile(exe, bak).catch(() => {});
  try { await fsp.rename(tmp, exe); }
  catch (e) { await fsp.unlink(tmp).catch(() => {}); throw e; }
  return v;
}

async function waitIdle() { while (running > 0) await new Promise((r) => setTimeout(r, 400)); }

async function rollback() {
  const exe = exePath(); const bak = exe + '.bak';
  if (fs.existsSync(bak) && (await versionOf(bak))) { await fsp.copyFile(bak, exe); return true; }
  return false;
}

// force: requested manually or after a download failure (ignore the interval limit)
function checkUpdate(mode) {
  if (busy) return busy;
  const force = !!mode;
  if (!force && (!cfg.auto || Date.now() - cfg.lastCheck < MIN_GAP)) return Promise.resolve(status());
  busy = (async () => {
    try {
      const repo = REPOS[cfg.channel];
      const rel = await http('https://api.github.com/repos/' + repo + '/releases/latest', { json: true });
      const latest = String(rel.tag_name || '');
      cfg.lastCheck = Date.now(); saveCfg();
      const cur = fs.existsSync(exePath()) ? await versionOf(exePath()) : '';
      setState({ latest, version: cur });
      const newer = !!(latest && cur && cmpVer(latest, cur) > 0);
      if (!cur) {
        await waitIdle();
        const v = await install(latest, repo);
        setState({ state: 'ready', version: v, latest, progress: 1, error: '' });
      } else if (newer && mode !== 'install') {
        // On startup and periodic checks, notify the user first instead of silently replacing the engine.
        setState({ state: 'available', version: cur, latest, progress: 0, error: '' });
      } else if (newer || mode === 'install' || (mode === 'channel' && latest !== cur)) {
        await waitIdle();
        const v = await install(latest, repo);
        setState({ state: 'ready', version: v, latest, progress: 1, error: '' });
      } else {
        setState({ state: 'ready', version: cur, latest, progress: 1, error: '' });
      }
    } catch (e) {
      store.log('ytdlp update failed', e);
      const have = fs.existsSync(exePath()) ? await versionOf(exePath()) : '';
      if (!have) await rollback().catch(() => {});
      const ver = fs.existsSync(exePath()) ? await versionOf(exePath()) : '';
      setState({ state: ver ? 'ready' : 'missing', version: ver, error: String(e.message || e) });
    } finally { busy = null; }
    return status();
  })();
  return busy;
}

async function init(onStatus) {
  notify = onStatus || notify;
  loadCfg();
  fs.mkdirSync(store.dir('bin'), { recursive: true });
  const exe = exePath();
  if (!fs.existsSync(exe)) {
    // use the bundled copy when available so the app also works offline
    const candidates = [path.join(process.resourcesPath || '', 'bin', assetName()), path.join(__dirname, '..', 'resources', 'bin', assetName())];
    const bundled = candidates.find((c) => fs.existsSync(c));
    try { if (bundled) { fs.copyFileSync(bundled, exe); if (process.platform !== 'win32') fs.chmodSync(exe, 0o755); } } catch (e) { store.log('bundled copy', e); }
  }
  const v = fs.existsSync(exe) ? await versionOf(exe) : '';
  setState({ state: v ? 'ready' : 'missing', version: v });
  // Check for a new version at every startup when online; ask the user before installing it.
  checkUpdate('startup').catch(() => {});
  if (timer) clearInterval(timer);
  timer = setInterval(() => { checkUpdate(false).catch(() => {}); }, CHECK_EVERY);
  if (timer.unref) timer.unref();
}

function setAuto(on) { cfg.auto = !!on; saveCfg(); notify(status()); return status(); }
function setChannel(ch) {
  if (!REPOS[ch] || ch === cfg.channel) return status();
  cfg.channel = ch; saveCfg(); setState({ latest: '' });
  checkUpdate('channel').catch(() => {});
  return status();
}
function setCookies(b) { cfg.cookies = BROWSERS.includes(b) ? b : ''; saveCfg(); notify(status()); return status(); }
function setDir(d) { cfg.dir = d && path.isAbsolute(d) ? d : ''; saveCfg(); notify(status()); return status(); }
const getDir = () => downloadsDir();

// ---------- YouTube requests ----------
const YT_HOSTS = ['youtube.com', 'youtu.be', 'music.youtube.com'];
function parseYtUrl(text) {
  try {
    const u = new URL(String(text).trim());
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
    const h = u.hostname.replace(/^www\./, '').replace(/^m\./, '');
    if (!YT_HOSTS.some((x) => h === x || h.endsWith('.' + x))) return null;
    u.protocol = 'https:';
    return u.toString();
  } catch (e) { return null; }
}
const watchUrl = (id) => 'https://www.youtube.com/watch?v=' + id;
const thumbUrl = (id) => 'https://i.ytimg.com/vi/' + id + '/mqdefault.jpg';

function commonArgs() {
  const a = ['--no-colors', '--no-warnings', '--ignore-config', '--socket-timeout', '20', '--retries', '5'];
  if (cfg.cookies) a.push('--cookies-from-browser', cfg.cookies);
  return a;
}

function explain(err) {
  const e = String(err || '');
  if (/private video|members-only|join this channel/i.test(e)) return 'private';
  if (/video unavailable|has been removed|no longer available|does not exist|terminated/i.test(e)) return 'unavailable';
  if (/not available in your country|geo.?restrict|blocked it in your country/i.test(e)) return 'geo';
  if (/confirm your age|age-restricted|inappropriate for some users/i.test(e)) return 'age';
  if (/sign in to confirm|not a bot/i.test(e)) return 'signin';
  if (/unable to download|getaddrinfo|network is unreachable|timed out|connection (reset|refused)|temporary failure/i.test(e)) return 'network';
  return 'generic';
}

async function ready() {
  if (st.state === 'missing' || !fs.existsSync(exePath())) {
    await checkUpdate('install');
    if (!fs.existsSync(exePath())) throw Object.assign(new Error('no-engine'), { code: 'no-engine' });
  }
}

// Search results are kept briefly in memory so repeated queries do not launch another yt-dlp process.
function cacheSet(map, key, value, ttl, max = 30) {
  map.set(key, { at: Date.now(), expires: Date.now() + ttl, value });
  while (map.size > max) map.delete(map.keys().next().value);
}
function cacheGet(map, key) {
  const item = map.get(key);
  if (!item) return null;
  if (item.expires < Date.now()) { map.delete(key); return null; }
  return item.value;
}
function parseSearchOutput(out) {
  const items = [];
  const seen = new Set();
  String(out || '').split(/\r?\n/).forEach((line) => {
    if (!line.trim().startsWith('{')) return;
    try {
      const j = JSON.parse(line);
      if (!j.id || seen.has(String(j.id)) || (j._type && j._type === 'playlist')) return;
      if (/^UC[\w-]{20,}$/.test(j.id) && !j.duration) return;
      seen.add(String(j.id));
      items.push({
        id: String(j.id), title: String(j.title || j.id), channel: String(j.channel || j.uploader || j.channel_id || ''),
        duration: Number(j.duration) || 0, views: Number(j.view_count) || 0,
        thumb: thumbUrl(j.id), url: watchUrl(j.id)
      });
    } catch (e) { /* skip malformed extractor output */ }
  });
  return items;
}
async function runSearchTarget(target, limit, timeout = 35000, onItem) {
  const emitted = new Set();
  const emitLine = (line) => {
    if (!onItem) return;
    const item = parseSearchOutput(line)[0];
    if (!item || emitted.has(item.id)) return;
    emitted.add(item.id);
    try { onItem(item); } catch (e) { /* UI listener must never break the extractor */ }
  };
  const args = commonArgs().concat([
    '--no-warnings', '--socket-timeout', '8', '--retries', '1', '--extractor-retries', '1',
    '--fragment-retries', '1', '--flat-playlist', '--lazy-playlist', '--playlist-end', String(limit), '--dump-json', '--', target
  ]);
  running++;
  let r;
  try { r = await run(exePath(), args, { timeout, onLine: emitLine }); }
  finally { running--; }
  const items = parseSearchOutput(r.out);
  if (!items.length && r.code !== 0) return { error: explain(r.err), detail: String(r.err || '').trim().split('\n').pop().slice(0, 200) };
  return { items };
}

// Search or resolve a link (video / playlist).
async function search(query, onItem) {
  query = String(query || '').trim().slice(0, 300);
  if (!query) return { items: [] };
  await ready();
  const link = /^https?:\/\//i.test(query) ? parseYtUrl(query) : null;
  if (/^https?:\/\//i.test(query) && !link) return { error: 'bad-url' };
  const key = link ? 'url:' + link : 'q:' + query.toLocaleLowerCase();
  const cached = cacheGet(searchCache, key);
  if (cached) { if (onItem) cached.forEach(onItem); return { items: cached }; }
  const target = link || 'ytsearch40:' + query;
  const result = await runSearchTarget(target, link ? 80 : 40, link ? 35000 : 24000, onItem);
  if (result.error) return result;
  let items = result.items;
  if (!link) {
    const norm = (v) => String(v || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
    const q = norm(query);
    const tokens = q.split(/\s+/).filter((x) => x.length > 1);
    const seen = new Set();
    items = items.map((item, index) => {
      const title = norm(item.title); const channel = norm(item.channel);
      const titleWords = new Set(title.split(' ').filter(Boolean));
      const channelWords = new Set(channel.split(' ').filter(Boolean));
      const matched = tokens.filter((word) => titleWords.has(word));
      let score = 10 - index * 0.001;
      if (title === q) score += 120;
      else if (title.includes(q)) score += 70;
      if (tokens.length) score += (matched.length / tokens.length) * 42;
      matched.forEach((word) => { score += word.length >= 5 ? 5 : 3; });
      tokens.filter((word) => channelWords.has(word)).forEach(() => { score += 2; });
      if (title.startsWith(q)) score += 12;
      if (/official audio|topic|provided to youtube|vevo/.test(channel)) score += 3;
      if (/lyrics|lyric video/.test(title)) score += /lyrics|lyric/.test(q) ? 4 : -2;
      if (/live|concert|full album/.test(title) && !/(live|concert|album)/.test(q)) score -= 4;
      if (!item.duration) score -= 8;
      if (item.duration > 1800) score -= 8;
      if (item.duration > 900 && item.duration <= 1800) score -= 3;
      if (item.views > 1000000) score += Math.min(5, Math.log10(item.views) - 6);
      return { item, score };
    }).filter((x) => {
      if (seen.has(x.item.id)) return false;
      seen.add(x.item.id); return true;
    }).sort((a, b) => b.score - a.score).map((x) => x.item);
  }
  items = items.slice(0, 40);
  cacheSet(searchCache, key, items, 5 * 60 * 1000);
  return { items };
}

// Account-free discovery: public YouTube search results for worldwide hits, enriched and sorted by public view counts.
async function globalDiscover(onItem) {
  await ready();
  if (globalDiscoverCache.items.length && Date.now() - globalDiscoverCache.at < 30 * 60 * 1000) {
    if (onItem) globalDiscoverCache.items.forEach(onItem);
    return { items: globalDiscoverCache.items };
  }
  const targets = [
    'ytsearch25:most viewed music videos of all time official',
    'ytsearch20:global hit songs official music videos'
  ];
  const unique = new Map();
  const results = await Promise.all(targets.map((target, i) => runSearchTarget(target, i === 0 ? 25 : 20, 24000, (item) => {
    const prev = unique.get(item.id);
    if (!prev) { unique.set(item.id, item); if (onItem) onItem(item); }
    else if (item.views > prev.views) unique.set(item.id, item);
  })));
  const failed = results.find((r) => r.error);
  results.forEach((r) => (r.items || []).forEach((item) => {
    const prev = unique.get(item.id);
    if (!prev || item.views > prev.views) unique.set(item.id, item);
  }));
  const items = Array.from(unique.values()).sort((a, b) => (b.views - a.views) || a.title.localeCompare(b.title)).slice(0, 60);
  if (!items.length) return failed || { items: [] };
  globalDiscoverCache = { at: Date.now(), items };
  return { items };
}

// Resolve the full audio stream for immediate in-app listening. No file is downloaded or saved.
async function stream(id) {
  id = String(id || '');
  if (!/^[\w-]{6,20}$/.test(id)) return { error: 'bad-id' };
  await ready();
  const cached = cacheGet(streamCache, id);
  if (cached) return { url: cached, expiresSoon: true };
  const args = commonArgs().concat([
    '--no-warnings', '--socket-timeout', '8', '--retries', '1', '--extractor-retries', '1',
    '--no-playlist', '-f', 'bestaudio[ext=m4a]/bestaudio', '-g', '--', watchUrl(id)
  ]);
  running++;
  let r;
  try { r = await run(exePath(), args, { timeout: 22000 }); }
  finally { running--; }
  const url = r.out.split(/\r?\n/).map((x) => x.trim()).find((x) => /^https:\/\//i.test(x));
  if (!url) return { error: explain(r.err || 'stream-unavailable'), detail: String(r.err || '').trim().split('\n').pop().slice(0, 180) };
  cacheSet(streamCache, id, url, 90 * 1000, 80);
  return { url, expiresSoon: true };
}

// ---------- Download queue ----------
function cleanTitle(s) {
  return String(s || '')
    .replace(/\s*[(\[]\s*(official\s*)?(music\s*)?(video|audio|lyrics?|lyric video|visuali[sz]er|hd|4k|remastered)[^)\]]*[)\]]/gi, '')
    .replace(/\s*[|｜]\s*.*$/, '').replace(/\s{2,}/g, ' ').trim();
}
function tidyMeta(m) {
  let title = cleanTitle(m.track || m.title);
  let artist = String(m.artist || '').split(',')[0].trim();
  if (!artist) {
    const sp = title.match(/^(.{1,80}?)\s+[-–—]\s+(.+)$/);
    if (sp) { artist = sp[1].trim(); title = sp[2].trim(); }
  }
  if (!artist) artist = String(m.channel || m.uploader || '').replace(/\s*-\s*Topic$/i, '').replace(/VEVO$/i, '').trim();
  return { title: title || String(m.title || m.id), artist, album: String(m.album || '').trim(), year: Number(m.release_year) || Number(String(m.upload_date || '').slice(0, 4)) || null };
}

async function saveThumb(id) {
  for (const u of ['https://i.ytimg.com/vi/' + id + '/maxresdefault.jpg', 'https://i.ytimg.com/vi/' + id + '/hqdefault.jpg']) {
    try {
      const buf = await http(u, { buffer: true, timeout: 15000 });
      if (buf.length < 2000) continue;
      const name = crypto.createHash('sha1').update(buf).digest('hex').slice(0, 16) + '.jpg';
      const target = path.join(store.dir('artwork'), name);
      if (!fs.existsSync(target)) await fsp.writeFile(target, buf);
      return name;
    } catch (e) { /* try the next URL */ }
  }
  return null;
}

function enqueue(item, emit, onDone) {
  const id = String(item.id || '');
  if (!/^[\w-]{6,20}$/.test(id)) return { error: 'bad-id' };
  if (jobs.has(id)) return { ok: true, dup: true };
  jobs.set(id, { child: null, cancelled: false });
  queue.push({ id, title: String(item.title || id).slice(0, 200), emit, onDone });
  emit({ id, status: 'queued', title: String(item.title || id), percent: 0 });
  pump();
  return { ok: true };
}

function pump() {
  while (active < MAX_PARALLEL && queue.length) {
    const j = queue.shift();
    active++;
    runJob(j).catch((e) => store.log('job crashed', e)).finally(() => { active--; jobs.delete(j.id); pump(); });
  }
}

async function runJob(j) {
  const { id, emit } = j;
  const state = jobs.get(id);
  if (state.cancelled) return emit({ id, status: 'cancelled' });
  let retried = false;
  let meta = {}; let file = '';
  for (;;) {
    try { await ready(); } catch (e) { return emit({ id, status: 'error', error: 'no-engine' }); }
    const dir = downloadsDir();
    const args = commonArgs().concat([
      '-f', 'bestaudio[ext=m4a]/bestaudio', '--no-playlist', '--no-mtime', '--windows-filenames', '--newline', '--progress',
      '--progress-template', 'download:DKP|%(progress._percent_str)s|%(progress._speed_str)s|%(progress._eta_str)s',
      '--print', 'before_dl:DKI|%(.{id,title,uploader,channel,artist,album,track,release_year,upload_date,duration})j',
      '--print', 'after_move:DKF|%(filepath)s',
      '-o', path.join(dir, '%(title).110B [%(id)s].%(ext)s'), '--', watchUrl(id)
    ]);
    emit({ id, status: 'downloading', percent: 0 });
    running++;
    let r;
    try {
      r = await run(exePath(), args, {
      timeout: 0,
      onProc: (c) => { state.child = c; if (state.cancelled) { try { c.kill(); } catch (e) { /* bitti */ } } },
      onLine: (l) => {
        if (l.startsWith('DKP|')) {
          const p = l.split('|');
          emit({ id, status: 'downloading', percent: Math.min(100, parseFloat(p[1]) || 0), speed: (p[2] || '').trim(), eta: (p[3] || '').trim() });
        } else if (l.startsWith('DKI|')) { try { meta = JSON.parse(l.slice(4)); } catch (e) { /* yok say */ } }
        else if (l.startsWith('DKF|')) file = l.slice(4).trim();
      }
      });
    } finally { running--; }
    state.child = null;
    if (state.cancelled) return emit({ id, status: 'cancelled' });
    if (r.code === 0 && file && fs.existsSync(file)) break;
    if (!retried && BROKEN.test(r.err)) {
      // YouTube may have changed: update the engine and retry once.
      retried = true;
      emit({ id, status: 'repairing', percent: 0 });
      await checkUpdate('install');
      continue;
    }
    store.log('download failed', id, r.err.slice(-600));
    return emit({ id, status: 'error', error: explain(r.err), detail: r.err.trim().split('\n').pop().slice(0, 200) });
  }
  emit({ id, status: 'processing', percent: 100 });
  const cover = await saveThumb(id);
  try { await j.onDone({ id, file, meta: Object.assign({}, tidyMeta(meta), { ytId: id, cover }) }); }
  catch (e) { store.log('onDone failed', e); return emit({ id, status: 'error', error: 'generic' }); }
  emit({ id, status: 'done', percent: 100 });
}

function cancel(id) {
  const s = jobs.get(String(id));
  if (!s) return false;
  s.cancelled = true;
  if (s.child) { try { s.child.kill(); } catch (e) { /* bitti */ } }
  return true;
}
function cancelAll() { Array.from(jobs.keys()).forEach(cancel); }

module.exports = { init, status, checkUpdate, setAuto, setChannel, setCookies, setDir, getDir, search, globalDiscover, stream, enqueue, cancel, cancelAll, parseYtUrl, BROWSERS };
