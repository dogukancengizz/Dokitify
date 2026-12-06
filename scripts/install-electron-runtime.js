'use strict';

// Deterministic Electron runtime bootstrap for Dokitify Windows releases.
// The installer deliberately records the HTTP response, archive metadata,
// checksum, ZIP members, extracted files and native --version result.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { pipeline } = require('stream/promises');
const { spawnSync } = require('child_process');

const root = path.resolve(__dirname, '..');
const electronDir = path.join(root, 'node_modules', 'electron');
const packageJsonPath = path.join(electronDir, 'package.json');
const lockJsonPath = path.join(root, 'package-lock.json');
const OVERRIDE_ENV_NAMES = [
  'ELECTRON_SKIP_BINARY_DOWNLOAD',
  'ELECTRON_OVERRIDE_DIST_PATH',
  'ELECTRON_MIRROR',
  'ELECTRON_CUSTOM_DIR',
  'ELECTRON_CUSTOM_FILENAME',
  'ELECTRON_CUSTOM_VERSION',
  'ELECTRON_NIGHTLY_MIRROR',
  'electron_use_remote_checksums',
  'npm_config_electron_mirror',
  'NPM_CONFIG_ELECTRON_MIRROR',
  'npm_config_electron_custom_dir',
  'NPM_CONFIG_ELECTRON_CUSTOM_DIR',
  'npm_config_electron_custom_filename',
  'NPM_CONFIG_ELECTRON_CUSTOM_FILENAME',
  'npm_config_electron_custom_version',
  'NPM_CONFIG_ELECTRON_CUSTOM_VERSION',
  'npm_config_electron_nightly_mirror',
  'NPM_CONFIG_ELECTRON_NIGHTLY_MIRROR',
  'npm_config_electron_use_remote_checksums',
  'NPM_CONFIG_ELECTRON_USE_REMOTE_CHECKSUMS',
  'npm_package_config_electron_mirror',
  'npm_package_config_electron_custom_dir',
  'npm_package_config_electron_custom_filename',
  'npm_package_config_electron_custom_version',
];

function fail(message) {
  throw new Error(`Electron runtime setup failed: ${message}`);
}

function log(message) {
  console.log(`[electron-runtime] ${message}`);
}

async function sha256(filePath) {
  const hash = crypto.createHash('sha256');
  for await (const chunk of fs.createReadStream(filePath)) hash.update(chunk);
  return hash.digest('hex');
}

function getPlatformPath(platform) {
  if (platform === 'win32') return 'electron.exe';
  if (platform === 'darwin') return 'Electron.app/Contents/MacOS/Electron';
  if (platform === 'linux' || platform === 'freebsd' || platform === 'openbsd') return 'electron';
  fail(`unsupported Electron platform '${platform}'.`);
}

function clearInheritedElectronOverrides() {
  for (const name of OVERRIDE_ENV_NAMES) {
    if (Object.prototype.hasOwnProperty.call(process.env, name)) {
      const value = process.env[name];
      delete process.env[name];
      log(`cleared inherited ${name}${value ? ' (value intentionally not logged)' : ''}`);
    }
  }
  // This is informational only: proxy variables are intentionally preserved.
  const proxyNames = ['HTTPS_PROXY', 'HTTP_PROXY', 'ALL_PROXY', 'https_proxy', 'http_proxy', 'all_proxy'];
  const configured = proxyNames.filter((name) => Boolean(process.env[name]));
  const proxySetting = String(process.env.ELECTRON_GET_USE_PROXY || '').toLowerCase();
  const proxyExplicitlyDisabled = ['0', 'false', 'no', 'off'].includes(proxySetting);
  if (configured.length && !proxySetting) {
    process.env.ELECTRON_GET_USE_PROXY = '1';
    log('HTTP(S) proxy detected; enabled @electron/get proxy support (proxy values are not logged).');
  } else if (proxyExplicitlyDisabled) {
    delete process.env.ELECTRON_GET_USE_PROXY;
    log('proxy use explicitly disabled by ELECTRON_GET_USE_PROXY.');
  }
  log(`proxy configuration: ${configured.length ? configured.join(', ') : 'none detected'}`);
}

function readJson(filePath, label) {
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch (error) {
    fail(`cannot read ${label} (${path.relative(root, filePath)}): ${error.message}`);
  }
}

