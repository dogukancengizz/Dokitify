'use strict';

const { app, BrowserWindow, ipcMain, nativeTheme, Menu, dialog, shell, globalShortcut, safeStorage } = require('electron');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');

const store = require('./lib/store');
const importer = require('./lib/importer');
const discord = require('./lib/discord');
const lyrics = require('./lib/lyrics');
const backup = require('./lib/backup');
const ytdlp = require('./lib/ytdlp');
const youtubeAccount = require('./lib/youtube-account');

const gotLock = app.requestSingleInstanceLock();
let mainWindow = null;
let importCancel = false;
let workspaceGeneration = 0;
let prevBounds = null;

function beginWorkspaceSwitch() {
  workspaceGeneration++;
  importCancel = true;
  ytdlp.cancelAll();
}

const send = (channel, payload) => {
  if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send(channel, payload);
};

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1240,
    height: 780,
    minWidth: 940,
    minHeight: 620,
    title: 'Dokitify',
    backgroundColor: '#000000',
    icon: path.join(__dirname, 'build', 'icon.png'),
    autoHideMenuBar: true,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      autoplayPolicy: 'no-user-gesture-required'
    }
  });
  mainWindow.loadFile(path.join(__dirname, 'src', 'index.html'));
  // Keep the app name fixed so page titles cannot change the window title.
  mainWindow.on('page-title-updated', (e) => e.preventDefault());
  // F11 toggles fullscreen mode.
  mainWindow.webContents.on('before-input-event', (e, input) => {
    if (input.type === 'keyDown' && input.key === 'F11') {
      e.preventDefault();
      mainWindow.setFullScreen(!mainWindow.isFullScreen());
    }
  });
  mainWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  mainWindow.webContents.on('will-navigate', (e, url) => { if (!String(url).startsWith('file:')) e.preventDefault(); });
  mainWindow.once('ready-to-show', () => mainWindow.show());
  mainWindow.on('closed', () => { mainWindow = null; });
}

function isAudioPath(p) {
  return typeof p === 'string' && /\.(mp3|wav|m4a|ogg|opus|flac|webm)$/i.test(p);
}

