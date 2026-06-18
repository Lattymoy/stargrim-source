// ─────────────────────────────────────────────────────────────
// ambience — the looping atmosphere bed tied to the active scene.
//
// The first real slice of the audio engine: a single bed (the SPACE
// ambience, bed-cinematic) that fades in while the player is in a space
// scene (flight / map) and fades out elsewhere. Owns its own AudioContext
// + master gain in the warpTransition idiom; the playback / mixer engine
// (sfx voices, danger swell, bus structure, anti-repetition) grows from here.
//
// The runtime drives it: Runtime.goto() calls onScene(key) on every scene
// swap, and the canvas pointerdown calls resumeAmbience() so iOS can unlock
// the context on a user gesture.
//
// See docs/bible/03-Systems/Sound.md (Atmosphere beds), src/game/Runtime.js.
// ─────────────────────────────────────────────────────────────

// scene key -> bed file (basename under /audio/signature). Scenes not listed
// fade the bed out. flight + map are "between the stars" -> the SPACE bed.
/** @type {Record<string, string>} */
const SCENE_BED = {
  flight: 'bed-cinematic',
  map: 'bed-cinematic',
};

const BED_GAIN = 0.3; // bed level (ambience sits under gameplay; tune to taste)
const FADE_IN = 1.5; // seconds, bed swelling in
const FADE_OUT = 1.0; // seconds, bed fading out / swapping

let _ctx = null;
let _master = null;
const _buffers = new Map(); // file -> decoded AudioBuffer
const _loading = new Map(); // file -> in-flight decode Promise
let _current = null; // { file, src, gain } currently sounding, or null
let _wanted = null; // the bed we want sounding (guards async load races)

function ensureCtx() {
  if (typeof window === 'undefined') return null;
  if (!_ctx) {
    const AC = window.AudioContext || /** @type {any} */ (window).webkitAudioContext;
    if (!AC) return null;
    _ctx = new AC();
    _master = _ctx.createGain();
    _master.gain.value = 1;
    _master.connect(_ctx.destination);
    // iOS Safari opens new contexts suspended even inside a user gesture.
    if (_ctx.state === 'suspended' && _ctx.resume) _ctx.resume();
  } else if (_ctx.state === 'suspended' && _ctx.resume) {
    // iOS drifts back to suspended across background / foreground.
    _ctx.resume();
  }
  return _ctx;
}

/** Resume the audio context on a user gesture (the runtime's pointerdown). */
export function resumeAmbience() {
  if (_ctx && _ctx.state === 'suspended' && _ctx.resume) _ctx.resume();
}

function loadBed(file) {
  if (_buffers.has(file)) return Promise.resolve(_buffers.get(file));
  if (_loading.has(file)) return _loading.get(file);
  const c = ensureCtx();
  if (!c) return Promise.resolve(null);
  // resolve against the deploy base (Vite injects BASE_URL, e.g. '/project-pace/');
  // a page-relative path breaks when served from the site root.
  const base = (typeof import.meta !== 'undefined' && import.meta.env?.BASE_URL) || '/';
  const p = (async () => {
    try {
      const res = await fetch(`${base}audio/signature/${file}.mp3`);
      const buf = await c.decodeAudioData(await res.arrayBuffer());
      _buffers.set(file, buf);
      return buf;
    } catch (e) {
      void e;
      return null;
    } finally {
      _loading.delete(file);
    }
  })();
  _loading.set(file, p);
  return p;
}

function fadeOutCurrent(seconds) {
  if (!_current || !_ctx) {
    _current = null;
    return;
  }
  const { src, gain } = _current;
  _current = null;
  const now = _ctx.currentTime;
  try {
    gain.gain.cancelScheduledValues(now);
    gain.gain.setValueAtTime(gain.gain.value, now);
    gain.gain.linearRampToValueAtTime(0, now + seconds);
    // release the gain from the master bus once the source stops, so faded-out
    // beds do not accumulate dead nodes across scene changes. Attach the handler
    // before stop() so it is wired no matter when the stop fires.
    src.onended = () => {
      try {
        gain.disconnect();
      } catch (e2) {
        void e2;
      }
    };
    src.stop(now + seconds + 0.05);
  } catch (e) {
    void e;
  }
}

async function startBed(file) {
  const c = ensureCtx();
  if (!c) return;
  const buf = await loadBed(file);
  // a newer onScene may have changed our mind while the bed decoded.
  if (!buf || _wanted !== file) return;
  if (_current && _current.file === file) return; // already sounding
  fadeOutCurrent(FADE_OUT);
  const src = c.createBufferSource();
  src.buffer = buf;
  src.loop = true;
  const gain = c.createGain();
  src.connect(gain);
  gain.connect(_master);
  const now = c.currentTime;
  gain.gain.setValueAtTime(0, now);
  gain.gain.linearRampToValueAtTime(BED_GAIN, now + FADE_IN);
  src.start();
  _current = { file, src, gain };
}

/**
 * Play / crossfade the bed mapped to a scene (or fade out if the scene has
 * none). Called by the runtime on every scene change.
 * @param {string} sceneKey
 */
export function onScene(sceneKey) {
  const file = SCENE_BED[sceneKey] || null;
  _wanted = file;
  if (!file) {
    fadeOutCurrent(FADE_OUT);
    return;
  }
  if (_current && _current.file === file) return; // bed already sounding (e.g. flight <-> map)
  startBed(file);
}
