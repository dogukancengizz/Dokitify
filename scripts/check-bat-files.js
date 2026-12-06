'use strict';

const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const batFiles = fs.readdirSync(root)
  .filter((name) => name.toLowerCase().endsWith('.bat'))
  .sort();
const failures = [];
const contents = new Map();

for (const name of batFiles) {
  const file = path.join(root, name);
  const source = fs.readFileSync(file, 'utf8');
  const normalized = source.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n');
  contents.set(name.toLowerCase(), normalized);

  if (!/^\s*@echo\s+off\s*$/im.test(normalized)) {
    failures.push(`${name}: missing @echo off`);
  }
  if (!/^\s*setlocal\b/im.test(normalized)) {
    failures.push(`${name}: missing setlocal`);
  }

  const labels = new Set(
    [...normalized.matchAll(/^\s*:([A-Za-z0-9_-]+)\s*$/gm)]
      .map((match) => match[1].toLowerCase())
  );
  for (const match of normalized.matchAll(/\bgoto\s+([A-Za-z0-9_-]+)/gi)) {
    const target = match[1].toLowerCase();
    if (target !== 'eof' && !labels.has(target)) {
      failures.push(`${name}: goto target :${target} has no matching label`);
    }
  }

  for (const match of normalized.matchAll(/\bcall\s+"%~dp0([^"%]+\.bat)"/gi)) {
    const called = match[1].toLowerCase();
    if (!batFiles.some((candidate) => candidate.toLowerCase() === called)) {
      failures.push(`${name}: referenced batch file does not exist: ${match[1]}`);
    }
  }
}

const requireText = (file, pattern, message) => {
  const source = contents.get(file.toLowerCase());
  if (!source || !pattern.test(source)) failures.push(`${file}: ${message}`);
};

requireText('BUILD-WINDOWS.bat', /build-windows\.ps1[\s\S]*-Target\s+"%BUILD_TARGET%"/i,
  'must invoke the shared PowerShell build pipeline with the selected target');
requireText('BUILD-WINDOWS.bat', /pause[\s\S]*exit\s*\/b\s*%BUILD_EXIT%/i,
  'must keep the console open and return the build exit code');
requireText('BUILD-MSI.bat', /build-windows\.ps1[\s\S]*-Target\s+msi/i,
  'must use the shared PowerShell build pipeline for MSI');
requireText('BUILD-MSI.bat', /pause[\s\S]*exit\s*\/b\s*%BUILD_EXIT%/i,
  'must keep the console open and return the MSI build exit code');
requireText('RUN-DEV.bat', /npm\s+ci[\s\S]*npm\s+start/i,
  'must install from the lockfile when needed and start Electron');
requireText('DOKITIFY-MENU.bat', /choice\s+\/c\s+12345678Q/i,
  'must provide the documented eight actions and quit choice');
requireText('PUBLISH-SOURCE.bat', /check-secrets\.js[\s\S]*git\s+add\s+-A[\s\S]*check-secrets\.js\s+--staged/i,
  'must scan the working tree and staged source before pushing');
requireText('PUBLISH-RELEASE.bat', /package\.json[\s\S]*git\s+tag\s+-a/i,
  'must derive a version tag from package.json and create an annotated tag');

if (failures.length) {
  console.error('Batch-file static checks failed:');
  for (const failure of failures) console.error(` - ${failure}`);
  process.exit(1);
}

console.log(`Batch-file static checks passed (${batFiles.length} BAT files, labels and local calls validated).`);
console.log('Note: this check does not replace execution in Windows CMD/PowerShell.');