function getZipEntries(archivePath) {
  const yauzl = require('yauzl');
  return new Promise((resolve, reject) => {
    yauzl.open(archivePath, { lazyEntries: true, autoClose: true }, (openError, zipFile) => {
      if (openError) return reject(openError);
      const names = [];
      zipFile.on('error', reject);
      zipFile.on('entry', (entry) => {
        names.push({ name: entry.fileName.replace(/\\/g, '/'), size: entry.uncompressedSize });
        zipFile.readEntry();
      });
      zipFile.on('end', () => resolve(names));
      zipFile.readEntry();
    });
  });
}

function assertArchiveContents(entries, platformPath) {
  const required = [platformPath, 'version'];
  if (platformPath === 'electron.exe') {
    required.push('resources/default_app.asar', 'locales/en-US.pak');
  } else if (platformPath === 'electron') {
    required.push('resources/default_app.asar', 'locales/en-US.pak');
  } else {
    required.push('Electron.app/Contents/Resources/default_app.asar');
  }
  const entrySet = new Set(entries.map((entry) => entry.name));
  for (const item of required) {
    if (!entrySet.has(item)) fail(`downloaded ZIP is missing required member '${item}'.`);
  }
  log(`ZIP structure OK (${entries.length} entries; required runtime/resources/locales present).`);
}

function assertRuntimeDirectory(distDir, version, platformPath, arch) {
  const runtimePath = path.join(distDir, platformPath);
  const versionPath = path.join(distDir, 'version');
  const resourcePath = platformPath === 'Electron.app/Contents/MacOS/Electron'
    ? path.join(distDir, 'Electron.app', 'Contents', 'Resources')
    : path.join(distDir, 'resources');
  const localePath = path.join(distDir, 'locales');

  if (!fs.existsSync(runtimePath) || !fs.statSync(runtimePath).isFile()) {
    fail(`required runtime executable is missing: ${path.relative(root, runtimePath)}`);
  }
  if (!fs.existsSync(versionPath)) fail(`runtime version file is missing: ${path.relative(root, versionPath)}`);
  const actualVersion = fs.readFileSync(versionPath, 'utf8').trim().replace(/^v/, '');
  if (actualVersion !== version) {
    fail(`runtime version file says '${actualVersion}', expected '${version}'.`);
  }
  if (!fs.existsSync(resourcePath) || !fs.statSync(resourcePath).isDirectory()) {
    fail(`runtime resources directory is missing: ${path.relative(root, resourcePath)}`);
  }
  if (!fs.existsSync(localePath) || !fs.readdirSync(localePath).some((name) => name.endsWith('.pak'))) {
    fail(`runtime locale resources are missing: ${path.relative(root, localePath)}`);
  }
  if (platformPath === 'electron.exe') {
    const fd = fs.openSync(runtimePath, 'r');
    const dosHeader = Buffer.alloc(64);
    let peHeader;
    try {
      fs.readSync(fd, dosHeader, 0, dosHeader.length, 0);
      if (dosHeader[0] !== 0x4d || dosHeader[1] !== 0x5a) {
        fail('electron.exe does not have a valid Windows MZ header.');
      }
      const peOffset = dosHeader.readUInt32LE(0x3c);
      peHeader = Buffer.alloc(6);
      fs.readSync(fd, peHeader, 0, peHeader.length, peOffset);
    } finally {
      fs.closeSync(fd);
    }
    if (peHeader.toString('ascii', 0, 4) !== 'PE\0\0') {
      fail('electron.exe is missing the Windows PE signature.');
    }
    const expectedMachine = { x64: 0x8664, ia32: 0x014c, arm64: 0xaa64 }[arch];
    if (!expectedMachine || peHeader.readUInt16LE(4) !== expectedMachine) {
      fail(`electron.exe PE machine does not match requested Windows architecture '${arch}'.`);
    }
  }
  return runtimePath;
}

async function verifyNativeLaunch(runtimePath, version, platform, arch) {
  if (process.env.DOKITIFY_TEST_SKIP_NATIVE_LAUNCH === '1') {
    log('startup test skipped: target win32/x64 differs from host (offline test fixture, not a real runtime).');
    return false;
  }
  if (platform !== process.platform || arch !== process.arch) {
    log(`startup test skipped: target ${platform}/${arch} differs from host ${process.platform}/${process.arch}.`);
    return false;
  }
  const result = spawnSync(runtimePath, ['--version'], {
    cwd: root,
    encoding: 'utf8',
    timeout: 20000,
    windowsHide: true,
  });
  const stdout = (result.stdout || '').trim();
  const stderr = (result.stderr || '').trim();
  const actual = (stdout || stderr).split(/\r?\n/)[0].trim();
  if (result.error) fail(`could not launch Electron runtime: ${result.error.message}`);
  if (result.status !== 0 || actual !== `v${version}`) {
    fail(`Electron --version test failed (exit ${result.status}; output '${actual || '(empty)'}').`);
  }
  log(`native startup test passed: ${actual} (${platform}/${arch}).`);
  return true;
}


