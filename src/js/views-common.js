'use strict';

// Shared helpers and actions used by all screens (data-act attributes).
(function () {
  D.lists = {}; // playback context: listName -> [songId]

  D.artistName = (s) => s.artist || t('common.unknownArtist');
  D.subtitleOf = (s) => [D.artistName(s), s.album].filter(Boolean).join(' · ');

  D.show = (name) => {
    if (name === 'player') { D.openPlayer(); return; }
    if (!D.views[name]) return;
    D.closePlayer();
    if (name !== 'details') D.ui.lastMain = name;
    D.ui.view = name;
    D.$$('.view').forEach((v) => v.classList.toggle('active', v.dataset.view === name));
    const navName = name === 'details' ? (D.ui.lastMain || 'library') : name;
    D.$$('[data-nav]').forEach((b) => {
      const on = b.dataset.nav === navName;
      b.classList.toggle('active', on);
      if (on) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
    });
    D.views[name].render();
    D.$('#main').scrollTop = 0;
  };

  D.rerender = () => {
    const v = D.views[D.ui.view];
    if (v) v.render();
  };
  // Refresh the active screen for these events (frequent events are throttled).
  D.refreshIf = (names) => {
    const fn = D.debounce(() => { if (names.includes(D.ui.view)) D.rerender(); }, 120);
    return fn;
  };

  D.cardSong = (s, list, idx, sub) =>
    '<button class="card-song" data-act="play-at" data-list="' + list + '" data-idx="' + idx + '" data-song data-id="' + s.id + '">' +
    '<span class="cover-wrap">' + D.coverHtml(s, 'lg') + '<span class="fab">' + icon('play') + '</span></span>' +
    '<span class="card-title">' + D.esc(s.title) + '</span>' +
    '<span class="card-sub muted">' + D.esc(sub != null ? sub : D.artistName(s)) + '</span></button>';

  D.emptyBox = (iconName, title, text, extra) =>
    '<div class="empty-state boxed">' + icon(iconName) + '<h3>' + D.esc(title) + '</h3>' +
    (text ? '<p class="muted">' + D.esc(text) + '</p>' : '') + (extra || '') + '</div>';

  D.importButtons = () =>
    '<div class="btn-row">' +
    '<button class="btn primary" data-act="import-files">' + icon('file') + '<span>' + D.esc(t('library.addFiles')) + '</span></button>' +
    '<button class="btn" data-act="import-folder">' + icon('folder') + '<span>' + D.esc(t('library.addFolder')) + '</span></button></div>';

  // ---------- Playlist picker ----------
  D.addToPlaylistFlow = async (ids) => {
    const pls = D.db.user.playlists;
    const r = await D.dialog({
      title: t('playlist.addTo'),
      html: '<div class="pick-list">' +
        '<button class="pick-item new" data-pl="__new">' + icon('plus') + '<span>' + D.esc(t('playlists.new')) + '</span></button>' +
        pls.map((p) => '<button class="pick-item" data-pl="' + p.id + '">' + icon('list') + '<span>' + D.esc(p.name) +
          '</span><span class="muted">' + p.songIds.length + '</span></button>').join('') + '</div>',
      buttons: [{ id: 'cancel', label: t('common.cancel') }],
      onOpen: (m, close) => m.addEventListener('click', (e) => {
        const b = e.target.closest('[data-pl]');
        if (b) { m.dataset.pick = b.dataset.pl; close('pick'); }
      }),
      collect: (m) => m.dataset.pick
    });
    if (r.id !== 'pick') return;
    let plId = r.data;
    if (plId === '__new') {
      const name = await D.prompt(t('playlists.new'), { label: t('playlist.name'), ok: t('common.create') });
      if (!name) return;
      plId = D.createPlaylist(name).id;
    }
    const n = D.addToPlaylist(plId, ids);
    D.toast(t('playlist.added', { n, name: D.playlistById(plId).name }));
  };

  D.removeFromLibraryFlow = async (ids) => {
    const label = ids.length === 1 ? '"' + (D.songById(ids[0]) || {}).title + '"' : ids.length + ' ' + t('common.songs');
    if (!(await D.confirm(t('library.removeConfirm', { v: label }), { danger: true, ok: t('common.remove') }))) return;
    D.engine.purge(new Set(ids));
    D.removeSongs(ids);
    D.toast(t('library.removed'));
  };

  // ---------- Track menu ----------
  D.songMenu = (id, x, y, extra) => {
    const s = D.songById(id);
    if (!s) return;
    const items = [
      { label: t('menu.play'), icon: 'play', onClick: () => D.engine.playList([id], 0) },
      { label: t('menu.playNext'), icon: 'next', onClick: () => { D.engine.add([id], true); D.toast(t('menu.queued')); } },
      { label: t('menu.addQueue'), icon: 'list', onClick: () => { D.engine.add([id], false); D.toast(t('menu.queued')); } },
      { label: t('menu.addPlaylist'), icon: 'plus', onClick: () => D.addToPlaylistFlow([id]) },
      { label: D.isFav(id) ? t('menu.unfav') : t('menu.fav'), icon: 'heart', onClick: () => D.toggleFav(id) }
    ];
    if (D.settings.currentFavMode === 'manual') {
      items.push({ label: D.db.user.profile.current.includes(id) ? t('menu.unCurrent') : t('menu.current'), icon: 'star', onClick: () => D.toggleCurrentFav(id) });
    }
    items.push({ label: t('menu.details'), icon: 'info', onClick: () => D.openDetails(id) });
    if (extra && extra.removeFromPlaylist) {
      items.push({ sep: true });
      items.push({ label: t('playlist.removeSong'), icon: 'x', onClick: extra.removeFromPlaylist });
    }
    items.push({ sep: true });
    items.push({ label: t('menu.removeLibrary'), icon: 'trash', danger: true, onClick: () => D.removeFromLibraryFlow([id]) });
    D.menu(x, y, items);
  };

  D.extraFor = (el) => {
    const r = el.closest('[data-pl-index]');
    if (r && D.ui.playlistId) {
      const pid = D.ui.playlistId;
      return { removeFromPlaylist: () => D.removeFromPlaylist(pid, Number(r.dataset.plIndex)) };
    }
    return null;
  };

  D.openDetails = (id) => {
    if (!D.songById(id)) return;
    D.ui.detailsId = id;
    D.show('details');
  };

  // ---------- Ortak eylemler ----------
  const A = D.actions;
  A.toggle = () => D.engine.toggle();
  A.next = () => D.engine.next();
  A.prev = () => D.engine.prev();
  A.shuffle = () => D.engine.toggleShuffle();
  A.repeat = () => D.engine.cycleRepeat();
  A['open-player'] = () => { if (D.ui.playerOpen) D.closePlayer(); else D.openPlayer(); };
  A['close-player'] = () => D.closePlayer();
  A['open-ext'] = (el) => window.dokitify.openExternal(el.dataset.url);
  A['open-queue'] = () => { D.ui.playerTab = 'queue'; D.openPlayer(); };
  A['fav-current'] = () => { const s = D.engine.current(); if (s) D.toggleFav(s.id); };

  A['play-at'] = (el) => {
    const list = D.lists[el.dataset.list] || [];
    const idx = Number(el.dataset.idx);
    if (list.length) D.engine.playList(list, idx);
  };
  A['play-song'] = (el) => D.engine.playList([el.dataset.id], 0);
  A['song-menu'] = (el, e) => {
    e.stopPropagation();
    const r = el.getBoundingClientRect();
    D.songMenu(el.dataset.id, r.left, r.bottom + 4, D.extraFor(el));
  };
  A['open-details'] = (el) => D.openDetails(el.dataset.id);
  A['fav-song'] = (el, e) => { e.stopPropagation(); D.toggleFav(el.dataset.id); };
  A['import-files'] = () => D.startImport({ mode: 'files' });
  A['import-folder'] = () => D.startImport({ mode: 'folder' });
  A['import-cancel'] = () => window.dokitify.importCancel();
  A['goto'] = (el) => D.show(el.dataset.view);

  document.addEventListener('contextmenu', (e) => {
    const row = e.target.closest('[data-song]');
    if (!row) return;
    e.preventDefault();
    D.songMenu(row.dataset.id, e.clientX, e.clientY, D.extraFor(row));
  });
})();
