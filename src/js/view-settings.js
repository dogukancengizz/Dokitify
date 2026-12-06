'use strict';

(function () {
  const host = () => D.$('[data-view="settings"]');
  const E = D.engine;
  D.outputs = [];

  function prepareWorkspaceSwitch() {
    // Stop both playback systems: the library player (two-deck engine) and YouTube preview.
    E.resetForWorkspace();
    if (D.views.download && D.views.download.stopForWorkspace) D.views.download.stopForWorkspace();
    D.saveNow(true);
  }

  D.outputLabel = () => {
    const id = D.settings.outputDevice;
    if (!id || id === 'default') return t('settings.outDefault');
    const o = D.outputs.find((d) => d.deviceId === id);
    return o ? o.label : id;
  };

  D.loadOutputs = async () => {
    try {
      const all = await navigator.mediaDevices.enumerateDevices();
      let n = 0;
      D.outputs = all.filter((d) => d.kind === 'audiooutput' && d.deviceId !== 'default' && d.deviceId !== 'communications')
        .map((d) => ({ deviceId: d.deviceId, label: d.label || t('settings.outDevice', { n: ++n }) }));
    } catch (e) { D.outputs = []; }
  };

  const toggle = (id, label, desc, checked, change) =>
    '<div class="row"><div class="row-text"><strong>' + D.esc(label) + '</strong>' + (desc ? '<span class="muted">' + D.esc(desc) + '</span>' : '') +
    '</div><label class="switch"><input type="checkbox" id="' + id + '" data-change="' + change + '"' + (checked ? ' checked' : '') + '><span class="slider"></span></label></div>';

  const card = (title, body, badge) =>
    '<section class="card"><div class="card-head"><h2>' + D.esc(title) + '</h2>' + (badge ? '<span class="badge">' + D.esc(badge) + '</span>' : '') + '</div>' + body + '</section>';

  function eqCard() {
    const s = D.settings;
    const presets = Object.keys(D.EQ_PRESETS).concat(s.eq.preset === 'custom' ? ['custom'] : []);
    const labels = ['31', '62', '125', '250', '500', '1k', '2k', '4k', '8k', '16k'];
    return card(t('settings.eq'),
      toggle('eq-enabled', t('settings.eqEnable'), t('settings.eqDesc'), s.eq.enabled, 'eq-enabled') +
      '<div class="row"><div class="row-text"><strong>' + D.esc(t('settings.eqPreset')) + '</strong></div>' +
      '<select class="select" data-change="eq-preset">' + presets.map((k) => '<option value="' + k + '"' + (k === s.eq.preset ? ' selected' : '') + '>' + D.esc(t('settings.eqPreset_' + k)) + '</option>').join('') + '</select></div>' +
      '<div class="eq">' + labels.map((l, i) =>
        '<div class="eq-band"><span class="eq-val" id="eq-v' + i + '">' + (s.eq.bands[i] > 0 ? '+' : '') + s.eq.bands[i] + '</span>' +
        '<div class="eq-track"><input class="range eq-range" type="range" min="-12" max="12" step="1" value="' + s.eq.bands[i] + '" data-input="eq-band" data-i="' + i + '" aria-label="' + l + ' Hz"></div>' +
        '<span class="muted eq-label">' + l + '</span></div>').join('') + '</div>' +
      '<div class="row"><div class="row-text"><strong>' + D.esc(t('settings.preamp')) + '</strong></div>' +
      '<div class="inline-range"><input class="range" type="range" min="-12" max="12" step="1" value="' + s.eq.preamp + '" data-input="eq-preamp"><span class="mono" id="preamp-v">' + s.eq.preamp + ' dB</span></div></div>');
  }

  const BROWSER_NAMES = { chrome: 'Chrome', edge: 'Edge', firefox: 'Firefox', brave: 'Brave', opera: 'Opera', vivaldi: 'Vivaldi', chromium: 'Chromium', safari: 'Safari' };
  function ytBody() {
    const e = D.ui.yt || { state: 'init', auto: true, channel: 'stable', cookies: '', dir: '', version: '', lastCheck: 0 };
    const stateBadge = e.state === 'available' ? '<span class="badge warn">' + D.esc(t('settings.ytAvailable')) + '</span>'
      : e.state === 'ready' ? '<span class="badge ok">' + D.esc(t('settings.ytReady')) + '</span>'
      : e.state === 'updating' ? '<span class="badge">' + D.esc(t('dl.engineUpdating', { n: Math.round((e.progress || 0) * 100) })) + '</span>'
      : e.state === 'missing' ? '<span class="badge warn">' + D.esc(t('settings.ytMissing')) + '</span>' : '<span class="badge">…</span>';
    const seg = (act, cur, opts) => '<div class="segmented">' + opts.map((o) =>
      '<button class="' + (cur === o[0] ? 'active' : '') + '" data-act="' + act + '" data-v="' + o[0] + '">' + D.esc(o[1]) + '</button>').join('') + '</div>';
    return '<p class="muted">' + D.esc(t('settings.ytDesc')) + '</p>' +
      '<div class="row"><div class="row-text"><strong>yt-dlp ' + D.esc(e.version || '—') + '</strong><span class="muted">' +
      D.esc(e.lastCheck ? t('settings.ytChecked', { v: D.fmtDate ? D.fmtDate(e.lastCheck) : new Date(e.lastCheck).toLocaleString('en-US') }) : t('settings.ytNever')) +
      (e.error && e.state !== 'updating' ? ' · ' + D.esc(t('settings.ytLastError')) : '') + '</span></div>' + stateBadge +
      '<button class="btn small" data-act="yt-check"' + (navigator.onLine && e.state !== 'updating' ? '' : ' disabled') + '>' + icon('download') + '<span>' + D.esc(t('settings.ytCheck')) + '</span></button></div>' +
      (e.state === 'available' ? '<div class="note-box warning"><strong>' + D.esc(t('settings.ytAvailableDesc')) + '</strong><div class="btn-row"><button class="btn small primary" data-act="yt-install">' + icon('download') + '<span>' + D.esc(t('settings.ytInstall')) + '</span></button></div></div>' : '') +
      toggle('yt-auto', t('settings.ytAuto'), t('settings.ytAutoDesc'), e.auto !== false, 'yt-auto') +
      '<div class="row"><div class="row-text"><strong>' + D.esc(t('settings.ytChannel')) + '</strong><span class="muted">' + D.esc(t('settings.ytChannelDesc')) + '</span></div>' +
      seg('yt-channel', e.channel, [['stable', t('settings.ytStable')], ['nightly', t('settings.ytNightly')]]) + '</div>' +
      '<div class="row"><div class="row-text"><strong>' + D.esc(t('settings.ytCookies')) + '</strong><span class="muted">' + D.esc(t('settings.ytCookiesDesc')) + '</span></div>' +
      '<select class="select" data-change="yt-cookies"><option value=""' + (!e.cookies ? ' selected' : '') + '>' + D.esc(t('settings.ytNoCookies')) + '</option>' +
      Object.keys(BROWSER_NAMES).map((k) => '<option value="' + k + '"' + (e.cookies === k ? ' selected' : '') + '>' + BROWSER_NAMES[k] + '</option>').join('') + '</select></div>' +
      '<div class="row"><div class="row-text"><strong>' + D.esc(t('dl.folder')) + '</strong><span class="muted mono wrap">' + D.esc(e.dir || '—') + '</span></div>' +
      '<div class="btn-row"><button class="btn small" data-act="dl-pick-dir">' + icon('folder') + '<span>' + D.esc(t('dl.changeFolder')) + '</span></button>' +
      '<button class="btn small" data-act="dl-open-dir">' + D.esc(t('dl.openFolder')) + '</button></div></div>' +
      '<p class="note-box">' + D.esc(t('settings.ytNote')) + '</p>';
  }

  function render() {
    const s = D.settings;
    const u = D.db.user;
    const dStatus = D.ui.discordStatus || (s.discord.enabled ? 'connecting' : 'off');
    let html = '<header class="view-header"><h1>' + D.esc(t('settings.title')) + '</h1></header><div class="settings-list">';

    const seg = (act, cur, opts) => '<div class="segmented">' + opts.map((o) =>
      '<button class="' + (String(cur) === String(o[0]) ? 'active' : '') + '" data-act="' + act + '" data-v="' + o[0] + '">' + D.esc(t(o[1])) + '</button>').join('') + '</div>';
    const rowOf = (title, desc, control) => '<div class="row"><div class="row-text"><strong>' + D.esc(title) + '</strong>' +
      (desc ? '<span class="muted">' + D.esc(desc) + '</span>' : '') + '</div>' + control + '</div>';
    html += card(t('settings.appearance'),
      '<div class="row"><div class="row-text"><strong>' + D.esc(t('settings.theme')) + '</strong><span class="muted">' + D.esc(t('settings.themeDesc')) + '</span></div>' +
      '<div class="segmented"><button class="' + (s.theme === 'dark' ? 'active' : '') + '" data-act="set-theme" data-v="dark">' + icon('moon') + '<span>' + D.esc(t('theme.dark')) + '</span></button>' +
      '<button class="' + (s.theme === 'light' ? 'active' : '') + '" data-act="set-theme" data-v="light">' + icon('sun') + '<span>' + D.esc(t('theme.light')) + '</span></button></div></div>' +
      rowOf(t('settings.contrast'), t('settings.contrastDesc'), seg('set-contrast', s.contrast, [['standard', 'settings.contrastStandard'], ['high', 'settings.contrastHigh']])) +
      rowOf(t('settings.textSize'), t('settings.textSizeDesc'), '<select class="select" data-change="text-size">' + [90, 100, 110, 125].map((v) =>
        '<option value="' + v + '"' + (Number(s.textSize) === v ? ' selected' : '') + '>' + v + '%</option>').join('') + '</select>') +
      rowOf(t('settings.density'), t('settings.densityDesc'), seg('set-density', s.density, [['comfortable', 'settings.densityComfortable'], ['compact', 'settings.densityCompact']])) +
      rowOf(t('settings.corners'), '', seg('set-corners', s.roundCorners ? 'round' : 'sharp', [['round', 'settings.cornersRound'], ['sharp', 'settings.cornersSharp']])) +
      toggle('reduce-motion', t('settings.reduceMotion'), t('settings.reduceMotionDesc'), s.reduceMotion, 'reduce-motion') +
      toggle('sidebar-collapsed', t('settings.sidebarCompact'), t('settings.sidebarCompactDesc'), s.sidebarCollapsed, 'sidebar-collapsed') +
      '<div class="btn-row"><button class="btn small outline" data-act="reset-appearance">' + D.esc(t('settings.resetAppearance')) + '</button></div>');

    html += card(t('settings.youtube'), '<div id="yt-engine">' + ytBody() + '</div>');

    const ya = D.ui.youtubeAccount || { connected: false, channelName: '', secureStorage: false };
    html += card(t('settings.youtubeAccount'),
      '<p class="muted">' + D.esc(t('settings.youtubeAccountDesc')) + '</p>' +
      '<p class="note-box">' + D.esc(t('settings.youtubeAccountScope')) + '</p>' +
      '<div class="row"><div class="row-text"><strong>' + D.esc(ya.connected ? (ya.channelName || t('settings.youtubeConnected')) : t('settings.youtubeNotConnected')) + '</strong><span class="muted">' + D.esc(ya.connected ? t('settings.youtubeConnectedDesc') : t('settings.youtubeNotConnectedDesc')) + '</span></div>' +
      '<span class="badge ' + (ya.connected ? 'ok' : '') + '">' + D.esc(ya.connected ? t('settings.youtubeConnected') : t('settings.youtubeNotConnected')) + '</span></div>' +
      '<label class="field-label" for="youtube-client-id">' + D.esc(t('settings.youtubeClientId')) + '</label>' +
      '<input class="input" id="youtube-client-id" type="text" data-change="youtube-client-id" value="' + D.esc(s.youtubeClientId || '') + '" placeholder="000000000000-xxxxx.apps.googleusercontent.com">' +
      '<p class="muted small-note">' + D.esc(t('settings.youtubeClientIdHelp')) + '</p>' +
      '<div class="btn-row">' +
      (ya.connected ? '<button class="btn danger" data-act="youtube-disconnect">' + icon('unlink') + '<span>' + D.esc(t('settings.youtubeDisconnect')) + '</span></button>'
        : '<button class="btn primary" data-act="youtube-connect"' + (!ya.secureStorage ? ' disabled' : '') + '>' + icon('link') + '<span>' + D.esc(t('settings.youtubeConnect')) + '</span></button>') +
      '<button class="btn" data-act="open-ext" data-url="https://console.cloud.google.com/apis/credentials">' + icon('external-link') + '<span>' + D.esc(t('settings.youtubeConsole')) + '</span></button></div>' +
      (!ya.secureStorage ? '<p class="note-box warning">' + D.esc(t('settings.youtubeSecureStorage')) + '</p>' : '') +
      '<p class="muted small-note">' + D.esc(t('settings.youtubeLocalPrivacy')) + '</p>');

    html += eqCard();

    html += card(t('settings.audio'),
      toggle('normalize', t('settings.normalize'), t('settings.normalizeDesc'), s.normalize, 'normalize') +
      '<div class="row"><div class="row-text"><strong>' + D.esc(t('settings.crossfade')) + '</strong><span class="muted">' + D.esc(t('settings.crossfadeDesc')) + '</span></div>' +
      '<div class="inline-range"><input class="range" type="range" min="0" max="12" step="1" value="' + s.crossfade + '" data-input="crossfade"><span class="mono" id="crossfade-v">' + (s.crossfade ? s.crossfade + ' s' : t('common.off')) + '</span></div></div>' +
      '<div class="row"><div class="row-text"><strong>' + D.esc(t('settings.output')) + '</strong><span class="muted">' + D.esc(t('settings.outputDesc')) + '</span></div>' +
      '<select class="select" data-change="output"><option value="default"' + (s.outputDevice === 'default' ? ' selected' : '') + '>' + D.esc(t('settings.outDefault')) + '</option>' +
      D.outputs.map((o) => '<option value="' + D.esc(o.deviceId) + '"' + (o.deviceId === s.outputDevice ? ' selected' : '') + '>' + D.esc(o.label) + '</option>').join('') + '</select></div>');

    html += card(t('settings.playback'),
      '<p class="muted">' + D.esc(t('settings.playbackDesc')) + '</p>' +
      '<div class="kv"><div class="kv-row"><span>Space</span><span class="muted">' + D.esc(t('keys.playpause')) + '</span></div>' +
      '<div class="kv-row"><span>Ctrl + ← / →</span><span class="muted">' + D.esc(t('keys.prevnext')) + '</span></div>' +
      '<div class="kv-row"><span>← / →</span><span class="muted">' + D.esc(t('keys.seek')) + '</span></div>' +
      '<div class="kv-row"><span>Ctrl + 1 … 6</span><span class="muted">' + D.esc(t('keys.screens')) + '</span></div>' +
      '<div class="kv-row"><span>' + D.esc(t('keys.media')) + '</span><span class="muted">' + D.esc(t('keys.mediaDesc')) + '</span></div></div>');

    const w = s.whisper;
    html += card(t('settings.libraryS'),
      '<p class="muted">' + D.esc(t('settings.libraryDesc')) + '</p>' +
      '<div class="btn-row"><button class="btn" data-act="import-files">' + icon('file') + '<span>' + D.esc(t('library.addFiles')) + '</span></button>' +
      '<button class="btn" data-act="import-folder">' + icon('folder') + '<span>' + D.esc(t('library.addFolder')) + '</span></button>' +
      '<button class="btn" data-act="check-missing">' + icon('search') + '<span>' + D.esc(t('settings.checkMissing')) + '</span></button></div>' +
      '<h4 class="sub-title">' + D.esc(t('settings.whisper')) + '</h4><p class="muted small-note">' + D.esc(t('settings.whisperDesc')) + '</p>' +
      '<div class="row"><div class="row-text"><strong>whisper.cpp (whisper-cli.exe)</strong><span class="muted wrap">' + D.esc(w.exe || t('settings.notSet')) + '</span></div>' +
      '<button class="btn small" data-act="pick-whisper-exe">' + D.esc(t('common.choose')) + '</button></div>' +
      '<div class="row"><div class="row-text"><strong>' + D.esc(t('settings.whisperModel')) + '</strong><span class="muted wrap">' + D.esc(w.model || t('settings.notSet')) + '</span></div>' +
      '<button class="btn small" data-act="pick-whisper-model">' + D.esc(t('common.choose')) + '</button></div>');

    html += card(t('settings.profileS'),
      '<p class="muted">' + D.esc(t('settings.profileDesc')) + '</p>' +
      '<p class="muted">' + D.esc(t('settings.profileWorkspaceDesc')) + '</p>' +
      '<div class="row"><div class="row-text"><strong>' + D.esc((D.ui.profiles || []).find((p) => p.active)?.name || 'User 1') + '</strong><span class="muted">' + D.esc(t('settings.localProfileDesc')) + '</span></div>' +
      '<select class="select" data-change="workspace-switch"><option value="">' + D.esc(t('settings.profileSwitch')) + '</option>' + (D.ui.profiles || []).map((p) => '<option value="' + D.esc(p.id) + '"' + (p.active ? ' selected' : '') + '>' + D.esc(p.name) + '</option>').join('') + '</select></div>' +
      '<div class="btn-row"><button class="btn small" data-act="workspace-create">' + icon('plus') + '<span>' + D.esc(t('settings.profileCreate')) + '</span></button>' +
      '<button class="btn small" data-act="profile-edit">' + icon('edit') + '<span>' + D.esc(t('profile.edit')) + '</span></button></div>' +
      '<div class="row"><div class="row-text"><strong>' + D.esc(t('settings.currentFav')) + '</strong><span class="muted">' + D.esc(t('settings.currentFavDesc')) + '</span></div>' +
      '<select class="select" data-change="current-mode"><option value="auto"' + (s.currentFavMode === 'auto' ? ' selected' : '') + '>' + D.esc(t('settings.currentAuto')) + '</option>' +
      '<option value="manual"' + (s.currentFavMode === 'manual' ? ' selected' : '') + '>' + D.esc(t('settings.currentManual')) + '</option></select></div>' +
      '<div class="btn-row"><button class="btn small" data-act="goto" data-view="profile">' + D.esc(t('nav.profile')) + '</button></div>');

    html += card(t('settings.privacy'),
      '<p class="muted">' + D.esc(t('settings.privacyDesc')) + '</p>' +
      toggle('recs', t('settings.recs'), t('settings.recsDesc'), s.recsEnabled, 'recs') +
      toggle('discord-on', t('settings.discord'), t('settings.discordDesc'), s.discord.enabled, 'discord-on') +
      '<div class="row"><div class="row-text"><strong>' + D.esc(t('settings.discordId')) + '</strong><span class="muted">' + D.esc(t('settings.discordIdDesc')) + '</span></div>' +
      '<input class="input narrow" id="discord-id" data-change="discord-id" inputmode="numeric" maxlength="25" value="' + D.esc(s.discord.clientId) + '" placeholder="123456789012345678"></div>' +
      '<p class="muted small-note" id="discord-status">' + D.esc(t('discord.status_' + dStatus)) + '</p>' +
      '<div class="btn-row"><button class="btn small danger" data-act="clear-stats">' + icon('trash') + '<span>' + D.esc(t('settings.clearStats')) + '</span></button></div>');

    html += card(t('settings.backup'),
      '<p class="muted">' + D.esc(t('settings.backupDesc')) + '</p><p class="note-box">' + D.esc(t('settings.backupAudioNote')) + '</p>' +
      toggle('backup-art', t('settings.backupArt'), '', s.backupArtwork, 'backup-art') +
      '<label class="row checkbox-row"><span class="row-text"><strong>' + D.esc(t('settings.backupAudio')) + '</strong></span><input type="checkbox" data-change="backup-audio"' + (D.ui.backupIncludeAudio ? ' checked' : '') + '></label>' +
      '<div class="btn-row"><button class="btn primary" data-act="backup-export-all">' + icon('save') + '<span>' + D.esc(t('settings.backupAll')) + '</span></button>' +
      '<button class="btn" data-act="backup-export-library">' + icon('library') + '<span>' + D.esc(t('settings.backupLibraryOnly')) + '</span></button>' +
      '<button class="btn" data-act="backup-export-playlists">' + icon('list') + '<span>' + D.esc(t('settings.backupPlaylistsOnly')) + '</span></button>' +
      '<button class="btn" data-act="backup-export-personal">' + icon('user') + '<span>' + D.esc(t('settings.backupPersonalOnly')) + '</span></button></div>' +
      '<div class="btn-row"><button class="btn" data-act="backup-import-merge">' + icon('download') + '<span>' + D.esc(t('settings.backupMerge')) + '</span></button>' +
      '<button class="btn danger" data-act="backup-import-replace">' + D.esc(t('settings.backupReplace')) + '</button>' +
      '<button class="btn" data-act="backup-import-new-profile">' + icon('user-plus') + '<span>' + D.esc(t('settings.backupImportNewUser')) + '</span></button>' +
      '<button class="btn" data-act="open-data">' + icon('folder') + '<span>' + D.esc(t('settings.openData')) + '</span></button></div>' +
      '<p class="muted small-note">' + D.esc(t('settings.dataStats', { songs: D.db.songs.length, pls: u.playlists.length })) + '</p>');

    html += card(t('settings.about'),
      '<div class="credits"><img class="logo-dark" src="assets/logo-white.svg" alt=""><img class="logo-light" src="assets/logo-black.svg" alt=""><div><strong>Dokitify</strong><p class="muted">' + D.esc(t('settings.aboutDesc')) + '</p></div></div>' +
      '<div class="row about-row"><span>' + D.esc(t('about.createdBy')) + '</span><span>Muhammed Doğukan Cengiz</span></div>' +
      '<div class="row about-row"><span>' + D.esc(t('about.developerSite')) + '</span><button class="link" data-act="open-ext" data-url="https://github.com/dogukancengizz">github.com/dogukancengizz</button></div>' +
      '<div class="row about-row"><span>' + D.esc(t('about.website')) + '</span><button class="link" data-act="open-ext" data-url="https://dokitify.dogukancengiz.com/">dokitify.dogukancengiz.com</button></div>' +
      '<div class="row about-row"><span>' + D.esc(t('about.contact')) + '</span><button class="link" data-act="open-ext" data-url="mailto:dokitify@dogukancengiz.com">dokitify@dogukancengiz.com</button></div>' +
      '<div class="row about-row"><span>' + D.esc(t('about.appSite')) + '</span><button class="link" data-act="open-ext" data-url="https://github.com/dogukancengizz/Dokitify">github.com/dogukancengizz/Dokitify</button></div>' +
      '<div class="row about-row"><span>' + D.esc(t('about.license')) + '</span><button class="link" data-act="show-license">MIT License</button></div>' +
      '<div class="row about-row"><span>' + D.esc(t('about.version')) + '</span><span class="mono" id="about-version">' + D.esc((D.info && D.info.version) || '2.0.2') + '</span></div>' +
      '<div class="row about-row"><span>' + D.esc(t('about.ytdlp')) + '</span><span class="mono">' + D.esc((D.ui.yt && D.ui.yt.version) || '—') + '</span></div>' +
      '<div class="row about-row"><span>' + D.esc(t('about.engine')) + '</span><span class="mono">' + D.esc(D.info ? 'Electron ' + D.info.electron + ' · Chromium ' + D.info.chrome : '—') + '</span></div>' +
      '<div class="row about-row"><span>' + D.esc(t('about.data')) + '</span><span class="mono wrap">' + D.esc((D.info && D.info.dataPath) || '—') + '</span></div>' +
      '<p class="muted small-note">© 2026 Muhammed Doğukan Cengiz. ' + D.esc(t('about.licenseNote')) + '</p>');

    html += '</div>';
    host().innerHTML = html;
    renderIcons(host());
  }
  D.views.settings = { render };

  const A = D.actions;
  const C = D.changes;
  const I = D.inputs;
  const apply = () => D.engine.applySettings();
  const save = () => D.markDirty('user');

  A['set-theme'] = (el) => D.applyTheme(el.dataset.v, true);
  const appearance = (key, val) => { D.settings[key] = val; D.markDirty('user'); D.applyAppearance(); render(); };
  A['set-contrast'] = (el) => appearance('contrast', el.dataset.v);
  A['set-density'] = (el) => { appearance('density', el.dataset.v); D.emit('library'); };
  A['set-corners'] = (el) => appearance('roundCorners', el.dataset.v === 'round');
  C['text-size'] = (el) => appearance('textSize', Number(el.value));
  C['reduce-motion'] = (el) => appearance('reduceMotion', el.checked);
  C['sidebar-collapsed'] = (el) => appearance('sidebarCollapsed', el.checked);
  A['reset-appearance'] = () => {
    Object.assign(D.settings, { contrast: 'standard', textSize: 100, density: 'comfortable', roundCorners: true, reduceMotion: false, sidebarCollapsed: false });
    D.markDirty('user'); D.applyAppearance(); render();
  };

  // ---------- YouTube motoru ----------
  D.views.settings.paintEngine = () => { const el = D.$('#yt-engine'); if (el) { el.innerHTML = ytBody(); renderIcons(el); } };
  const setYt = (p) => p.then((st) => { D.ui.yt = st; D.emit('yt:status'); }).catch(() => {});
  C['yt-auto'] = (el) => setYt(window.dokitify.yt.setAuto(el.checked));
  A['yt-channel'] = (el) => setYt(window.dokitify.yt.setChannel(el.dataset.v));
  C['yt-cookies'] = (el) => setYt(window.dokitify.yt.setCookies(el.value));
  A['yt-check'] = async () => {
    const before = D.ui.yt && D.ui.yt.version;
    D.toast(t('settings.ytChecking'));
    try { D.ui.yt = await window.dokitify.yt.check(); } catch (e) { /* yok say */ }
    D.emit('yt:status');
    const st = D.ui.yt || {};
    if (st.error && st.state !== 'ready') D.toast(t('settings.ytCheckFail'), 'error');
    else if (st.state === 'available') D.toast(t('settings.ytAvailable'));
    else D.toast(st.version && st.version !== before ? t('settings.ytUpdated', { v: st.version }) : t('settings.ytUpToDate'));
  };
  A['yt-install'] = async () => {
    D.toast(t('settings.ytChecking'));
    try { D.ui.yt = await window.dokitify.yt.install(); } catch (e) { D.toast(t('settings.ytCheckFail'), 'error'); }
    D.emit('yt:status');
  };
  A['show-license'] = async () => {
    const lic = await window.dokitify.getLicense();
    const r = await D.dialog({
      title: 'MIT License', wide: true,
      html: '<pre class="license-text" id="lic-text"></pre>',
      buttons: [{ id: 'ok', label: t('common.done'), primary: true }],
      onOpen: (m) => {
        m.querySelector('#lic-text').textContent = lic.en || '(LICENSE file not found)';
      }
    });
    return r;
  };

  C['eq-enabled'] = (el) => { D.settings.eq.enabled = el.checked; save(); apply(); };
  C['eq-preset'] = (el) => {
    const k = el.value;
    if (!D.EQ_PRESETS[k]) return;
    D.settings.eq.preset = k;
    D.settings.eq.bands = D.EQ_PRESETS[k].slice();
    save(); apply(); render();
  };
  I['eq-band'] = (el) => {
    const i = Number(el.dataset.i);
    const v = Number(el.value);
    D.settings.eq.bands[i] = v;
    if (D.settings.eq.preset !== 'custom') {
      D.settings.eq.preset = 'custom';
      const sel = D.$('[data-change="eq-preset"]', host());
      if (sel && !sel.querySelector('option[value="custom"]')) {
        sel.insertAdjacentHTML('beforeend', '<option value="custom">' + D.esc(t('settings.eqPreset_custom')) + '</option>');
      }
      if (sel) sel.value = 'custom';
    }
    D.$('#eq-v' + i).textContent = (v > 0 ? '+' : '') + v;
    save(); apply();
  };
  I['eq-preamp'] = (el) => {
    D.settings.eq.preamp = Number(el.value);
    D.$('#preamp-v').textContent = el.value + ' dB';
    save(); apply();
  };
  C['normalize'] = (el) => { D.settings.normalize = el.checked; save(); apply(); };
  I['crossfade'] = (el) => {
    D.settings.crossfade = Number(el.value);
    D.$('#crossfade-v').textContent = el.value > 0 ? el.value + ' s' : t('common.off');
    save();
  };
  C['output'] = async (el) => {
    const ok = await D.engine.setOutputDevice(el.value);
    if (!ok) { D.toast(t('settings.outFail'), 'error'); el.value = D.settings.outputDevice; return; }
    D.settings.outputDevice = el.value;
    save();
  };
  C['current-mode'] = (el) => { D.settings.currentFavMode = el.value; save(); };
  C['recs'] = (el) => { D.settings.recsEnabled = el.checked; save(); D.emit('settings', 'recs'); D.emit('settings:recs'); };
  C['discord-on'] = (el) => { D.settings.discord.enabled = el.checked; save(); D.applyDiscordConfig(); };
  C['discord-id'] = (el) => { D.settings.discord.clientId = el.value.trim(); save(); D.applyDiscordConfig(); };
  C['backup-art'] = (el) => { D.settings.backupArtwork = el.checked; save(); };
  C['youtube-client-id'] = (el) => { D.settings.youtubeClientId = el.value.trim(); save(); };

  const pick = async (key, filters) => {
    const p = await window.dokitify.pickFile(filters);
    if (!p) return;
    D.settings.whisper[key] = p;
    save();
    render();
  };
  A['pick-whisper-exe'] = () => pick('exe', [{ name: 'Executable', extensions: ['exe'] }]);
  A['pick-whisper-model'] = () => pick('model', [{ name: 'Whisper model', extensions: ['bin', 'gguf'] }]);


  A['youtube-connect'] = async () => {
    const clientId = String(D.settings.youtubeClientId || '').trim();
    if (!clientId) { D.toast(t('settings.youtubeNeedClientId'), 'error'); return; }
    D.toast(t('settings.youtubeConnecting'));
    let result;
    try { result = await window.dokitify.youtubeAccount.connect(clientId); }
    catch (e) { result = { error: 'connection-failed' }; }
    if (result && result.ok) {
      D.ui.youtubeAccount = result.status;
      D.toast(t('settings.youtubeConnectedToast'));
      render();
    } else {
      const key = 'settings.youtubeError_' + ((result && result.error) || 'connection-failed');
      D.toast(t(key), 'error');
    }
  };
  A['youtube-disconnect'] = async () => {
    if (!(await D.confirm(t('settings.youtubeDisconnectConfirm'), { danger: true, ok: t('settings.youtubeDisconnect') }))) return;
    try { D.ui.youtubeAccount = await window.dokitify.youtubeAccount.disconnect(); render(); D.toast(t('settings.youtubeDisconnected')); }
    catch (e) { D.toast(t('settings.youtubeError_connection-failed'), 'error'); }
  };

  A['check-missing'] = async () => {
    const missing = new Set(await window.dokitify.findMissing(D.db.songs.map((s) => s.path)));
    const gone = [];
    D.db.songs.forEach((s) => { s.missing = missing.has(s.path); if (s.missing) gone.push(s.id); });
    D.markDirty('library');
    if (!gone.length) { D.toast(t('settings.noMissing')); return; }
    if (await D.confirm(t('settings.missingFound', { n: gone.length }), { ok: t('common.remove'), danger: true })) {
      D.engine.purge(new Set(gone));
      D.removeSongs(gone);
    }
  };

  A['clear-stats'] = async () => {
    if (await D.confirm(t('settings.clearStatsConfirm'), { danger: true, ok: t('common.delete') })) {
      D.stats.clear();
      D.toast(t('settings.cleared'));
    }
  };


  C['workspace-switch'] = async (el) => {
    const id = el.value;
    if (!id) return;
    const active = (D.ui.profiles || []).find((p) => p.active);
    if (active && active.id === id) return;
    if (!(await D.confirm(t('settings.profileSwitchConfirm'), { ok: t('settings.profileSwitch') }))) { render(); return; }
    prepareWorkspaceSwitch();
    try {
      await window.dokitify.profiles.switch(id);
      await D.load();
      D.applyTheme(D.settings.theme, false);
      D.applyAppearance();
      D.updateTopAvatar();
      E.applySettings();
      D.show('home');
      D.toast(t('settings.profileSwitched'));
    } catch (e) { D.toast(t('settings.profileSwitchFailed'), 'error'); render(); }
  };
  A['workspace-create'] = async () => {
    const name = await D.prompt(t('settings.profileCreate'), { value: 'User ' + ((D.ui.profiles || []).length + 1), max: 40, ok: t('common.create') });
    if (!name) return;
    try {
      prepareWorkspaceSwitch();
      const p = await window.dokitify.profiles.create(name);
      await window.dokitify.profiles.switch(p.id);
      await D.load();
      D.applyTheme(D.settings.theme, false);
      D.applyAppearance();
      D.updateTopAvatar();
      E.applySettings();
      D.show('home');
      D.toast(t('settings.profileCreated'));
    } catch (e) { D.toast(t('settings.profileCreateFailed'), 'error'); }
  };

  C['backup-audio'] = (el) => { D.ui.backupIncludeAudio = el.checked; };
  async function exportBackup(sections) {
    const r = await window.dokitify.backupCreate({ withArtwork: D.settings.backupArtwork, includeAudio: !!D.ui.backupIncludeAudio, sections });
    if (r.ok) D.toast(t('settings.backupDone'));
    else if (r.error) D.toast(r.error === 'audio-export-size-limit' ? t('settings.backupAudioTooLarge') : t('settings.backupFail'), 'error');
  }
  A['backup-export-all'] = () => exportBackup(null);
  A['backup-export-library'] = () => exportBackup(['library', 'lyrics']);
  A['backup-export-playlists'] = () => exportBackup(['library', 'playlists', 'comments']);
  A['backup-export-personal'] = () => exportBackup(['profile', 'favorites', 'stats', 'history', 'settings']);
  A['backup-import-merge'] = async () => {
    const r = await window.dokitify.backupRestore('merge');
    if (r.ok) { D.ui.noSave = true; D.toast(t('settings.restoreDone')); setTimeout(() => location.reload(), 900); }
    else if (r.error) D.toast(t('settings.backupFail'), 'error');
  };
  A['backup-import-replace'] = async () => {
    if (!(await D.confirm(t('settings.restoreConfirm'), { danger: true, ok: t('settings.backupReplace') }))) return;
    const r = await window.dokitify.backupRestore('replace');
    if (r.ok) { D.ui.noSave = true; D.toast(t('settings.restoreDone')); setTimeout(() => location.reload(), 900); return; }
    if (!r.cancelled) D.toast(t('settings.backupFail'), 'error');
  };


  A['backup-import-new-profile'] = async () => {
    const name = await D.prompt(t('settings.backupImportNewUser'), { value: 'User ' + ((D.ui.profiles || []).length + 1), max: 40, ok: t('settings.backupImportNewUser') });
    if (!name) return;
    try {
      prepareWorkspaceSwitch();
      const result = await window.dokitify.backupRestoreNew(name);
      if (result && result.ok) { D.ui.noSave = true; D.toast(t('settings.restoreDone')); setTimeout(() => location.reload(), 900); }
      else if (!result || !result.cancelled) D.toast(t('settings.backupFail'), 'error');
    } catch (e) { D.toast(t('settings.backupFail'), 'error'); }
  };

  A['open-data'] = () => window.dokitify.openDataFolder();

  D.on('discord:status', () => {
    const el = D.$('#discord-status');
    if (el) el.textContent = t('discord.status_' + (D.ui.discordStatus || 'off'));
  });
})();
