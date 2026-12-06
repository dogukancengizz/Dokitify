'use strict';

// YouTube search, account-free global discovery, optional personalized discovery, streaming and downloads.
(function () {
  const host = () => D.$('[data-view="download"]');
  const S = D.ui.dl = {
    q: '', loading: false, results: null, error: null, detail: '', jobs: new Map(),
    visibleCount: 20, streamAudio: null, streamId: '', streamTitle: '', streamThumb: '',
    streamBusyId: '', streamBuffering: false, streamToken: 0, searchRequestId: 0, discoverRequestId: 0, resultLabel: ''
  };
  const ACTIVE = new Set(['queued', 'downloading', 'repairing', 'processing']);
  const inLibrary = (id) => D.db.songs.find((s) => s.ytId === id);
  const dur = (sec) => (sec ? D.fmtTime(sec) : '');
  const thumb = (url) => (url
    ? '<img src="' + D.esc(url) + '" alt="" loading="lazy" referrerpolicy="no-referrer">'
    : '<span class="ph">' + icon('note') + '</span>');
  const formatViews = (n) => {
    n = Number(n) || 0;
    if (n >= 1e9) return (n / 1e9).toFixed(n >= 10e9 ? 0 : 1).replace(/\.0$/, '') + 'B views';
    if (n >= 1e6) return (n / 1e6).toFixed(n >= 10e6 ? 0 : 1).replace(/\.0$/, '') + 'M views';
    if (n >= 1e3) return (n / 1e3).toFixed(0) + 'K views';
    return n ? n + ' views' : '';
  };

  function engineLine() {
    const e = D.ui.yt;
    if (!e) return { cls: '', text: t('dl.engineChecking') };
    if (e.state === 'updating') return { cls: '', text: t('dl.engineUpdating', { n: Math.round((e.progress || 0) * 100) }) };
    if (e.state === 'missing') return { cls: 'warn', text: t('dl.engineMissing') };
    if (e.state === 'ready') return { cls: 'ok', text: t('dl.engineReady', { v: e.version }) };
    return { cls: '', text: t('dl.engineChecking') };
  }

  function statusText(j) {
    if (j.status === 'queued') return t('dl.queued');
    if (j.status === 'repairing') return t('dl.repairing');
    if (j.status === 'processing') return t('dl.processing');
    if (j.status === 'downloading') return Math.round(j.percent || 0) + '%' + (j.speed ? ' · ' + j.speed : '') + (j.eta && j.eta !== 'Unknown' ? ' · ' + j.eta : '');
    if (j.status === 'done') return t('dl.done');
    if (j.status === 'cancelled') return t('dl.cancelled');
    if (j.status === 'error') return t('dl.err_' + (j.error || 'generic'));
    return '';
  }

  function jobRow(j) {
    const act = ACTIVE.has(j.status);
    return '<div class="dl-row job ' + j.status + '">' + thumb(j.thumb) +
      '<div class="t-text"><span class="t-name">' + D.esc(j.title) + '</span><span class="t-sub muted">' + D.esc(statusText(j)) + '</span>' +
      (act ? '<div class="bar slim"><div class="bar-fill" style="width:' + (j.status === 'downloading' ? (j.percent || 0) : j.status === 'processing' ? 100 : 4) + '%"></div></div>' : '') + '</div>' +
      '<div class="btn-row">' + (act
        ? '<button class="btn small" data-act="dl-cancel" data-id="' + D.esc(j.id) + '" title="' + D.esc(t('common.cancel')) + '">' + icon('x') + '</button>'
        : j.status === 'error' ? '<button class="btn small" data-act="dl-retry" data-id="' + D.esc(j.id) + '">' + D.esc(t('dl.retry')) + '</button>' : '') + '</div></div>';
  }

  function resultRow(r) {
    const job = S.jobs.get(r.id);
    const lib = inLibrary(r.id);
    const isStream = S.streamId === r.id && S.streamAudio;
    const listenIcon = isStream && !S.streamAudio.paused ? 'pause' : 'play';
    const listenGraphic = S.streamBusyId === r.id ? '<i class="spinner"></i>' : icon(listenIcon);
    const listen = '<button class="icon-btn result-icon" data-act="dl-listen" data-id="' + D.esc(r.id) + '" title="' + D.esc(t('dl.listen')) + '" aria-label="' + D.esc(t('dl.listen')) + '">' + listenGraphic + '</button>';
    const download = '<button class="icon-btn result-icon" data-act="dl-get" data-id="' + D.esc(r.id) + '" title="' + D.esc(t('dl.get')) + '" aria-label="' + D.esc(t('dl.get')) + '">' + icon('download') + '</button>';
    let right;
    if (job && ACTIVE.has(job.status)) right = listen + '<span class="muted small-note">' + D.esc(statusText(job)) + '</span><button class="btn small" data-act="dl-cancel" data-id="' + D.esc(r.id) + '" title="' + D.esc(t('common.cancel')) + '">' + icon('x') + '</button>';
    else if (lib) right = listen + '<span class="badge ok">' + D.esc(t('dl.inLibrary')) + '</span><button class="btn small primary" data-act="play-song" data-id="' + lib.id + '" title="' + D.esc(t('common.play')) + '">' + icon('play') + '</button>';
    else right = listen + download;
    const meta = [r.channel, r.duration ? dur(r.duration) : '', S.resultLabel === 'dl.globalResults' ? formatViews(r.views) : ''].filter(Boolean).join(' · ');
    return '<div class="dl-row">' + thumb(r.thumb) + '<div class="t-text"><span class="t-name">' + D.esc(r.title) + '</span><span class="t-sub muted">' +
      D.esc(meta) + '</span></div><div class="btn-row">' + right + '</div></div>';
  }

  function streamHtml() {
    if (!S.streamAudio && !S.streamBusyId) return '';
    const playing = !!(S.streamAudio && !S.streamAudio.paused);
    const busy = !!S.streamBusyId;
    const buffering = busy || S.streamBuffering;
    const stateText = busy ? t('dl.streamPreparing') : (S.streamBuffering ? t('dl.bufferingStream') : t('dl.nowListening'));
    return '<section class="stream-card" aria-label="' + D.esc(t('dl.nowListening')) + '">' +
      '<div class="stream-art">' + thumb(S.streamThumb) + '</div>' +
      '<div class="stream-main"><div class="stream-heading"><div class="stream-copy"><strong>' + D.esc(S.streamTitle || t('dl.connectingStream')) + '</strong>' +
      '<span class="muted stream-status">' + D.esc(stateText) + '</span></div>' +
      '<div class="stream-actions"><span class="stream-loader' + (buffering ? '' : ' hidden') + '" aria-label="' + D.esc(t('dl.bufferingStream')) + '"><i class="spinner"></i></span>' +
      '<button class="play-btn stream-play" data-act="dl-stream-toggle"' + (busy ? ' disabled' : '') + ' title="' + D.esc(playing ? t('player.pause') : t('player.play')) + '" aria-label="' + D.esc(playing ? t('player.pause') : t('player.play')) + '">' + icon(playing ? 'pause' : 'play') + '</button>' +
      '<button class="icon-btn" data-act="dl-stream-stop" title="' + D.esc(t('common.close')) + '" aria-label="' + D.esc(t('common.close')) + '">' + icon('x') + '</button></div></div>' +
      '<div class="stream-timeline"><span class="time" id="stream-current">0:00</span>' +
      '<input class="range stream-seek" type="range" id="stream-seek" data-input="stream-seek" min="0" max="1000" step="1" value="0"' + (!S.streamAudio || !Number.isFinite(S.streamAudio.duration) ? ' disabled' : '') + ' aria-label="' + D.esc(t('player.seek')) + '">' +
      '<span class="time" id="stream-duration">0:00</span></div>' +
      '<div class="stream-bottom"><span class="stream-live">' + D.esc(t('dl.fullTrack')) + '</span><label class="stream-volume" title="' + D.esc(t('player.volume')) + '">' + icon('volume') +
      '<input class="range" type="range" id="stream-volume" data-input="stream-volume" min="0" max="100" value="' + Math.round((S.streamAudio ? S.streamAudio.volume : 0.8) * 100) + '" aria-label="' + D.esc(t('player.volume')) + '"></label></div></div></section>';
  }

  function jobsHtml() {
    const list = Array.from(S.jobs.values()).reverse();
    if (!list.length) return '';
    const finished = list.some((j) => !ACTIVE.has(j.status));
    return '<div class="section"><div class="rec-head"><h2 class="section-title">' + D.esc(t('dl.queue')) + '</h2>' +
      (finished ? '<button class="btn small" data-act="dl-clear">' + D.esc(t('dl.clear')) + '</button>' : '') + '</div><div class="dl-list">' + list.map(jobRow).join('') + '</div></div>';
  }

  function resultsHtml() {
    if (S.error && (!S.results || !S.results.length)) return '<div class="empty-card">' + icon('info') + '<p>' + D.esc(t('dl.err_' + S.error)) + '</p>' + (S.detail ? '<p class="muted small-note mono">' + D.esc(S.detail) + '</p>' : '') + '</div>';
    if (!S.results && S.loading) return '<div class="empty-card"><i class="spinner large"></i><p>' + D.esc(t('dl.searching')) + '</p></div>';
    if (!S.results) return '<div class="empty-card">' + icon('download') + '<p>' + D.esc(t('dl.intro')) + '</p></div>';
    if (!S.results.length && S.loading) return '<div class="empty-card"><i class="spinner large"></i><p>' + D.esc(t('dl.searching')) + '</p></div>';
    if (!S.results.length) return '<div class="empty-card">' + icon('search') + '<p>' + D.esc(t('dl.noResults')) + '</p></div>';
    const todo = S.results.filter((r) => !inLibrary(r.id) && !(S.jobs.get(r.id) && ACTIVE.has(S.jobs.get(r.id).status)));
    const visible = S.results.slice(0, S.visibleCount);
    const remaining = Math.max(0, S.results.length - visible.length);
    const title = S.resultLabel ? t(S.resultLabel, { n: S.results.length }) : t('dl.results', { n: S.results.length });
    return '<div class="section"><div class="rec-head"><h2 class="section-title">' + D.esc(title) + '</h2>' +
      (todo.length > 1 ? '<button class="btn small" data-act="dl-all" title="' + D.esc(t('dl.getAll', { n: todo.length })) + '">' + icon('download') + '<span>' + D.esc(t('dl.getAll', { n: todo.length })) + '</span></button>' : '') +
      '</div><div class="dl-list" aria-live="polite">' + visible.map(resultRow).join('') + '</div>' +
      (S.loading ? '<div class="incremental-loading"><i class="spinner"></i><span>' + D.esc(t('dl.loadingMore')) + '</span><span class="muted">' + S.results.length + '</span></div>' : '') +
      (remaining ? '<div class="btn-row centered"><button class="btn" data-act="dl-more">' + icon('down') + '<span>' + D.esc(t('dl.showMore')) + ' · ' + remaining + '</span></button></div>' : '') + '</div>';
  }

  function syncStreamUi() {
    const audio = S.streamAudio;
    const status = D.$('.stream-status');
    const loader = D.$('.stream-loader');
    const buffering = !!S.streamBusyId || !!S.streamBuffering;
    if (status) status.textContent = S.streamBusyId ? t('dl.streamPreparing') : (S.streamBuffering ? t('dl.bufferingStream') : t('dl.nowListening'));
    if (loader) loader.classList.toggle('hidden', !buffering);
    if (!audio) return;
    const seek = D.$('#stream-seek');
    const cur = D.$('#stream-current');
    const total = D.$('#stream-duration');
    const btn = D.$('[data-act="dl-stream-toggle"]');
    const duration = Number.isFinite(audio.duration) ? audio.duration : 0;
    if (seek) seek.disabled = !duration || !!S.streamBusyId;
    if (seek && duration) {
      seek.value = String(Math.round((audio.currentTime / duration) * 1000));
      seek.style.setProperty('--fill', (audio.currentTime / duration) * 100 + '%');
    }
    if (cur) cur.textContent = D.fmtTime(audio.currentTime || 0);
    if (total && duration) total.textContent = D.fmtTime(duration);
    if (btn) {
      btn.innerHTML = icon(audio.paused ? 'play' : 'pause');
      btn.title = audio.paused ? t('player.play') : t('player.pause');
      btn.setAttribute('aria-label', btn.title);
      renderIcons(btn);
    }
    document.querySelectorAll('button[data-act="dl-listen"]').forEach((listenBtn) => {
      const active = listenBtn.dataset.id === S.streamId && !audio.paused;
      listenBtn.innerHTML = icon(active ? 'pause' : 'play');
      renderIcons(listenBtn);
    });
  }

  function paint() {
    const j = D.$('#dl-jobs'); const r = D.$('#dl-results');
    if (j) { j.innerHTML = jobsHtml(); renderIcons(j); }
    if (r) {
      r.innerHTML = streamHtml() + resultsHtml();
      renderIcons(r);
      syncStreamUi();
    }
  }

  function render() {
    const e = engineLine();
    const online = navigator.onLine;
    const dir = (D.ui.yt && D.ui.yt.dir) || '';
    host().innerHTML =
      '<header class="view-header"><div><h1>' + D.esc(t('dl.title')) + '</h1><p class="muted">' + D.esc(t('dl.subtitle')) + '</p></div>' +
      '<span class="badge ' + e.cls + '" id="dl-engine">' + D.esc(e.text) + '</span></header>' +
      (online
        ? '<section class="dl-search-panel"><div class="dl-search-line"><label class="top-search wide">' + icon('search') +
          '<input type="search" id="dl-q" data-input="dl-q" autocomplete="off" value="' + D.esc(S.q) + '" placeholder="' + D.esc(t('dl.placeholder')) + '"></label>' +
          '<button class="btn primary dl-search-submit" data-act="dl-search">' + icon('search') + '<span>' + D.esc(t('dl.search')) + '</span></button></div>' +
          '<div class="dl-discover-block"><div class="dl-discover-heading"><div><h2>' + D.esc(t('dl.discoverHeading')) + '</h2><p class="muted">' + D.esc(t('dl.discoverSubtitle')) + '</p></div></div>' +
          '<div class="dl-discover-grid"><button class="discover-action" data-act="dl-global-discover"><span class="discover-action-icon">' + icon('globe') + '</span><span class="discover-action-copy"><strong>' + D.esc(t('dl.globalDiscover')) + '</strong><small>' + D.esc(t('dl.globalDiscoverHint')) + '</small></span><span class="discover-action-arrow">' + icon('next') + '</span></button>' +
          '<button class="discover-action" data-act="yt-account-discover"><span class="discover-action-icon">' + icon('star') + '</span><span class="discover-action-copy"><strong>' + D.esc(t('dl.personalDiscover')) + '</strong><small>' + D.esc(t('dl.personalDiscoverHint')) + '</small></span><span class="discover-action-arrow">' + icon('next') + '</span></button>' +
          '<button class="discover-action" data-act="yt-account-likes"><span class="discover-action-icon">' + icon('heart') + '</span><span class="discover-action-copy"><strong>' + D.esc(t('dl.myLikes')) + '</strong><small>' + D.esc(t('dl.myLikesHint')) + '</small></span><span class="discover-action-arrow">' + icon('next') + '</span></button></div></div></section>'
        : D.emptyBox('wifi', t('dl.offlineTitle'), t('dl.offlineText'))) +
      '<div id="dl-jobs"></div><div id="dl-results"></div>' +
      '<div class="src-card"><div><strong>' + D.esc(t('dl.folder')) + '</strong><p class="muted mono wrap">' + D.esc(dir || '—') + '</p></div>' +
      '<div class="btn-row"><button class="btn small" data-act="dl-pick-dir">' + icon('folder') + '<span>' + D.esc(t('dl.changeFolder')) + '</span></button>' +
      '<button class="btn small" data-act="dl-open-dir">' + D.esc(t('dl.openFolder')) + '</button></div></div>' +
      '<p class="muted small-note">' + D.esc(t('dl.note')) + '</p>';
    renderIcons(host());
    if (online) paint(); else { const j = D.$('#dl-jobs'); if (j) { j.innerHTML = jobsHtml(); renderIcons(j); } }
  }
  D.views.download = { render, stopForWorkspace };

  D.inputs['dl-q'] = (el) => { S.q = el.value; };
  D.inputs['stream-seek'] = (el) => {
    if (S.streamAudio && Number.isFinite(S.streamAudio.duration) && S.streamAudio.duration > 0) {
      S.streamAudio.currentTime = (Number(el.value) / 1000) * S.streamAudio.duration;
      const cur = D.$('#stream-current'); if (cur) cur.textContent = D.fmtTime(S.streamAudio.currentTime);
    }
  };
  D.inputs['stream-volume'] = (el) => { if (S.streamAudio) S.streamAudio.volume = Math.max(0, Math.min(1, Number(el.value) / 100)); el.style.setProperty('--fill', el.value + '%'); };

  async function search() {
    const q = S.q.trim();
    if (!q || S.loading) return;
    stopStream();
    const requestId = ++S.searchRequestId;
    S.discoverRequestId++;
    S.visibleCount = 20; S.loading = true; S.error = null; S.detail = ''; S.results = []; S.resultLabel = '';
    paint();
    let r;
    try { r = await window.dokitify.yt.search(q, requestId); } catch (e) { r = { error: 'generic' }; }
    if (requestId !== S.searchRequestId) return;
    S.loading = false;
    if (r.error && !(S.results && S.results.length)) { S.error = r.error === 'no-engine' ? 'no-engine' : r.error; S.detail = r.detail || ''; S.results = null; }
    else { S.results = r.items || S.results || []; S.visibleCount = 20; S.error = null; }
    paint();
  }

  function stopStream() {
    S.streamToken++;
    const oldAudio = S.streamAudio;
    // Detach first so late media events from the old stream cannot mutate the new UI.
    S.streamAudio = null;
    if (oldAudio) {
      try { oldAudio.pause(); oldAudio.removeAttribute('src'); oldAudio.load(); } catch (e) { /* ignore */ }
    }
    S.streamId = ''; S.streamTitle = ''; S.streamThumb = ''; S.streamBusyId = ''; S.streamBuffering = false;
  }

  function stopForWorkspace() {
    stopStream();
    S.searchRequestId++;
    S.discoverRequestId++;
    S.loading = false;
    S.results = null;
    S.error = null;
    S.detail = '';
    S.resultLabel = '';
    S.visibleCount = 20;
    S.jobs.clear();
    if (D.ui.view === 'download') paint();
  }

  async function loadYouTubeList(method, labelKey) {
    if (!D.ui.youtubeAccount || !D.ui.youtubeAccount.connected) { D.toast(t('dl.accountConnectFirst'), 'error'); return; }
    stopStream();
    S.searchRequestId++;
    const requestId = ++S.discoverRequestId;
    S.loading = true; S.error = null; S.results = []; S.resultLabel = labelKey; paint();
    let result;
    try { result = await window.dokitify.youtubeAccount[method](); }
    catch (e) { result = { error: 'youtube-account-error' }; }
    if (requestId !== S.discoverRequestId) return;
    S.loading = false;
    if (result && result.error) {
      S.results = null; S.error = 'youtube-account-error'; S.detail = result.detail || result.error;
      if (result.error === 'youtube-not-connected') D.toast(t('dl.accountConnectFirst'), 'error');
    } else { S.results = result.items || []; S.error = null; S.detail = ''; S.visibleCount = 20; }
    paint();
  }
  D.actions['yt-account-likes'] = () => loadYouTubeList('likes', 'dl.likedResults');
  D.actions['yt-account-discover'] = async () => {
    if (!D.ui.youtubeAccount || !D.ui.youtubeAccount.connected) { D.toast(t('dl.accountConnectFirst'), 'error'); return; }
    stopStream(); S.searchRequestId++;
    const requestId = ++S.discoverRequestId;
    S.loading = true; S.error = null; S.results = []; S.resultLabel = 'dl.personalResults'; paint();
    let result;
    try { result = await window.dokitify.youtubeAccount.discover(); }
    catch (e) { result = { error: 'youtube-account-error' }; }
    if (requestId !== S.discoverRequestId) return;
    S.loading = false;
    if (result && result.error) {
      S.results = null; S.error = 'youtube-account-error'; S.detail = result.detail || result.error;
      if (result.error === 'youtube-not-connected') D.toast(t('dl.accountConnectFirst'), 'error');
    } else {
      const unique = new Map();
      [...(result.liked || []), ...(result.newFromSubscriptions || [])].forEach((item) => { if (item && item.id && !unique.has(item.id)) unique.set(item.id, item); });
      S.results = Array.from(unique.values()); S.error = null; S.detail = ''; S.visibleCount = 20;
    }
    paint();
  };
  D.actions['dl-global-discover'] = async () => {
    if (S.loading) return;
    stopStream();
    const requestId = ++S.discoverRequestId;
    S.searchRequestId++;
    S.loading = true; S.error = null; S.detail = ''; S.results = []; S.resultLabel = 'dl.globalResults'; S.visibleCount = 20; paint();
    let result;
    try { result = await window.dokitify.yt.globalDiscover(requestId); }
    catch (e) { result = { error: 'generic' }; }
    if (requestId !== S.discoverRequestId) return;
    S.loading = false;
    if (result && result.error && !(S.results && S.results.length)) { S.results = null; S.error = result.error; S.detail = result.detail || ''; }
    else { S.results = result.items || S.results || []; S.visibleCount = 20; S.error = null; }
    paint();
  };

  D.actions['dl-listen'] = async (el) => {
    const id = el.dataset.id;
    const item = (S.results || []).find((r) => r.id === id);
    if (!item) return;
    if (S.streamId === id && S.streamAudio) {
      if (S.streamAudio.paused) S.streamAudio.play().catch(() => D.toast(t('dl.streamResumeError'), 'error'));
      else S.streamAudio.pause();
      paint(); return;
    }
    stopStream();
    if (D.engine.isPlaying()) D.engine.toggle(); // pause the library player while previewing
    const token = S.streamToken;
    S.streamBusyId = id; S.streamBuffering = true; S.streamTitle = item.title; S.streamThumb = item.thumb || ''; paint();
    let result;
    try { result = await window.dokitify.yt.stream(id); } catch (e) { result = { error: 'generic' }; }
    if (token !== S.streamToken) return;
    if (!result || result.error || !result.url) {
      S.streamBusyId = ''; S.streamBuffering = false; S.streamTitle = ''; S.streamThumb = '';
      D.toast(t('dl.streamError'), 'error'); paint(); return;
    }
    const audio = new Audio();
    audio.controls = false; audio.preload = 'metadata'; audio.volume = Number(D.$('#stream-volume')?.value || 80) / 100;
    audio.addEventListener('loadstart', () => { if (S.streamAudio !== audio) return; S.streamBuffering = true; syncStreamUi(); });
    audio.addEventListener('waiting', () => { if (S.streamAudio !== audio) return; S.streamBuffering = true; syncStreamUi(); });
    audio.addEventListener('stalled', () => { if (S.streamAudio !== audio) return; S.streamBuffering = true; syncStreamUi(); });
    audio.addEventListener('canplay', () => { if (S.streamAudio !== audio) return; S.streamBuffering = false; syncStreamUi(); });
    audio.addEventListener('loadeddata', () => { if (S.streamAudio === audio && audio.readyState >= 2) { S.streamBuffering = false; syncStreamUi(); } });
    audio.addEventListener('progress', () => { if (S.streamAudio === audio && audio.readyState >= 3) { S.streamBuffering = false; syncStreamUi(); } });
    audio.addEventListener('playing', () => { if (S.streamAudio !== audio) return; S.streamBuffering = false; syncStreamUi(); });
    audio.addEventListener('seeked', () => { if (S.streamAudio !== audio) return; S.streamBuffering = false; syncStreamUi(); });
    audio.addEventListener('loadedmetadata', () => { if (S.streamAudio === audio) syncStreamUi(); });
    audio.addEventListener('timeupdate', () => { if (S.streamAudio === audio) syncStreamUi(); });
    audio.addEventListener('play', () => { if (S.streamAudio === audio) syncStreamUi(); });
    audio.addEventListener('pause', () => { if (S.streamAudio === audio) syncStreamUi(); });
    audio.addEventListener('ended', () => { if (S.streamAudio !== audio) return; stopStream(); paint(); });
    audio.addEventListener('error', () => { if (S.streamAudio === audio) { D.toast(t('dl.streamError'), 'error'); stopStream(); paint(); } });
    S.streamBusyId = ''; S.streamAudio = audio; S.streamId = id; S.streamBuffering = true;
    audio.src = result.url;
    paint();
    try { await audio.play(); }
    catch (e) { if (S.streamAudio !== audio) return; S.streamBuffering = false; D.toast(t('dl.streamResumeError'), 'info'); paint(); }
    if (S.streamAudio === audio) syncStreamUi();
  };
  D.actions['dl-stream-toggle'] = () => {
    if (!S.streamAudio) return;
    if (S.streamAudio.paused) S.streamAudio.play().catch(() => D.toast(t('dl.streamResumeError'), 'error'));
    else S.streamAudio.pause();
    syncStreamUi();
  };
  D.actions['dl-stream-stop'] = () => { stopStream(); paint(); };
  D.actions['dl-more'] = () => { S.visibleCount = Math.min((S.results || []).length, S.visibleCount + 20); paint(); };
  D.actions['dl-search'] = search;
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && e.target && e.target.id === 'dl-q') { e.preventDefault(); search(); }
  });

  function start(item) {
    if (!item || (S.jobs.get(item.id) && ACTIVE.has(S.jobs.get(item.id).status))) return;
    S.jobs.set(item.id, { id: item.id, title: item.title, thumb: item.thumb, status: 'queued', percent: 0 });
    window.dokitify.yt.download({ id: item.id, title: item.title }).then((r) => {
      if (r && r.error) { const j = S.jobs.get(item.id); if (j) { j.status = 'error'; j.error = 'generic'; } paint(); }
    }).catch(() => {});
  }
  const byId = (id) => (S.results || []).find((r) => r.id === id) || S.jobs.get(id);
  D.actions['dl-get'] = (el) => { start(byId(el.dataset.id)); paint(); };
  D.actions['dl-retry'] = (el) => { const j = S.jobs.get(el.dataset.id); if (j) { S.jobs.delete(j.id); start(j); paint(); } };
  D.actions['dl-all'] = () => { (S.results || []).filter((r) => !inLibrary(r.id)).forEach(start); paint(); };
  D.actions['dl-cancel'] = (el) => { window.dokitify.yt.cancel(el.dataset.id).catch(() => {}); };
  D.actions['dl-clear'] = () => { Array.from(S.jobs.entries()).forEach(([id, j]) => { if (!ACTIVE.has(j.status)) S.jobs.delete(id); }); paint(); };
  D.actions['dl-pick-dir'] = async () => { try { D.ui.yt = await window.dokitify.yt.pickDir(); } catch (e) { /* ignore */ } D.emit('yt:status'); if (D.ui.view === 'download') render(); };
  D.actions['dl-open-dir'] = () => { window.dokitify.yt.openDir().catch(() => {}); };

  const repaint = D.debounce(() => { if (D.ui.view === 'download') paint(); }, 200);
  const incrementalPaint = D.debounce(() => { if (D.ui.view === 'download') paint(); }, 90);
  window.dokitify.yt.onSearchResult((ev) => {
    if (!ev || ev.requestId !== S.searchRequestId || !S.loading || !ev.item || !ev.item.id) return;
    if (!S.results) S.results = [];
    if (!S.results.some((item) => item.id === ev.item.id)) { S.results.push(ev.item); incrementalPaint(); }
  });
  window.dokitify.yt.onDiscoverResult((ev) => {
    if (!ev || ev.requestId !== S.discoverRequestId || !S.loading || !ev.item || !ev.item.id) return;
    if (!S.results) S.results = [];
    if (!S.results.some((item) => item.id === ev.item.id)) { S.results.push(ev.item); incrementalPaint(); }
  });
  window.dokitify.yt.onJob((ev) => {
    const j = S.jobs.get(ev.id) || { id: ev.id, title: ev.title || ev.id, thumb: 'https://i.ytimg.com/vi/' + ev.id + '/mqdefault.jpg' };
    Object.assign(j, ev); S.jobs.set(ev.id, j);
    if (ev.status === 'done') D.toast(t('dl.doneToast', { v: j.title }));
    else if (ev.status === 'error') D.toast(t('dl.err_' + (ev.error || 'generic')), 'error');
    repaint();
  });
  D.on('yt:status', () => {
    const el = D.$('#dl-engine');
    if (D.ui.view === 'download' && el) { const e = engineLine(); el.className = 'badge ' + e.cls; el.textContent = e.text; }
    if (D.ui.view === 'settings' && D.views.settings.paintEngine) D.views.settings.paintEngine();
  });
  D.on('library', D.debounce(() => { if (D.ui.view === 'download') paint(); }, 250));
  // Starting the library player pauses an active preview.
  D.on('eng:state', () => {
    if (S.streamAudio && !S.streamAudio.paused && D.engine.isPlaying()) { S.streamAudio.pause(); syncStreamUi(); }
  });
  const redraw = () => { if (D.ui.view === 'download') render(); };
  window.addEventListener('online', redraw);
  window.addEventListener('offline', redraw);
})();
