'use strict';
// Optional YouTube Data API connection. OAuth tokens are encrypted with Electron safeStorage.
// Google OAuth Desktop credentials are supplied by the user; Dokitify does not ship a shared client secret.
const fs = require('fs');
const path = require('path');
const http = require('http');
const crypto = require('crypto');

const SCOPE = 'https://www.googleapis.com/auth/youtube.readonly';
let root = '';
let secureStore = null;
let openExternal = async () => {};
let saved = null;
let connectedProfile = null;

const tokenPath = () => path.join(root, 'youtube-oauth.bin');

function init(userDataPath, safeStorage, opener) {
  root = userDataPath;
  secureStore = safeStorage;
  openExternal = opener || openExternal;
  try {
    if (secureStore && secureStore.isEncryptionAvailable() && fs.existsSync(tokenPath())) {
      saved = JSON.parse(secureStore.decryptString(fs.readFileSync(tokenPath())));
    }
  } catch (e) { saved = null; }
}

function persist() {
  if (!saved || !secureStore || !secureStore.isEncryptionAvailable()) return false;
  try {
    fs.writeFileSync(tokenPath(), secureStore.encryptString(JSON.stringify(saved)));
    return true;
  } catch (e) { return false; }
}

function status() {
  return {
    connected: !!(saved && saved.refresh_token),
    channelName: connectedProfile && connectedProfile.title || (saved && saved.channelName) || '',
    channelId: connectedProfile && connectedProfile.id || (saved && saved.channelId) || '',
    secureStorage: !!(secureStore && secureStore.isEncryptionAvailable())
  };
}

function randomString(bytes = 48) { return crypto.randomBytes(bytes).toString('base64url'); }

async function connect(clientId) {
  clientId = String(clientId || '').trim();
  if (!/^[\w.-]+\.apps\.googleusercontent\.com$/.test(clientId)) return { error: 'invalid-client-id' };
  if (!secureStore || !secureStore.isEncryptionAvailable()) return { error: 'secure-storage-unavailable' };
  const verifier = randomString(48);
  const challenge = crypto.createHash('sha256').update(verifier).digest('base64url');
  const state = randomString(24);

  const server = http.createServer();
  const result = await new Promise((resolve, reject) => {
    let settled = false;
    let redirectUri = ''; 
    const finish = (err, value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      server.close();
      if (err) reject(err); else resolve(value);
    };
    const timer = setTimeout(() => finish(new Error('oauth-timeout')), 180000);
    server.on('request', (req, res) => {
      const u = new URL(req.url, 'http://127.0.0.1');
      if (u.pathname !== '/oauth2/callback') { res.writeHead(404); res.end('Not found'); return; }
      if (u.searchParams.get('state') !== state) {
        res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Dokitify OAuth state check failed. You can close this tab.');
        finish(new Error('oauth-state-mismatch'));
        return;
      }
      const err = u.searchParams.get('error');
      const code = u.searchParams.get('code');
      res.writeHead(err || !code ? 400 : 200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end('<!doctype html><meta charset="utf-8"><title>Dokitify</title><body style="font:16px system-ui;background:#111;color:#fff;padding:48px"><h1>' +
        (err || !code ? 'Connection cancelled' : 'YouTube account connected') +
        '</h1><p>You can close this tab and return to Dokitify.</p></body>');
      if (err) finish(new Error('oauth-' + err));
      else if (code) finish(null, { code, redirectUri });
      else finish(new Error('oauth-no-code'));
    });
    server.on('error', (e) => finish(e));
    server.listen(0, '127.0.0.1', async () => {
      const address = server.address();
      redirectUri = 'http://127.0.0.1:' + address.port + '/oauth2/callback';
      const auth = new URL('https://accounts.google.com/o/oauth2/v2/auth');
      auth.searchParams.set('client_id', clientId);
      auth.searchParams.set('redirect_uri', redirectUri);
      auth.searchParams.set('response_type', 'code');
      auth.searchParams.set('scope', SCOPE);
      auth.searchParams.set('code_challenge', challenge);
      auth.searchParams.set('code_challenge_method', 'S256');
      auth.searchParams.set('state', state);
      auth.searchParams.set('access_type', 'offline');
      auth.searchParams.set('prompt', 'consent');
      try { await openExternal(auth.toString()); }
      catch (e) { finish(e); }
    });
    server.unref();
  }).catch((e) => ({ error: e.message || 'oauth-failed' }));

  if (result && result.error) return result;
  return exchangeCode(clientId, verifier, result.code, result.redirectUri);
}

async function exchangeCode(clientId, verifier, code, redirectUri) {
  try {
    const body = new URLSearchParams({
      client_id: clientId,
      code,
      code_verifier: verifier,
      redirect_uri: redirectUri,
      grant_type: 'authorization_code'
    });
    const res = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body
    });
    const data = await res.json();
    if (!res.ok || !data.access_token) return { error: 'token-exchange-failed', detail: data.error_description || data.error || '' };
    const refresh = data.refresh_token || (saved && saved.refresh_token) || '';
    if (!refresh) return { error: 'missing-refresh-token', detail: 'Google did not return a refresh token. Remove the existing Dokitify permission from your Google account and connect again.' };
    saved = {
      client_id: clientId,
      access_token: data.access_token,
      refresh_token: refresh,
      expires_at: Date.now() + (Number(data.expires_in) || 3600) * 1000,
      token_type: data.token_type || 'Bearer'
    };
    if (!persist()) return { error: 'token-save-failed' };
    connectedProfile = await api('channels', { part: 'snippet', mine: 'true' }).then((r) => {
      const x = r.items && r.items[0];
      return x ? { id: x.id, title: x.snippet && x.snippet.title || 'YouTube account' } : null;
    }).catch(() => null);
    if (connectedProfile) {
      saved.channelId = connectedProfile.id; saved.channelName = connectedProfile.title; persist();
    }
    return { ok: true, status: status() };
  } catch (e) { return { error: 'token-exchange-failed', detail: String(e.message || e) }; }
}