// Compare every ZIP member with what is really on disk. A zero exit code from
// an extractor is never trusted: the observed failure was a dist folder that
// held only 'locales' after an extractor reported success.
function verifyExtractedEntries(dir, entries) {
  const missing = [];
  const wrongSize = [];
  for (const entry of entries) {
    const target = path.join(dir, ...entry.name.split('/').filter(Boolean));
    if (!fs.existsSync(target)) { missing.push(entry.name); continue; }
    if (!entry.name.endsWith('/') && typeof entry.size === 'number' && fs.statSync(target).size !== entry.size) {
      wrongSize.push(entry.name);
    }
  }
  if (missing.length || wrongSize.length) {
    const sample = (list) => list.slice(0, 5).join(', ') + (list.length > 5 ? ` (+${list.length - 5} more)` : '');
    throw new Error(`extracted tree does not match the ZIP: ${missing.length} missing${missing.length ? ' [' + sample(missing) + ']' : ''}, ` +
      `${wrongSize.length} wrong size${wrongSize.length ? ' [' + sample(wrongSize) + ']' : ''}.`);
  }
}

function extractionMethods(archivePath, stagingDir) {
  const methods = [];
  const run = (command, args, env) => {
    const result = spawnSync(command, args, { encoding: 'utf8', timeout: 300000, windowsHide: true, env: { ...process.env, ...env } });
    if (result.error) throw result.error;
    if (result.status !== 0) throw new Error(`${command} exited ${result.status}: ${(result.stderr || result.stdout || '').trim().slice(0, 400)}`);
  };
  if (process.platform === 'win32') {
    // Windows-native extractors that do not depend on Node's stream/yauzl stack.
    methods.push(['PowerShell .NET ZipFile', async () => run('powershell.exe',
      ['-NoLogo', '-NoProfile', '-NonInteractive', '-Command',
        "Add-Type -AssemblyName System.IO.Compression.FileSystem; [System.IO.Compression.ZipFile]::ExtractToDirectory($env:DOKITIFY_ZIP, $env:DOKITIFY_DEST)"],
      { DOKITIFY_ZIP: archivePath, DOKITIFY_DEST: stagingDir })]);
    methods.push(['Windows tar.exe (bsdtar)', async () => run('tar.exe', ['-xf', archivePath, '-C', stagingDir])]);
  } else {
    methods.push(['unzip', async () => run('unzip', ['-q', '-o', archivePath, '-d', stagingDir])]);
  }
  methods.push(['extract-zip (Node)', async () => require('extract-zip')(archivePath, { dir: stagingDir })]);
  return methods;
}

async function extractVerified(archivePath, stagingDir, entries) {
  const failures = [];
  for (const [label, extract] of extractionMethods(archivePath, stagingDir)) {
    await fs.promises.rm(stagingDir, { recursive: true, force: true });
    await fs.promises.mkdir(stagingDir, { recursive: true });
    try {
      log(`extracting with ${label} ...`);
      await extract();
      verifyExtractedEntries(stagingDir, entries);
      log(`extraction OK with ${label}: all ${entries.length} ZIP members present on disk.`);
      return label;
    } catch (error) {
      failures.push(`${label}: ${error.message}`);
      log(`extraction FAILED with ${label}: ${error.message}`);
    }
  }
  fail(`every extraction method failed.\n  ${failures.join('\n  ')}`);
}

// Detect the "install reported success but files vanished afterwards" case
// (real-time antivirus quarantine, sync clients, cleanup tools).
async function assertRuntimePersists(distDir, version, platformPath, arch) {
  await new Promise((resolve) => setTimeout(resolve, 4000));
  try {
    assertRuntimeDirectory(distDir, version, platformPath, arch);
  } catch (error) {
    let detections = '';
    if (process.platform === 'win32') {
      const result = spawnSync('powershell.exe', ['-NoLogo', '-NoProfile', '-Command',
        'Get-MpThreatDetection -ErrorAction SilentlyContinue | Select-Object -Last 5 InitialDetectionTime,Resources | Format-List | Out-String'],
      { encoding: 'utf8', timeout: 20000, windowsHide: true });
      detections = (result.stdout || '').trim();
    }
    fail(`the runtime was complete right after extraction but is damaged 4 seconds later: ${error.message}\n` +
      'Something outside this script removed files from node_modules/electron/dist (typically Windows Defender or another antivirus, ' +
      'a cloud-sync client such as OneDrive, or a cleanup tool). Move the project to a short local path such as C:\\Dokitify-src, ' +
      'exclude that folder from antivirus scanning, and rebuild.' +
      (detections ? `\nRecent Windows Defender detections:\n${detections}` : ''));
  }
  log('runtime still intact 4 seconds after installation (no external deletion observed).');
}

