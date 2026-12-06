'use strict';

// Offline integration tests for the custom runtime bootstrap. HTTP, archive
// inspection and extraction are deterministic test doubles; no network access
// or Windows binary is required for these installer-control-flow tests.
const assert = require('assert');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const sourceRoot = path.resolve(__dirname, '..');
const installerSource = fs.readFileSync(path.join(__dirname, 'install-electron-runtime.js'), 'utf8');
const archivePayload = Buffer.alloc(2048, 0x5a); // large enough to exercise the non-empty archive guard
const archiveHash = crypto.createHash('sha256').update(archivePayload).digest('hex');
const validEntries = [
  'electron.exe',
  'version',
  'resources/',
  'resources/default_app.asar',
  'locales/',
  'locales/en-US.pak',
];

function write(root, relativePath, content) {
  const fullPath = path.join(root, relativePath);
  fs.mkdirSync(path.dirname(fullPath), { recursive: true });
  fs.writeFileSync(fullPath, content);
  return fullPath;
}

function createFixture({ checksum = archiveHash, entries = validEntries } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'dokitify-electron-runtime-test-'));
  const installerPath = write(root, 'scripts/install-electron-runtime.js', installerSource);
  write(root, 'package.json', JSON.stringify({ devDependencies: { electron: '39.8.10' } }));
  write(root, 'package-lock.json', JSON.stringify({
    packages: {
      '': { devDependencies: { electron: '39.8.10' } },
      'node_modules/electron': { version: '39.8.10' },
    },
  }));
  write(root, 'node_modules/electron/package.json', JSON.stringify({ name: 'electron', version: '39.8.10' }));
  write(root, 'node_modules/electron/checksums.json', JSON.stringify({
    'electron-v39.8.10-win32-x64.zip': checksum,
  }));
  write(root, 'node_modules/@electron/get/index.js', `
    exports.downloadArtifact = async (options) => {
      if (options.version !== '39.8.10' || options.artifactName !== 'electron' ||
          options.platform !== 'win32' || options.arch !== 'x64') {
        throw new Error('Unexpected artifact request: ' + JSON.stringify(options));
      }
      if (process.env.ELECTRON_SKIP_BINARY_DOWNLOAD || process.env.ELECTRON_OVERRIDE_DIST_PATH || process.env.ELECTRON_MIRROR) {
        throw new Error('Inherited Electron override environment was not cleared.');
      }
      if (process.env.ELECTRON_GET_USE_PROXY !== '1') {
        throw new Error('HTTP proxy environment was not enabled for @electron/get.');
      }
      if (!options.downloader || !options.checksums || !options.mirrorOptions) {
        throw new Error('Downloader/checksum/official mirror options are missing.');
      }
      const archivePath = require('path').join(require('os').tmpdir(), 'dokitify-test-' + process.pid + '.zip');
      await options.downloader.download(
        'https://github.com/electron/electron/releases/download/v39.8.10/electron-v39.8.10-win32-x64.zip',
        archivePath,
        {}
      );
      return archivePath;
    };
  `);
  write(root, 'node_modules/got/index.js', `
    const { PassThrough } = require('stream');
    exports.stream = (url) => {
      if (url !== 'https://github.com/electron/electron/releases/download/v39.8.10/electron-v39.8.10-win32-x64.zip') {
        throw new Error('Unexpected runtime URL: ' + url);
      }
      const stream = new PassThrough();
      process.nextTick(() => {
        stream.emit('response', { statusCode: 200, statusMessage: 'OK', url });
        stream.end(Buffer.from(${JSON.stringify(archivePayload.toString('base64'))}, 'base64'));
      });
      return stream;
    };
  `);
  write(root, 'node_modules/yauzl/index.js', `
    const EventEmitter = require('events');
    exports.open = (_file, _options, callback) => {
      const entries = ${JSON.stringify(entries)};
      const zip = new EventEmitter();
      let index = 0;
      zip.readEntry = () => process.nextTick(() => {
        if (index < entries.length) zip.emit('entry', { fileName: entries[index++] });
        else zip.emit('end');
      });
      callback(null, zip);
    };
  `);
  write(root, 'node_modules/extract-zip/index.js', `
    const fs = require('fs');
    const path = require('path');
    module.exports = async (_archive, options) => {
      fs.mkdirSync(path.join(options.dir, 'resources'), { recursive: true });
      fs.mkdirSync(path.join(options.dir, 'locales'), { recursive: true });
      const pe = Buffer.alloc(0x80 + 6);
      pe[0] = 0x4d; pe[1] = 0x5a;
      pe.writeUInt32LE(0x80, 0x3c);
      pe.write('PE\0\0', 0x80, 'ascii');
      pe.writeUInt16LE(0x8664, 0x84);
      fs.writeFileSync(path.join(options.dir, 'electron.exe'), pe);
      fs.writeFileSync(path.join(options.dir, 'version'), '39.8.10\\n');
      fs.writeFileSync(path.join(options.dir, 'resources', 'default_app.asar'), 'fixture');
      fs.writeFileSync(path.join(options.dir, 'locales', 'en-US.pak'), 'fixture');
    };
  `);
  return { root, installerPath };
}

