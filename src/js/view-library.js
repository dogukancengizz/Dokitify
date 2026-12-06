'use strict';

(function () {
  const host = () => D.$('[data-view="library"]');
  const coll = new Intl.Collator(undefined, { sensitivity: 'base', numeric: true });
  const st = { q: '', genre: '', mood: '' };
  let vlist = null;
  let ids = [];

  const SORTS = ['title', 'artist', 'album', 'genre', 'duration', 'added'];

  function sorted(list) {
    const { key, dir } = D.settings.sort;
    const k = SORTS.includes(key) ? key : 'title';
    const out = list.slice();
    out.sort((a, b) => {
      let r;
      if (k === 'duration') r = (a.duration || 0) - (b.duration || 0);
      else if (k === 'added') r = (a.addedAt || 0) - (b.addedAt || 0);
      else r = coll.compare(a._sort[k], b._sort[k]);
      if (r === 0) r = coll.compare(a._sort.title, b._sort.title);
      return r * (dir < 0 ? -1 : 1);
    });
    return out;
  }

  function filtered() {
    const q = st.q.trim().toLowerCase();
    const list = D.db.songs.filter((s) =>
      (!q || s._q.includes(q)) && (!st.genre || s.genre === st.genre) && (!st.mood || s.mood === st.mood));
    return sorted(list);
  }

  function row(i) {
    const s = D.songById(ids[i]);
    if (!s) return '';
    const cur = D.engine.current();
    const playing = cur && cur.id === s.id;
    return '<div class="vrow ' + (playing ? 'playing ' : '') + (s.missing ? 'missing' : '') + '" data-song data-id="' + s.id +
      '" data-list="library" data-idx="' + i + '" data-dbl="play-at">' +
      '<div class="c-title"><button class="cover-play" data-act="play-at" data-list="library" data-idx="' + i + '" data-id="' + s.id + '" title="' + D.esc(t('common.play')) + '">' +
      D.coverHtml(s, 'sm') + icon(playing && D.engine.isPlaying() ? 'pause' : 'play', 'hover-icon fill-icon') + '</button>' +
      '<div class="t-text"><span class="t-name">' + D.esc(s.title) + '</span>' +
      '<span class="t-sub muted">' + D.esc(D.artistName(s)) + (s.missing ? ' · ' + D.esc(t('library.missing')) : '') + '</span></div></div>' +
      '<span class="c-artist">' + D.esc(s.artist) + '</span><span class="c-album">' + D.esc(s.album) + '</span>' +
      '<span class="c-genre">' + D.esc(s.genre) + '</span><span class="c-dur">' + D.fmtTime(s.duration) + '</span>' +
      '<div class="c-actions"><button class="icon-btn small fill-icon ' + (D.isFav(s.id) ? 'on' : '') + '" data-act="fav-song" data-id="' + s.id + '" title="' + D.esc(t('common.favorite')) + '">' + icon('heart') + '</button>' +
      '<button class="icon-btn small" data-act="song-menu" data-id="' + s.id + '" title="' + D.esc(t('common.more')) + '">' + icon('more') + '</button></div></div>';
  }

  function apply() {
    if (D.ui.view !== 'library' || !vlist) return;
    ids = filtered().map((s) => s.id);
    D.lists.library = ids;
    vlist.setCount(ids.length);
    const total = ids.reduce((n, id) => n + ((D.songById(id) || {}).duration || 0), 0);
    D.$('#lib-count').textContent = t('library.count', { n: ids.length }) + (ids.length ? ' · ' + D.fmtHM(total) : '');
    const empty = D.$('#lib-empty');
    if (!D.db.songs.length) {
      empty.innerHTML = D.emptyBox('library', t('library.emptyTitle'), t('library.emptyText'), D.importButtons());
      renderIcons(empty);
    } else if (!ids.length) {
      empty.innerHTML = '<div class="empty-state">' + icon('search') + '<h3>' + D.esc(t('library.noResults')) + '</h3></div>';
      renderIcons(empty);
    } else {
      empty.innerHTML = '';
    }
  }

  function optionList(values, current, allLabel) {
    return '<option value="">' + D.esc(allLabel) + '</option>' +
      values.map((v) => '<option value="' + D.esc(v) + '"' + (v === current ? ' selected' : '') + '>' + D.esc(v) + '</option>').join('');
  }

  function render() {
    const genres = Array.from(new Set(D.db.songs.map((s) => s.genre).filter(Boolean))).sort(coll.compare);
    const moods = Array.from(new Set(D.db.songs.map((s) => s.mood).filter(Boolean))).sort(coll.compare);
    if (st.genre && !genres.includes(st.genre)) st.genre = '';
    if (st.mood && !moods.includes(st.mood)) st.mood = '';
    const sortKey = D.settings.sort.key;
    const arrow = (k) => (sortKey === k ? icon(D.settings.sort.dir < 0 ? 'down' : 'up', 'sort-arrow') : '');

    host().innerHTML =
      '<header class="view-header"><div><h1>' + D.esc(t('library.title')) + '</h1><p class="muted" id="lib-count"></p></div>' +
      '<div class="btn-row">' +
      '<button class="btn primary" data-act="import-files">' + icon('file') + '<span>' + D.esc(t('library.addFiles')) + '</span></button>' +
      '<button class="btn" data-act="import-folder">' + icon('folder') + '<span>' + D.esc(t('library.addFolder')) + '</span></button></div></header>' +
      '<div class="toolbar">' + (st.q ? '<button class="btn small outline" data-act="lib-clear-search">' + icon('x') + '<span>' + D.esc('“' + st.q + '”') + '</span></button>' : '') +
      '<select class="select" data-change="lib-genre" aria-label="' + D.esc(t('library.colGenre')) + '">' + optionList(genres, st.genre, t('library.allGenres')) + '</select>' +
      '<select class="select" data-change="lib-mood" aria-label="Mood">' + optionList(moods, st.mood, t('library.allMoods')) + '</select>' +
      '<select class="select" data-change="lib-sort" aria-label="' + D.esc(t('library.sort')) + '">' +
      SORTS.map((k) => '<option value="' + k + '"' + (k === sortKey ? ' selected' : '') + '>' + D.esc(t('library.sort_' + k)) + '</option>').join('') + '</select>' +
      '</div>' +
      '<div class="table fill"><div class="table-head vgrid">' +
      '<button data-act="lib-sortcol" data-key="title">' + D.esc(t('library.colTitle')) + arrow('title') + '</button>' +
      '<button data-act="lib-sortcol" data-key="artist">' + D.esc(t('library.colArtist')) + arrow('artist') + '</button>' +
      '<button data-act="lib-sortcol" data-key="album">' + D.esc(t('library.colAlbum')) + arrow('album') + '</button>' +
      '<button data-act="lib-sortcol" data-key="genre">' + D.esc(t('library.colGenre')) + arrow('genre') + '</button>' +
      '<button class="right" data-act="lib-sortcol" data-key="duration">' + D.esc(t('library.colDuration')) + arrow('duration') + '</button><span></span></div>' +
      '<div class="vlist" id="lib-list"></div><div id="lib-empty"></div></div>';
    renderIcons(host());
    vlist = D.VList(D.$('#lib-list'), {
      rowH: D.settings.density === 'compact' ? 42 : 52,
      row,
      after: (layer) => { D.hydrate(layer); renderIcons(layer); }
    });
    apply();
  }

  D.views.library = { render };

  D.views.library.setQuery = (q) => {
    st.q = q;
    if (D.ui.view !== 'library') D.show('library'); else render();
  };
  D.actions['lib-clear-search'] = () => { st.q = ''; const ts = D.$('#top-search'); if (ts) ts.value = ''; render(); };
  D.changes['lib-genre'] = (el) => { st.genre = el.value; apply(); };
  D.changes['lib-mood'] = (el) => { st.mood = el.value; apply(); };
  D.changes['lib-sort'] = (el) => { D.settings.sort.key = el.value; D.markDirty('user'); render(); };
  D.actions['lib-sortcol'] = (el) => {
    const key = el.dataset.key;
    const s = D.settings.sort;
    if (s.key === key) s.dir = s.dir < 0 ? 1 : -1; else { s.key = key; s.dir = 1; }
    D.markDirty('user');
    render();
  };

  const onData = D.debounce(() => apply(), 200);
  D.on('library', onData);
  D.on('library:update', onData);
  const rows = D.debounce(() => { if (D.ui.view === 'library' && vlist) vlist.refresh(); }, 60);
  ['favorites', 'eng:track', 'eng:state'].forEach((ev) => D.on(ev, rows));
})();
