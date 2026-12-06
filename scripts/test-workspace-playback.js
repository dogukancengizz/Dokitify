'use strict';
// Regression tests for hard workspace isolation in the two-deck audio engine.
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');

class FakeAudio {
  static instances = [];
  constructor() {
    this.listeners = new Map();
    this.paused = true;
    this.ended = false;
    this.currentTime = 0;
    this.duration = 30;
    this._src = '';
    this.playCalls = 0;
    FakeAudio.instances.push(this);
  }
  set src(v) {
    this._src = String(v || '');
    if (this._src) setImmediate(() => this.dispatch('loadedmetadata'));
  }
  get src() { return this._src; }
  addEventListener(n, fn) { if (!this.listeners.has(n)) this.listeners.set(n, new Set()); this.listeners.get(n).add(fn); }
  removeEventListener(n, fn) { this.listeners.get(n)?.delete(fn); }
  dispatch(n) { for (const fn of [...(this.listeners.get(n) || [])]) fn({ type: n, target: this }); }
  async play() { this.playCalls++; this.paused = false; this.dispatch('play'); return undefined; }
  pause() { this.paused = true; this.dispatch('pause'); }
  removeAttribute(name) { if (name === 'src') this._src = ''; }
  load() { if (!this._src) { this.currentTime = 0; this.ended = false; } }
}

function fakeParam() { return { value: 0, setValueAtTime(v) { this.value = v; }, setTargetAtTime(v) { this.value = v; }, cancelScheduledValues() {}, setValueCurveAtTime(values) { this.value = values[values.length - 1]; } }; }
class FakeAudioContext {
  constructor() { this.currentTime = 0; this.state = 'running'; this.destination = {}; this.sampleRate = 48000; }
  createGain() { return { gain: fakeParam(), connect() {} }; }
  createBiquadFilter() { return { type: '', frequency: { value: 0 }, Q: { value: 0 }, gain: fakeParam(), connect() {} }; }
  createDynamicsCompressor() { return { threshold: fakeParam(), knee: fakeParam(), ratio: fakeParam(), attack: fakeParam(), release: fakeParam(), connect() {} }; }
  createMediaElementSource() { return { connect() {} }; }
  resume() { this.state = 'running'; return Promise.resolve(); }
}

const songs = new Map();
let readFileImpl = async () => Buffer.from('audio-bytes');
const events = [];
const D = {
  songMap: songs,
  settings: { eq: { enabled: false, bands: Array(10).fill(0), preamp: 0 }, normalize: false, volume: 80, crossfade: 0, shuffle: false, repeat: 'off' },
  songById: (id) => songs.get(id) || null,
  updateSong() {},
  stats: { endSession() {}, count() {}, flushSession() {} },
  emit: (name, payload) => events.push({ name, payload }),
  on() {},
  setSetting(k, v) { this.settings[k] = v; },
  shuffleArray(a) { return a.slice(); }
};
const context = {
  D,
  window: { AudioContext: FakeAudioContext, dokitify: { readFile: (...args) => readFileImpl(...args) } },
  Audio: FakeAudio,
  URL: { createObjectURL: () => 'blob:fake-' + Math.random(), revokeObjectURL() {} },
  Blob,
  Float32Array,
  WeakSet,
  Set,
  Map,
  Math,
  Number,
  Date,
  Promise,
  setTimeout,
  clearTimeout,
  console
};
vm.runInNewContext(fs.readFileSync(path.join(__dirname, '..', 'src', 'js', 'engine.js'), 'utf8'), context, { filename: 'engine.js' });
const E = D.engine;
const wait = (ms = 25) => new Promise((resolve) => setTimeout(resolve, ms));

(async () => {
  try {
    songs.set('song-user-1', { id: 'song-user-1', path: 'user-1.m4a', duration: 30 });
    E.playList(['song-user-1'], 0);
    await wait();
    assert.strictEqual(E.isPlaying(), true, 'User 1 track should start before switching');

    E.resetForWorkspace();
    assert.strictEqual(E.isPlaying(), false, 'Workspace reset must stop all active decks');
    assert.strictEqual(E.current(), null, 'Workspace reset must clear the current track');
    assert.strictEqual(E.queue().length, 0, 'Workspace reset must clear the previous workspace queue');
    assert(FakeAudio.instances.every((a) => a.paused && !a.src), 'Both decks must be paused and have no source');
    console.log('  ok 1 - switching workspace hard-stops and releases both player decks');

    // A file read started by the old workspace must not become active after switching.
    let resolveOld;
    readFileImpl = () => new Promise((resolve) => { resolveOld = resolve; });
    E.playList(['song-user-1'], 0);
    E.resetForWorkspace();
    songs.clear();
    songs.set('song-user-2', { id: 'song-user-2', path: 'user-2.m4a', duration: 30 });
    let resolveNew;
    readFileImpl = () => new Promise((resolve) => { resolveNew = resolve; });
    E.playList(['song-user-2'], 0);
    await wait(5);
    resolveOld(Buffer.from('old-workspace-audio'));
    await wait(5);
    resolveNew(Buffer.from('new-workspace-audio'));
    await wait();
    assert.strictEqual(E.current() && E.current().id, 'song-user-2', 'Only the new workspace track may be current');
    assert.strictEqual(E.isPlaying(), true, 'The new workspace track should play normally');
    assert.strictEqual(FakeAudio.instances.filter((a) => !a.paused && !!a.src).length, 1, 'Exactly one deck may play after a workspace switch');
    console.log('  ok 2 - late async loads from the previous workspace cannot replace or duplicate the new track');

    E.resetForWorkspace();
    assert.strictEqual(E.isPlaying(), false);
    assert.strictEqual(E.queue().length, 0);
    console.log('  ok 3 - repeated workspace resets remain idempotent');
    console.log('\n3 workspace playback regression checks passed');
  } catch (error) {
    console.error('FAILED:', error);
    process.exitCode = 1;
  }
})();
