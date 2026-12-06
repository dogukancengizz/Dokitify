'use strict';

(function () {
  const host = () => D.$('[data-view="home"]');

  function greetingKey() {
    const h = new Date().getHours();
    if (h < 5) return 'greeting.night';
    if (h < 12) return 'greeting.morning';
    if (h < 18) return 'greeting.afternoon';
    if (h < 22) return 'greeting.evening';
    return 'greeting.night';
  }

  function reasonText(r) {
    const key = { genre: 'rec.rGenre', mood: 'rec.rMood', tag: 'rec.rTag', often: 'rec.rOften', moodStreak: 'rec.rStreak', artist: 'rec.rArtist', word: 'rec.rWord' }[r.type];
    return key ? t(key, { v: r.v }) : '';
  }

  function render() {
    const name = D.db.user.profile.name;
    let html = '<header class="view-header"><div><h1>' + D.esc(t(greetingKey()) + (name ? ', ' + name : '')) +
      '</h1><p class="muted">' + D.esc(t('home.subtitle')) + '</p></div></header>';

    if (!D.db.songs.length) {
      html += D.emptyBox('library', t('home.welcomeTitle'), t('home.welcomeText'), D.importButtons());
      host().innerHTML = html;
      renderIcons(host());
      return;
    }

    // Son dinlenenler
    const recent = D.recentSongs(12);
    D.lists.recent = recent.map((s) => s.id);
    html += '<div class="section"><h2 class="section-title">' + D.esc(t('home.recent')) + '</h2>';
    html += recent.length
      ? '<div class="h-scroll">' + recent.map((s, i) => D.cardSong(s, 'recent', i)).join('') + '</div>'
      : '<div class="empty-card">' + icon('clock') + '<p>' + D.esc(t('home.recentEmpty')) + '</p></div>';
    html += '</div>';

    // Featured playlists
    const pls = D.db.user.playlists.slice().sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 6);
    html += '<div class="section"><h2 class="section-title">' + D.esc(t('home.playlists')) + '</h2>';
    html += pls.length
      ? '<div class="h-scroll">' + pls.map((p) =>
        '<button class="card-song" data-act="open-playlist" data-id="' + p.id + '"><div class="cover lg">' + icon('list') + '</div>' +
        '<span class="card-title">' + D.esc(p.name) + '</span><span class="card-sub muted">' + p.songIds.length + ' ' + D.esc(t('common.songs')) + '</span></button>').join('') + '</div>'
      : '<div class="empty-card">' + icon('list') + '<p>' + D.esc(t('home.playlistsEmpty')) + '</p></div>';
    html += '</div>';

    // Recommendations
    html += '<div class="section"><h2 class="section-title">' + D.esc(t('home.recs')) + '</h2>';
    const groups = D.recommend();
    D.recGroups = groups;
    if (!D.settings.recsEnabled) {
      html += '<div class="empty-card">' + icon('star') + '<p>' + D.esc(t('home.recsOff')) + '</p></div>';
    } else if (!groups.length) {
      html += '<div class="empty-card">' + icon('star') + '<p>' + D.esc(t('home.recsEmpty')) + '</p></div>';
    } else {
      groups.forEach((g, gi) => {
        const listName = 'rec' + gi;
        D.lists[listName] = g.items.map((x) => x.song.id);
        html += '<div class="rec-group"><div class="rec-head"><div><h3>' + D.esc(t(g.titleKey, g.vars)) + '</h3></div><div class="btn-row">' +
          '<button class="btn small" data-act="rec-play" data-g="' + gi + '">' + icon('play') + '<span>' + D.esc(t('common.play')) + '</span></button>' +
          (g.kind === 'mood' ? '<button class="btn small" data-act="rec-save" data-g="' + gi + '">' + icon('save') + '<span>' + D.esc(t('rec.saveAsPlaylist')) + '</span></button>' : '') +
          '</div></div><div class="h-scroll">' +
          g.items.map((x, i) => D.cardSong(x.song, listName, i, x.reasons.map(reasonText).filter(Boolean).join(' · ') || null)).join('') +
          '</div></div>';
      });
    }
    html += '</div>';

    host().innerHTML = html;
    renderIcons(host());
    D.hydrate(host());
  }

  D.views.home = { render };

  D.actions['rec-play'] = (el) => {
    const ids = D.lists['rec' + el.dataset.g];
    if (ids && ids.length) D.engine.playList(ids, 0);
  };
  D.actions['rec-save'] = async (el) => {
    const g = D.recGroups && D.recGroups[Number(el.dataset.g)];
    if (!g) return;
    const name = await D.prompt(t('rec.saveAsPlaylist'), { value: t(g.titleKey, g.vars), ok: t('common.create') });
    if (!name) return;
    D.createPlaylist(name, g.items.map((x) => x.song.id));
    D.toast(t('rec.saved'));
  };

  const refresh = D.refreshIf(['home']);
  ['library', 'stats', 'playlists', 'favorites', 'settings:recs'].forEach((ev) => D.on(ev, refresh));
})();
