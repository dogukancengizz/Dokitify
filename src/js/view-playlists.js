'use strict';

(function () {
  const host = () => D.$('[data-view="playlists"]');

  function renderList() {
    const pls = D.db.user.playlists.slice().sort((a, b) => a.name.localeCompare(b.name));
    let html = '<header class="view-header"><div><h1>' + D.esc(t('playlists.title')) + '</h1><p class="muted">' +
      D.esc(t('playlists.subtitle')) + '</p></div><button class="btn primary" data-act="pl-new">' + icon('plus') +
      '<span>' + D.esc(t('playlists.new')) + '</span></button></header>';
    if (!pls.length) {
      html += D.emptyBox('list', t('playlists.emptyTitle'), t('playlists.emptyText'));
    } else {
      html += '<div class="grid-cards">' + pls.map((p) => {
        const first = p.songIds.map((id) => D.songById(id)).find((s) => s && s.cover);
        return '<button class="card-song" data-act="open-playlist" data-id="' + p.id + '">' +
          '<div class="cover lg" data-cover="' + D.esc(first ? first.cover : '') + '">' + (first ? '' : icon('list')) + '</div>' +
          '<span class="card-title">' + D.esc(p.name) + '</span><span class="card-sub muted">' + p.songIds.length + ' ' + D.esc(t('common.songs')) + '</span></button>';
      }).join('') + '</div>';
    }
    host().innerHTML = html;
    renderIcons(host());
    D.hydrate(host());
  }

  function renderDetail(p) {
    const songs = p.songIds.map((id) => D.songById(id));
    D.lists.playlist = p.songIds.filter((id) => D.songMap.has(id));
    const total = songs.reduce((n, s) => n + (s ? s.duration || 0 : 0), 0);
    let html = '<header class="view-header"><div class="pl-title"><button class="icon-btn" data-act="pl-back" title="' + D.esc(t('common.back')) + '">' + icon('back') + '</button>' +
      '<div><h1>' + D.esc(p.name) + '</h1><p class="muted">' + p.songIds.length + ' ' + D.esc(t('common.songs')) + ' · ' + D.fmtHM(total) + '</p></div></div>' +
      '<div class="btn-row">' +
      '<button class="btn primary" data-act="pl-play">' + icon('play') + '<span>' + D.esc(t('common.play')) + '</span></button>' +
      '<button class="btn" data-act="pl-shuffle">' + icon('shuffle') + '<span>' + D.esc(t('player.shuffle')) + '</span></button>' +
      '<button class="btn" data-act="pl-queue">' + icon('list') + '<span>' + D.esc(t('playlist.toQueue')) + '</span></button>' +
      '<button class="btn" data-act="pl-addsongs">' + icon('plus') + '<span>' + D.esc(t('playlist.addSongs')) + '</span></button>' +
      '<button class="icon-btn" data-act="pl-rename" title="' + D.esc(t('common.rename')) + '">' + icon('edit') + '</button>' +
      '<button class="icon-btn danger" data-act="pl-delete" title="' + D.esc(t('common.delete')) + '">' + icon('trash') + '</button></div></header>';

    if (!p.songIds.length) {
      html += D.emptyBox('note', t('playlist.emptyTitle'), t('playlist.emptyText'));
    } else {
      html += '<div class="pl-rows">';
      p.songIds.forEach((id, i) => {
        const s = D.songById(id);
        if (!s) return;
        const listIdx = D.lists.playlist.indexOf(id);
        html += '<div class="pl-row" draggable="true" data-song data-id="' + id + '" data-pl-index="' + i + '" data-list="playlist" data-idx="' + listIdx + '" data-dbl="play-at">' +
          '<span class="pl-num muted">' + (i + 1) + '</span>' +
          '<button class="cover-play" data-act="play-at" data-list="playlist" data-idx="' + listIdx + '" data-id="' + id + '">' + D.coverHtml(s, 'sm') + icon('play', 'hover-icon fill-icon') + '</button>' +
          '<div class="t-text"><span class="t-name">' + D.esc(s.title) + '</span><span class="t-sub muted">' + D.esc(D.artistName(s)) + '</span></div>' +
          '<span class="c-dur">' + D.fmtTime(s.duration) + '</span>' +
          '<div class="c-actions"><button class="icon-btn small" data-act="pl-up" data-i="' + i + '" title="' + D.esc(t('common.moveUp')) + '">' + icon('up') + '</button>' +
          '<button class="icon-btn small" data-act="pl-down" data-i="' + i + '" title="' + D.esc(t('common.moveDown')) + '">' + icon('down') + '</button>' +
          '<button class="icon-btn small" data-act="song-menu" data-id="' + id + '">' + icon('more') + '</button></div></div>';
      });
      html += '</div>';
    }
    host().innerHTML = html;
    renderIcons(host());
    D.hydrate(host());
  }

  function render() {
    const p = D.ui.playlistId ? D.playlistById(D.ui.playlistId) : null;
    if (D.ui.playlistId && !p) D.ui.playlistId = null;
    if (p) renderDetail(p); else renderList();
  }
  D.views.playlists = { render };

  const A = D.actions;
  const cur = () => D.playlistById(D.ui.playlistId);

  A['pl-new'] = async () => {
    const name = await D.prompt(t('playlists.new'), { label: t('playlist.name'), ok: t('common.create') });
    if (name) D.createPlaylist(name);
  };
  A['pl-new-global'] = async () => {
    const name = await D.prompt(t('playlists.new'), { label: t('playlist.name'), ok: t('common.create') });
    if (!name) return;
    D.ui.playlistId = D.createPlaylist(name).id;
    D.show('playlists');
  };
  A['open-playlist'] = (el) => { D.ui.playlistId = el.dataset.id; D.show('playlists'); };
  A['pl-back'] = () => { D.ui.playlistId = null; render(); };
  A['pl-play'] = () => { if (D.lists.playlist && D.lists.playlist.length) D.engine.playList(D.lists.playlist, 0); };
  A['pl-shuffle'] = () => {
    const ids = D.lists.playlist || [];
    if (!ids.length) return;
    if (!D.settings.shuffle) D.engine.toggleShuffle();
    D.engine.playList(ids, Math.floor(Math.random() * ids.length));
  };
  A['pl-queue'] = () => { D.engine.add(D.lists.playlist || [], false); D.toast(t('menu.queued')); };
  A['pl-rename'] = async () => {
    const p = cur();
    if (!p) return;
    const name = await D.prompt(t('common.rename'), { value: p.name, label: t('playlist.name') });
    if (name) D.renamePlaylist(p.id, name);
  };
  A['pl-delete'] = async () => {
    const p = cur();
    if (!p) return;
    if (await D.confirm(t('playlist.deleteConfirm', { v: p.name }), { danger: true, ok: t('common.delete') })) {
      D.deletePlaylist(p.id);
      D.ui.playlistId = null;
      render();
    }
  };
  A['pl-up'] = (el) => D.movePlaylistSong(D.ui.playlistId, Number(el.dataset.i), Number(el.dataset.i) - 1);
  A['pl-down'] = (el) => D.movePlaylistSong(D.ui.playlistId, Number(el.dataset.i), Number(el.dataset.i) + 1);

  A['pl-addsongs'] = async () => {
    const p = cur();
    if (!p) return;
    const draw = (modal, q) => {
      q = q.trim().toLowerCase();
      const list = D.db.songs.filter((s) => !q || s._q.includes(q)).slice(0, 150);
      modal.querySelector('#pl-add-list').innerHTML = list.map((s) => {
        const has = p.songIds.includes(s.id);
        return '<button class="pick-item" data-add="' + s.id + '"' + (has ? ' disabled' : '') + '>' + icon(has ? 'check' : 'plus') +
          '<span>' + D.esc(s.title) + ' <span class="muted">— ' + D.esc(D.artistName(s)) + '</span></span></button>';
      }).join('') || '<p class="muted">' + D.esc(t('library.noResults')) + '</p>';
      renderIcons(modal);
    };
    await D.dialog({
      title: t('playlist.addSongs'),
      wide: true,
      html: '<label class="search">' + icon('search') + '<input type="search" id="pl-add-q" placeholder="' + D.esc(t('library.search')) + '"></label><div class="pick-list tall" id="pl-add-list"></div>',
      buttons: [{ id: 'ok', label: t('common.done'), primary: true }],
      enterSubmits: false,
      onOpen: (m) => {
        draw(m, '');
        m.querySelector('#pl-add-q').addEventListener('input', (e) => draw(m, e.target.value));
        m.addEventListener('click', (e) => {
          const b = e.target.closest('[data-add]');
          if (!b || b.disabled) return;
          D.addToPlaylist(p.id, [b.dataset.add]);
          draw(m, m.querySelector('#pl-add-q').value);
        });
      }
    });
    render();
  };

  // Reorder items with drag and drop.
  let dragFrom = null;
  document.addEventListener('dragstart', (e) => {
    const row = e.target.closest && e.target.closest('.pl-row');
    if (!row) return;
    dragFrom = Number(row.dataset.plIndex);
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', String(dragFrom));
  });
  document.addEventListener('dragover', (e) => {
    const row = e.target.closest && e.target.closest('.pl-row');
    if (row && dragFrom !== null) { e.preventDefault(); D.$$('.pl-row.drop').forEach((r) => r.classList.remove('drop')); row.classList.add('drop'); }
  });
  document.addEventListener('drop', (e) => {
    const row = e.target.closest && e.target.closest('.pl-row');
    if (row && dragFrom !== null) {
      e.preventDefault();
      D.movePlaylistSong(D.ui.playlistId, dragFrom, Number(row.dataset.plIndex));
    }
    dragFrom = null;
  });
  document.addEventListener('dragend', () => { dragFrom = null; D.$$('.pl-row.drop').forEach((r) => r.classList.remove('drop')); });

  const refresh = D.refreshIf(['playlists']);
  ['playlists', 'library'].forEach((ev) => D.on(ev, refresh));
})();
