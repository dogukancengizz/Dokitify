'use strict';

(function () {
  const host = () => D.$('[data-view="profile"]');

  function songList(ids, listName, opts) {
    const songs = ids.map((id) => D.songById(id)).filter(Boolean);
    D.lists[listName] = songs.map((s) => s.id);
    if (!songs.length) return '<div class="empty-card">' + icon('heart') + '<p>' + D.esc(t('profile.favEmpty')) + '</p></div>';
    return '<div class="mini-list">' + songs.map((s, i) =>
      '<div class="mini-row" data-song data-id="' + s.id + '" data-list="' + listName + '" data-idx="' + i + '" data-dbl="play-at">' +
      '<span class="pl-num muted">' + (i + 1) + '</span>' +
      '<button class="cover-play" data-act="play-at" data-list="' + listName + '" data-idx="' + i + '" data-id="' + s.id + '">' + D.coverHtml(s, 'sm') + icon('play', 'hover-icon fill-icon') + '</button>' +
      '<div class="t-text"><span class="t-name">' + D.esc(s.title) + '</span><span class="t-sub muted">' + D.esc(D.artistName(s)) +
      (opts && opts.plays ? ' · ' + D.stats.get(s.id).plays + ' ' + D.esc(t('profile.plays').toLowerCase()) : '') + '</span></div>' +
      '<div class="c-actions">' + (opts && opts.reorder
        ? '<button class="icon-btn small" data-act="fav-up" data-list="' + opts.reorder + '" data-i="' + i + '">' + icon('up') + '</button>' +
          '<button class="icon-btn small" data-act="fav-down" data-list="' + opts.reorder + '" data-i="' + i + '">' + icon('down') + '</button>' +
          '<button class="icon-btn small" data-act="fav-remove" data-list="' + opts.reorder + '" data-id="' + s.id + '">' + icon('x') + '</button>' : '') + '</div></div>').join('') + '</div>';
  }

  function currentFavIds() {
    const u = D.db.user;
    if (D.settings.currentFavMode === 'manual') return u.profile.current;
    return D.topSongs(10, Date.now() - 30 * 86400000).map((x) => x.song.id);
  }

  function chips(list) {
    return list.length ? '<div class="chips">' + list.map((v) => '<span class="chip">' + D.esc(v) + '</span>').join('') + '</div>'
      : '<p class="muted">' + D.esc(t('profile.tasteEmpty')) + '</p>';
  }

  function render() {
    const u = D.db.user;
    const p = u.profile;
    const stats = u.stats;
    const manual = D.settings.currentFavMode === 'manual';
    const top = D.topSongs(8).map((x) => x.song.id);

    host().innerHTML =
      '<header class="profile-hero"><button class="avatar" data-act="profile-avatar" title="' + D.esc(t('profile.changePhoto')) + '">' +
      (p.avatar ? '<span class="avatar-img" id="avatar-img"></span>' : icon('user')) + '</button>' +
      '<div class="profile-info"><h1>' + D.esc(p.name || t('profile.defaultName')) + '</h1><p class="muted">' + D.esc(p.bio || t('profile.defaultBio')) + '</p>' +
      '<div class="btn-row"><button class="btn small" data-act="profile-edit">' + icon('edit') + '<span>' + D.esc(t('profile.edit')) + '</span></button>' +
      (p.avatar ? '<button class="btn small" data-act="profile-avatar-clear">' + icon('x') + '<span>' + D.esc(t('profile.removePhoto')) + '</span></button>' : '') + '</div></div></header>' +
      '<div class="stats">' +
      '<div class="stat"><span class="stat-value">' + stats.totalPlays + '</span><span class="stat-label">' + D.esc(t('profile.plays')) + '</span></div>' +
      '<div class="stat"><span class="stat-value">' + D.fmtHM(stats.totalSeconds) + '</span><span class="stat-label">' + D.esc(t('profile.time')) + '</span></div>' +
      '<div class="stat"><span class="stat-value">' + D.db.songs.length + '</span><span class="stat-label">' + D.esc(t('profile.songs')) + '</span></div></div>' +
      '<div class="two-col"><div class="section"><h2 class="section-title">' + D.esc(t('profile.allTime')) + '</h2>' + songList(p.allTime, 'favAll', { reorder: 'allTime' }) + '</div>' +
      '<div class="section"><h2 class="section-title">' + D.esc(t('profile.current')) + '</h2><p class="muted small-note">' + D.esc(manual ? t('profile.currentManual') : t('profile.currentAuto')) + '</p>' +
      songList(currentFavIds(), 'favCur', manual ? { reorder: 'current' } : null) + '</div></div>' +
      '<div class="two-col"><div class="section"><h2 class="section-title">' + D.esc(t('profile.mostPlayed')) + '</h2>' + songList(top, 'favTop', { plays: true }) + '</div>' +
      '<div class="section"><h2 class="section-title">' + D.esc(t('profile.taste')) + '</h2>' +
      '<h4 class="sub-title">' + D.esc(t('library.colGenre')) + '</h4>' + chips(D.topValues('genre', 6)) +
      '<h4 class="sub-title">Mood</h4>' + chips(D.topValues('mood', 6)) +
      '<h4 class="sub-title">' + D.esc(t('details.tags')) + '</h4>' + chips(D.topValues('tags', 8)) + '</div></div>';

    renderIcons(host());
    D.hydrate(host());
    const av = D.$('#avatar-img');
    if (av && p.avatar) av.style.backgroundImage = 'url("' + p.avatar + '")';
  }
  D.views.profile = { render };

  // Resize the selected image to 256 px before storing it.
  function shrink(dataUrl) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => {
        const size = 256;
        const c = document.createElement('canvas');
        c.width = size; c.height = size;
        const side = Math.min(img.width, img.height);
        c.getContext('2d').drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, size, size);
        resolve(c.toDataURL('image/jpeg', 0.88));
      };
      img.onerror = reject;
      img.src = dataUrl;
    });
  }

  const A = D.actions;
  A['profile-avatar'] = async () => {
    const r = await window.dokitify.avatarPick();
    if (!r) return;
    if (r.error) { D.toast(t(r.error === 'too-big' ? 'common.imgTooBig' : 'common.imgFormat'), 'error'); return; }
    try {
      D.db.user.profile.avatar = await shrink(r.dataUrl);
      D.markDirty('user');
      D.emit('profile');
      render();
    } catch (e) { D.toast(t('common.imgFormat'), 'error'); }
  };
  A['profile-avatar-clear'] = () => { D.db.user.profile.avatar = null; D.markDirty('user'); D.emit('profile'); render(); };
  A['profile-edit'] = async () => {
    const p = D.db.user.profile;
    const r = await D.dialog({
      title: t('profile.edit'),
      html: '<label class="field-label">' + D.esc(t('profile.name')) + '</label><input class="input" id="pf-name" maxlength="40" value="' + D.esc(p.name) + '">' +
        '<label class="field-label">' + D.esc(t('profile.bio')) + '</label><textarea class="input" id="pf-bio" rows="3" maxlength="200">' + D.esc(p.bio) + '</textarea>',
      buttons: [{ id: 'cancel', label: t('common.cancel') }, { id: 'ok', label: t('common.save'), primary: true }],
      enterSubmits: false,
      collect: (m) => ({ name: m.querySelector('#pf-name').value.trim(), bio: m.querySelector('#pf-bio').value.trim() })
    });
    if (r.id !== 'ok') return;
    p.name = r.data.name;
    p.bio = r.data.bio;
    D.markDirty('user');
    render();
  };
  const listFor = (name) => (name === 'allTime' ? D.db.user.profile.allTime : D.db.user.profile.current);
  A['fav-up'] = (el) => { D.moveIn(listFor(el.dataset.list), Number(el.dataset.i), Number(el.dataset.i) - 1); render(); };
  A['fav-down'] = (el) => { D.moveIn(listFor(el.dataset.list), Number(el.dataset.i), Number(el.dataset.i) + 1); render(); };
  A['fav-remove'] = (el) => {
    const list = listFor(el.dataset.list);
    const i = list.indexOf(el.dataset.id);
    if (i >= 0) { list.splice(i, 1); D.markDirty('user'); D.emit('favorites'); }
  };

  const refresh = D.refreshIf(['profile']);
  ['stats', 'favorites', 'library', 'settings'].forEach((ev) => D.on(ev, refresh));
})();
