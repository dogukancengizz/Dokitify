'use strict';
// Offline lyrics recognition: runs whisper.cpp installed on the user’s computer.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');

let proc = null;
let cancelled = false;

function clean(text) {
  return String(text || '')
    .replace(/\[(?:BLANK_AUDIO|MUSIC|Music|music|Applause|Silence)\]/g, '')
    .replace(/\((?:music|Music|MUSIC)\)/g, '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .join('\n');
}

function run({ wav, exe, model }, onProgress) {
  return new Promise((resolve) => {
    if (!exe || !fs.existsSync(exe)) return resolve({ error: 'no-exe' });
    if (!model || !fs.existsSync(model)) return resolve({ error: 'no-model' });
    if (proc) return resolve({ error: 'busy' });

    let tmp;
    try {
      tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dokitify-lyrics-'));
      fs.writeFileSync(path.join(tmp, 'audio.wav'), Buffer.from(wav));
    } catch (e) {
      return resolve({ error: 'tmp' });
    }
    const outBase = path.join(tmp, 'out');
    const args = ['-m', model, '-f', path.join(tmp, 'audio.wav'), '-l', 'en', '-nt', '-pp', '-otxt', '-of', outBase];
    cancelled = false;
    let stdout = '';
    let stderr = '';
    try {
      proc = spawn(exe, args, { windowsHide: true, cwd: path.dirname(exe) });
    } catch (e) {
      proc = null;
      return resolve({ error: 'spawn' });
    }

    const parse = (chunk) => {
      const m = String(chunk).match(/progress\s*=\s*(\d+)%/g);
      if (m && onProgress) {
        const last = m[m.length - 1].match(/(\d+)%/);
        if (last) onProgress(Number(last[1]));
      }
    };
    proc.stdout.on('data', (d) => { stdout += d; });
    proc.stderr.on('data', (d) => { stderr += d; parse(d); });
    proc.on('error', () => {
      proc = null;
      fs.rmSync(tmp, { recursive: true, force: true });
      resolve({ error: 'spawn' });
    });
    proc.on('close', (code) => {
      proc = null;
      let text = '';
      try { text = fs.readFileSync(outBase + '.txt', 'utf8'); } catch (e) { text = stdout; }
      fs.rmSync(tmp, { recursive: true, force: true });
      if (cancelled) return resolve({ cancelled: true });
      if (code !== 0 && !text.trim()) return resolve({ error: 'failed', detail: stderr.slice(-400) });
      resolve({ text: clean(text) });
    });
  });
}

function cancel() {
  if (proc) { cancelled = true; try { proc.kill(); } catch (e) { /* yok say */ } }
}

module.exports = { run, cancel };
