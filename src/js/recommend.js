'use strict';

// Local recommendation system: uses library metadata and listening habits only; no internet connection is required.
// Each recommendation includes a list of reasons explaining why it was selected.
(function () {
  function add(map, key, w) {
    if (!key) return;
    map.set(key, (map.get(key) || 0) + w);
  }

  function norm(v) {
    return String(v || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  }

  function titleWords(song) {
    return norm([song.title, song.album].join(' ')).split(/\s+/).filter((w) => w.length >= 4 && !/^(official|audio|video|lyrics|music|remastered|version|feat|featuring)$/.test(w));
  }

  function buildProfile() {
    const genre = new Map();
    const mood = new Map();
    const tag = new Map();
    const artist = new Map();
    const words = new Map();
    const u = D.db.user;
    const inPlaylists = new Map();
    u.playlists.forEach((p) => p.songIds.forEach((id) => inPlaylists.set(id, (inPlaylists.get(id) || 0) + 1)));

    D.db.songs.forEach((s) => {
      const st = D.stats.get(s.id);
      // A downloaded/imported track contributes a small base signal even before the first play.
      let w = 0.35 + st.plays * 1.5 + st.seconds / 600;
      if (D.isFav(s.id)) w += 3;
      if (u.profile.current.includes(s.id)) w += 2;
      w += Math.min(3, (inPlaylists.get(s.id) || 0)) * 1.0;
      if (w <= 0) return;
      add(genre, s.genre, w);
      add(mood, s.mood, w);
      add(artist, norm(s.artist), w * 1.35);
      titleWords(s).forEach((x) => add(words, x, w * 0.45));
      s.tags.forEach((x) => add(tag, x, w));
    });

    // Recent listening activity receives more weight.
    const hist = u.history.slice(-12);
    hist.forEach((e, i) => {
      const s = D.songMap.get(e.id);
      if (!s) return;
      const w = 1 + i / 4;
      add(genre, s.genre, w);
      add(mood, s.mood, w * 1.3);
      s.tags.forEach((x) => add(tag, x, w));
    });
    return { genre, mood, tag, artist, words };
  }

  function scoreSong(s, p) {
    let score = 0;
    const reasons = [];
    const g = p.genre.get(s.genre) || 0;
    const m = p.mood.get(s.mood) || 0;
    const a = p.artist.get(norm(s.artist)) || 0;
    const uniqueWords = Array.from(new Set(titleWords(s)));
    if (a > 0) { score += a * 0.85; reasons.push({ w: a * 0.85, type: 'artist', v: s.artist }); }
    uniqueWords.forEach((word) => { const w = p.words.get(word) || 0; if (w > 0) { score += w * 0.55; reasons.push({ w: w * 0.55, type: 'word', v: word }); } });
    if (g > 0) { score += g; reasons.push({ w: g, type: 'genre', v: s.genre }); }
    if (m > 0) { score += m * 1.2; reasons.push({ w: m * 1.2, type: 'mood', v: s.mood }); }
    s.tags.forEach((x) => {
      const w = p.tag.get(x) || 0;
      if (w > 0) { score += w * 0.8; reasons.push({ w: w * 0.8, type: 'tag', v: x }); }
    });
    const st = D.stats.get(s.id);
    if (st.plays >= 3) { score += 1; reasons.push({ w: 1, type: 'often', v: '' }); }
    reasons.sort((a, b) => b.w - a.w);
    return { score, reasons: reasons.slice(0, 2) };
  }

  function pick(songs, p, exclude, n, filter) {
    return songs
      .filter((s) => !exclude.has(s.id) && !s.missing && (!filter || filter(s)))
      .map((s) => Object.assign({ song: s }, scoreSong(s, p)))
      .filter((x) => x.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, n)
      .map((x) => ({ song: x.song, reasons: x.reasons }));
  }

  // Returns: [{ id, kind, titleKey, vars, items: [{song, reasons}] }]
  D.recommend = () => {
    if (!D.settings.recsEnabled) return [];
    const u = D.db.user;
    const hasData = D.db.songs.length > 0 && (u.history.length > 0 || u.profile.allTime.length > 0 || u.profile.current.length > 0 || D.db.songs.length > 1);
    if (!hasData) return [];

    const p = buildProfile();
    const groups = [];
    const used = new Set();
    const recent = new Set(u.history.slice(-5).map((e) => e.id));
    const take = (items) => items.filter((x) => !used.has(x.song.id));
    const mark = (items) => items.forEach((x) => used.add(x.song.id));

    // 1) Mood series: if the last three listens share a mood, recommend a mix of similar tracks.
    const last3 = u.history.slice(-3).map((e) => D.songMap.get(e.id)).filter(Boolean);
    if (last3.length === 3 && last3[0].mood && last3.every((s) => s.mood === last3[0].mood)) {
      const mood = last3[0].mood;
      const items = pick(D.db.songs, p, recent, 12, (s) => s.mood === mood);
      if (items.length) {
        items.forEach((x) => { x.reasons = [{ type: 'moodStreak', v: mood }]; });
        groups.push({ id: 'mood-' + mood, kind: 'mood', titleKey: 'rec.moodMix', vars: { v: mood }, items });
        mark(items);
      }
    }

    // 2) Most-played genres
    const topGenres = Array.from(p.genre.entries()).sort((a, b) => b[1] - a[1]).slice(0, 2).map((e) => e[0]);
    topGenres.forEach((g) => {
      const items = take(pick(D.db.songs, p, recent, 16, (s) => s.genre === g)).slice(0, 10);
      if (items.length) { groups.push({ id: 'genre-' + g, kind: 'genre', titleKey: 'rec.becauseGenre', vars: { v: g }, items }); mark(items); }
    });

    // 3) En sevilen etiket
    const topTag = Array.from(p.tag.entries()).sort((a, b) => b[1] - a[1])[0];
    if (topTag) {
      const items = take(pick(D.db.songs, p, recent, 16, (s) => s.tags.includes(topTag[0]))).slice(0, 10);
      if (items.length) { groups.push({ id: 'tag-' + topTag[0], kind: 'tag', titleKey: 'rec.becauseTag', vars: { v: topTag[0] }, items }); mark(items); }
    }

    // 4) Artists the user listens to: works even when downloaded files have no genre tags.
    const topArtists = Array.from(p.artist.entries()).filter((x) => x[0]).sort((a, b) => b[1] - a[1]).slice(0, 2).map((x) => x[0]);
    topArtists.forEach((a) => {
      const items = take(pick(D.db.songs, p, recent, 20, (s) => norm(s.artist) === a)).slice(0, 8);
      if (items.length) { groups.push({ id: 'artist-' + a, kind: 'artist', titleKey: 'rec.rArtist', vars: { v: items[0].song.artist }, items }); mark(items); }
    });

    // 5) General taste: unplayed tracks that match genre, mood, artist or title keywords.
    const fresh = take(pick(D.db.songs, p, recent, 24, (s) => D.stats.get(s.id).plays === 0)).slice(0, 10);
    if (fresh.length) groups.push({ id: 'fresh', kind: 'fresh', titleKey: 'rec.fresh', vars: {}, items: fresh });

    return groups.slice(0, 5);
  };
})();
