'use strict';

const { contextBridge, ipcRenderer, webUtils, webFrame } = require('electron');

const on = (channel, cb) => {
  const handler = (_e, payload) => cb(payload);
  ipcRenderer.on(channel, handler);
  return () => ipcRenderer.removeListener(channel, handler);
};

contextBridge.exposeInMainWorld('dokitify', {
  setTheme: (theme) => ipcRenderer.invoke('theme:set', theme),
  getInfo: () => ipcRenderer.invoke('app:info'),
  openDataFolder: () => ipcRenderer.invoke('app:openData'),
  openExternal: (url) => ipcRenderer.invoke('app:openExternal', url),
  getLicense: () => ipcRenderer.invoke('app:license'),
  setZoom: (f) => { try { webFrame.setZoomFactor(Math.max(0.8, Math.min(1.5, Number(f) || 1))); } catch (e) { /* yok say */ } },
  yt: {
    status: () => ipcRenderer.invoke('yt:status'),
    check: () => ipcRenderer.invoke('yt:check'),
    install: () => ipcRenderer.invoke('yt:install'),
    setAuto: (on) => ipcRenderer.invoke('yt:setAuto', !!on),
    setChannel: (ch) => ipcRenderer.invoke('yt:setChannel', ch),
    setCookies: (b) => ipcRenderer.invoke('yt:setCookies', b),
    search: (q, requestId) => ipcRenderer.invoke('yt:search', q, requestId),
    stream: (id) => ipcRenderer.invoke('yt:stream', id),
    globalDiscover: (requestId) => ipcRenderer.invoke('yt:globalDiscover', requestId),
    download: (item) => ipcRenderer.invoke('yt:download', item),
    cancel: (id) => ipcRenderer.invoke('yt:cancel', id),
    pickDir: () => ipcRenderer.invoke('yt:pickDir'),
    openDir: () => ipcRenderer.invoke('yt:openDir'),
    onStatus: (cb) => on('yt:status', cb),
    onJob: (cb) => on('yt:job', cb),
    onSearchResult: (cb) => on('yt:search-result', cb),
    onDiscoverResult: (cb) => on('yt:discover-result', cb)
  },
  getPathForFile: (file) => { try { return webUtils.getPathForFile(file); } catch (e) { return ''; } },

  youtubeAccount: {
    status: () => ipcRenderer.invoke('youtube-account:status'),
    connect: (clientId) => ipcRenderer.invoke('youtube-account:connect', clientId),
    disconnect: () => ipcRenderer.invoke('youtube-account:disconnect'),
    likes: () => ipcRenderer.invoke('youtube-account:likes'),
    subscriptions: () => ipcRenderer.invoke('youtube-account:subscriptions'),
    discover: () => ipcRenderer.invoke('youtube-account:discover')
  },

  profiles: {
    list: () => ipcRenderer.invoke('profiles:list'),
    create: (name) => ipcRenderer.invoke('profiles:create', name),
    switch: (id) => ipcRenderer.invoke('profiles:switch', id)
  },

  store: {
    load: () => ipcRenderer.invoke('store:load'),
    save: (key, json) => ipcRenderer.invoke('store:save', key, json),
    saveSync: (key, json) => ipcRenderer.sendSync('store:saveSync', key, json)
  },

  readFile: (p) => ipcRenderer.invoke('file:read', p),
  findMissing: (paths) => ipcRenderer.invoke('file:missing', paths),
  pickFile: (filters) => ipcRenderer.invoke('dialog:pickFile', { filters }),

  importRun: (opts) => ipcRenderer.invoke('import:run', opts),
  importCancel: () => ipcRenderer.send('import:cancel'),
  onImportProgress: (cb) => on('import:progress', cb),
  onImportSongs: (cb) => on('import:songs', cb),

  artworkGet: (name) => ipcRenderer.invoke('artwork:get', name),
  artworkPick: () => ipcRenderer.invoke('artwork:pick'),
  avatarPick: () => ipcRenderer.invoke('avatar:pick'),

  lyricsRun: (args) => ipcRenderer.invoke('lyrics:run', args),
  lyricsCancel: () => ipcRenderer.send('lyrics:cancel'),
  onLyricsProgress: (cb) => on('lyrics:progress', cb),

  discordConfigure: (cfg) => ipcRenderer.invoke('discord:configure', cfg),
  discordActivity: (a) => ipcRenderer.send('discord:activity', a),
  onDiscordStatus: (cb) => on('discord:status', cb),

  backupCreate: (opts) => ipcRenderer.invoke('backup:create', opts),
  backupRestore: (mode) => ipcRenderer.invoke('backup:restore', mode),
  backupRestoreNew: (name) => ipcRenderer.invoke('backup:restoreNew', name),

  setMini: (on_) => ipcRenderer.invoke('window:mini', on_),
  onMedia: (cb) => on('media', cb)
});
