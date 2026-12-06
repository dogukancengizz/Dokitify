'use strict';

// Renderer-side data layer: library, playlists, comments, statistics and settings.
// Data is held in memory and safely written to disk through the main process.
(function () {
  function defaultUser() {
    return {
      version: 1,
      settings: {
        theme: 'dark',
        volume: 80,
        eq: { enabled: true, preset: 'flat', preamp: 0, bands: new Array(10).fill(0) },
        normalize: false,
        crossfade: 0,
        outputDevice: 'default',
        shuffle: false,
        repeat: 'off',
        recsEnabled: true,
        discord: { enabled: false, clientId: '' },
        youtubeClientId: '',
        whisper: { exe: '', model: '' },
        currentFavMode: 'auto',
        sort: { key: 'title', dir: 1 },
        backupArtwork: true,
        contrast: 'standard',
        textSize: 100,
        density: 'comfortable',
        roundCorners: true,
        reduceMotion: false,
        sidebarCollapsed: false
      },
      profile: { name: '', bio: '', avatar: null, allTime: [], current: [] },
      playlists: [],
      comments: {},
      stats: { songs: {}, totalSeconds: 0, totalPlays: 0 },
      history: []
    };
  }

  function merge(base, src) {
    if (!src || typeof src !== 'object') return base;
    Object.keys(base).forEach((k) => {
      if (!(k in src)) return;
      const b = base[k];
      const s = src[k];
      if (b && typeof b === 'object' && !Array.isArray(b)) {
        if (s && typeof s === 'object' && !Array.isArray(s)) base[k] = merge(b, s);
      } else if (Array.isArray(b)) {
        if (Array.isArray(s)) base[k] = s;
      } else if (b === null || typeof s === typeof b) {
        base[k] = s;
      }
    });
    Object.keys(src).forEach((k) => { if (!(k in base)) base[k] = src[k]; });
    return base;
  }

  D.db = { songs: [], user: defaultUser(), lyrics: {} };
  D.songMap = new Map();
  D.settings = D.db.user.settings;

  function prepSong(s) {
    s.tags = Array.isArray(s.tags) ? s.tags : [];
    s.title = s.title || '';
    s.artist = s.artist || '';
    s.album = s.album || '';
    s.genre = s.genre || '';
    s.mood = s.mood || '';
    s._q = [s.title, s.artist, s.album, s.genre, s.mood, s.tags.join(' ')].join('\n').toLowerCase();
    s._sort = {
      title: s.title.toLowerCase(), artist: s.artist.toLowerCase(),
      album: s.album.toLowerCase(), genre: s.genre.toLowerCase()
    };
    return s;
  }

  // ---------- Loading and saving ----------
  D.load = async () => {
    const raw = await window.dokitify.store.load();
    const songs = raw && raw.library && Array.isArray(raw.library.songs) ? raw.library.songs : [];
    D.db.songs = songs.filter((s) => s && typeof s.id === 'string' && typeof s.path === 'string').map(prepSong);
    D.songMap = new Map(D.db.songs.map((s) => [s.id, s]));

    const user = defaultUser();
    if (raw && raw.user) {
      merge(user, raw.user);
    } else {
      // Carry over preferences from the previous schema version.
      try {
        const old = JSON.parse(localStorage.getItem('dokitify.settings') || '{}');
        if (old.theme === 'dark' || old.theme === 'light') user.settings.theme = old.theme;
        if (typeof old.volume === 'number') user.settings.volume = old.volume;
      } catch (e) { /* yok say */ }
    }
    if (!Array.isArray(user.settings.eq.bands) || user.settings.eq.bands.length !== 10) {
      user.settings.eq.bands = new Array(10).fill(0);
    }
    D.db.user = user;
    D.settings = user.settings;
    D.db.lyrics = raw && raw.lyrics && raw.lyrics.items && typeof raw.lyrics.items === 'object' ? raw.lyrics.items : {};
    D.ui.profiles = raw && Array.isArray(raw.profiles) ? raw.profiles : [];
    // A workspace load starts with a clean persistence state. Never flush old workspace data into the new one.
    Object.keys(dirty).forEach((key) => { dirty[key] = false; });
  };

  const dirty = { library: false, user: false, lyrics: false };
  const strip = (k, v) => (k.charAt(0) === '_' ? undefined : v);
  const serialize = (key) => {
    if (key === 'library') return JSON.stringify({ version: 1, songs: D.db.songs }, strip);
    if (key === 'user') return JSON.stringify(D.db.user);
    return JSON.stringify({ items: D.db.lyrics });
  };
  const flush = D.debounce(() => D.saveNow(false), 800);

  D.markDirty = (key) => { dirty[key] = true; flush(); };
  D.saveNow = (sync) => {
    if (D.ui.noSave) return; // do not write stale data to disk after a restore
    Object.keys(dirty).forEach((key) => {
      if (!dirty[key]) return;
      dirty[key] = false;
      try {
        if (sync) window.dokitify.store.saveSync(key, serialize(key));
        else window.dokitify.store.save(key, serialize(key));
      } catch (e) { console.error('save failed', key, e); dirty[key] = true; }
    });
  };

  // ---------- Tracks ----------
  D.songById = (id) => D.songMap.get(id);
  D.addSongs = (list) => {
    let n = 0;
    list.forEach((s) => {
      if (!s || !s.id || D.songMap.has(s.id)) return;
      prepSong(s);
      D.db.songs.push(s);
      D.songMap.set(s.id, s);
      n++;
    });
    if (n) { D.markDirty('library'); D.emit('library'); }
    return n;
  };
  D.updateSong = (id, patch) => {
    const s = D.songMap.get(id);
    if (!s) return;
    Object.assign(s, patch);
    prepSong(s);
    D.markDirty('library');
    D.emit('library:update', id);
  };
  D.removeSongs = (ids) => {
    const set = new Set(ids);
    D.db.songs = D.db.songs.filter((s) => !set.has(s.id));
    set.forEach((id) => D.songMap.delete(id));
    const u = D.db.user;
    u.playlists.forEach((p) => { p.songIds = p.songIds.filter((id) => !set.has(id)); });
    u.profile.allTime = u.profile.allTime.filter((id) => !set.has(id));
    u.profile.current = u.profile.current.filter((id) => !set.has(id));
    D.markDirty('library');
    D.markDirty('user');
    D.emit('library');
    D.emit('playlists');
  };

  // ---------- Favoriler ----------
  D.isFav = (id) => D.db.user.profile.allTime.includes(id);
  D.toggleFav = (id) => {
    const list = D.db.user.profile.allTime;
    const i = list.indexOf(id);
    if (i >= 0) list.splice(i, 1); else list.push(id);
    D.markDirty('user');
    D.emit('favorites');
  };
  D.toggleCurrentFav = (id) => {
    const list = D.db.user.profile.current;
    const i = list.indexOf(id);
    if (i >= 0) list.splice(i, 1); else list.push(id);
    D.markDirty('user');
    D.emit('favorites');
  };
  D.moveIn = (list, from, to) => {
    if (to < 0 || to >= list.length || from === to) return;
    const [x] = list.splice(from, 1);
    list.splice(to, 0, x);
    D.markDirty('user');
  };

  // ---------- Playlists ----------
  D.playlistById = (id) => D.db.user.playlists.find((p) => p.id === id);
  D.createPlaylist = (name, ids) => {
    const now = Date.now();
    const p = { id: D.uid(), name: name || 'Playlist', songIds: (ids || []).slice(), createdAt: now, updatedAt: now };
    D.db.user.playlists.push(p);
    D.markDirty('user');
    D.emit('playlists');
    return p;
  };
  D.renamePlaylist = (id, name) => {
    const p = D.playlistById(id);
    if (!p || !name) return;
    p.name = name;
    p.updatedAt = Date.now();
    D.markDirty('user');
    D.emit('playlists');
  };
  D.deletePlaylist = (id) => {
    D.db.user.playlists = D.db.user.playlists.filter((p) => p.id !== id);
    D.markDirty('user');
    D.emit('playlists');
  };
  D.addToPlaylist = (id, songIds) => {
    const p = D.playlistById(id);
    if (!p) return 0;
    let n = 0;
    songIds.forEach((sid) => { if (!p.songIds.includes(sid) && D.songMap.has(sid)) { p.songIds.push(sid); n++; } });
    if (n) { p.updatedAt = Date.now(); D.markDirty('user'); D.emit('playlists'); }
    return n;
  };
  D.removeFromPlaylist = (id, index) => {
    const p = D.playlistById(id);
    if (!p) return;
    p.songIds.splice(index, 1);
    p.updatedAt = Date.now();
    D.markDirty('user');
    D.emit('playlists');
  };
  D.movePlaylistSong = (id, from, to) => {
    const p = D.playlistById(id);
    if (!p) return;
    D.moveIn(p.songIds, from, to);
    p.updatedAt = Date.now();
    D.emit('playlists');
  };

  // ---------- Comments and lyrics ----------
  D.commentsOf = (id) => D.db.user.comments[id] || [];
  D.addComment = (id, text) => {
    (D.db.user.comments[id] = D.db.user.comments[id] || []).push({ id: D.uid(), text, createdAt: Date.now(), updatedAt: Date.now() });
    D.markDirty('user');
  };
  D.editComment = (id, cid, text) => {
    const c = D.commentsOf(id).find((x) => x.id === cid);
    if (c) { c.text = text; c.updatedAt = Date.now(); D.markDirty('user'); }
  };
  D.deleteComment = (id, cid) => {
    if (!D.db.user.comments[id]) return;
    D.db.user.comments[id] = D.db.user.comments[id].filter((x) => x.id !== cid);
    if (!D.db.user.comments[id].length) delete D.db.user.comments[id];
    D.markDirty('user');
  };
  D.getLyrics = (id) => D.db.lyrics[id] || null;
  D.setLyrics = (id, text, auto) => {
    if (!text) delete D.db.lyrics[id];
    else D.db.lyrics[id] = { text, updatedAt: Date.now(), auto: !!auto };
    D.markDirty('lyrics');
  };

  // ---------- Dinleme istatistikleri ----------
  const statOf = (id) => (D.db.user.stats.songs[id] = D.db.user.stats.songs[id] || { plays: 0, seconds: 0, last: 0 });
  D.stats = {
    get: (id) => D.db.user.stats.songs[id] || { plays: 0, seconds: 0, last: 0 },
    // A track counts as played after the 75% threshold is reached.
    count(session) {
      const st = statOf(session.songId);
      st.plays++;
      st.last = Date.now();
      D.db.user.stats.totalPlays++;
      D.markDirty('user');
      D.emit('stats');
    },
    // Add actual listening time; seeked portions are excluded.
    flushSession(s) {
      const delta = s.listened - (s.flushed || 0);
      if (delta <= 0) return;
      s.flushed = s.listened;
      statOf(s.songId).seconds += delta;
      D.db.user.stats.totalSeconds += delta;
      D.markDirty('user');
    },
    endSession(s) {
      D.stats.flushSession(s);
      if (s.listened >= 1 || s.counted) {
        const h = D.db.user.history;
        h.push({ id: s.songId, at: s.startedAt, sec: Math.round(s.listened), counted: !!s.counted });
        if (h.length > 20000) h.splice(0, h.length - 20000);
        statOf(s.songId).last = Date.now();
        D.markDirty('user');
        D.emit('stats');
      }
    },
    clear() {
      D.db.user.stats = { songs: {}, totalSeconds: 0, totalPlays: 0 };
      D.db.user.history = [];
      D.markDirty('user');
      D.emit('stats');
    }
  };

  D.recentSongs = (n) => {
    const out = [];
    const seen = new Set();
    const h = D.db.user.history;
    for (let i = h.length - 1; i >= 0 && out.length < n; i--) {
      const id = h[i].id;
      if (seen.has(id)) continue;
      seen.add(id);
      const s = D.songMap.get(id);
      if (s) out.push(s);
    }
    return out;
  };
  D.topSongs = (n, sinceTs) => {
    const counts = new Map();
    if (sinceTs) {
      D.db.user.history.forEach((e) => { if (e.counted && e.at >= sinceTs) counts.set(e.id, (counts.get(e.id) || 0) + 1); });
    } else {
      Object.keys(D.db.user.stats.songs).forEach((id) => { const p = D.db.user.stats.songs[id].plays; if (p > 0) counts.set(id, p); });
    }
    return Array.from(counts.entries())
      .filter(([id]) => D.songMap.has(id))
      .sort((a, b) => b[1] - a[1])
      .slice(0, n)
      .map(([id, c]) => ({ song: D.songMap.get(id), plays: c }));
  };
  D.topValues = (field, n) => {
    const w = new Map();
    Object.keys(D.db.user.stats.songs).forEach((id) => {
      const s = D.songMap.get(id);
      const p = D.db.user.stats.songs[id].plays;
      if (!s || !p) return;
      const vals = field === 'tags' ? s.tags : [s[field]];
      vals.forEach((v) => { if (v) w.set(v, (w.get(v) || 0) + p); });
    });
    return Array.from(w.entries()).sort((a, b) => b[1] - a[1]).slice(0, n).map((e) => e[0]);
  };

  D.setSetting = (key, value) => {
    D.settings[key] = value;
    D.markDirty('user');
    D.emit('settings', key);
  };

  window.addEventListener('beforeunload', () => {
    D.emit('app:closing');
    D.saveNow(true);
  });
})();
