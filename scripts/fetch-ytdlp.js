'use strict';
// Downloads the official yt-dlp Windows build into resources/bin so the installer works offline.
// The file is verified against the published SHA2-256SUMS before it is used.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const dir = path.join(__dirname, '..', 'resources', 'bin');
const target = path.join(dir, 'yt-dlp.exe');
const base = 'https://github.com/yt-dlp/yt-dlp/releases/latest/download/';

async function get(url) {
  const res = await fetch(url, { redirect: 'follow', headers: { 'User-Agent': 'Dokitify-build' } });
  if (!res.ok) throw new Error(url + ' -> HTTP ' + res.status);
  return Buffer.from(await res.arrayBuffer());
}

(async () => {
  fs.mkdirSync(dir, { recursive: true });
  const sums = (await get(base + 'SHA2-256SUMS')).toString('utf8');
  const line = sums.split('\n').map((l) => l.trim().split(/\s+/)).find((p) => p[1] && p[1].replace(/^\*/, '') === 'yt-dlp.exe');
  if (!line) throw new Error('yt-dlp.exe not found in SHA2-256SUMS');
  if (fs.existsSync(target) && crypto.createHash('sha256').update(fs.readFileSync(target)).digest('hex') === line[0].toLowerCase()) {
    console.log('yt-dlp.exe already up to date');
    return;
  }
  const buf = await get(base + 'yt-dlp.exe');
  if (crypto.createHash('sha256').update(buf).digest('hex') !== line[0].toLowerCase()) throw new Error('Checksum mismatch');
  fs.writeFileSync(target, buf);
  console.log('yt-dlp.exe downloaded (' + (buf.length / 1048576).toFixed(1) + ' MB), checksum OK');
})().catch((e) => { console.error('fetch-ytdlp failed:', e.message); process.exit(1); });