function runInstaller(fixture, extraEnv = {}) {
  return spawnSync(process.execPath, [fixture.installerPath], {
    cwd: fixture.root,
    encoding: 'utf8',
    timeout: 30000,
    env: {
      ...process.env,
      ELECTRON_INSTALL_PLATFORM: 'win32',
      ELECTRON_INSTALL_ARCH: 'x64',
      DOKITIFY_TEST_SKIP_NATIVE_LAUNCH: '1',
      ELECTRON_SKIP_BINARY_DOWNLOAD: '1',
      ELECTRON_OVERRIDE_DIST_PATH: path.join(fixture.root, 'redirected-dist'),
      ELECTRON_MIRROR: 'https://invalid.example.test/electron',
      ELECTRON_CUSTOM_DIR: 'wrong-version',
      ELECTRON_GET_USE_PROXY: '',
      HTTP_PROXY: 'http://127.0.0.1:3128',
      ...extraEnv,
    },
  });
}

function run() {
  const success = createFixture();
  try {
    const result = runInstaller(success);
    assert.strictEqual(result.status, 0,
      `Valid runtime install failed:\n${result.stdout || ''}\n${result.stderr || ''}`);
    const electronDir = path.join(success.root, 'node_modules/electron');
    const distDir = path.join(electronDir, 'dist');
    assert.ok(fs.existsSync(path.join(distDir, 'electron.exe')), 'electron.exe was not installed.');
    assert.ok(fs.existsSync(path.join(distDir, 'resources', 'default_app.asar')), 'resources/default_app.asar missing.');
    assert.ok(fs.existsSync(path.join(distDir, 'locales', 'en-US.pak')), 'locales/en-US.pak missing.');
    assert.strictEqual(fs.readFileSync(path.join(distDir, 'version'), 'utf8').trim(), '39.8.10');
    assert.strictEqual(fs.readFileSync(path.join(electronDir, 'path.txt'), 'utf8'), 'electron.exe');
    assert.match(result.stdout, /HTTP 200 OK/);
    assert.match(result.stdout, /actual SHA-256:/);
    assert.match(result.stdout, /ZIP structure OK/);
    assert.match(result.stdout, /startup test skipped: target win32\/x64 differs from host/);
    assert.ok(!fs.existsSync(path.join(success.root, 'redirected-dist')), 'Installer used the override dist path.');
    console.log('Electron runtime installer success-path test passed (HTTP evidence, SHA-256, ZIP members, staged extraction, local target).');
  } finally {
    fs.rmSync(success.root, { recursive: true, force: true });
  }

  const badChecksum = createFixture({ checksum: '0'.repeat(64) });
  try {
    const result = runInstaller(badChecksum);
    assert.notStrictEqual(result.status, 0, 'Installer incorrectly accepted a checksum mismatch.');
    assert.match(result.stderr + result.stdout, /SHA-256 mismatch/);
    assert.ok(!fs.existsSync(path.join(badChecksum.root, 'node_modules/electron/dist/electron.exe')),
      'A runtime was installed despite checksum failure.');
    console.log('Electron runtime installer checksum-rejection test passed.');
  } finally {
    fs.rmSync(badChecksum.root, { recursive: true, force: true });
  }

  const badArchive = createFixture({ entries: validEntries.filter((name) => name !== 'resources/default_app.asar') });
  try {
    const result = runInstaller(badArchive);
    assert.notStrictEqual(result.status, 0, 'Installer incorrectly accepted an incomplete ZIP archive.');
    assert.match(result.stderr + result.stdout, /missing required member 'resources\/default_app.asar'/);
    assert.ok(!fs.existsSync(path.join(badArchive.root, 'node_modules/electron/dist/electron.exe')),
      'A runtime was installed despite an incomplete archive.');
    console.log('Electron runtime installer ZIP-structure rejection test passed.');
  } finally {
    fs.rmSync(badArchive.root, { recursive: true, force: true });
  }
}

run();
