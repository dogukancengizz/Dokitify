'use strict';

(function () {
  const E = D.engine;
  const VIEW_ORDER = ['home', 'library', 'playlists', 'download', 'profile', 'settings'];

  // ---------- Tema ve dil ----------
  function mirror() {
    const x = D.settings;
    try {
      localStorage.setItem('dokitify.settings', JSON.stringify({
        theme: x.theme, contrast: x.contrast, density: x.density,
        radius: x.roundCorners ? 'round' : 'sharp', motion: x.reduceMotion ? 'reduced' : 'normal'
      }));
    } catch (e) { /* yok say */ }
  }
  D.applyAppearance = () => {
    const r = document.documentElement;
    const x = D.settings;
    r.setAttribute('data-contrast', x.contrast);
    r.setAttribute('data-density', x.density);
    r.setAttribute('data-radius', x.roundCorners ? 'round' : 'sharp');
    r.setAttribute('data-motion', x.reduceMotion ? 'reduced' : 'normal');
    D.$('#app').classList.toggle('collapsed', !!x.sidebarCollapsed);
    window.dokitify.setZoom((Number(x.textSize) || 100) / 100);
    mirror();
  };
  D.actions['toggle-sidebar'] = () => {
    D.settings.sidebarCollapsed = !D.settings.sidebarCollapsed;
    D.markDirty('user');
    D.applyAppearance();
  };
  D.inputs['top-search'] = D.debounce((el) => {
    if (D.views.library.setQuery) D.views.library.setQuery(el.value);
  }, 160);

  function updateTopAvatar() {
    const a = D.$('#top-avatar');
    const av = D.db.user.profile.avatar;
    if (av) {
      a.innerHTML = '<span class="avatar-fill" id="top-avatar-img"></span>';
      D.$('#top-avatar-img').style.backgroundImage = 'url("' + av + '")';
    } else {
      a.innerHTML = icon('user');
    }
  }
  D.updateTopAvatar = updateTopAvatar;
  D.on('profile', updateTopAvatar);

  D.applyTheme = (theme, persist) => {
    if (persist) { D.settings.theme = theme; D.markDirty('user'); mirror(); }
    document.documentElement.setAttribute('data-theme', theme);
    window.dokitify.setTheme(theme).catch(() => {});
    if (persist) D.rerender();
  };

  // ---------- Player bar ----------
  const bar = () => D.$('#playerbar');
  let seeking = false;

  function setText(id, key, text) {
    const el = D.$(id);
    if (key) { el.dataset.i18n = key; el.textContent = t(key); } else { delete el.dataset.i18n; el.textContent = text; }
  }

  function updateBarTrack() {
    const s = E.current();
    if (s) { setText('#pb-title', null, s.title); setText('#pb-artist', null, D.artistName(s)); }
    else { setText('#pb-title', 'player.nothing'); setText('#pb-artist', 'player.pick'); }
    const cover = D.$('#pb-cover');
    cover.dataset.cover = (s && s.cover) || '';
    delete cover.dataset.done;
    cover.classList.remove('has-art');
    cover.style.backgroundImage = '';
    cover.innerHTML = s && s.cover ? '' : icon('note');
    D.hydrate(bar());
    const fav = D.$('#pb-fav');
    fav.disabled = !s;
    fav.classList.toggle('on', !!s && D.isFav(s.id));
    D.$('#pb-dur').textContent = D.fmtTime(E.duration());
    if ('mediaSession' in navigator && s) {
      navigator.mediaSession.metadata = new MediaMetadata({ title: s.title, artist: s.artist, album: s.album });
    }
  }

  function updateBarState() {
    const playing = E.isPlaying();
    D.$('#pb-play').innerHTML = icon(playing ? 'pause' : 'play');
    D.$('#pb-play').setAttribute('title', t(playing ? 'player.pause' : 'player.play'));
    D.$('#pb-play').setAttribute('aria-label', t(playing ? 'player.pause' : 'player.play'));
    D.$('#pb-shuffle').classList.toggle('on', !!D.settings.shuffle);
    const rep = D.$('#pb-repeat');
    rep.classList.toggle('on', D.settings.repeat !== 'off');
    rep.dataset.mode = D.settings.repeat;
    D.$('#volume').value = D.settings.volume;
    D.$('#volume').style.setProperty('--fill', D.settings.volume + '%');
    if ('mediaSession' in navigator) navigator.mediaSession.playbackState = playing ? 'playing' : 'paused';
  }

  function updateBarTime() {
    const dur = E.duration();
    const pos = E.position();
    D.$('#pb-cur').textContent = D.fmtTime(pos);
    D.$('#pb-dur').textContent = D.fmtTime(dur);
    if (!seeking) {
      const v = dur > 0 ? Math.round((pos / dur) * 1000) : 0;
      const seek = D.$('#pb-seek');
      seek.value = v;
      seek.style.setProperty('--fill', v / 10 + '%');
    }
  }

  D.on('eng:track', (s) => {
    if (s.missing) D.updateSong(s.id, { missing: false });
    updateBarTrack(); updateBarState(); updateBarTime();
  });
  D.on('eng:state', () => { updateBarState(); syncDiscord(); });
  D.on('eng:workspace-reset', () => {
    updateBarTrack(); updateBarState(); updateBarTime();
    if ('mediaSession' in navigator) {
      navigator.mediaSession.metadata = null;
      navigator.mediaSession.playbackState = 'none';
    }
  });
  D.on('eng:time', updateBarTime);
  D.on('eng:queue', updateBarState);
  D.on('favorites', () => { const s = E.current(); if (s) D.$('#pb-fav').classList.toggle('on', D.isFav(s.id)); });
  D.on('eng:error', (s) => {
    D.updateSong(s.id, { missing: true });
    D.toast(t('player.fileError', { v: s.title }), 'error');
  });

  // ---------- Event routing (data-act / data-change / data-input) ----------
  document.addEventListener('click', (e) => {
    const nav = e.target.closest('[data-nav]');
    if (nav) { D.show(nav.dataset.nav); return; }
    const el = e.target.closest('[data-act]');
    if (el && !el.disabled) {
      const fn = D.actions[el.dataset.act];
      if (fn) fn(el, e);
    }
  });
  document.addEventListener('dblclick', (e) => {
    if (e.target.closest('button, input, select, textarea')) return;
    const el = e.target.closest('[data-dbl]');
    if (el) { const fn = D.actions[el.dataset.dbl]; if (fn) fn(el, e); }
  });
  document.addEventListener('change', (e) => {
    const el = e.target.closest('[data-change]');
    if (el && D.changes[el.dataset.change]) D.changes[el.dataset.change](el, e);
  });
  document.addEventListener('input', (e) => {
    const el = e.target.closest('[data-input]');
    if (el && D.inputs[el.dataset.input]) D.inputs[el.dataset.input](el, e);
  });

  // Seek and volume sliders
  document.addEventListener('input', (e) => {
    if (e.target.id === 'pb-seek') {
      seeking = true;
      e.target.style.setProperty('--fill', e.target.value / 10 + '%');
      D.$('#pb-cur').textContent = D.fmtTime((e.target.value / 1000) * E.duration());
    } else if (e.target.id === 'volume') {
      E.setVolume(Number(e.target.value));
      e.target.style.setProperty('--fill', e.target.value + '%');
    }
  });
  document.addEventListener('change', (e) => {
    if (e.target.id === 'pb-seek') {
      E.seek((e.target.value / 1000) * E.duration());
      seeking = false;
    }
  });

  // ---------- Klavye ----------
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && D.ui.playerOpen && !D.$('#overlay-root').children.length && !D.$('#ctx-menu')) { D.closePlayer(); return; }
    const tag = (e.target.tagName || '').toUpperCase();
    const typing = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || e.target.isContentEditable;
    if (e.ctrlKey && !e.altKey && !e.shiftKey) {
      const idx = Number(e.key) - 1;
      if (idx >= 0 && idx < VIEW_ORDER.length) { e.preventDefault(); D.show(VIEW_ORDER[idx]); return; }
      if (e.key === 'ArrowRight' && !typing) { e.preventDefault(); E.next(); return; }
      if (e.key === 'ArrowLeft' && !typing) { e.preventDefault(); E.prev(); return; }
    }
    if (typing || e.ctrlKey || e.altKey || tag === 'BUTTON') return;
    if (e.key === ' ') { e.preventDefault(); E.toggle(); }
    else if (e.key === 'ArrowRight') { E.seek(E.position() + 5); }
    else if (e.key === 'ArrowLeft') { E.seek(E.position() - 5); }
  });

  window.dokitify.onMedia((name) => {
    if (name === 'playpause') E.toggle(); else if (name === 'next') E.next(); else if (name === 'prev') E.prev();
  });
  if ('mediaSession' in navigator) {
    navigator.mediaSession.setActionHandler('play', () => E.toggle());
    navigator.mediaSession.setActionHandler('pause', () => E.toggle());
    navigator.mediaSession.setActionHandler('nexttrack', () => E.next());
    navigator.mediaSession.setActionHandler('previoustrack', () => E.prev());
  }

  // ---------- Mini player ----------
  D.actions.mini = () => {
    D.ui.mini = !D.ui.mini;
    if (D.ui.mini) D.closePlayer();
    D.$('#app').classList.toggle('mini', D.ui.mini);
    window.dokitify.setMini(D.ui.mini);
  };

  // ---------- Import ----------
  D.startImport = async (opts) => {
    if (D.ui.importing) { D.toast(t('import.busy')); return; }
    D.ui.importing = true;
    const barEl = D.$('#import-bar');
    barEl.classList.remove('hidden');
    D.$('#import-title').textContent = t('import.scanning');
    D.$('#import-sub').textContent = '';
    D.$('#import-fill').style.width = '0%';
    let res = null;
    try {
      res = await window.dokitify.importRun(Object.assign({}, opts, { known: D.db.songs.map((s) => s.path) }));
    } catch (e) { console.error(e); }
    D.ui.importing = false;
    barEl.classList.add('hidden');
    if (!res || (res.cancelled && !res.added && res.total === undefined)) return;
    if (res.added) D.toast(t('import.done', { n: res.added }));
    else if (res.skipped) D.toast(t('import.allKnown'));
    else D.toast(t('import.none'));
    if (res.cancelled && res.added) D.toast(t('import.cancelled'));
    D.rerender();
  };
  window.dokitify.onImportSongs((list) => D.addSongs(list));
  window.dokitify.onImportProgress((p) => {
    if (p.phase === 'scan') { D.$('#import-title').textContent = t('import.scanning'); return; }
    D.$('#import-title').textContent = t('import.reading');
    D.$('#import-sub').textContent = p.done + ' / ' + p.total;
    D.$('#import-fill').style.width = (p.total ? (p.done / p.total) * 100 : 0) + '%';
  });

  // Add files with drag and drop
  let dragDepth = 0;
  const hasFiles = (e) => e.dataTransfer && Array.from(e.dataTransfer.types || []).includes('Files');
  window.addEventListener('dragenter', (e) => { if (hasFiles(e)) { dragDepth++; D.$('#drop-hint').classList.remove('hidden'); } });
  window.addEventListener('dragleave', (e) => { if (hasFiles(e) && --dragDepth <= 0) { dragDepth = 0; D.$('#drop-hint').classList.add('hidden'); } });
  window.addEventListener('dragover', (e) => { if (hasFiles(e)) e.preventDefault(); });
  window.addEventListener('drop', (e) => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    dragDepth = 0;
    D.$('#drop-hint').classList.add('hidden');
    const paths = Array.from(e.dataTransfer.files).map((f) => window.dokitify.getPathForFile(f)).filter(Boolean);
    if (paths.length) D.startImport({ paths });
  });

  // ---------- Discord ----------
  const pushDiscord = () => {
    const s = E.current();
    if (!D.settings.discord.enabled || !s || !E.isPlaying()) { window.dokitify.discordActivity(null); return; }
    const dur = E.duration();
    const start = Date.now() - E.position() * 1000;
    window.dokitify.discordActivity({ title: s.title, artist: s.artist || '', album: s.album || '', start, end: dur > 0 ? start + dur * 1000 : 0 });
  };
  const syncDiscord = D.debounce(pushDiscord, 350);
  D.on('eng:track', syncDiscord);
  D.on('eng:seek', syncDiscord);
  D.applyDiscordConfig = async () => {
    await window.dokitify.discordConfigure({ enabled: D.settings.discord.enabled, clientId: D.settings.discord.clientId });
    pushDiscord();
  };
  window.dokitify.onDiscordStatus((s) => { D.ui.discordStatus = s; D.emit('discord:status'); });

  // Show an explicit, actionable notice when a newer yt-dlp release is found.
  async function maybePromptYtUpdate(st) {
    if (!st || st.state !== 'available' || !st.latest || D.ui.ytPromptFor === st.latest) return;
    D.ui.ytPromptFor = st.latest;
    const r = await D.dialog({
      title: t('settings.ytUpdatePrompt'),
      html: '<p>' + D.esc(t('settings.ytUpdatePromptDesc', { v: st.latest })) + '</p><p class="note-box">' + D.esc(t('settings.ytAvailableDesc')) + '</p>',
      buttons: [
        { id: 'later', label: t('settings.ytLater') },
        { id: 'install', label: t('settings.ytInstall'), primary: true }
      ]
    });
    if (r.id === 'install') {
      D.toast(t('settings.ytChecking'));
      try { D.ui.yt = await window.dokitify.yt.install(); D.emit('yt:status'); }
      catch (e) { D.toast(t('settings.ytCheckFail'), 'error'); }
    }
  }

  // ---------- Startup ----------
  async function init() {
    renderIcons();
    await D.load();
    try { D.info = await window.dokitify.getInfo(); } catch (e) { D.info = null; }

    D.applyTheme(D.settings.theme, false);
    D.applyAppearance();
    updateTopAvatar();
    applyTranslations();

    E.applySettings();
    await D.loadOutputs();
    if (D.settings.outputDevice !== 'default') {
      const ok = D.outputs.some((o) => o.deviceId === D.settings.outputDevice) && (await E.setOutputDevice(D.settings.outputDevice));
      if (!ok) D.settings.outputDevice = 'default';
    }
    navigator.mediaDevices.addEventListener && navigator.mediaDevices.addEventListener('devicechange', async () => {
      await D.loadOutputs();
      if (D.ui.view === 'settings') D.rerender();
    });

    updateBarTrack();
    updateBarState();
    updateBarTime();
    D.show('home');
    D.applyDiscordConfig();
    // yt-dlp engine status is updated in the background.
    window.dokitify.yt.onStatus((st) => { D.ui.yt = st; D.emit('yt:status'); maybePromptYtUpdate(st); });
    window.dokitify.yt.status().then((st) => { D.ui.yt = st; D.emit('yt:status'); maybePromptYtUpdate(st); }).catch(() => {});
    window.dokitify.youtubeAccount.status().then((st) => { D.ui.youtubeAccount = st; if (D.ui.view === 'settings') D.rerender(); }).catch(() => {});

    // Mark missing files silently.
    window.dokitify.findMissing(D.db.songs.map((s) => s.path)).then((list) => {
      const set = new Set(list);
      let changed = false;
      D.db.songs.forEach((s) => { const m = set.has(s.path); if (!!s.missing !== m) { s.missing = m; changed = true; } });
      if (changed) { D.markDirty('library'); D.emit('library'); }
    }).catch(() => {});
  }

  window.addEventListener('error', (e) => console.error('UI error:', e.message));
  document.addEventListener('DOMContentLoaded', init);
})();