if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  app.whenReady().then(() => {
    store.init(app.getPath('userData'));
    youtubeAccount.init(app.getPath('userData'), safeStorage, (url) => shell.openExternal(url));
    backup.autoBackup();
    Menu.setApplicationMenu(null);
    createWindow();

    ['MediaPlayPause', 'MediaNextTrack', 'MediaPreviousTrack'].forEach((key) => {
      const name = key === 'MediaPlayPause' ? 'playpause' : key === 'MediaNextTrack' ? 'next' : 'prev';
      try { globalShortcut.register(key, () => send('media', name)); } catch (e) { /* shortcut could not be registered */ }
    });
    discord.onStatus((s) => send('discord:status', s));
    ytdlp.init((st) => send('yt:status', st)).catch((e) => store.log('ytdlp init', e));

    app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
  });

  app.on('will-quit', () => { globalShortcut.unregisterAll(); discord.disconnect(); ytdlp.cancelAll(); });
  app.on('window-all-closed', () => app.quit());

  // ---------- Tema / bilgi ----------
  ipcMain.handle('theme:set', (_e, theme) => {
    if (theme === 'dark' || theme === 'light') {
      nativeTheme.themeSource = theme;
      if (mainWindow) mainWindow.setBackgroundColor(theme === 'dark' ? '#000000' : '#ffffff');
    }
  });
  ipcMain.handle('app:info', () => ({
    version: app.getVersion(),
    electron: process.versions.electron,
    chrome: process.versions.chrome,
    node: process.versions.node,
    dataPath: store.root()
  }));
  ipcMain.handle('app:openData', () => shell.openPath(store.root()));

  // Open HTTPS links only for trusted domains.
  const HOSTS = ['github.com', 'youtube.com', 'discord.com', 'console.cloud.google.com', 'dogukancengiz.com'];
  const CONTACT_EMAIL = 'dokitify@dogukancengiz.com';
  ipcMain.handle('app:openExternal', (_e, url) => {
    try {
      const u = new URL(String(url));
      // Only the official support address may be opened with the mail client.
      if (u.protocol === 'mailto:' && decodeURIComponent(u.pathname).toLowerCase() === CONTACT_EMAIL) {
        return shell.openExternal('mailto:' + CONTACT_EMAIL);
      }
      const ok = u.protocol === 'https:' && HOSTS.some((h) => u.hostname === h || u.hostname.endsWith('.' + h));
      if (ok) return shell.openExternal(u.toString());
    } catch (e) { /* invalid URL */ }
    return null;
  });
  ipcMain.handle('app:license', () => {
    const read = (f) => { try { return fs.readFileSync(path.join(app.getAppPath(), f), 'utf8'); } catch (e) { return ''; } };
    return { en: read('LICENSE.txt') };
  });

  // ---------- YouTube (yt-dlp) ----------
  ipcMain.handle('yt:status', () => ytdlp.status());
  ipcMain.handle('yt:check', () => ytdlp.checkUpdate('startup'));
  ipcMain.handle('yt:install', () => ytdlp.checkUpdate('install'));
  ipcMain.handle('yt:setAuto', (_e, on) => ytdlp.setAuto(on));
  ipcMain.handle('yt:setChannel', (_e, ch) => ytdlp.setChannel(String(ch)));
  ipcMain.handle('yt:setCookies', (_e, b) => ytdlp.setCookies(String(b || '')));
  ipcMain.handle('yt:search', (_e, q, requestId) => ytdlp.search(q, (item) => send('yt:search-result', { requestId, item })));
  ipcMain.handle('yt:stream', (_e, id) => ytdlp.stream(id));
  ipcMain.handle('yt:globalDiscover', (_e, requestId) => ytdlp.globalDiscover((item) => send('yt:discover-result', { requestId, item })));
  ipcMain.handle('yt:download', (_e, item) => {
    const jobWorkspace = workspaceGeneration;
    return ytdlp.enqueue(item || {}, (ev) => {
      if (jobWorkspace === workspaceGeneration) send('yt:job', ev);
    }, async ({ file, meta }) => {
      if (jobWorkspace !== workspaceGeneration) return;
      const song = await importer.readSong(file);
      if (jobWorkspace !== workspaceGeneration) return;
      song.title = meta.title || song.title;
      song.artist = meta.artist || song.artist;
      song.album = meta.album || song.album;
      if (meta.year) song.year = meta.year;
      if (meta.cover && !song.cover) song.cover = meta.cover;
      song.ytId = meta.ytId;
      send('import:songs', [song]);
    });
  });
  ipcMain.handle('yt:cancel', (_e, id) => ytdlp.cancel(id));
  ipcMain.handle('yt:pickDir', async () => {
    const r = await dialog.showOpenDialog(mainWindow, { properties: ['openDirectory', 'createDirectory'], defaultPath: ytdlp.getDir() });
    return r.canceled ? ytdlp.status() : ytdlp.setDir(r.filePaths[0]);
  });
  ipcMain.handle('yt:openDir', () => shell.openPath(ytdlp.getDir()));

  // ---------- Optional Google / YouTube account ----------
  ipcMain.handle('youtube-account:status', () => youtubeAccount.status());
  ipcMain.handle('youtube-account:connect', (_e, clientId) => youtubeAccount.connect(String(clientId || '')));
  ipcMain.handle('youtube-account:disconnect', () => youtubeAccount.disconnect());
  ipcMain.handle('youtube-account:likes', () => youtubeAccount.likedVideos());
  ipcMain.handle('youtube-account:subscriptions', () => youtubeAccount.subscriptions());
  ipcMain.handle('youtube-account:discover', () => youtubeAccount.discover());

  // ---------- Veri deposu ----------
  ipcMain.handle('store:load', () => ({
    library: store.load('library'),
    user: store.load('user'),
    lyrics: store.load('lyrics'),
    profiles: store.listProfiles()
  }));
  ipcMain.handle('store:save', (_e, key, json) => store.save(key, json));
  ipcMain.handle('profiles:list', () => store.listProfiles());
  ipcMain.handle('profiles:create', (_e, name) => store.createProfile(name));
  ipcMain.handle('profiles:switch', async (_e, id) => {
    beginWorkspaceSwitch();
    return store.switchProfile(id);
  });
  ipcMain.on('store:saveSync', (e, key, json) => {
    try { store.saveSync(key, json); e.returnValue = true; } catch (err) { store.log(err); e.returnValue = false; }
  });

  // ---------- Dosyalar ----------
  ipcMain.handle('file:read', async (_e, p) => {
    if (!isAudioPath(p)) throw new Error('Not an audio file');
    return fs.promises.readFile(p);
  });
  ipcMain.handle('file:missing', async (_e, paths) => {
    const list = Array.isArray(paths) ? paths : [];
    const out = [];
    for (let i = 0; i < list.length; i += 200) {
      const chunk = list.slice(i, i + 200);
      const res = await Promise.all(chunk.map((p) => fs.promises.access(p).then(() => null, () => p)));
      res.forEach((r) => { if (r) out.push(r); });
    }
    return out;
  });
  ipcMain.handle('dialog:pickFile', async (_e, opts) => {
    const r = await dialog.showOpenDialog(mainWindow, {
      properties: ['openFile'],
      filters: (opts && opts.filters) || undefined
    });
    return r.canceled ? null : r.filePaths[0];
  });

  // ---------- Import ----------
  ipcMain.handle('import:run', async (_e, opts) => {
    importCancel = false;
    let paths = opts && Array.isArray(opts.paths) ? opts.paths.filter((p) => typeof p === 'string') : null;
    if (!paths) {
      const folder = opts && opts.mode === 'folder';
      const r = await dialog.showOpenDialog(mainWindow, {
        properties: folder ? ['openDirectory', 'multiSelections'] : ['openFile', 'multiSelections'],
        filters: folder ? undefined : [{ name: 'Audio', extensions: ['mp3', 'wav', 'm4a', 'ogg', 'opus', 'flac', 'webm'] }]
      });
      if (r.canceled) return { cancelled: true, added: 0 };
      paths = r.filePaths;
    }
    const importWorkspace = workspaceGeneration;
    const scopedSend = (channel, payload) => {
      if (importWorkspace === workspaceGeneration) send(channel, payload);
    };
    return importer.run({ paths, known: (opts && opts.known) || [] }, scopedSend, () => importCancel || importWorkspace !== workspaceGeneration);
  });
  ipcMain.on('import:cancel', () => { importCancel = true; });

  // ---------- Kapak / avatar ----------
  const MIME = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif' };
  const IMG_FILTER = [{ name: 'Images', extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif'] }];
  const MAX_IMG = 10 * 1024 * 1024;

  ipcMain.handle('artwork:get', async (_e, name) => {
    if (typeof name !== 'string' || !/^[A-Za-z0-9_-]+\.(jpg|png|webp|gif)$/.test(name)) return null;
    const ext = name.split('.').pop();
    const buf = await fs.promises.readFile(path.join(store.dir('artwork'), name)).catch(() => null);
    return buf ? 'data:' + MIME[ext] + ';base64,' + buf.toString('base64') : null;
  });
  ipcMain.handle('artwork:pick', async () => {
    const r = await dialog.showOpenDialog(mainWindow, { properties: ['openFile'], filters: IMG_FILTER });
    if (r.canceled) return null;
    const src = r.filePaths[0];
    const st = fs.statSync(src);
    if (st.size > MAX_IMG) return { error: 'too-big' };
    const buf = fs.readFileSync(src);
    const ext = path.extname(src).slice(1).toLowerCase().replace('jpeg', 'jpg');
    if (!MIME[ext]) return { error: 'format' };
    const name = crypto.createHash('sha1').update(buf).digest('hex').slice(0, 16) + '.' + ext;
    const target = path.join(store.dir('artwork'), name);
    if (!fs.existsSync(target)) fs.writeFileSync(target, buf);
    return { name };
  });
  ipcMain.handle('avatar:pick', async () => {
    const r = await dialog.showOpenDialog(mainWindow, { properties: ['openFile'], filters: IMG_FILTER });
    if (r.canceled) return null;
    const src = r.filePaths[0];
    if (fs.statSync(src).size > MAX_IMG) return { error: 'too-big' };
    const ext = path.extname(src).slice(1).toLowerCase();
    if (!MIME[ext]) return { error: 'format' };
    return { dataUrl: 'data:' + MIME[ext] + ';base64,' + fs.readFileSync(src).toString('base64') };
  });

  // ---------- Lyrics recognition ----------
  ipcMain.handle('lyrics:run', (_e, args) =>
    lyrics.run({ wav: args.wav, exe: args.exe, model: args.model }, (pct) => send('lyrics:progress', pct)));
  ipcMain.on('lyrics:cancel', () => lyrics.cancel());

  // ---------- Discord ----------
  ipcMain.handle('discord:configure', (_e, cfg) => discord.configure(cfg || {}));
  ipcMain.on('discord:activity', (_e, a) => discord.setActivity(a));

  // ---------- Yedekleme ----------
  ipcMain.handle('backup:create', async (_e, opts) => {
    const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
    const r = await dialog.showSaveDialog(mainWindow, {
      defaultPath: path.join(store.dir('backups'), 'dokitify-backup-' + stamp + '.json'),
      filters: [{ name: 'Dokitify backup', extensions: ['json'] }]
    });
    if (r.canceled || !r.filePath) return { cancelled: true };
    try { const info = backup.write(r.filePath, { withArtwork: !!(opts && opts.withArtwork), includeAudio: !!(opts && opts.includeAudio), sections: opts && opts.sections }); return { ok: true, path: r.filePath, bytes: info.bytes }; }
    catch (e) { store.log(e); return { error: e && e.message === 'audio-export-size-limit' ? 'audio-export-size-limit' : 'write' }; }
  });
  ipcMain.handle('backup:restore', async (_e, mode) => {
    const r = await dialog.showOpenDialog(mainWindow, {
      properties: ['openFile'],
      defaultPath: store.dir('backups'),
      filters: [{ name: 'Dokitify backup', extensions: ['json'] }]
    });
    if (r.canceled) return { cancelled: true };
    return backup.restore(r.filePaths[0], mode);
  });
  ipcMain.handle('backup:restoreNew', async (_e, name) => {
    const r = await dialog.showOpenDialog(mainWindow, {
      properties: ['openFile'],
      defaultPath: store.dir('backups'),
      filters: [{ name: 'Dokitify backup', extensions: ['json'] }]
    });
    if (r.canceled || !r.filePaths[0]) return { cancelled: true };
    try {
      beginWorkspaceSwitch();
      const profile = store.createProfile(String(name || 'Imported user'));
      await store.switchProfile(profile.id);
      const result = backup.restore(r.filePaths[0], 'replace');
      return Object.assign({}, result, { profile: { id: profile.id, name: profile.name } });
    } catch (e) {
      store.log('restore new workspace failed', e);
      return { error: 'new-profile-failed' };
    }
  });

  // ---------- Mini player ----------
  ipcMain.handle('window:mini', (_e, on) => {
    if (!mainWindow) return;
    if (on) {
      if (mainWindow.isFullScreen()) mainWindow.setFullScreen(false);
      if (mainWindow.isMaximized()) mainWindow.unmaximize();
      if (!mainWindow.isAlwaysOnTop()) prevBounds = mainWindow.getBounds();
      mainWindow.setMinimumSize(380, 160);
      mainWindow.setSize(460, 175);
      mainWindow.setAlwaysOnTop(true);
    } else {
      mainWindow.setAlwaysOnTop(false);
      mainWindow.setMinimumSize(940, 620);
      if (prevBounds) mainWindow.setBounds(prevBounds);
    }
  });
}