async function refreshToken() {
  if (!saved || !saved.refresh_token || !saved.client_id) throw new Error('youtube-not-connected');
  if (saved.access_token && saved.expires_at > Date.now() + 60000) return saved.access_token;
  const body = new URLSearchParams({ client_id: saved.client_id, refresh_token: saved.refresh_token, grant_type: 'refresh_token' });
  const res = await fetch('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body });
  const data = await res.json();
  if (!res.ok || !data.access_token) throw new Error('youtube-token-refresh-failed');
  saved.access_token = data.access_token;
  saved.expires_at = Date.now() + (Number(data.expires_in) || 3600) * 1000;
  persist();
  return saved.access_token;
}

async function api(resource, params) {
  const token = await refreshToken();
  const url = new URL('https://youtube.googleapis.com/youtube/v3/' + resource);
  Object.entries(params || {}).forEach(([k, v]) => { if (v !== undefined && v !== null && v !== '') url.searchParams.set(k, String(v)); });
  const res = await fetch(url, { headers: { Authorization: 'Bearer ' + token, Accept: 'application/json' } });
  const data = await res.json();
  if (!res.ok) throw new Error((data.error && data.error.message) || 'youtube-api-error-' + res.status);
  return data;
}

function durationSeconds(iso) {
  const m = String(iso || '').match(/^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/);
  return m ? (Number(m[1] || 0) * 3600 + Number(m[2] || 0) * 60 + Number(m[3] || 0)) : 0;
}
function mapVideo(v) {
  const s = v.snippet || {};
  return {
    id: v.id,
    title: s.title || v.id,
    channel: s.channelTitle || '',
    duration: durationSeconds(v.contentDetails && v.contentDetails.duration),
    thumb: s.thumbnails && (s.thumbnails.medium || s.thumbnails.default) && (s.thumbnails.medium || s.thumbnails.default).url || '',
    url: 'https://www.youtube.com/watch?v=' + v.id
  };
}

async function likedVideos() {
  const out = [];
  let pageToken = '';
  for (let i = 0; i < 3; i++) {
    const r = await api('videos', { part: 'snippet,contentDetails', myRating: 'like', maxResults: 50, pageToken });
    out.push(...(r.items || []).map(mapVideo));
    pageToken = r.nextPageToken || '';
    if (!pageToken) break;
  }
  return { items: out, nextPageToken: pageToken };
}

async function subscriptions() {
  const out = [];
  let pageToken = '';
  for (let i = 0; i < 2; i++) {
    const r = await api('subscriptions', { part: 'snippet,contentDetails', mine: 'true', maxResults: 50, pageToken, order: 'unread' });
    (r.items || []).forEach((x) => out.push({
      id: x.snippet && x.snippet.resourceId && x.snippet.resourceId.channelId || '',
      title: x.snippet && x.snippet.title || '',
      uploads: x.contentDetails && x.contentDetails.newItemCount || 0
    }));
    pageToken = r.nextPageToken || '';
    if (!pageToken) break;
  }
  return { items: out, nextPageToken: pageToken };
}

async function discover() {
  const [likes, subs] = await Promise.all([
    likedVideos().catch((e) => { if (/not-connected|refresh-failed/.test(String(e.message))) throw e; return { items: [] }; }),
    subscriptions().catch((e) => { if (/not-connected|refresh-failed/.test(String(e.message))) throw e; return { items: [] }; })
  ]);
  const channelIds = subs.items.map((x) => x.id).filter(Boolean).slice(0, 8);
  let uploadLists = [];
  if (channelIds.length) {
    const channels = await api('channels', { part: 'contentDetails', id: channelIds.join(',') });
    const feeds = (channels.items || []).map((c) => ({
      id: c.id,
      playlist: c.contentDetails && c.contentDetails.relatedPlaylists && c.contentDetails.relatedPlaylists.uploads
    })).filter((x) => x.playlist);
    uploadLists = await Promise.all(feeds.map(async (f) => {
      try {
        const r = await api('playlistItems', { part: 'snippet,contentDetails', playlistId: f.playlist, maxResults: 10 });
        return (r.items || []).map((x) => {
          const s = x.snippet || {};
          return {
            id: x.contentDetails && x.contentDetails.videoId,
            title: s.title || '', channel: s.channelTitle || '',
            duration: 0, thumb: s.thumbnails && (s.thumbnails.medium || s.thumbnails.default) && (s.thumbnails.medium || s.thumbnails.default).url || '',
            url: 'https://www.youtube.com/watch?v=' + (x.contentDetails && x.contentDetails.videoId || '')
          };
        }).filter((x) => x.id && !/private video|deleted video/i.test(x.title));
      } catch (e) { return []; }
    }));
  }
  const musicWords = /music|official audio|lyrics?|song|remix|live|cover|vevo|topic|album/i;
  const uploads = uploadLists.flat().filter((x) => musicWords.test(x.title + ' ' + x.channel)).slice(0, 50);
  const unique = new Map();
  uploads.forEach((x) => { if (!unique.has(x.id)) unique.set(x.id, x); });
  return { liked: likes.items, subscriptions: subs.items, newFromSubscriptions: Array.from(unique.values()) };
}

function disconnect() {
  saved = null; connectedProfile = null;
  try { if (fs.existsSync(tokenPath())) fs.unlinkSync(tokenPath()); } catch (e) { /* ignore */ }
  return status();
}

module.exports = { init, status, connect, disconnect, likedVideos, subscriptions, discover };