class DiagnosticDownloader {
  async download(url, targetFilePath, options = {}) {
    const electronGetEntry = require.resolve('@electron/get');
    const got = require(require.resolve('got', { paths: [path.dirname(electronGetEntry)] }));
    await fs.promises.mkdir(path.dirname(targetFilePath), { recursive: true });
    log(`GET ${url}`);
    const request = got.stream(url, {
      ...options,
      retry: options.retry || { limit: 2 },
      timeout: options.timeout || { request: 180000 },
    });
    let responseSeen = false;
    request.on('response', (response) => {
      responseSeen = true;
      log(`HTTP ${response.statusCode} ${response.statusMessage || ''}; final URL: ${response.url}`.trim());
    });
    try {
      await pipeline(request, fs.createWriteStream(targetFilePath));
    } catch (error) {
      if (error.response) {
        log(`HTTP failure: ${error.response.statusCode} ${error.response.statusMessage || ''}; URL: ${error.response.url}`.trim());
      } else if (!responseSeen) {
        log(`no HTTP response received; network/TLS/proxy error: ${error.code || error.name}: ${error.message}`);
      }
      await fs.promises.rm(targetFilePath, { force: true }).catch(() => {});
      throw error;
    }
  }
}

async function installRuntime({ version, platform, arch, platformPath, checksums }) {
  const archiveName = `electron-v${version}-${platform}-${arch}.zip`;
  const expectedHash = checksums[archiveName];
  if (!expectedHash || !/^[a-f0-9]{64}$/i.test(expectedHash)) {
    fail(`the package's checksums.json has no valid SHA-256 for ${archiveName}.`);
  }

  const officialUrl = `https://github.com/electron/electron/releases/download/v${version}/${archiveName}`;
  log(`target: Electron ${version}, ${platform}/${arch}`);
  log(`official artifact URL: ${officialUrl}`);
  log(`expected SHA-256: ${expectedHash}`);
  log('checksum source: checksums.json shipped with the locked Electron npm package.');

  let downloadArtifact;
  try {
    ({ downloadArtifact } = require('@electron/get'));
  } catch (error) {
    fail(`@electron/get is unavailable: ${error.message}`);
  }

  let archivePath;
  try {
    archivePath = await downloadArtifact({
      version,
      artifactName: 'electron',
      platform,
      arch,
      force: true,
      checksums,
      cacheRoot: process.env.electron_config_cache || undefined,
      downloader: new DiagnosticDownloader(),
      mirrorOptions: {
        mirror: 'https://github.com/electron/electron/releases/download/',
        customDir: `v${version}`,
        customFilename: archiveName,
      },
    });
  } catch (error) {
    fail(`artifact download or @electron/get checksum validation failed: ${error.message}`);
  }

  const archiveStat = await fs.promises.stat(archivePath);
  if (!archiveStat.isFile() || archiveStat.size < 1024) {
    fail(`downloaded archive is missing or implausibly small (${archiveStat.size} bytes; minimum 1 KiB): ${archivePath}`);
  }
  const actualHash = await sha256(archivePath);
  log(`archive file: ${archivePath}`);
  log(`archive size: ${archiveStat.size} bytes`);
  log(`actual SHA-256: ${actualHash}`);
  if (actualHash.toLowerCase() !== expectedHash.toLowerCase()) {
    fail(`archive SHA-256 mismatch (expected ${expectedHash}, received ${actualHash}).`);
  }

  let entries;
  try {
    entries = await getZipEntries(archivePath);
  } catch (error) {
    fail(`downloaded artifact is not a readable ZIP archive: ${error.message}`);
  }
  assertArchiveContents(entries, platformPath);

  const stagingDir = path.join(electronDir, `.dist-staging-${process.pid}`);
  const distDir = path.join(electronDir, 'dist');
  const backupDir = path.join(electronDir, `.dist-backup-${process.pid}`);
  await fs.promises.rm(stagingDir, { recursive: true, force: true });
  await fs.promises.rm(backupDir, { recursive: true, force: true });
  await fs.promises.mkdir(stagingDir, { recursive: true });

  try {
    log(`extracting verified ZIP to staging: ${path.relative(root, stagingDir)}`);
    await extractVerified(archivePath, stagingDir, entries);
    assertRuntimeDirectory(stagingDir, version, platformPath, arch);

    const stagedTypes = path.join(stagingDir, 'electron.d.ts');
    const packageTypes = path.join(electronDir, 'electron.d.ts');
    if (fs.existsSync(stagedTypes)) {
      if (fs.existsSync(packageTypes)) await fs.promises.rm(stagedTypes, { force: true });
      else await fs.promises.rename(stagedTypes, packageTypes);
    }

    if (fs.existsSync(distDir)) await fs.promises.rename(distDir, backupDir);
    try {
      await fs.promises.rename(stagingDir, distDir);
      await fs.promises.writeFile(path.join(electronDir, 'path.txt'), platformPath, 'utf8');
      await fs.promises.rm(backupDir, { recursive: true, force: true });
    } catch (error) {
      await fs.promises.rm(distDir, { recursive: true, force: true }).catch(() => {});
      if (fs.existsSync(backupDir)) await fs.promises.rename(backupDir, distDir).catch(() => {});
      throw error;
    }
  } catch (error) {
    await fs.promises.rm(stagingDir, { recursive: true, force: true }).catch(() => {});
    throw error;
  }

  log(`installed files: ${path.relative(root, path.join(distDir, platformPath))}`);
  await assertRuntimePersists(distDir, version, platformPath, arch);
  return path.join(distDir, platformPath);
}

