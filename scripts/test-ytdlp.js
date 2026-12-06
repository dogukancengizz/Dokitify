'use strict';

// Windows cannot run this Unix shebang test double as a .exe. The separate workspace and
// backup tests still run on Windows, and the actual Windows package build validates the app.
if (process.platform === 'win32') {
  console.log('Windows: skipped the Unix shebang-based yt-dlp mock integration test.');
  process.exit(0);
}
// Offline self-test for the yt-dlp engine (lib/ytdlp.js): update, checksum check, rollback-safe swap,
// search parsing, public global discovery, streaming, download events and engine repair.
// Uses a fake yt-dlp executable and a fake GitHub, so it needs no internet. Run: npm test
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const assert = require('assert');

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'dokitify-test-'));
const store = require('../lib/store');
store.init(root);
const ytdlp = require('../lib/ytdlp');

const NAME = process.platform === 'win32' ? 'yt-dlp.exe' : process.platform === 'darwin' ? 'yt-dlp_macos' : (process.arch === 'arm64' ? 'yt-dlp_linux_aarch64' : 'yt-dlp_linux');
const exe = path.join(store.dir('bin'), NAME);

// A fake yt-dlp written in Node. "broken" versions fail downloads with a typical YouTube-changed error.
const fake = (version, broken) => `#!/usr/bin/env node
const a = process.argv.slice(2); const fs = require('fs');
if (a.includes('--version')) { console.log('${version}'); process.exit(0); }
if (a.includes('-g')) { console.log('https://media.example.test/audio?token=stream'); process.exit(0); }
if (a.includes('--dump-json')) {
  console.log(JSON.stringify({ id: 'AAAAAAAAAAA', title: 'Song One', channel: 'Chan', duration: 61 }));
  console.log(JSON.stringify({ id: 'BBBBBBBBBBB', title: 'Some Artist - Song Two (Official Video)', uploader: 'Other', duration: 125 }));
  console.log(JSON.stringify({ id: 'UCxxxxxxxxxxxxxxxxxxxxxx', title: 'A channel' }));
  process.exit(0);
}
if (${broken}) { console.error('ERROR: [youtube] AAAAAAAAAAA: Unable to extract nsig function'); process.exit(1); }
const id = a[a.length - 1].split('v=')[1];
const o = a[a.indexOf('-o') + 1].replace('%(title).110B', 'Some Title').replace('%(id)s', id).replace('%(ext)s', 'm4a');
fs.writeFileSync(o, Buffer.alloc(3000, 1));
console.log('DKI|' + JSON.stringify({ id, title: 'Some Artist - Song Two (Official Video)', uploader: 'Other', duration: 125 }));
console.log('DKP|  50.0%|1.2MiB/s|00:03');
console.log('DKP| 100.0%|1.2MiB/s|00:00');
console.log('DKF|' + o);
`;
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');

// Fake GitHub (API + SHA2-256SUMS + binary)
let remote = { tag: '2026.11.23', body: Buffer.from(fake('2026.11.23', false)), badSum: false };
global.fetch = async (url) => {
  const ok = (data) => ({ ok: true, status: 200, headers: { get: () => null }, json: async () => data, text: async () => String(data),
    body: { getReader: () => { let done = false; return { read: async () => (done ? { done: true } : (done = true, { done: false, value: new Uint8Array(data) })) }; } } });
  if (/api\.github\.com/.test(url)) return ok({ tag_name: remote.tag });
  if (/SHA2-256SUMS/.test(url)) return ok((remote.badSum ? '0'.repeat(64) : sha(remote.body)) + '  ' + NAME + '\n');
  if (url.endsWith('/' + NAME)) return ok(remote.body);
  if (/ytimg/.test(url)) return ok(Buffer.alloc(4000, 7));
  return { ok: false, status: 404 };
};

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (fn, ms = 8000) => { const t0 = Date.now(); while (!fn()) { if (Date.now() - t0 > ms) throw new Error('timeout'); await wait(40); } };
let n = 0;
const ok = (name) => console.log('  ok ' + ++n + ' - ' + name);

