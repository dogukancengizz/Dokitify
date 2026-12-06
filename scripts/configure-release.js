'use strict';

const fs = require('fs');
const path = require('path');
const file = path.join(__dirname, '..', 'package.json');
const pkg = JSON.parse(fs.readFileSync(file, 'utf8'));

function currentGithubRepository() {
  try {
    const url = new URL(String(pkg.repository && pkg.repository.url));
    if (url.hostname.toLowerCase() !== 'github.com') return null;
    const parts = url.pathname.split('/').filter(Boolean);
    if (parts.length < 2) return null;
    return { owner: parts[0], repo: parts[1].replace(/\.git$/i, '') };
  } catch {
    return null;
  }
}

const defaults = currentGithubRepository();
const owner = String(process.argv[2] || (defaults && defaults.owner) || '').trim();
const repo = String(process.argv[3] || (defaults && defaults.repo) || '').trim();
if (!/^[A-Za-z0-9-]+$/.test(owner) || !/^[A-Za-z0-9._-]+$/.test(repo)) {
  console.error('Usage: node scripts/configure-release.js GITHUB_USERNAME REPOSITORY_NAME');
  console.error('The current package.json repository.url must be a GitHub URL when defaults are used.');
  process.exit(1);
}

const url = `https://github.com/${owner}/${repo}`;
pkg.repository = { type: 'git', url: `${url}.git` };
pkg.homepage = url;
pkg.author = { ...(typeof pkg.author === 'object' ? pkg.author : {}), name: 'Muhammed Doğukan Cengiz', url: `https://github.com/${owner}` };
fs.writeFileSync(file, JSON.stringify(pkg, null, 2) + '\n', 'utf8');
console.log(`Repository configured: ${url}`);
