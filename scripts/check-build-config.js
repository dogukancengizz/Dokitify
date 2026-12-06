'use strict';

const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const lock = JSON.parse(fs.readFileSync(path.join(root, 'package-lock.json'), 'utf8'));
const fail = (message) => {
  console.error(`Build configuration check failed: ${message}`);
  process.exit(1);
};
const assert = (condition, message) => { if (!condition) fail(message); };
const build = pkg.build || {};
const win = build.win || {};
const targets = (Array.isArray(win.target) ? win.target : [win.target]).filter(Boolean);
const targetNames = targets.map((item) => typeof item === 'string' ? item : item.target);

assert(pkg.productName === 'Dokitify', 'package.json productName must be Dokitify.');
assert(build.productName === 'Dokitify', 'electron-builder productName must be Dokitify.');
assert(win.executableName === 'Dokitify', 'Windows executableName must be Dokitify.');
assert(targetNames.includes('nsis'), 'Windows NSIS target is missing.');
assert(targetNames.includes('portable'), 'Windows Portable target is missing.');
assert(targets.every((item) => typeof item === 'string' || (item.arch || []).includes('x64')),
  'Windows distribution targets must include x64.');
assert((build.nsis || {}).oneClick === false, 'NSIS must use assisted installation.');
assert((build.nsis || {}).allowToChangeInstallationDirectory === true,
  'NSIS must let users choose an installation directory.');
assert((build.nsis || {}).deleteAppDataOnUninstall === false,
  'Uninstall must preserve user data.');
assert((build.nsis || {}).artifactName === 'Dokitify-Setup.${ext}', 'Setup artifact name is incorrect.');
assert((build.portable || {}).artifactName === 'Dokitify-Portable.${ext}',
  'Portable artifact name is incorrect.');
assert((build.msi || {}).artifactName === 'Dokitify-Setup.${ext}', 'MSI artifact name is incorrect.');
assert((pkg.scripts || {}).dist && !/(^|\s)--dir(\s|$)/.test(pkg.scripts.dist),
  'The distributable dist script must not use --dir (unpacked-only mode).');
assert(pkg.scripts.dist.includes('electron-builder') && pkg.scripts.dist.includes('--win'),
  'dist must invoke electron-builder for Windows targets.');
assert(pkg.scripts['dist:setup'].includes('--win nsis'), 'dist:setup must explicitly target NSIS.');
assert(pkg.scripts['dist:portable'].includes('--win portable'),
  'dist:portable must explicitly target Portable.');
assert(pkg.scripts['dist:msi'].includes('--win msi'), 'dist:msi must explicitly target MSI.');
const lockedElectron = lock.packages && lock.packages['node_modules/electron'];
assert(lockedElectron && lockedElectron.version, 'The Electron package must be present in package-lock.json.');
assert(pkg.devDependencies && pkg.devDependencies.electron === lockedElectron.version,
  'package.json must pin the exact Electron version recorded in package-lock.json.');
assert(lock.packages[''] && lock.packages[''].devDependencies &&
  lock.packages[''].devDependencies.electron === lockedElectron.version,
  'package-lock.json root dependency must match the locked Electron package version.');
assert(lockedElectron.hasInstallScript === true,
  'The locked Electron package must retain its install script metadata.');
assert((pkg.scripts || {})['install:electron-runtime'] === 'node scripts/install-electron-runtime.js',
  'A deterministic Electron runtime installation script must be registered.');
const electronRuntimeInstaller = path.join(root, 'scripts/install-electron-runtime.js');
assert(fs.existsSync(electronRuntimeInstaller),
  'The explicit Electron runtime installer is missing.');
const electronRuntimeSource = fs.readFileSync(electronRuntimeInstaller, 'utf8');
assert(electronRuntimeSource.includes('downloadArtifact') && electronRuntimeSource.includes('extractVerified'),
  'The explicit Electron installer must download and extract the official runtime directly.');
assert(electronRuntimeSource.includes("path.join(electronDir, 'dist')"),
  'The Electron runtime installer must extract into the local Electron package, not an override path.');
assert(electronRuntimeSource.includes('checksums') && electronRuntimeSource.includes('sha256'),
  'The Electron runtime installer must verify the official archive SHA-256.');
assert(electronRuntimeSource.includes('yauzl') && electronRuntimeSource.includes('assertArchiveContents'),
  'The Electron runtime installer must inspect ZIP members before extraction.');
assert(electronRuntimeSource.includes('HTTP ') && electronRuntimeSource.includes('response.statusCode'),
  'The Electron runtime installer must record HTTP response details.');
assert(electronRuntimeSource.includes("['--version']") && electronRuntimeSource.includes('native startup test passed'),
  'The Electron runtime installer must test the native executable version.');
assert(electronRuntimeSource.includes('ELECTRON_SKIP_BINARY_DOWNLOAD') &&
  electronRuntimeSource.includes('ELECTRON_OVERRIDE_DIST_PATH') && electronRuntimeSource.includes('ELECTRON_MIRROR'),
  'The Electron runtime installer must clear inherited skip, override and mirror variables.');
assert(fs.existsSync(path.join(root, 'scripts/prepare-wincodesign-cache.ps1')),
  'The non-admin winCodeSign cache preparation script is missing.');
const electronAllowKey = `electron@${lockedElectron.version}`;
assert((pkg.allowScripts || {})[electronAllowKey] === true || (pkg.allowScripts || {}).electron === true,
  `Electron ${lockedElectron.version} install script must be explicitly approved in package.json allowScripts; it downloads the Electron runtime required for Windows builds.`);

assert(lock.lockfileVersion >= 2, 'package-lock.json must use a modern npm lockfile.');
assert(lock.version === pkg.version && lock.packages && lock.packages[''] &&
  lock.packages[''].version === pkg.version, 'package.json and package-lock.json versions differ.');
assert(fs.existsSync(path.join(root, 'build', 'icon.ico')), 'Windows application icon is missing.');
assert(fs.existsSync(path.join(root, 'build', 'license_en.txt')), 'Installer license file is missing.');
assert(fs.existsSync(path.join(root, 'LICENSE.txt')), 'Project license file is missing.');

const resource = (build.extraResources || []).some((item) =>
  item && item.from === 'resources/bin' && item.to === 'bin' &&
  Array.isArray(item.filter) && item.filter.includes('yt-dlp.exe'));
assert(resource, 'The verified yt-dlp.exe extra resource mapping is missing.');

async function validateElectronBuilderSchema() {
  const { getConfig, validateConfiguration } = require('app-builder-lib/out/util/config/config');
  const config = await getConfig(root, null, null);
  await validateConfiguration(config, { isEnabled: false, add() {} });
  console.log(`electron-builder configuration schema OK (${require('electron-builder/package.json').version}).`);
  console.log(`Windows build configuration OK (Dokitify ${pkg.version}; targets: ${targetNames.join(', ')}).`);
  console.log('NSIS is assisted; Portable is a dedicated electron-builder portable target.');
  console.log('The Windows builder prepares the winCodeSign cache from the official source ZIP to avoid symlink extraction privileges.');
  console.log(`Electron ${lockedElectron.version} is pinned exactly; its bootstrap records HTTP status, SHA-256, ZIP contents, extracted runtime files and native --version where host-compatible.`);
}

validateElectronBuilderSchema().catch((error) => {
  console.error('electron-builder configuration schema validation failed:');
  console.error(error && error.stack ? error.stack : error);
  process.exitCode = 1;
});
