'use strict';

(function () {
  const host = () => D.$('[data-view="details"]');
  const cur = () => D.songById(D.ui.detailsId);

  function field(id, label, value, extra) {
    return '<div class="field"><label class="field-label" for="' + id + '">' + D.esc(label) + '</label>' +
      '<input class="input" id="' + id + '" value="' + D.esc(value == null ? '' : value) + '" ' + (extra || '') + '></div>';
  }
  const infoRow = (k, v) => '<div class="kv-row"><span class="muted">' + D.esc(t(k)) + '</span><span class="wrap">' + D.esc(v) + '</span></div>';

  function commentsHtml(s) {
    const list = D.commentsOf(s.id);
    return '<div class="card"><div class="card-head"><h2>' + D.esc(t('details.comments')) + '</h2></div>' +
      (list.length ? '<div class="comments">' + list.map((c) =>
        '<div class="comment"><p>' + D.esc(c.text) + '</p><div class="comment-meta muted"><span>' + D.esc(D.fmtDate(c.createdAt)) + '</span>' +
        '<span><button class="link" data-act="comment-edit" data-cid="' + c.id + '">' + D.esc(t('common.edit')) + '</button>' +
        '<button class="link danger" data-act="comment-delete" data-cid="' + c.id + '">' + D.esc(t('common.delete')) + '</button></span></div></div>').join('') + '</div>'
        : '<p class="muted">' + D.esc(t('details.noComments')) + '</p>') +
      '<textarea class="input" id="comment-new" rows="2" maxlength="1000" placeholder="' + D.esc(t('details.commentPlaceholder')) + '"></textarea>' +
      '<div class="btn-row"><button class="btn small primary" data-act="comment-add">' + D.esc(t('details.addComment')) + '</button></div></div>';
  }

  function lyricsCard(s) {
    const l = D.getLyrics(s.id);
    const job = D.ui.lyricsJob;
    const busy = !!job;
    return '<div class="card"><div class="card-head"><h2>' + D.esc(t('details.lyrics')) + '</h2>' +
      (l && l.auto ? '<span class="badge">' + D.esc(t('lyrics.auto')) + '</span>' : '') + '</div>' +
      '<p class="muted small-note">' + D.esc(t('lyrics.note')) + '</p>' +
      '<textarea class="input lyrics-edit" id="lyrics-text" rows="8" placeholder="' + D.esc(t('lyrics.placeholder')) + '">' + D.esc(l ? l.text : '') + '</textarea>' +
      '<div class="btn-row"><button class="btn small primary" data-act="lyrics-save">' + D.esc(t('common.save')) + '</button>' +
      '<button class="btn small" data-act="lyrics-run"' + (busy ? ' disabled' : '') + '>' + icon('mic') + '<span>' + D.esc(t('lyrics.recognize')) + '</span></button>' +
      (busy ? '<button class="btn small" data-act="lyrics-cancel">' + D.esc(t('common.cancel')) + '</button>' : '') +
      (l ? '<button class="btn small danger" data-act="lyrics-clear">' + D.esc(t('lyrics.clear')) + '</button>' : '') +
      '</div><div class="muted small-note" id="lyrics-status"></div></div>';
  }

  function render() {
    const s = cur();
    if (!s) { D.show(D.ui.lastMain || 'library'); return; }
    const st = D.stats.get(s.id);
    host().innerHTML =
      '<header class="view-header"><div class="pl-title"><button class="icon-btn" data-act="details-back" title="' + D.esc(t('common.back')) + '">' + icon('back') + '</button>' +
      '<div><h1>' + D.esc(s.title) + '</h1><p class="muted">' + D.esc(D.artistName(s)) + '</p></div></div>' +
      '<div class="btn-row"><button class="btn primary" data-act="details-play">' + icon('play') + '<span>' + D.esc(t('common.play')) + '</span></button>' +
      '<button class="btn" data-act="details-queue">' + icon('list') + '<span>' + D.esc(t('menu.addQueue')) + '</span></button>' +
      '<button class="btn" data-act="details-playlist">' + icon('plus') + '<span>' + D.esc(t('menu.addPlaylist')) + '</span></button>' +
      '<button class="icon-btn fill-icon ' + (D.isFav(s.id) ? 'on' : '') + '" data-act="details-fav" title="' + D.esc(t('common.favorite')) + '">' + icon('heart') + '</button></div></header>' +
      '<div class="details-grid"><div class="details-col">' +
      '<div class="card"><div class="card-head"><h2>' + D.esc(t('details.edit')) + '</h2></div>' +
      '<div class="edit-top">' + '<div class="cover-edit">' + D.coverHtml(s, 'xl') + '<button class="btn small" data-act="details-cover">' + D.esc(t('details.changeCover')) + '</button></div>' +
      '<div class="edit-fields">' + field('f-title', t('details.title'), s.title, 'maxlength="200"') + field('f-artist', t('details.artist'), s.artist, 'maxlength="200"') +
      field('f-album', t('details.album'), s.album, 'maxlength="200"') + '</div></div>' +
      '<div class="field-row">' + field('f-genre', t('details.genre'), s.genre, 'maxlength="80"') + field('f-year', t('details.year'), s.year || '', 'inputmode="numeric" maxlength="4"') +
      field('f-mood', t('details.mood'), s.mood, 'maxlength="60" placeholder="' + D.esc(t('details.moodHint')) + '"') + '</div>' +
      field('f-tags', t('details.tags'), s.tags.join(', '), 'placeholder="' + D.esc(t('details.tagsHint')) + '"') +
      '<div class="btn-row"><button class="btn primary" data-act="details-save">' + icon('check') + '<span>' + D.esc(t('common.save')) + '</span></button></div></div>' +
      commentsHtml(s) + '</div><div class="details-col">' +
      '<div class="card"><div class="card-head"><h2>' + D.esc(t('details.stats')) + '</h2></div><div class="kv">' +
      infoRow('details.plays', String(st.plays)) + infoRow('details.listened', D.fmtHM(st.seconds)) +
      infoRow('details.lastPlayed', st.last ? D.fmtDate(st.last) : '—') + '</div></div>' +
      lyricsCard(s) +
      '<div class="card"><div class="card-head"><h2>' + D.esc(t('details.file')) + '</h2></div><div class="kv">' +
      infoRow('tech.format', s.format) + infoRow('tech.duration', D.fmtTime(s.duration)) + infoRow('tech.bitrate', s.bitrate ? s.bitrate + ' kbps' : '—') +
      infoRow('tech.sampleRate', s.sampleRate ? s.sampleRate / 1000 + ' kHz' : '—') + infoRow('tech.channels', s.channels || '—') +
      infoRow('details.path', s.path) + infoRow('details.added', s.addedAt ? D.fmtDate(s.addedAt) : '—') + '</div>' +
      '<div class="btn-row"><button class="btn small danger" data-act="details-remove">' + icon('trash') + '<span>' + D.esc(t('menu.removeLibrary')) + '</span></button></div></div>' +
      '</div></div>';
    renderIcons(host());
    D.hydrate(host());
    D.updateLyricsStatus();
  }
  D.views.details = { render };

  const val = (id) => D.$('#' + id, host()).value.trim();
  const A = D.actions;

  A['details-back'] = () => D.show(D.ui.lastMain || 'library');
  A['details-play'] = () => D.engine.playList([D.ui.detailsId], 0);
  A['details-queue'] = () => { D.engine.add([D.ui.detailsId], false); D.toast(t('menu.queued')); };
  A['details-playlist'] = () => D.addToPlaylistFlow([D.ui.detailsId]);
  A['details-fav'] = () => { D.toggleFav(D.ui.detailsId); render(); };
  A['details-remove'] = async () => {
    const id = D.ui.detailsId;
    await D.removeFromLibraryFlow([id]);
    if (!D.songById(id)) D.show(D.ui.lastMain || 'library');
  };
  A['details-save'] = () => {
    const s = cur();
    if (!s) return;
    const title = val('f-title');
    const yearRaw = val('f-year');
    const year = /^\d{4}$/.test(yearRaw) ? Number(yearRaw) : null;
    const tags = Array.from(new Set(val('f-tags').split(',').map((x) => x.trim()).filter(Boolean))).slice(0, 30);
    D.updateSong(s.id, {
      title: title || s.title, artist: val('f-artist'), album: val('f-album'), genre: val('f-genre'),
      mood: val('f-mood'), year, tags
    });
    D.toast(t('details.saved'));
    render();
  };
  A['details-cover'] = async () => {
    const r = await window.dokitify.artworkPick();
    if (!r) return;
    if (r.error) { D.toast(t(r.error === 'too-big' ? 'common.imgTooBig' : 'common.imgFormat'), 'error'); return; }
    D.updateSong(D.ui.detailsId, { cover: r.name });
    render();
  };

  A['comment-add'] = () => {
    const el = D.$('#comment-new', host());
    const text = el.value.trim();
    if (!text) return;
    D.addComment(D.ui.detailsId, text);
    render();
  };
  A['comment-edit'] = async (el) => {
    const c = D.commentsOf(D.ui.detailsId).find((x) => x.id === el.dataset.cid);
    if (!c) return;
    const r = await D.dialog({
      title: t('common.edit'),
      html: '<textarea class="input" id="c-edit" rows="4" maxlength="1000">' + D.esc(c.text) + '</textarea>',
      buttons: [{ id: 'cancel', label: t('common.cancel') }, { id: 'ok', label: t('common.save'), primary: true }],
      enterSubmits: false,
      collect: (m) => m.querySelector('#c-edit').value.trim()
    });
    if (r.id === 'ok' && r.data) { D.editComment(D.ui.detailsId, c.id, r.data); render(); }
  };
  A['comment-delete'] = async (el) => {
    if (await D.confirm(t('details.deleteCommentConfirm'), { danger: true, ok: t('common.delete') })) {
      D.deleteComment(D.ui.detailsId, el.dataset.cid);
      render();
    }
  };

  // ---------- Lyrics ----------
  A['lyrics-save'] = () => {
    D.setLyrics(D.ui.detailsId, D.$('#lyrics-text', host()).value.trim(), false);
    D.emit('lyrics');
    D.toast(t('details.saved'));
    render();
  };
  A['lyrics-clear'] = async () => {
    if (await D.confirm(t('lyrics.clearConfirm'), { danger: true, ok: t('common.delete') })) {
      D.setLyrics(D.ui.detailsId, '', false);
      D.emit('lyrics');
      render();
    }
  };
  A['lyrics-cancel'] = () => window.dokitify.lyricsCancel();

  D.updateLyricsStatus = () => {
    const el = D.$('#lyrics-status');
    const job = D.ui.lyricsJob;
    if (!el) return;
    if (!job || job.songId !== D.ui.detailsId) { el.textContent = job ? t('lyrics.busyOther') : ''; return; }
    el.textContent = job.phase === 'prepare' ? t('lyrics.preparing') : t('lyrics.recognizing', { n: job.pct || 0 });
  };

  function toWav16kMono(buffer) {
    const n = buffer.length;
    const mono = new Float32Array(n);
    for (let c = 0; c < buffer.numberOfChannels; c++) {
      const data = buffer.getChannelData(c);
      for (let i = 0; i < n; i++) mono[i] += data[i] / buffer.numberOfChannels;
    }
    const out = new ArrayBuffer(44 + n * 2);
    const v = new DataView(out);
    const w = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
    w(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); w(8, 'WAVE'); w(12, 'fmt ');
    v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
    v.setUint32(24, 16000, true); v.setUint32(28, 32000, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
    w(36, 'data'); v.setUint32(40, n * 2, true);
    for (let i = 0; i < n; i++) {
      const x = Math.max(-1, Math.min(1, mono[i]));
      v.setInt16(44 + i * 2, x < 0 ? x * 0x8000 : x * 0x7fff, true);
    }
    return new Uint8Array(out);
  }

  A['lyrics-run'] = async () => {
    const s = cur();
    const w = D.settings.whisper;
    if (!s || D.ui.lyricsJob) return;
    if (!w.exe || !w.model) {
      D.toast(t('lyrics.notConfigured'), 'error');
      D.show('settings');
      return;
    }
    D.ui.lyricsJob = { songId: s.id, phase: 'prepare', pct: 0 };
    render();
    try {
      const bytes = await window.dokitify.readFile(s.path);
      const ab = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
      const off = new OfflineAudioContext(1, 16000, 16000);
      const decoded = await off.decodeAudioData(ab);
      const wav = toWav16kMono(decoded);
      D.ui.lyricsJob.phase = 'run';
      D.updateLyricsStatus();
      const res = await window.dokitify.lyricsRun({ wav, exe: w.exe, model: w.model });
      if (res.cancelled) D.toast(t('lyrics.cancelled'));
      else if (res.error) D.toast(t('lyrics.err_' + res.error) || t('lyrics.err_failed'), 'error');
      else if (!res.text) D.toast(t('lyrics.empty'), 'error');
      else {
        D.setLyrics(s.id, res.text, true);
        D.emit('lyrics');
        D.toast(t('lyrics.done'));
      }
    } catch (e) {
      console.error(e);
      D.toast(t('lyrics.err_failed'), 'error');
    }
    D.ui.lyricsJob = null;
    if (D.ui.view === 'details') render();
  };

  window.dokitify.onLyricsProgress((pct) => {
    if (D.ui.lyricsJob) { D.ui.lyricsJob.pct = pct; D.updateLyricsStatus(); }
  });
})();
