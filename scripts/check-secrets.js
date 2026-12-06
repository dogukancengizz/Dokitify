'use strict';

const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const root = path.join(__dirname, '..');
const stagedOnly = process.argv.includes('--staged');
const forbiddenNames = [
  /(^|\/)\.env$/i,
  /(^|\/)\.env\.(?!example$)[^/]+$/i,
  /(^|\/)\.npmrc$/i,
  /(^|\/)(?:\.netrc|credentials[^/]*\.json|client_secret[^/]*\.json|secrets?[^/]*\.json|id_rsa|id_ed25519)$/i,
  /\.(?:secret|token)$/i,
  /\.(?:pem|p12|pfx|key)$/i,
];
const secretPatterns = [
  /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/,
  /\bgh[pousr]_[A-Za-z0-9_]{20,}\b/,
  /\bgithub_pat_[A-Za-z0-9_]{20,}\b/,
  /\bAKIA[0-9A-Z]{16}\b/,
  /\bAIza[0-9A-Za-z_-]{35}\b/,
  /\bxox[baprs]-[A-Za-z0-9-]{10,}\b/,
  /\bsk-(?:proj-)?[A-Za-z0-9_-]{24,}\b/,
];

function gitFiles() {
  const args = stagedOnly
    ? ['diff', '--cached', '--name-only', '--diff-filter=ACMR', '-z']
    : ['ls-files', '--cached', '--others', '--exclude-standard', '-z'];
  const result = spawnSync('git', args, { cwd: root, encoding: 'buffer' });
  if (result.error || result.status !== 0) {
    if (stagedOnly) throw new Error('Could not list staged Git files.');
    return null;
  }
  return result.stdout.toString('utf8').split('\0').filter(Boolean);
}

function fileContents(relativePath) {
  if (stagedOnly) {
    const result = spawnSync('git', ['show', `:${relativePath}`], { cwd: root, encoding: 'buffer', maxBuffer: 16 * 1024 * 1024 });
    if (result.status !== 0) throw new Error(`Could not read staged file: ${relativePath}`);
    return result.stdout;
  }
  return fs.readFileSync(path.join(root, relativePath));
}

let files = gitFiles();
if (files === null) {
  files = [];
  function walk(dir, prefix = '') {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (['.git', 'node_modules', 'dist'].includes(entry.name)) continue;
      const relative = path.posix.join(prefix, entry.name);
      if (entry.isDirectory()) walk(path.join(dir, entry.name), relative);
      else if (entry.isFile()) files.push(relative);
    }
  }
  walk(root);
}

const findings = [];
for (const relative of files) {
  if (!stagedOnly && !fs.existsSync(path.join(root, relative))) continue;
  if (forbiddenNames.some((pattern) => pattern.test(relative))) {
    findings.push(`${relative}: credential or private-key file must not be committed`);
    continue;
  }
  let data;
  try { data = fileContents(relative); } catch (error) {
    findings.push(`${relative}: ${error.message}`);
    continue;
  }
  if (data.includes(0)) continue;
  const content = data.toString('utf8');
  for (const pattern of secretPatterns) {
    if (pattern.test(content)) {
      findings.push(`${relative}: possible credential matched ${pattern}`);
      break;
    }
  }
}

if (findings.length) {
  console.error('Potential secrets or private files were found:');
  for (const finding of findings) console.error(` - ${finding}`);
  console.error('Remove the private material or add a safe, appropriate ignore rule before publishing.');
  process.exit(1);
}

console.log(`Secret scan passed (${files.length} candidate files${stagedOnly ? ', staged only' : ''}).`);
