'use strict';

(function () {
  const host = () => D.$('#player-overlay');

  function techInfo(s) {
    const rows = [
      ['tech.format', s.format],
      ['tech.bitrate', s.bitrate ? s.bitrate + ' kbps' : '—'],
      ['tech.sampleRate', s.sampleRate ? (s.sampleRate / 1000) + ' kHz' : '—'],
      ['tech.channels', s.channels ? (s.channels === 1 ? t('tech.mono') : s.channels === 2 ? t('tech.stereo') : s.channels) : '—'],
      ['tech.duration', D.fmtTime(s.duration)],
      ['tech.output', D.outputLabel ? D.outputLabel() : '—'],
      ['tech.engine', Math.round(D.engine.sampleRate() / 1000 * 10) / 10 + ' kHz'],
      ['tech.eq', D.settings.eq.enabled ? t('settings.eqPreset_' + D.settings.eq.preset) : t('common.off')],
      ['tech.normalize', D.settings.normalize ? t('common.on') : t('common.off')],
      ['tech.crossfade', D.settings.crossfade > 0 ? D.settings.crossfade + ' s' : t('common.off')]
    ];
    return '<div class="kv">' + rows.map((r) => '<div class="kv-row"><span class="muted">' + D.esc(t(r[0])) + '</span><span>' + D.esc(r[1]) + '</span></div>').join('') + '</div>';
  }

  function queueHtml() {
    const q = D.engine.queue();
    const idx = D.engine.queueIndex();
    D.lists.queue = q;
    if (!q.length) return '<p class="muted pad">' + D.esc(t('player.queueEmpty')) + '</p>';
    return '<div class="queue-head"><span class="muted">' + q.length + ' ' + D.esc(t('common.songs')) + '</span><button class="btn small" data-act="queue-clear">' + D.esc(t('player.clearQueue')) + '</button></div>' +
      '<div class="queue-list">' + q.map((id, i) => {
        const s = D.songById(id);
        if (!s) return '';
        return '<div class="queue-row ' + (i === idx ? 'playing' : '') + '" data-song data-id="' + id + '" data-list="queue" data-idx="' + i + '" data-dbl="play-at">' +
          '<span class="pl-num muted">' + (i === idx ? '▶' : i + 1) + '</span>' + D.coverHtml(s, 'sm') +
          '<div class="t-text"><span class="t-name">' + D.esc(s.title) + '</span><span class="t-sub muted">' + D.esc(D.artistName(s)) + '</span></div>' +
          '<span class="c-dur">' + D.fmtTime(s.duration) + '</span>' +
          '<div class="c-actions"><button class="icon-btn small" data-act="queue-play" data-i="' + i + '" title="' + D.esc(t('common.play')) + '">' + icon('play') + '</button>' +
          (i === idx ? '' : '<button class="icon-btn small" data-act="queue-remove" data-i="' + i + '" title="' + D.esc(t('common.remove')) + '">' + icon('x') + '</button>') + '</div></div>';
      }).join('') + '</div>';
  }

  function lyricsHtml(s) {
    const l = s ? D.getLyrics(s.id) : null;
    if (!l) return '<div class="empty-card">' + icon('mic') + '<p>' + D.esc(t('lyrics.none')) + '</p></div>' +
      (s ? '<button class="btn" data-act="open-details" data-id="' + s.id + '">' + icon('info') + '<span>' + D.esc(t('menu.details')) + '</span></button>' : '');
    return '<pre class="lyrics-text">' + D.esc(l.text) + '</pre>';
  }

  function render() {
    const s = D.engine.current();
    const tab = D.ui.playerTab || 'queue';
    const tabs = ['queue', 'lyrics', 'info'];
    let html = '<div class="po-head"><button class="icon-btn" data-act="close-player" title="' + D.esc(t('common.close')) + '">' + icon('down') + '</button><span class="muted">' + D.esc(t('player.nowPlaying')) + '</span><span class="icon-btn"></span></div>' +
      '<div class="player-view"><div class="pv-left">';
    if (s) {
      html += D.coverHtml(s, 'xl') +
        '<h1 class="pv-title">' + D.esc(s.title) + '</h1><p class="pv-artist">' + D.esc(D.artistName(s)) + '</p>' +
        (s.album ? '<p class="muted">' + D.esc(s.album) + '</p>' : '') +
        '<div class="btn-row center"><button class="btn" data-act="open-details" data-id="' + s.id + '">' + icon('info') + '<span>' + D.esc(t('menu.details')) + '</span></button>' +
        '<button class="icon-btn fill-icon ' + (D.isFav(s.id) ? 'on' : '') + '" data-act="fav-song" data-id="' + s.id + '" title="' + D.esc(t('common.favorite')) + '">' + icon('heart') + '</button></div>';
    } else {
      html += '<div class="cover xl">' + icon('note') + '</div><h1 class="pv-title">' + D.esc(t('player.nothing')) + '</h1><p class="muted">' + D.esc(t('player.pick')) + '</p>';
    }
    html += '</div><div class="pv-right"><div class="segmented wide" role="tablist">' +
      tabs.map((k) => '<button class="' + (k === tab ? 'active' : '') + '" data-act="player-tab" data-tab="' + k + '">' + D.esc(t('player.tab_' + k)) + '</button>').join('') + '</div>' +
      '<div class="pv-panel">' +
      (tab === 'queue' ? queueHtml() : tab === 'lyrics' ? lyricsHtml(s) : (s ? techInfo(s) : '<p class="muted pad">' + D.esc(t('player.pick')) + '</p>')) +
      '</div></div></div>';
    host().innerHTML = html;
    renderIcons(host());
    D.hydrate(host());
  }
  D.views.player = { render };

  D.openPlayer = () => {
    D.ui.playerOpen = true;
    render();
    const o = host();
    o.classList.add('open');
    o.setAttribute('aria-hidden', 'false');
  };
  D.closePlayer = () => {
    if (!D.ui.playerOpen) return;
    D.ui.playerOpen = false;
    const o = host();
    o.classList.remove('open');
    o.setAttribute('aria-hidden', 'true');
  };

  const A = D.actions;
  A['player-tab'] = (el) => { D.ui.playerTab = el.dataset.tab; render(); };
  A['queue-play'] = (el) => D.engine.jump(Number(el.dataset.i));
  A['queue-remove'] = (el) => D.engine.removeFromQueue(Number(el.dataset.i));
  A['queue-clear'] = () => D.engine.clearQueue();

  const refresh = D.debounce(() => { if (D.ui.playerOpen) render(); }, 80);
  ['eng:track', 'eng:queue', 'favorites', 'lyrics'].forEach((ev) => D.on(ev, refresh));
})();
