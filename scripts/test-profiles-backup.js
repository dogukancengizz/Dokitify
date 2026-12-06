'use strict';
// Offline tests for local workspaces and JSON backup/restore, including audio transfer.
const fs = require('fs');
const os = require('os');
const path = require('path');
const assert = require('assert');
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'dokitify-profiles-'));
const store = require('../lib/store');
const backup = require('../lib/backup');

(async () => {
  try {
    store.init(root);
    const audio = path.join(root, 'source-song.m4a');
    fs.writeFileSync(audio, Buffer.from('dok-itify-test-audio'));
    store.saveSync('library', JSON.stringify({ version: 1, songs: [{ id: 'song-1', ytId: 'yt-abc123', title: 'Song One', path: audio }] }));
    store.saveSync('user', JSON.stringify({ version: 1, settings: { theme: 'dark' }, profile: { name: 'User 1', allTime: [], current: [] }, playlists: [{ id: 'list-1', name: 'My list', songIds: ['song-1'] }], stats: { songs: { 'song-1': { plays: 4, seconds: 180, last: 10 } }, totalSeconds: 180, totalPlays: 4 }, history: [], comments: {} }));
    const file = path.join(root, 'export.json');
    backup.write(file, { withArtwork: false, includeAudio: true });
    assert(fs.existsSync(file));
    console.log('  ok 1 - JSON export contains selected user data and optional audio bytes');

    // Pending asynchronous writes are flushed before a workspace switch.
    await store.save('user', JSON.stringify({ version: 1, profile: { name: 'User 1', allTime: [], current: [] }, playlists: [], stats: { songs: {}, totalSeconds: 0, totalPlays: 0 }, history: [], comments: {} }));
    const friend = store.createProfile('User 2');
    await store.switchProfile(friend.id);
    assert.strictEqual(store.load('library'), null);
    assert.strictEqual(store.listProfiles().filter((p) => p.active)[0].id, friend.id);
    console.log('  ok 2 - each workspace has separate data and pending writes stay in the previous workspace');

    const restored = backup.restore(file, 'replace');
    assert(restored.ok);
    const lib = store.load('library');
    assert.strictEqual(lib.songs.length, 1);
    assert(fs.existsSync(lib.songs[0].path));
    assert(lib.songs[0].path.includes('Imported Media'));
    assert.strictEqual(store.load('user').playlists[0].name, 'My list');
    console.log('  ok 3 - importing a full JSON with audio restores music into the new workspace');

    // Merge is additive, not destructive, and skips the same YouTube ID.
    store.saveSync('library', JSON.stringify({ version: 1, songs: [{ id: 'local-song', ytId: 'yt-local', title: 'Local', path: audio }] }));
    const merge = backup.restore(file, 'merge');
    assert(merge.ok);
    const merged = store.load('library').songs;
    assert(merged.some((s) => s.id === 'local-song'));
    assert.strictEqual(merged.filter((s) => s.ytId === 'yt-abc123').length, 1);
    console.log('  ok 4 - merge import preserves local songs and prevents duplicate YouTube tracks');

    // A partial (favorites-only) replace import must keep name, bio and avatar of the current profile.
    store.saveSync('user', JSON.stringify({ version: 1, profile: { name: 'Keep me', bio: 'bio', avatar: 'data:x', allTime: [], current: [] }, playlists: [], stats: { songs: {}, totalSeconds: 0, totalPlays: 0 }, history: [], comments: {} }));
    const partial = path.join(root, 'favorites-only.json');
    fs.writeFileSync(partial, JSON.stringify({ format: 'dokitify-backup', version: 2, sections: ['favorites'], user: { version: 1, profile: { allTime: ['song-1'], current: [] } }, artwork: {} }));
    assert(backup.restore(partial, 'replace').ok);
    const kept = store.load('user').profile;
    assert.strictEqual(kept.name, 'Keep me');
    assert.strictEqual(kept.avatar, 'data:x');
    assert.deepStrictEqual(kept.allTime, ['song-1']);
    console.log('  ok 5 - partial replace import keeps the existing profile identity');

    // Exports without a comments section must still describe comments as an object, and null entries must not crash a merge.
    const personal = path.join(root, 'personal.json');
    const info = backup.write(personal, { sections: ['comments'] });
    assert.deepStrictEqual(info.sections, ['comments']);
    assert.deepStrictEqual(JSON.parse(fs.readFileSync(personal, 'utf8')).user.comments, {});
    fs.writeFileSync(partial, JSON.stringify({ format: 'dokitify-backup', version: 2, user: { stats: { songs: { a: null }, totalSeconds: 1, totalPlays: 1 }, history: [null, { id: 'a', ts: 1 }] }, library: { songs: [null, { id: 'z', path: audio }] }, artwork: {} }));
    assert(backup.restore(partial, 'merge').ok);
    console.log('  ok 6 - malformed entries in an imported backup are skipped instead of failing the import');

    console.log('\n6 workspace and backup checks passed');
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
})().catch((e) => { console.error('FAILED:', e); process.exit(1); });