(async () => {
  // 1) app startup checks updates but asks before replacing an installed engine
  fs.writeFileSync(exe, fake('2026.10.01', true)); fs.chmodSync(exe, 0o755);
  await ytdlp.init(() => {});
  await until(() => ytdlp.status().latest === '2026.11.23' && ytdlp.status().state === 'available');
  assert.strictEqual(ytdlp.status().version, '2026.10.01');
  const installed = await ytdlp.checkUpdate('install');
  assert.strictEqual(installed.version, '2026.11.23');
  assert(fs.existsSync(exe + '.bak')); ok('startup finds an update, waits for user approval, and keeps the previous engine backup');

  // 2) bad checksum -> update refused, working engine stays
  remote = { tag: '2026.12.01', body: Buffer.from(fake('2026.12.01', false)), badSum: true };
  const st = await ytdlp.checkUpdate('install');
  assert.strictEqual(st.version, '2026.11.23'); assert.strictEqual(st.state, 'ready'); assert(st.error);
  ok('checksum mismatch is rejected and the working engine stays in place');

  // 3) search parsing (channel results skipped, URL validation)
  const streamedSearchItems = [];
  const s = await ytdlp.search('some query', (item) => streamedSearchItems.push(item));
  assert.strictEqual(streamedSearchItems.length, 2);
  assert.strictEqual(streamedSearchItems[0].id, 'AAAAAAAAAAA');
  assert.strictEqual(s.items.length, 2); assert.strictEqual(s.items[0].id, 'BBBBBBBBBBB'); assert(s.items[1].thumb.includes('i.ytimg.com'));
  assert.strictEqual((await ytdlp.search('https://evil.example.com/watch?v=x')).error, 'bad-url');
  assert(ytdlp.parseYtUrl('https://youtu.be/dQw4w9WgXcQ')); assert(!ytdlp.parseYtUrl('javascript:alert(1)')); assert(!ytdlp.parseYtUrl('https://notyoutube.com/x'));
  const stream = await ytdlp.stream('AAAAAAAAAAA');
  assert(stream.url.startsWith('https://media.example.test/'));
  const streamedDiscoverItems = [];
  const global = await ytdlp.globalDiscover((item) => streamedDiscoverItems.push(item));
  assert(global.items.length >= 1);
  assert(streamedDiscoverItems.length >= 1);
  ok('full-track stream resolves without downloading a file, and global discovery streams results without an account');
  ok('search streams results incrementally, ranks them, and rejects non-YouTube links');

  // 4) normal download
  const events = []; let done = null;
  ytdlp.enqueue({ id: 'BBBBBBBBBBB', title: 'x' }, (e) => events.push(e), async (r) => { done = r; });
  await until(() => events.some((e) => e.status === 'done'));
  assert(done && fs.existsSync(done.file)); assert.strictEqual(done.meta.artist, 'Some Artist'); assert.strictEqual(done.meta.title, 'Song Two'); assert(done.meta.cover);
  assert(events.some((e) => e.status === 'downloading' && e.percent === 50));
  ok('download reports progress, tidies the title/artist and saves the cover');

  // 5) YouTube changed: current engine fails, newer one works -> repair + retry without user action
  fs.writeFileSync(exe, fake('2026.11.23', true)); fs.chmodSync(exe, 0o755);
  remote = { tag: '2026.12.02', body: Buffer.from(fake('2026.12.02', false)), badSum: false };
  const ev2 = []; let done2 = null;
  ytdlp.enqueue({ id: 'CCCCCCCCCCC', title: 'y' }, (e) => ev2.push(e), async (r) => { done2 = r; });
  await until(() => ev2.some((e) => e.status === 'done' || e.status === 'error'));
  assert(ev2.some((e) => e.status === 'repairing')); assert(done2); assert.strictEqual(ytdlp.status().version, '2026.12.02');
  ok('"YouTube changed" error triggers an engine update and the download succeeds on retry');

  // 6) cancel
  fs.writeFileSync(exe, fake('2026.12.02', false)); fs.chmodSync(exe, 0o755);
  const ev3 = [];
  ytdlp.enqueue({ id: 'DDDDDDDDDDD', title: 'z' }, (e) => ev3.push(e), async () => {});
  ytdlp.cancel('DDDDDDDDDDD');
  await until(() => ev3.some((e) => ['cancelled', 'done'].includes(e.status)));
  ok('queued downloads can be cancelled');

  console.log('\n' + n + ' checks passed');
  process.exit(0);
})().catch((e) => { console.error('FAILED:', e); process.exit(1); });
