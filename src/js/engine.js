'use strict';

// Audio engine: two decks for crossfade, 10-band equalizer, normalization and output-device selection,
// playback queue, shuffle/repeat and the 75% listening rule.
(function () {
  const EQ_FREQS = [31, 62, 125, 250, 500, 1000, 2000, 4000, 8000, 16000];
  D.EQ_FREQS = EQ_FREQS;
  D.EQ_PRESETS = {
    flat: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    bass: [6, 5, 4, 2, 0, 0, 0, 0, 0, 0],
    treble: [0, 0, 0, 0, 0, 0, 2, 4, 5, 6],
    vocal: [-2, -2, -1, 1, 3, 4, 3, 1, 0, -1],
    rock: [4, 3, 2, 0, -1, -1, 1, 3, 4, 4],
    pop: [-1, 1, 3, 4, 3, 0, -1, -1, 1, 2],
    jazz: [3, 2, 1, 2, -2, -2, 0, 1, 2, 3],
    classical: [4, 3, 2, 2, -1, -1, 0, 2, 3, 3],
    electronic: [4, 3, 0, -2, -2, 0, 1, 3, 4, 4]
  };

  const ctx = new (window.AudioContext || window.webkitAudioContext)({ latencyHint: 'playback' });
  const preamp = ctx.createGain();
  const filters = EQ_FREQS.map((f, i) => {
    const b = ctx.createBiquadFilter();
    b.type = i === 0 ? 'lowshelf' : i === EQ_FREQS.length - 1 ? 'highshelf' : 'peaking';
    b.frequency.value = f;
    b.Q.value = 1.1;
    b.gain.value = 0;
    return b;
  });
  const comp = ctx.createDynamicsCompressor();
  const master = ctx.createGain();
  preamp.connect(filters[0]);
  for (let i = 0; i < filters.length - 1; i++) filters[i].connect(filters[i + 1]);
  filters[filters.length - 1].connect(comp);
  comp.connect(master);
  master.connect(ctx.destination);

  function makeDeck() {
    const el = new Audio();
    el.preload = 'auto';
    const node = ctx.createMediaElementSource(el);
    const gain = ctx.createGain();
    node.connect(gain);
    gain.connect(preamp);
    const deck = { el, gain, songId: null, url: null, ready: false, loadingId: null, loadPromise: null, loadGeneration: 0, cancelLoad: null, session: null, rg: 1 };
    el.addEventListener('timeupdate', () => onTime(deck));
    el.addEventListener('ended', () => onEnded(deck));
    el.addEventListener('error', () => { /* loading errors are handled by ensureLoaded */ });
    el.addEventListener('play', () => {
      if (!deck.session && deck.songId && D.songById(deck.songId)) startSession(deck, D.songById(deck.songId));
      D.emit('eng:state');
    });
    el.addEventListener('pause', () => D.emit('eng:state'));
    return deck;
  }

  const decks = [makeDeck(), makeDeck()];
  let active = 0;
  let fadingOut = null;
  let fadeTimer = null;
  let queue = [];
  let base = [];
  let index = -1;
  let startToken = 0;
  let failures = 0;
  let nextPreloadFor = null;

  const E = (D.engine = {});
  const cur = () => decks[active];
  const idle = () => decks[1 - active];

  // ---------- Audio settings ----------
  function deckBaseGain(deck) { return deck.rg; }

  E.applySettings = () => {
    const s = D.settings;
    const t0 = ctx.currentTime;
    filters.forEach((f, i) => f.gain.setTargetAtTime(s.eq.enabled ? Number(s.eq.bands[i]) || 0 : 0, t0, 0.02));
    preamp.gain.setTargetAtTime(Math.pow(10, (s.eq.enabled ? Number(s.eq.preamp) || 0 : 0) / 20), t0, 0.02);
    if (s.normalize) {
      comp.threshold.value = -16; comp.knee.value = 12; comp.ratio.value = 3; comp.attack.value = 0.01; comp.release.value = 0.25;
    } else {
      comp.threshold.value = 0; comp.knee.value = 0; comp.ratio.value = 1; comp.attack.value = 0.003; comp.release.value = 0.25;
    }
    master.gain.setTargetAtTime(Math.pow(Math.max(0, Math.min(100, s.volume)) / 100, 2), t0, 0.015);
    decks.forEach((d) => {
      d.rg = rgFor(D.songById(d.songId));
      if (!isRamping(d)) d.gain.gain.setValueAtTime(deckBaseGain(d), t0);
    });
  };
  const ramping = new WeakSet();
  const rampTimers = new Set();
  const isRamping = (d) => ramping.has(d);

  function rgFor(song) {
    if (!song || !D.settings.normalize || typeof song.replayGain !== 'number') return 1;
    return Math.pow(10, Math.max(-12, Math.min(12, song.replayGain)) / 20);
  }

  E.setOutputDevice = async (deviceId) => {
    try {
      if (typeof ctx.setSinkId === 'function') await ctx.setSinkId(deviceId && deviceId !== 'default' ? deviceId : '');
      return true;
    } catch (e) {
      console.warn('setSinkId failed', e);
      return false;
    }
  };
  E.sampleRate = () => ctx.sampleRate;

  // ---------- Sessions and listening counter ----------
  function startSession(deck, song) {
    deck.session = { songId: song.id, startedAt: Date.now(), listened: 0, flushed: 0, counted: false, last: deck.el.currentTime || 0, dur: song.duration || 0 };
  }
  function endSession(deck) {
    if (deck.session) { D.stats.endSession(deck.session); deck.session = null; }
  }

  function onTime(deck) {
    const s = deck.session;
    const el = deck.el;
    if (s && !el.paused) {
      const d = el.currentTime - s.last;
      if (d > 0 && d < 2.5) s.listened += d; // seeked time is not counted
      s.last = el.currentTime;
      const dur = isFinite(el.duration) && el.duration > 0 ? el.duration : s.dur;
      if (!s.counted && dur > 0 && s.listened >= dur * 0.75) {
        s.counted = true;
        D.stats.count(s);
      }
      if (s.listened - s.flushed >= 15) D.stats.flushSession(s);
    } else if (s) {
      s.last = el.currentTime;
    }
    if (deck === cur()) {
      D.emit('eng:time');
      checkTransitions(deck);
    }
  }

  // ---------- File loading ----------
  const MIME = { WAV: 'audio/wav', MP3: 'audio/mpeg', M4A: 'audio/mp4', OGG: 'audio/ogg', OPUS: 'audio/ogg; codecs=opus', FLAC: 'audio/flac', WEBM: 'audio/webm' };
  const mimeFor = (song) => MIME[String(song.format || '').toUpperCase()] || 'audio/mpeg';

  function ensureLoaded(deck, song) {
    if (deck.songId === song.id && deck.ready) return Promise.resolve(true);
    if (deck.loadingId === song.id && deck.loadPromise) return deck.loadPromise;
    const generation = ++deck.loadGeneration;
    deck.loadingId = song.id;
    deck.ready = false;
    const p = (async () => {
      const bytes = await window.dokitify.readFile(song.path);
      if (deck.loadGeneration !== generation || deck.loadingId !== song.id) return false;
      if (deck.url) URL.revokeObjectURL(deck.url);
      const url = URL.createObjectURL(new Blob([bytes], { type: mimeFor(song) }));
      deck.url = url;
      await new Promise((resolve, reject) => {
        let settled = false;
        const clean = () => {
          deck.el.removeEventListener('loadedmetadata', ok);
          deck.el.removeEventListener('error', bad);
          if (deck.cancelLoad === cancel) deck.cancelLoad = null;
        };
        const finish = (fn, value) => { if (settled) return; settled = true; clean(); fn(value); };
        const ok = () => finish(resolve);
        const bad = () => finish(reject, new Error('decode'));
        const cancel = () => finish(reject, new Error('load-cancelled'));
        deck.cancelLoad = cancel;
        deck.el.addEventListener('loadedmetadata', ok);
        deck.el.addEventListener('error', bad);
        deck.el.src = url;
        deck.el.load();
      });
      if (deck.loadGeneration !== generation || deck.loadingId !== song.id) return false;
      deck.songId = song.id;
      deck.ready = true;
      deck.rg = rgFor(song);
      if ((!song.duration || song.duration < 1) && isFinite(deck.el.duration)) D.updateSong(song.id, { duration: deck.el.duration });
      return true;
    })().finally(() => {
      if (deck.loadGeneration === generation) {
        if (deck.loadingId === song.id) deck.loadingId = null;
        deck.loadPromise = null;
        deck.cancelLoad = null;
      }
    });
    deck.loadPromise = p;
    return p;
  }

  // ---------- Transitions ----------
  function nextIndex(auto) {
    if (!queue.length) return -1;
    if (auto && D.settings.repeat === 'one') return index;
    let n = index + 1;
    if (n >= queue.length) {
      if (D.settings.repeat === 'all') n = 0; else return -1;
    }
    return n;
  }

  function checkTransitions(deck) {
    const el = deck.el;
    if (!isFinite(el.duration) || el.duration <= 0 || el.paused) return;
    const remaining = el.duration - el.currentTime;
    const cf = Number(D.settings.crossfade) || 0;
    const n = nextIndex(true);
    if (n < 0 || n === index) return;
    if (remaining <= cf + 12 && nextPreloadFor !== queue[n]) {
      nextPreloadFor = queue[n];
      const song = D.songById(queue[n]);
      if (song && !fadingOut) ensureLoaded(idle(), song).catch(() => {});
    }
    if (cf > 0 && !fadingOut && remaining <= cf && el.duration > cf * 2.5 && D.settings.repeat !== 'one') {
      startTrack(n, { fade: Math.max(0.5, remaining) });
    }
  }

  function onEnded(deck) {
    if (deck !== cur()) { endSession(deck); return; }
    endSession(deck);
    const n = nextIndex(true);
    if (n < 0) { D.emit('eng:state'); D.emit('eng:time'); return; }
    startTrack(n, { auto: true });
  }

  function cancelFade() {
    if (fadeTimer) { clearTimeout(fadeTimer); fadeTimer = null; }
    if (fadingOut) {
      const d = fadingOut;
      fadingOut = null;
      d.gain.gain.cancelScheduledValues(ctx.currentTime);
      ramping.delete(d);
      d.el.pause();
      endSession(d);
    }
  }

  function ramp(deck, direction, dur) {
    const n = 64;
    const curve = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const x = i / (n - 1);
      curve[i] = deck.rg * (direction === 'in' ? Math.sin(x * Math.PI / 2) : Math.cos(x * Math.PI / 2));
    }
    const g = deck.gain.gain;
    g.cancelScheduledValues(ctx.currentTime);
    g.setValueCurveAtTime(curve, ctx.currentTime, dur);
    ramping.add(deck);
    const timer = setTimeout(() => {
      rampTimers.delete(timer);
      ramping.delete(deck);
      if (direction === 'in') g.setValueAtTime(deck.rg, ctx.currentTime);
    }, dur * 1000 + 50);
    rampTimers.add(timer);
  }

  async function startTrack(i, o) {
    o = o || {};
    if (i < 0 || i >= queue.length) return;
    const token = ++startToken;
    const song = D.songById(queue[i]);
    if (!song) { removeAt(i); return; }
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    if (!o.fade) cancelFade();
    const target = idle();
    const old = cur();
    try {
      const ok = await ensureLoaded(target, song);
      if (token !== startToken) return;
      if (!ok) return;
    } catch (e) {
      if (token !== startToken) return;
      index = i;
      D.emit('eng:error', song);
      D.emit('eng:queue');
      failures++;
      if ((o.auto || o.skipOnError) && failures < Math.min(queue.length, 10)) {
        const n = i + 1 < queue.length ? i + 1 : (D.settings.repeat === 'all' ? 0 : -1);
        if (n >= 0 && n !== i) startTrack(n, { auto: true });
      }
      return;
    }
    failures = 0;
    index = i;
    nextPreloadFor = null;
    target.el.currentTime = 0;
    startSession(target, song);
    if (o.fade) {
      cancelFade();
      fadingOut = old;
      ramp(old, 'out', o.fade);
      ramp(target, 'in', o.fade);
      fadeTimer = setTimeout(() => { cancelFade(); }, o.fade * 1000 + 100);
    } else {
      old.el.pause();
      old.wasPlaying = false;
      endSession(old);
      target.gain.gain.cancelScheduledValues(ctx.currentTime);
      target.gain.gain.setValueAtTime(target.rg, ctx.currentTime);
    }
    active = 1 - active;
    try { await target.el.play(); } catch (e) { console.warn('play failed', e); }
    if (token !== startToken) return;
    D.emit('eng:track', song);
    D.emit('eng:queue');
    D.emit('eng:state');
  }

  function nextIndexFrom(i) {
    let n = i + 1;
    if (n >= queue.length) n = D.settings.repeat === 'all' ? 0 : -1;
    return n < 0 ? i : n;
  }

  function removeAt(i) {
    queue.splice(i, 1);
    if (i < index) index--;
    D.emit('eng:queue');
  }

  // ---------- Public API ----------
  E.current = () => (index >= 0 ? D.songById(queue[index]) || null : null);
  E.isPlaying = () => !!decks.find((d) => !d.el.paused && d.el.src);
  E.position = () => (cur().songId ? cur().el.currentTime : 0);
  E.duration = () => {
    const el = cur().el;
    const s = E.current();
    return isFinite(el.duration) && el.duration > 0 ? el.duration : (s && s.duration) || 0;
  };
  E.queue = () => queue.slice();
  E.queueIndex = () => index;

  E.playList = (ids, start) => {
    const list = ids.filter((id) => D.songMap.has(id));
    if (!list.length) return;
    let startIdx = Math.max(0, Math.min(start || 0, list.length - 1));
    base = list.slice();
    queue = list.slice();
    if (D.settings.shuffle) {
      const first = queue[startIdx];
      queue = [first].concat(D.shuffleArray(queue.filter((_, i) => i !== startIdx)));
      startIdx = 0;
    }
    index = -1;
    startTrack(startIdx, { skipOnError: true });
  };

  E.add = (ids, asNext) => {
    const list = ids.filter((id) => D.songMap.has(id));
    if (!list.length) return;
    if (!queue.length) { E.playList(list, 0); return; }
    if (asNext) {
      queue.splice(index + 1, 0, ...list);
      const bi = base.indexOf(queue[index]);
      base.splice(bi + 1, 0, ...list);
    } else {
      queue.push(...list);
      base.push(...list);
    }
    nextPreloadFor = null;
    D.emit('eng:queue');
  };

  E.removeFromQueue = (i) => {
    if (i === index || i < 0 || i >= queue.length) return;
    const id = queue[i];
    removeAt(i);
    const bi = base.indexOf(id);
    if (bi >= 0) base.splice(bi, 1);
    nextPreloadFor = null;
  };
  E.jump = (i) => { if (i >= 0 && i < queue.length) startTrack(i, {}); };
  E.clearQueue = () => {
    const song = E.current();
    queue = song ? [song.id] : [];
    base = queue.slice();
    index = song ? 0 : -1;
    D.emit('eng:queue');
  };
  E.purge = (idSet) => {
    const song = E.current();
    if (song && idSet.has(song.id)) E.stop();
    const curId = song && !idSet.has(song.id) ? song.id : null;
    queue = queue.filter((id) => !idSet.has(id));
    base = base.filter((id) => !idSet.has(id));
    index = curId ? queue.indexOf(curId) : -1;
    D.emit('eng:queue');
  };

  E.toggle = () => {
    if (!E.current()) return;
    if (E.isPlaying()) {
      decks.forEach((d) => { d.wasPlaying = !d.el.paused; d.el.pause(); });
      return;
    }
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    const d = cur();
    if (d.ready && d.songId === queue[index] && !d.el.ended) {
      decks.forEach((x) => { if (x.wasPlaying) x.el.play().catch(() => {}); });
      if (d.el.paused) d.el.play().catch(() => {});
    } else {
      startTrack(index, {});
    }
  };
  E.stop = () => {
    startToken++;
    cancelFade();
    decks.forEach((d) => { d.el.pause(); d.wasPlaying = false; endSession(d); });
    D.emit('eng:state');
  };

  // A workspace owns its playback queue and both audio decks. A normal Stop only pauses;
  // this hard reset also invalidates pending file loads and releases every media source.
  E.resetForWorkspace = () => {
    startToken++;
    cancelFade();
    if (fadeTimer) { clearTimeout(fadeTimer); fadeTimer = null; }
    rampTimers.forEach((timer) => clearTimeout(timer));
    rampTimers.clear();
    decks.forEach((d) => {
      ramping.delete(d);
      d.loadGeneration++;
      if (d.cancelLoad) { try { d.cancelLoad(); } catch (e) { /* already settled */ } }
      d.cancelLoad = null;
      d.loadingId = null;
      d.loadPromise = null;
      d.el.pause();
      d.wasPlaying = false;
      endSession(d);
      try { d.el.removeAttribute('src'); d.el.load(); } catch (e) { /* already detached */ }
      if (d.url) { URL.revokeObjectURL(d.url); d.url = null; }
      d.songId = null;
      d.ready = false;
      d.rg = 1;
      d.gain.gain.cancelScheduledValues(ctx.currentTime);
      d.gain.gain.setValueAtTime(0, ctx.currentTime);
    });
    queue = [];
    base = [];
    index = -1;
    active = 0;
    failures = 0;
    nextPreloadFor = null;
    D.emit('eng:workspace-reset');
    D.emit('eng:queue');
    D.emit('eng:state');
    D.emit('eng:time');
  };
  E.next = () => {
    const n = nextIndex(false);
    if (n < 0) { E.stop(); return; }
    startTrack(n, { skipOnError: true });
  };
  E.prev = () => {
    if (!queue.length) return;
    if (E.position() > 3) { E.seek(0); return; }
    let p = index - 1;
    if (p < 0) p = D.settings.repeat === 'all' ? queue.length - 1 : 0;
    startTrack(p, { skipOnError: true });
  };
  E.seek = (sec) => {
    const el = cur().el;
    if (!cur().songId) return;
    el.currentTime = Math.max(0, Math.min(sec, (isFinite(el.duration) ? el.duration : sec) - 0.05));
    if (cur().session) cur().session.last = el.currentTime;
    D.emit('eng:seek');
    D.emit('eng:time');
  };

  E.setVolume = (v) => {
    D.setSetting('volume', Math.max(0, Math.min(100, Math.round(v))));
    E.applySettings();
  };

  E.toggleShuffle = () => {
    const on = !D.settings.shuffle;
    D.setSetting('shuffle', on);
    const curId = queue[index];
    if (on) {
      base = queue.slice();
      queue = curId ? [curId].concat(D.shuffleArray(queue.filter((_, i) => i !== index))) : D.shuffleArray(queue);
      index = curId ? 0 : -1;
    } else if (base.length) {
      const set = new Set(queue);
      queue = base.filter((id) => set.has(id));
      index = curId ? queue.indexOf(curId) : -1;
    }
    nextPreloadFor = null;
    D.emit('eng:queue');
  };
  E.cycleRepeat = () => {
    const order = ['off', 'all', 'one'];
    D.setSetting('repeat', order[(order.indexOf(D.settings.repeat) + 1) % 3]);
    nextPreloadFor = null;
  };

  // Save active sessions when the app closes.
  D.on('app:closing', () => decks.forEach((d) => endSession(d)));
})();