async function main() {
  clearInheritedElectronOverrides();
  if (!fs.existsSync(packageJsonPath)) fail('Electron package is missing. Run npm ci --no-audit --no-fund first.');
  if (!fs.existsSync(lockJsonPath)) fail('package-lock.json is missing; cannot verify the locked Electron version.');

  const electronPackage = readJson(packageJsonPath, 'Electron package manifest');
  const projectPackage = readJson(path.join(root, 'package.json'), 'project package manifest');
  const lock = readJson(lockJsonPath, 'npm lockfile');
  const lockedElectron = lock.packages && lock.packages['node_modules/electron'];
  const rootLockedElectron = lock.packages && lock.packages[''] && lock.packages[''].devDependencies && lock.packages[''].devDependencies.electron;
  if (!lockedElectron || lockedElectron.version !== electronPackage.version) {
    fail(`Electron package (${electronPackage.version}) and lockfile (${lockedElectron && lockedElectron.version || 'missing'}) do not match.`);
  }
  if (projectPackage.devDependencies.electron !== electronPackage.version || rootLockedElectron !== electronPackage.version) {
    fail(`Electron version must be pinned exactly to ${electronPackage.version} in package.json and package-lock.json (manifest '${projectPackage.devDependencies.electron}', lock root '${rootLockedElectron}').`);
  }

  const platform = process.env.ELECTRON_INSTALL_PLATFORM || 'win32';
  const arch = process.env.ELECTRON_INSTALL_ARCH || 'x64';
  const platformPath = getPlatformPath(platform);
  const checksums = readJson(path.join(electronDir, 'checksums.json'), 'Electron package checksums');
  const distDir = path.join(electronDir, 'dist');
  const runtimePath = path.join(distDir, platformPath);

  let runtimeValid = false;
  try {
    if (fs.existsSync(runtimePath) && fs.existsSync(path.join(electronDir, 'path.txt')) &&
        fs.readFileSync(path.join(electronDir, 'path.txt'), 'utf8') === platformPath) {
      assertRuntimeDirectory(distDir, electronPackage.version, platformPath, arch);
      runtimeValid = true;
      log(`existing runtime verified: ${path.relative(root, runtimePath)}`);
    }
  } catch (error) {
    log(`existing runtime is incomplete and will be replaced: ${error.message}`);
  }

  const installedPath = runtimeValid
    ? runtimePath
    : await installRuntime({
      version: electronPackage.version,
      platform,
      arch,
      platformPath,
      checksums,
    });

  if (!fs.existsSync(path.join(electronDir, 'path.txt')) ||
      fs.readFileSync(path.join(electronDir, 'path.txt'), 'utf8') !== platformPath) {
    await fs.promises.writeFile(path.join(electronDir, 'path.txt'), platformPath, 'utf8');
  }
  await verifyNativeLaunch(installedPath, electronPackage.version, platform, arch);
  log(`runtime verification completed: Electron ${electronPackage.version} ${platform}/${arch}.`);
}

main().catch((error) => {
  console.error(error && error.stack ? error.stack : error);
  process.exitCode = 1;
});
