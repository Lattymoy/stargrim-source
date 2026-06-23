// ─────────────────────────────────────────────────────────────
// ambience — the looping atmosphere bed tied to the active scene.
//
// Each scene maps to a bed. The space scenes (flight = in a solar system, map = the
// galaxy map) play a single full-length music track; surface scenes play a per-biome
// loop. The machinery also supports an evolving SET -- equal-power crossfades to a
// random different bed every ~ROTATE_DWELL seconds (jittered) so a multi-bed scene
// never feels cyclic -- but no scene uses a multi-bed set right now. Other scenes
// fade the bed out.
// Owns its own AudioContext + master gain (the warpTransition idiom); the rest of
// the mixer engine (sfx voices, danger swell, buses) grows from here.
//
// The runtime drives it: Runtime.goto() calls onScene(key) on every scene swap (the
// bed); Runtime._tick calls setMovement(ship, intensity) each frame (the ship-drive layer
// over the bed); and the canvas pointerdown calls resumeAmbience() so iOS unlocks the
// context.
//
// See docs/bible/03-Systems/Sound.md (Atmosphere beds), src/game/Runtime.js.
// ─────────────────────────────────────────────────────────────

// Music beds are full-length tracks, not the short WAV loops: they fetch .mp3 and
// get their encoder-delay pad + any baked edge silence trimmed after decode so the
// exact content loops gaplessly (see loadBed / trimEdgeSilence).
const MUSIC_FILES = new Set(['map-wonder', 'map-lonely']);

// scene key -> bed set (an array). Both space scenes play a single full-length music
// bed in place of the old SPACE drone: 'flight' (inside a solar system) the "Wonder"
// pad, 'map' (the galaxy map) the "Lonely" pad. These are gentle/quiet sources, so the
// gain trims run high (the void drone they replaced was ~-17 dBFS; the pads ~-26/-21).
// Scenes not listed fade the bed out. A single-bed scene is a 1-element set.
/** @type {Record<string, {file:string,gain:number}[]>} */
const SCENE_BED = {
  flight: [{ file: 'map-wonder', gain: 3.7 }], // in-system pad (quiet source; trimmed down by request)
  map: [{ file: 'map-lonely', gain: 2.5 }], // galaxy-map pad; leveled to match map-wonder (trimmed down by request)
};

// Surface beds: one per biome. On landing, the surface scene resolves the body's
// biome and the runtime hands it here, so each world gets its own loop. A single-bed
// "set" reuses the set machinery (it simply never rotates). Each file is mastered to
// ~-18 LUFS; `gain` trims it per world -- lunar sits sparse and quiet, scorched full.
/** @type {Record<string, {file:string,gain:number}[]>} */
const SURFACE_BEDS = {
  LUNAR: [{ file: 'bed-surface-lunar', gain: 0.6 }],
  BARREN: [{ file: 'bed-surface-barren', gain: 0.9 }],
  ICE: [{ file: 'bed-surface-ice', gain: 0.9 }],
  SCORCHED: [{ file: 'bed-surface-scorched', gain: 1.0 }],
  VERDANT: [{ file: 'bed-surface-verdant', gain: 0.95 }],
  GAS: [{ file: 'bed-surface-gas', gain: 0.95 }],
};

const BED_GAIN = 0.3; // master bed level (ambience sits under gameplay; tune to taste)
const FADE_IN = 1.5; // seconds, the first bed swelling in on entering a set
const FADE_OUT = 1.0; // seconds, the whole set fading out on leaving
const ROTATE_DWELL = 56; // seconds a bed holds before the next crossfade
const ROTATE_JITTER = 18; // +/- random seconds on each dwell, so the cadence never ticks
const ROTATE_XFADE = 18; // seconds, equal-power crossfade from one bed to the next

// Mobile-only master EQ. A phone speaker can't move air in the deep sub-bass: it
// wastes the driver's excursion and distorts, which thins + quiets everything above
// it. On mobile we high-pass the dead sub (so the speaker stops fighting it), then
// lift the low-mid for body and the presence band for clarity, so the mix carries on
// a tiny driver. Desktop / headphones get the full range untouched. All tunable --
// these are tuned by ear on-device.
const MOBILE_EQ = true; // master switch (only ever applied on mobile)
const MOBILE_HP_FREQ = 130; // high-pass corner: drop sub the phone can't reproduce
const MOBILE_LOWMID_FREQ = 240; // low-mid body lift
const MOBILE_LOWMID_GAIN = 4.5; // dB
const MOBILE_PRESENCE_FREQ = 3200; // presence / clarity lift
const MOBILE_PRESENCE_GAIN = 3; // dB

// Phone-speaker class device? (UA covers phones/tablets; coarse pointer catches the rest.)
function isMobileAudio() {
  if (typeof navigator === 'undefined') return false;
  if (/Android|iPhone|iPad|iPod|Mobi/i.test(navigator.userAgent || '')) return true;
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(pointer: coarse)').matches
  );
}

let _ctx = null;
let _master = null;
const _buffers = new Map(); // file -> decoded AudioBuffer
const _loading = new Map(); // file -> in-flight decode Promise
let _set = null; // the active bed-set array, or null
let _idx = -1; // index in _set of the bed currently held / fading in
const _voices = []; // sounding voices: { file, src, gain }
let _rotTimer = null; // setTimeout handle for the next crossfade

function ensureCtx() {
  if (typeof window === 'undefined') return null;
  if (!_ctx) {
    const AC = window.AudioContext || /** @type {any} */ (window).webkitAudioContext;
    if (!AC) return null;
    _ctx = new AC();
    _master = _ctx.createGain();
    _master.gain.value = 1;
    // Brick-wall-ish limiter on the bus so stacked voices (e.g. a bed + the movement
    // drive) can't sum past 0 dBFS and crackle. Threshold sits just under full scale with
    // a hard knee + fast attack, so it only shaves the rare overshoot peaks -- anything
    // below it passes through clean, so levels/character are unchanged.
    const limiter = _ctx.createDynamicsCompressor();
    limiter.threshold.value = -1.5;
    limiter.knee.value = 0;
    limiter.ratio.value = 20;
    limiter.attack.value = 0.003;
    limiter.release.value = 0.12;
    // Mobile-only EQ sits between the bus and the limiter (see MOBILE_EQ): high-pass
    // the unplayable sub, then lift body + presence so it carries on a phone speaker.
    let busOut = _master;
    if (MOBILE_EQ && isMobileAudio()) {
      const hp = _ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = MOBILE_HP_FREQ;
      hp.Q.value = 0.7;
      const lowmid = _ctx.createBiquadFilter();
      lowmid.type = 'peaking';
      lowmid.frequency.value = MOBILE_LOWMID_FREQ;
      lowmid.Q.value = 0.8;
      lowmid.gain.value = MOBILE_LOWMID_GAIN;
      const presence = _ctx.createBiquadFilter();
      presence.type = 'peaking';
      presence.frequency.value = MOBILE_PRESENCE_FREQ;
      presence.Q.value = 0.7;
      presence.gain.value = MOBILE_PRESENCE_GAIN;
      _master.connect(hp);
      hp.connect(lowmid);
      lowmid.connect(presence);
      busOut = presence;
    }
    busOut.connect(limiter);
    limiter.connect(_ctx.destination);
    // iOS Safari opens new contexts suspended even inside a user gesture.
    if (_ctx.state === 'suspended' && _ctx.resume) _ctx.resume();
  } else if (_ctx.state === 'suspended' && _ctx.resume) {
    // iOS drifts back to suspended across background / foreground.
    _ctx.resume();
  }
  return _ctx;
}

/**
 * Ensure the audio context + return the shared context and the master gain, so a
 * sibling module (combatAudio) can hang its own submix off the SAME master (one
 * context, one limiter, one mobile EQ). Returns null if audio is unavailable.
 */
export function ensureAudioBus() {
  const ctx = ensureCtx();
  return ctx ? { ctx, master: _master } : null;
}

/** Resume the audio context on a user gesture (the runtime's pointerdown). */
export function resumeAmbience() {
  if (_ctx && _ctx.state === 'suspended' && _ctx.resume) _ctx.resume();
  // Warm the one-shot SFX cache on the first interaction so the first hit (e.g. the
  // pod-fire on a descent) is not delayed by a fetch + decode at trigger time.
  preloadSfx(Object.keys(SFX_GAIN));
  loadBed(MORPH_FILE); // warm the morph transform too so the first transform isn't silent
}

// Trim leading/trailing near-silence (an mp3's encoder-delay pad plus any baked
// edge silence) off a decoded buffer so a full-track music bed loops seamlessly.
// The short WAV loops are already exact PCM, so only music beds run through this.
// No-ops on a buffer/context that can't expose channel data (e.g. test stubs).
function trimEdgeSilence(buf, c) {
  if (!buf || typeof buf.getChannelData !== 'function' || !c || !c.createBuffer) return buf;
  const SIL = 0.0006; // ~-64 dBFS: silence/pad, never sustained music
  const chs = buf.numberOfChannels;
  const n = buf.length;
  const data = [];
  for (let k = 0; k < chs; k++) data.push(buf.getChannelData(k));
  const loud = (i) => {
    let m = 0;
    for (let k = 0; k < chs; k++) {
      const a = Math.abs(data[k][i]);
      if (a > m) m = a;
    }
    return m;
  };
  let s = 0;
  while (s < n && loud(s) < SIL) s++;
  let e = n - 1;
  while (e > s && loud(e) < SIL) e--;
  if (s === 0 && e === n - 1) return buf;
  const len = e - s + 1;
  const out = c.createBuffer(chs, len, buf.sampleRate);
  for (let k = 0; k < chs; k++) out.getChannelData(k).set(data[k].subarray(s, e + 1));
  return out;
}

function loadBed(file) {
  if (_buffers.has(file)) return Promise.resolve(_buffers.get(file));
  if (_loading.has(file)) return _loading.get(file);
  const c = ensureCtx();
  if (!c) return Promise.resolve(null);
  // resolve against the deploy base (Vite injects BASE_URL, e.g. '/project-pace/');
  // a page-relative path breaks when served from the site root.
  const base = (typeof import.meta !== 'undefined' && import.meta.env?.BASE_URL) || '/';
  const music = MUSIC_FILES.has(file);
  const p = (async () => {
    try {
      // Short loops are WAV: a looping mp3 carries encoder-delay padding the browser
      // can't trim without a gapless header, so it clicks at every seam, and WAV
      // decodes to exact PCM. Music beds are long full tracks (WAV would be ~30MB
      // each), so they stay mp3 and get their silent edges trimmed after decode
      // (trimEdgeSilence) -- that removes the same padding, so the content loops clean.
      const res = await fetch(`${base}audio/signature/${file}.${music ? 'mp3' : 'wav'}`);
      let buf = await c.decodeAudioData(await res.arrayBuffer());
      if (music) buf = trimEdgeSilence(buf, c);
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

// Equal-power gain ramp between two levels: power (gain^2) moves linearly, so two
// voices crossfading through it hold constant total power (no dip at the midpoint).
function eqPowerCurve(from, to) {
  const n = 48;
  const a = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1);
    a[i] = Math.sqrt(from * from * (1 - t) + to * to * t);
  }
  return a;
}

// Start one bed of the active set looping, fading in over `fadeSec`. Pushes the
// voice and returns it (or null if its buffer is not decoded yet).
function startVoice(idx, fadeSec) {
  const c = _ctx;
  if (!c || !_set || !_set[idx]) return null;
  const { file, gain: trim } = _set[idx];
  const buf = _buffers.get(file);
  if (!buf) return null;
  const src = c.createBufferSource();
  src.buffer = buf;
  src.loop = true;
  const g = c.createGain();
  src.connect(g);
  g.connect(_master);
  const target = BED_GAIN * trim;
  const now = c.currentTime;
  g.gain.setValueAtTime(0, now);
  g.gain.setValueCurveAtTime(eqPowerCurve(0, target), now, Math.max(0.05, fadeSec));
  src.start();
  const voice = { file, src, gain: g };
  _voices.push(voice);
  return voice;
}

// Fade a voice out over `fadeSec`, stop its source, and release its gain from the
// bus when the source ends (so faded-out beds never accumulate dead nodes).
function fadeOutVoice(voice, fadeSec) {
  if (!voice || !_ctx) return;
  const { src, gain: g } = voice;
  const i = _voices.indexOf(voice);
  if (i >= 0) _voices.splice(i, 1);
  const now = _ctx.currentTime;
  const cur = g.gain.value;
  try {
    g.gain.cancelScheduledValues(now);
    g.gain.setValueAtTime(cur, now);
    g.gain.setValueCurveAtTime(eqPowerCurve(cur, 0), now, Math.max(0.05, fadeSec));
    src.onended = () => {
      try {
        g.disconnect();
      } catch (e2) {
        void e2;
      }
    };
    src.stop(now + fadeSec + 0.1);
  } catch (e) {
    void e;
  }
}

function scheduleRotate() {
  if (_rotTimer) {
    clearTimeout(_rotTimer);
    _rotTimer = null;
  }
  if (!_set || _set.length < 2) return; // a single-bed set never rotates
  const ms = (ROTATE_DWELL + (Math.random() * 2 - 1) * ROTATE_JITTER) * 1000;
  _rotTimer = setTimeout(rotate, Math.max(8000, ms));
}

// Crossfade the active set to a random different bed, then schedule the next.
function rotate() {
  _rotTimer = null;
  if (!_set || _voices.length === 0) return;
  const set = _set;
  let nidx = _idx;
  if (set.length > 1) {
    while (nidx === _idx) nidx = Math.floor(Math.random() * set.length);
  }
  const begin = () => {
    if (_set !== set) return; // left the set while the next bed decoded
    const v = startVoice(nidx, ROTATE_XFADE);
    if (v) {
      for (const o of _voices.filter((x) => x !== v)) fadeOutVoice(o, ROTATE_XFADE);
      _idx = nidx;
    }
    scheduleRotate();
  };
  const file = set[nidx].file;
  if (_buffers.has(file)) begin();
  else
    loadBed(file).then((b) => {
      if (b) begin();
      else scheduleRotate();
    });
}

// Resolve the bed-set for a scene. The surface scene picks per the landed body's
// biome (handed in via opts); every other scene maps straight off SCENE_BED.
function bedSetFor(sceneKey, opts) {
  if (sceneKey === 'surface') {
    const biome = opts && opts.biome;
    return (biome && SURFACE_BEDS[biome]) || null;
  }
  return SCENE_BED[sceneKey] || null;
}

/**
 * Fade the active bed out without bringing in a replacement -- used as a warp lands,
 * before onScene swaps the destination bed in, so the outgoing music clears while the
 * warp finishes and the new bed then fades into a clean space. Clears the set + the
 * rotation so nothing restarts; a following onScene starts fresh.
 * @param {number} [fadeSec]
 */
export function fadeOutBed(fadeSec) {
  if (_rotTimer) {
    clearTimeout(_rotTimer);
    _rotTimer = null;
  }
  for (const o of _voices.slice()) fadeOutVoice(o, fadeSec != null ? fadeSec : FADE_OUT);
  _set = null;
  _idx = -1;
}

// ─────────────────────────────────────────────────────────────
// One-shot SFX, fired through the ambience bus so they share the master limiter
// (a loud transient stacked on a bed can't clip). Per-sfx default gains in SFX_GAIN;
// decoded buffers are cached after first use. Fire-and-forget -- a missing file is
// swallowed so it can never break a transition.
// ─────────────────────────────────────────────────────────────
const _sfxCache = new Map();
const SFX_GAIN = { 'pod-fire': 0.45, descent: 0.13, ascent: 0.13 };

// Fetch + decode a one-shot into the cache (or return the cached buffer). Awaiting
// this is the slow path; preloadSfx() warms it ahead of time so playSfx is instant.
async function _loadSfx(name) {
  const cached = _sfxCache.get(name);
  if (cached) return cached;
  const c = ensureCtx();
  if (!c) return null;
  try {
    const base = (typeof import.meta !== 'undefined' && import.meta.env?.BASE_URL) || '/';
    const res = await fetch(`${base}audio/sfx/${name}.mp3`);
    const buf = await c.decodeAudioData(await res.arrayBuffer());
    _sfxCache.set(name, buf);
    return buf;
  } catch {
    return null; // a missing / undecodable sfx must never break a transition
  }
}

/** Decode SFX into the cache ahead of need so the first play is not late. */
export function preloadSfx(names) {
  for (const n of names) _loadSfx(n);
}

/**
 * Fire a one-shot SFX by its file stem under audio/sfx/ (mp3).
 * @param {string} name
 * @param {number} [gain] linear gain; defaults to SFX_GAIN[name] (or 1)
 */
export async function playSfx(name, gain) {
  const c = ensureCtx();
  if (!c) return;
  // Cache hit -> start synchronously (no await), so a preloaded sfx fires this frame.
  let buf = _sfxCache.get(name);
  if (!buf) buf = await _loadSfx(name);
  if (!buf) return;
  const src = c.createBufferSource();
  src.buffer = buf;
  const g = c.createGain();
  g.gain.value = gain ?? SFX_GAIN[name] ?? 1;
  src.connect(g);
  g.connect(_master);
  src.start();
}

/**
 * Play / evolve the bed mapped to a scene (or fade out if the scene has none).
 * Called by the runtime on every scene change. For the surface scene, the bed is
 * chosen by the landed body's biome, passed in opts.
 * @param {string} sceneKey
 * @param {{biome?: string}} [opts]
 */
export function onScene(sceneKey, opts) {
  const set = bedSetFor(sceneKey, opts);
  if (set === _set) return; // same set still active (e.g. flight <-> map) -> keep evolving
  if (_rotTimer) {
    clearTimeout(_rotTimer);
    _rotTimer = null;
  }
  for (const o of _voices.slice()) fadeOutVoice(o, FADE_OUT);
  _set = set;
  _idx = -1;
  if (!set) return;
  ensureCtx();
  for (const b of set) loadBed(b.file); // preload so crossfades are instant
  const start = Math.floor(Math.random() * set.length);
  const begin = () => {
    if (_set !== set) return; // scene changed again while decoding
    const v = startVoice(start, FADE_IN);
    if (v) _idx = start;
    scheduleRotate();
  };
  const file = set[start].file;
  if (_buffers.has(file)) begin();
  else
    loadBed(file).then((b) => {
      if (b) begin();
    });
}

// ─────────────────────────────────────────────────────────────
// Procedural music -- a generative breathing layer for planet surfaces. Unlike the
// continuous beds, it FADES IN, holds a phrase, FADES OUT, then goes SILENT for a gap
// before the next, so a world is never wall-to-wall music. An open-fifth pad + a sub
// drone + sparse melodic notes from a minor pentatonic, all synthesized (no files).
// Tuning locked with Mac (a starting point -- re-tune on device). The runtime drives
// it: startMusic on a surface swap, stopMusic on every other scene.
// ─────────────────────────────────────────────────────────────
// The procedural music rolls a fresh PLANET on each surface visit -- a root, a mode, and a
// slow chord progression -- so worlds vary in key + colour instead of sitting on one fixed
// minor-pentatonic chord. A phrase voices the progression's current chord; the melody draws
// from the mode + leans on that chord's tones; the progression advances each phrase. The
// breathing timings (fade / phrase / gap) and the layer level are unchanged.
const MUSIC = {
  keyBase: 110, // A2 -- a roll picks a root within a tritone of this
  fadeIn: 4,
  fadeOut: 6,
  phrase: 20,
  gap: 25,
  density: 3.0,
  brightness: 1200,
};
const MUSIC_GAIN = 0.5; // the whole layer's level under the bed (tune by ear)
const musicSemi = (n) => Math.pow(2, n / 12);

// the mode palette (one octave of semitones + a harmonic family for the progressions)
const MUSIC_MODES = {
  Aeolian: { deg: [0, 2, 3, 5, 7, 8, 10], fam: 'min' },
  Dorian: { deg: [0, 2, 3, 5, 7, 9, 10], fam: 'min' },
  Phrygian: { deg: [0, 1, 3, 5, 7, 8, 10], fam: 'min' },
  Lydian: { deg: [0, 2, 4, 6, 7, 9, 11], fam: 'maj' },
  Mixolydian: { deg: [0, 2, 4, 5, 7, 9, 10], fam: 'maj' },
};
// gentle 2-4 chord modal loops, by family (degrees into the mode)
const MUSIC_PROGS = {
  min: [
    [0, 5, 2, 6],
    [0, 3],
    [0, 5],
    [0, 6, 5, 0],
    [0, 2, 3, 0],
    [0, 4, 5, 0],
  ],
  maj: [
    [0, 3, 4, 0],
    [0, 5, 3, 4],
    [0, 3],
    [0, 4],
    [0, 5, 3, 0],
    [0, 3, 5, 3],
  ],
};

let _planet = null; // { key, modeName, mode, prog, progIdx, melIdx } -- the world's music identity

// roll a fresh planet: a root within a tritone of keyBase, a random mode, a progression for its family
function rollMusicPlanet() {
  const names = Object.keys(MUSIC_MODES);
  const modeName = names[Math.floor(Math.random() * names.length)];
  const m = MUSIC_MODES[modeName];
  const progs = MUSIC_PROGS[m.fam];
  _planet = {
    key: MUSIC.keyBase * musicSemi(Math.floor(Math.random() * 12) - 7),
    modeName,
    mode: m.deg,
    prog: progs[Math.floor(Math.random() * progs.length)],
    progIdx: 0,
    melIdx: 7,
  };
}
// the diatonic triad on a progression degree (root/third/fifth as mode semitones, octave-wrapped)
function musicTriad(d) {
  const m = _planet.mode;
  const n = m.length;
  return [0, 2, 4].map((k) => m[(d + k) % n] + 12 * Math.floor((d + k) / n));
}

let _musicOn = false;
let _musicTimer = null;
let _musicMaster = null; // the layer's gain -> _master; created on the first start
let _musicOscs = []; // live oscillators, for stop
let _musicGains = []; // live phrase gains, for a graceful fade on stop

// One melodic note from the planet's mode, leaning toward the current chord's tones: two
// detuned voices (triangle + sine) through a lowpass, soft attack + long decay, panned for
// width. Connects to the phrase gain so it fades out with the phrase.
function musicNote(t, dest, chord) {
  _planet.melIdx = Math.max(
    0,
    Math.min(13, _planet.melIdx + Math.round((Math.random() - 0.5) * 4)),
  );
  const m = _planet.mode;
  const n = m.length;
  let sc = m[_planet.melIdx % n] + 12 * Math.floor(_planet.melIdx / n);
  if (Math.random() < 0.55) {
    // snap to the nearest chord tone (within two octaves) so the line fits the harmony
    let best = sc;
    let bd = 99;
    for (const oct of [0, 12]) {
      for (const ct of chord) {
        if (Math.abs(ct + oct - sc) < bd) {
          bd = Math.abs(ct + oct - sc);
          best = ct + oct;
        }
      }
    }
    sc = best;
  }
  const f = _planet.key * 2 * musicSemi(sc);
  const o = _ctx.createOscillator();
  o.type = 'triangle';
  o.frequency.value = f;
  const o2 = _ctx.createOscillator();
  o2.type = 'sine';
  o2.frequency.value = f;
  o2.detune.value = 6;
  const lp = _ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = MUSIC.brightness * 1.5;
  const g = _ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(0.11, t + 0.4);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 3.6);
  const pan = _ctx.createStereoPanner();
  pan.pan.value = Math.random() * 1.4 - 0.7;
  o.connect(lp);
  o2.connect(lp);
  lp.connect(g);
  g.connect(pan);
  pan.connect(dest);
  o.start(t);
  o2.start(t);
  o.stop(t + 4);
  o2.stop(t + 4);
  _musicOscs.push(o, o2);
}

// One phrase: the progression's current chord voiced as a pad (each triad tone + the root
// octave, two detuned saws) + a sub on the chord root, under a fade-in / hold / fade-out
// gain, with melody from the mode sprinkled across the hold. Returns the phrase length.
function playMusicPhrase(t0) {
  const total = MUSIC.fadeIn + MUSIC.phrase + MUSIC.fadeOut;
  const chord = musicTriad(_planet.prog[_planet.progIdx]);
  const pg = _ctx.createGain();
  pg.gain.setValueAtTime(0.0001, t0);
  pg.gain.exponentialRampToValueAtTime(1, t0 + MUSIC.fadeIn);
  pg.gain.setValueAtTime(1, t0 + MUSIC.fadeIn + MUSIC.phrase);
  pg.gain.exponentialRampToValueAtTime(0.0001, t0 + total);
  pg.connect(_musicMaster);
  const lp = _ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = MUSIC.brightness;
  lp.Q.value = 0.5;
  lp.connect(pg);
  const padEnd = t0 + total + 0.3;
  for (const ct of [...chord, chord[0] + 12]) {
    for (const det of [-4, 4]) {
      const o = _ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.value = _planet.key * musicSemi(ct);
      o.detune.value = det;
      const g = _ctx.createGain();
      g.gain.value = 0.045;
      o.connect(g);
      g.connect(lp);
      o.start(t0);
      o.stop(padEnd);
      _musicOscs.push(o);
    }
  }
  const sub = _ctx.createOscillator();
  sub.type = 'sine';
  sub.frequency.value = _planet.key * musicSemi(chord[0]) * 0.5;
  const sg = _ctx.createGain();
  sg.gain.value = 0.4;
  sub.connect(sg);
  sg.connect(pg);
  sub.start(t0);
  sub.stop(padEnd);
  _musicOscs.push(sub);
  let nt = t0 + MUSIC.fadeIn * 0.6;
  const melEnd = t0 + MUSIC.fadeIn + MUSIC.phrase;
  const dens = MUSIC.density * (0.7 + Math.random() * 0.7); // density drifts per phrase
  while (nt < melEnd) {
    musicNote(nt, pg, chord);
    nt += dens * (0.6 + Math.random() * 0.9);
  }
  _musicGains.push(pg);
  return total;
}

// The cycle: play a phrase, then wait its length + a randomized gap of silence, repeat.
function musicLoop() {
  if (!_musicOn) return;
  // the previous phrase's nodes have all stopped by now (a phrase runs shorter than
  // phrase + gap), so drop their refs before the next one -- bounds the live arrays to a
  // single phrase instead of growing across a long surface visit.
  _musicOscs = [];
  _musicGains = [];
  const total = playMusicPhrase(_ctx.currentTime + 0.1);
  _planet.progIdx = (_planet.progIdx + 1) % _planet.prog.length; // walk the progression each phrase
  const gap = MUSIC.gap * (0.7 + Math.random() * 0.6);
  _musicTimer = setTimeout(musicLoop, (total + gap) * 1000);
}

/**
 * Begin the procedural-music cycle (idempotent -- a second call while running is a no-op).
 * `fresh` (default true) rolls a new planet (key + mode + progression); pass false to resume
 * the current planet unchanged (e.g. when combat music hands back after a fight).
 * Opens with a beat of silence so arrival is quiet, then the first phrase breathes in.
 */
export function startMusic(fresh = true) {
  if (_musicOn) return;
  if (!ensureCtx()) return;
  if (!_musicMaster) {
    _musicMaster = _ctx.createGain();
    _musicMaster.gain.value = MUSIC_GAIN;
    _musicMaster.connect(_master);
  }
  if (fresh || !_planet) rollMusicPlanet(); // a new surface visit rolls a fresh planet; a resume keeps it
  _musicOn = true;
  const initial = MUSIC.gap * (0.4 + Math.random() * 0.5);
  _musicTimer = setTimeout(musicLoop, initial * 1000);
}

/** Halt the cycle + fade the active phrase out gracefully (never a hard cut). */
export function stopMusic() {
  if (!_musicOn) return;
  _musicOn = false;
  if (_musicTimer) {
    clearTimeout(_musicTimer);
    _musicTimer = null;
  }
  if (!_ctx) return;
  const now = _ctx.currentTime;
  for (const g of _musicGains) {
    try {
      g.gain.cancelScheduledValues(now);
      g.gain.setValueAtTime(Math.max(0.0001, g.gain.value), now);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.6);
    } catch {
      // node already ended -- nothing to fade
    }
  }
  for (const o of _musicOscs) {
    try {
      o.stop(now + 0.7);
    } catch {
      // already stopped
    }
  }
  _musicGains = [];
  _musicOscs = [];
}

/** Test-only: the music layer's live state ({ on, voices, planet }). */
export function __musicState() {
  return {
    on: _musicOn,
    voices: _musicOscs.length,
    planet: _planet
      ? { modeName: _planet.modeName, prog: _planet.prog, progIdx: _planet.progIdx }
      : null,
  };
}

// ─────────────────────────────────────────────────────────────
// Movement drive -- the ship's engine OVER the bed. The VESSEL (mothership) and the
// STARSHIP (surface flight form) each play a looping SAMPLE; gain swells with motion and
// pitch revs per MOVE_REV (the vessel stays flat, the starship sweeps). The ROVER
// (surface ground form) is SYNTHESIZED procedurally instead -- no sample -- a dark tonal
// drone whose synth revs directly. The active voice keys off the SHIP, so an unmapped
// ship (or ship === null) fades it out. The runtime calls setMovement() each frame from
// the active scene's shipMotion(), and forces null during descent/ascent so the space
// drive never rides into a landing. One voice, crossfaded only when the ship changes.
// ─────────────────────────────────────────────────────────────
const MOVE_GAIN_IDLE = 0.18; // parked / hovering -- the drive idling quiet
const MOVE_GAIN_FULL = 0.6; // at full speed -- the drive wide open
const MOVE_TC = 0.16; // setTargetAtTime time constant -- how fast the drive chases speed
const TERRAIN_TC = 0.08; // the terrain layer chases speed + the ground-contact gate faster than
// the engine, so the gravel cuts crisply on takeoff and returns on touchdown
const MOVE_XFADE = 0.8; // seconds, fade the drive out / swap on a ship change

// The rover runs TWO drive layers at once: the synthesized engine (ROVER_DRIVE below) and
// a terrain-contact sample -- the deep gravel roll under the wheels (CC0, Freesound #637162),
// gated to silence at rest and swelling with speed. TERRAIN_KEY routes it through the sample
// machinery as a pseudo-ship.
const TERRAIN_KEY = 'rover-terrain';

const MOVE_SAMPLE = {
  vessel: 'travel-vessel',
  starship: 'travel-starship',
  [TERRAIN_KEY]: 'drive-rover-terrain',
}; // sample drives
// Per-ship playbackRate sweep idle -> full so a sample drive REVS with speed (not just
// louder). The vessel stays flat (character fixed); the starship flight drive sweeps; the
// terrain grit speeds up gently with the rover. [idleRate, fullRate] -- tunable by ear.
const MOVE_REV = { vessel: [1.0, 1.0], starship: [0.92, 1.12], [TERRAIN_KEY]: [0.96, 1.1] };

// Per-ship gain trim over the shared idle/full envelope. NORMALIZE the synth rover down (its
// oscillators run ~7dB hotter than the samples), MIX the starship well under, and SET the terrain
// layer under the engine (the gravel was riding too loud). Default 1.0 where unlisted. Tuned by
// ear -- the starship flight + the terrain grit both sit well below the rover engine.
const MOVE_LEVEL = { starship: 0.28, rover: 0.46, [TERRAIN_KEY]: 0.6 };

// The rover drive is synthesized (tuned by ear in procedural-hover.html): a detuned
// saw pair + sub through a low lowpass, plus a little air -- dark and tonal, no throb.
const ROVER_DRIVE = { fund: 39, det: 2.8, cut: 90, sub: 0.02, body: 0.55, tr: 0.5, td: 0, n: 0.14 };

// Off the ground the rover engine free-revs (no wheel load): push the synth toward full-rev
// while airborne (gain/energy) AND lift its pitch by AIR_REV_PITCH on top of the speed-rev (the
// speed-rev range alone is narrow), so the note clearly climbs, then settles on touchdown.
const AIR_REV_BOOST = 0.35;
const AIR_REV_PITCH = 1.18;

// Tyre-plant one-shot on touchdown (procedural): a low thump (the body) + a short gravel crunch
// (the tyres biting the dirt). Levels tune by ear.
const PLANT_GAIN = 0.22; // overall plant level (lowered from 0.35 -- the tyre touchdown ran loud)
const PLANT_THUMP_F = 95; // thump start freq (chirps down to ~0.5x) -- the landing body
const PLANT_CRUNCH_F = 1300; // gravel-scatter bandpass centre
const PLANT_CRUNCH_G = 0.8; // the crunch level

let _moveVoice = null; // active drive voice (sample or procedural), or null
let _moveShip = null; // active ship key, or null
let _moveInt = 0; // last applied motion intensity (0..1)
let _terrainVoice = null; // the rover's terrain-contact sample layer (rover only), or null
let _grounded = true; // rover ground contact -- gates the terrain layer (false = airborne)

// ---- sample drives (vessel, starship): gain swells with motion; pitch revs per MOVE_REV ----
function startSampleVoice(ship) {
  const c = _ctx;
  const file = MOVE_SAMPLE[ship];
  const buf = file && _buffers.get(file);
  if (!c || !buf) return null;
  const rev = MOVE_REV[ship] || [1, 1];
  const fromZero = ship === TERRAIN_KEY; // terrain has no idle floor -- silent at rest
  const tc = fromZero ? TERRAIN_TC : MOVE_TC; // terrain chases faster (crisp ground gate)
  const src = c.createBufferSource();
  src.buffer = buf;
  src.loop = true;
  src.playbackRate.setValueAtTime(rev[0], c.currentTime); // start at idle pitch
  const out = c.createGain();
  src.connect(out);
  out.connect(_master);
  out.gain.setValueAtTime(0, c.currentTime); // swells in via the first apply
  src.start();
  return { kind: 'sample', ship, src, out, rev, fromZero, tc };
}
function applySample(voice, t) {
  const now = _ctx.currentTime;
  const lvl = MOVE_LEVEL[voice.ship] || 1;
  // engine drives hold an idle floor (they hum at rest); the terrain layer swells from
  // silence (no rolling when stopped) -- a linear ramp from 0.
  const base = voice.fromZero
    ? MOVE_GAIN_FULL * t
    : MOVE_GAIN_IDLE + (MOVE_GAIN_FULL - MOVE_GAIN_IDLE) * t;
  const tc = voice.tc || MOVE_TC;
  voice.out.gain.setTargetAtTime(base * lvl, now, tc);
  const rev = voice.rev;
  voice.src.playbackRate.setTargetAtTime(rev[0] + (rev[1] - rev[0]) * t, now, tc);
}

// ---- the starship: a synthesized drive (no sample) ----
let _noiseBuf = null;
function noiseBuffer(c) {
  if (_noiseBuf) return _noiseBuf;
  const n = Math.max(1, c.sampleRate | 0);
  _noiseBuf = c.createBuffer(1, n, c.sampleRate || 44100);
  const d = _noiseBuf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return _noiseBuf;
}
function startProcVoice(ship, p) {
  const c = _ctx;
  if (!c) return null;
  const out = c.createGain();
  out.gain.setValueAtTime(0, c.currentTime); // swells in via the first apply
  out.connect(_master);
  const throb = c.createGain(); // amplitude throb (LFO-modulated); flat when td = 0
  throb.gain.value = 0.7 - p.td * 0.35;
  throb.connect(out);
  const lp = c.createBiquadFilter(); // the dark lowpass -- the warmth
  lp.type = 'lowpass';
  lp.frequency.value = p.cut;
  lp.Q.value = 0.7;
  lp.connect(throb);
  const bodyG = c.createGain();
  bodyG.gain.value = p.body;
  bodyG.connect(lp);
  const o1 = c.createOscillator(); // detuned saw pair -> the beat / churn
  o1.type = 'sawtooth';
  o1.frequency.value = p.fund;
  o1.connect(bodyG);
  const o2 = c.createOscillator();
  o2.type = 'sawtooth';
  o2.frequency.value = p.fund + p.det;
  o2.connect(bodyG);
  const subG = c.createGain(); // sub sine for weight
  subG.gain.value = p.sub;
  subG.connect(throb);
  const sub = c.createOscillator();
  sub.type = 'sine';
  sub.frequency.value = p.fund;
  sub.connect(subG);
  const ns = c.createBufferSource(); // a little air / breath
  ns.buffer = noiseBuffer(c);
  ns.loop = true;
  const nlp = c.createBiquadFilter();
  nlp.type = 'lowpass';
  nlp.frequency.value = 500;
  const nG = c.createGain();
  nG.gain.value = p.n;
  ns.connect(nlp);
  nlp.connect(nG);
  nG.connect(throb);
  const lfo = c.createOscillator(); // slow throb
  lfo.type = 'sine';
  lfo.frequency.value = p.tr;
  const lfoG = c.createGain();
  lfoG.gain.value = p.td * 0.5;
  lfo.connect(lfoG);
  lfoG.connect(throb.gain);
  const flu = c.createOscillator(); // faster flutter
  flu.type = 'sine';
  flu.frequency.value = 10;
  const fluG = c.createGain();
  fluG.gain.value = p.td * 0.18;
  flu.connect(fluG);
  fluG.connect(throb.gain);
  const oscs = [o1, o2, sub, ns, lfo, flu];
  oscs.forEach((o) => o.start());
  return { kind: 'proc', ship, p, out, o1, o2, sub, lp, lfo, ns, oscs };
}
// Speed revs the synth: pitch up, open the lowpass, quicken the throb, lift the gain.
function applyProc(voice, t) {
  const now = _ctx.currentTime;
  const p = voice.p;
  const pitchMul = _grounded ? 1 : AIR_REV_PITCH; // free-rev lifts the note off the ground
  const F = p.fund * (0.9 + 0.35 * t) * pitchMul;
  voice.o1.frequency.setTargetAtTime(F, now, MOVE_TC);
  voice.o2.frequency.setTargetAtTime(F + p.det, now, MOVE_TC);
  voice.sub.frequency.setTargetAtTime(F, now, MOVE_TC);
  voice.lp.frequency.setTargetAtTime(p.cut * (0.8 + 0.8 * t), now, MOVE_TC);
  voice.lfo.frequency.setTargetAtTime(p.tr * (1 + 0.5 * t), now, MOVE_TC);
  const lvl = MOVE_LEVEL[voice.ship] || 1;
  voice.out.gain.setTargetAtTime(
    (MOVE_GAIN_IDLE + (MOVE_GAIN_FULL - MOVE_GAIN_IDLE) * t) * lvl,
    now,
    MOVE_TC,
  );
}

// ---- dispatch (works on either voice kind) ----
function applyVoice(voice, intensity) {
  if (!voice || !_ctx) return;
  const t = Math.max(0, Math.min(1, intensity));
  if (voice.kind === 'proc') applyProc(voice, t);
  else applySample(voice, t);
}
function fadeOutDrive(voice) {
  if (!voice || !_ctx) return;
  const now = _ctx.currentTime;
  try {
    voice.out.gain.cancelScheduledValues(now);
    voice.out.gain.setValueAtTime(voice.out.gain.value, now);
    voice.out.gain.linearRampToValueAtTime(0, now + MOVE_XFADE);
    const stopAt = now + MOVE_XFADE + 0.1;
    if (voice.kind === 'proc') {
      voice.oscs.forEach((o) => {
        try {
          o.stop(stopAt);
        } catch (e2) {
          void e2;
        }
      });
      voice.ns.onended = () => {
        try {
          voice.out.disconnect();
        } catch (e2) {
          void e2;
        }
      };
    } else {
      voice.src.onended = () => {
        try {
          voice.out.disconnect();
        } catch (e2) {
          void e2;
        }
      };
      voice.src.stop(stopAt);
    }
  } catch (e) {
    void e;
  }
}

// The rover layers a terrain-contact sample under its synthesized engine, gated to ground
// contact (silent while airborne). Loads on first need, then starts alongside the engine;
// safe against a mid-decode ship change.
function startTerrainLayer() {
  const file = MOVE_SAMPLE[TERRAIN_KEY];
  const begin = () => {
    if (_moveShip !== 'rover' || _terrainVoice) return; // ship changed / raced while decoding
    _terrainVoice = startSampleVoice(TERRAIN_KEY);
    applyVoice(_terrainVoice, _grounded ? _moveInt : 0);
  };
  if (_buffers.has(file)) begin();
  else
    loadBed(file).then((b) => {
      if (b) begin();
    });
}

// Off the ground the rover engine free-revs: while airborne, push the synth toward full-rev.
function engineDrive(t) {
  return _grounded ? t : Math.min(1, t + AIR_REV_BOOST);
}

// A tyre-plant one-shot on touchdown -- a low thump (mass/suspension) under a short gravel
// crunch (the tyres biting the dirt). Fire-and-forget; self-disconnects.
function playPlant() {
  const c = _ctx;
  if (!c) return;
  const now = c.currentTime;
  const out = c.createGain();
  out.gain.value = PLANT_GAIN;
  out.connect(_master);
  // thump: a short sine dropping in pitch -- the body of the landing
  const thump = c.createOscillator();
  thump.type = 'sine';
  thump.frequency.setValueAtTime(PLANT_THUMP_F, now);
  thump.frequency.exponentialRampToValueAtTime(PLANT_THUMP_F * 0.5, now + 0.12);
  const tg = c.createGain();
  tg.gain.setValueAtTime(1, now);
  tg.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
  thump.connect(tg);
  tg.connect(out);
  thump.start(now);
  thump.stop(now + 0.18);
  // crunch: a noise burst through a bandpass -- the gravel scatter
  const ns = c.createBufferSource();
  ns.buffer = noiseBuffer(c);
  const bp = c.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.value = PLANT_CRUNCH_F;
  bp.Q.value = 0.6;
  const ng = c.createGain();
  ng.gain.setValueAtTime(PLANT_CRUNCH_G, now);
  ng.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
  ns.connect(bp);
  bp.connect(ng);
  ng.connect(out);
  ns.start(now);
  ns.stop(now + 0.2); // outlast the thump (0.18) so out disconnects only after both finish
  ns.onended = () => {
    try {
      out.disconnect();
    } catch (e) {
      void e;
    }
  };
}

/**
 * Drive the movement layer from the active scene each frame.
 * @param {('vessel'|'starship'|'rover'|null)} ship  which ship's drive (null = none)
 * @param {number} intensity  motion 0..1: 0 = idle (low gain, idle pitch), 1 = full speed
 * @param {boolean} [grounded]  rover ground contact -- false (airborne) silences the terrain layer
 */
export function setMovement(ship, intensity, grounded = true) {
  if (!ensureCtx()) return;
  const t = Math.max(0, Math.min(1, intensity || 0));
  const g = grounded !== false; // ground contact gate for the terrain (false = airborne)
  const key = ship || null;
  if (key !== _moveShip) {
    if (_moveVoice) {
      fadeOutDrive(_moveVoice);
      _moveVoice = null;
    }
    if (_terrainVoice) {
      fadeOutDrive(_terrainVoice);
      _terrainVoice = null;
    }
    _moveShip = key;
    _moveInt = t;
    _grounded = g;
    if (!key) return;
    if (key === 'rover') {
      // synthesized engine -- no asset to load, starts this frame -- plus the terrain layer
      _moveVoice = startProcVoice(key, ROVER_DRIVE);
      applyVoice(_moveVoice, engineDrive(t));
      startTerrainLayer();
    } else {
      const file = MOVE_SAMPLE[key];
      if (!file) return; // starship has no drive yet -> silent until a sound is chosen
      const begin = () => {
        if (_moveShip !== key || _moveVoice) return; // changed again while decoding
        _moveVoice = startSampleVoice(key);
        applyVoice(_moveVoice, _moveInt);
      };
      if (_buffers.has(file)) begin();
      else
        loadBed(file).then((b) => {
          if (b) begin();
        });
    }
    return;
  }
  // same drive: re-apply when speed OR ground contact changes -- the rover can leave the
  // ground at a steady speed (a jump), and the terrain must still cut. The engine runs either
  // way (free-revving while airborne); only the terrain is gated. A tyre-plant fires on the
  // touchdown edge.
  const landed = _moveShip === 'rover' && g && !_grounded; // airborne -> grounded this frame
  if (Math.abs(t - _moveInt) > 0.01 || g !== _grounded) {
    _moveInt = t;
    _grounded = g;
    applyVoice(_moveVoice, engineDrive(t));
    if (_terrainVoice) applyVoice(_terrainVoice, g ? t : 0);
  }
  if (landed) playPlant();
}

// ── BOOSTER thrust ───────────────────────────────────────────────────────────────
// A procedural jet/rocket thrust (dark, rumble-heavy -- tuned in booster-lab.html): bright
// lowpassed noise (the roar, whose cutoff spools up on ignition) over a low rumble body. Driven
// by the live boost 0..1 (buggy.boostHeat) -- the rover's blue flame + the walker's joint
// boosters share that signal. The graph is reused for the enemy bots (one short voice per leap)
// in stage 2.
const BOOSTER = {
  bright: 950,
  rumble: 1.4,
  rumbleF: 280,
  sweep: 0.64,
  attack: 0.05,
  decay: 0.43,
  gain: 0.06,
};

let _boostVoice = null; // the sustained player booster voice, or null
let _boostInt = 0; // last applied boost intensity (0..1)

function startBoosterVoice() {
  const c = _ctx;
  if (!c) return null;
  const now = c.currentTime;
  const out = c.createGain();
  out.gain.setValueAtTime(0, now); // swells in via the first apply (the ignition)
  out.connect(_master);
  const noise = c.createBufferSource();
  noise.buffer = noiseBuffer(c);
  noise.loop = true;
  const lp = c.createBiquadFilter(); // the roar -- cutoff spools up on ignition
  lp.type = 'lowpass';
  lp.Q.value = 0.7;
  lp.frequency.setValueAtTime(BOOSTER.bright * (1 - BOOSTER.sweep * 0.7), now); // dull at ignition
  const roarG = c.createGain();
  roarG.gain.value = 1;
  noise.connect(lp);
  lp.connect(roarG);
  roarG.connect(out);
  const rlp = c.createBiquadFilter(); // the low thrust body
  rlp.type = 'lowpass';
  rlp.frequency.value = BOOSTER.rumbleF;
  rlp.Q.value = 0.8;
  const rumbleG = c.createGain();
  rumbleG.gain.value = BOOSTER.rumble;
  noise.connect(rlp);
  rlp.connect(rumbleG);
  rumbleG.connect(out);
  noise.start();
  return { noise, out, lp };
}
function applyBoost(voice, t) {
  const now = _ctx.currentTime;
  voice.out.gain.setTargetAtTime(BOOSTER.gain * t, now, BOOSTER.attack);
  voice.lp.frequency.setTargetAtTime(BOOSTER.bright * (0.55 + 0.45 * t), now, BOOSTER.attack);
}
function fadeBooster(voice) {
  const now = _ctx.currentTime;
  try {
    voice.out.gain.cancelScheduledValues(now);
    voice.out.gain.setValueAtTime(voice.out.gain.value, now);
    voice.out.gain.linearRampToValueAtTime(0, now + BOOSTER.decay);
    voice.noise.stop(now + BOOSTER.decay + 0.05);
    voice.noise.onended = () => {
      try {
        voice.out.disconnect();
      } catch (e) {
        void e;
      }
    };
  } catch (e) {
    void e;
  }
}

/**
 * Drive the booster thrust from the active scene each frame.
 * @param {number} intensity  the live boost 0..1 (boostHeat): 0 = off, 1 = full thrust
 */
export function setBoost(intensity) {
  if (!ensureCtx()) return;
  const t = Math.max(0, Math.min(1, intensity || 0));
  if (t > 0.02) {
    if (!_boostVoice) {
      _boostVoice = startBoosterVoice();
      applyBoost(_boostVoice, t); // ignition: spool up from the dull start
    } else if (Math.abs(t - _boostInt) > 0.01) {
      applyBoost(_boostVoice, t);
    }
  } else if (_boostVoice) {
    fadeBooster(_boostVoice);
    _boostVoice = null;
  }
  _boostInt = t;
}

// ── MECH landing ────────────────────────────────────────────────────────────────
// The walker (mech) foot-slam on touchdown -- heavier + more metallic than the rover's tyre-plant:
// a deep body thump (the mass) + an inharmonic metallic clank (the mech feet) + a ground-debris
// crunch. Scaled by the landing impact (the touchdown -vz, ~0 feather .. 28+ hard). Fire-and-forget;
// self-disconnects. The rover keeps its own tyre-plant -- this is the walker's half.
const MECH_LAND = {
  thumpF: 58, // body-impact start freq (chirps down) -- deep, the mech's mass
  thump: 1.0, // the body thump level
  clankF: 230, // metallic clank base freq (inharmonic partials ride over it)
  clank: 0.5, // the metallic clank level
  crunchF: 700, // ground-debris bandpass centre
  crunch: 0.45, // the ground crunch level
  decay: 0.22, // overall tail
  gain: 0.4, // overall level
};
const MECH_CLANK_RATIOS = [1, 1.57, 2.31]; // inharmonic -> a metallic clank, not a pitched tone

/**
 * Fire the mech (walker) landing one-shot.
 * @param {number} impact  downward speed at touchdown (-vz): scales level + brightness
 */
export function playMechLand(impact) {
  if (!ensureCtx()) return;
  const c = _ctx;
  const now = c.currentTime;
  const i = Math.max(0.3, Math.min(1, (impact || 0) / 28)); // soft landing .. hard slam
  const out = c.createGain();
  out.gain.value = MECH_LAND.gain * i;
  out.connect(_master);
  // body thump: a deep sine dropping in pitch -- the mass landing
  const thump = c.createOscillator();
  thump.type = 'sine';
  thump.frequency.setValueAtTime(MECH_LAND.thumpF, now);
  thump.frequency.exponentialRampToValueAtTime(MECH_LAND.thumpF * 0.5, now + 0.13);
  const tg = c.createGain();
  tg.gain.setValueAtTime(MECH_LAND.thump, now);
  tg.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
  thump.connect(tg);
  tg.connect(out);
  thump.start(now);
  thump.stop(now + 0.2);
  // metallic clank: inharmonic sine partials with a fast decay -- the mech feet hitting
  MECH_CLANK_RATIOS.forEach((r, idx) => {
    const o = c.createOscillator();
    o.type = 'sine';
    o.frequency.value = MECH_LAND.clankF * r * (0.9 + 0.2 * i); // a touch brighter on a hard hit
    const g = c.createGain();
    g.gain.setValueAtTime(MECH_LAND.clank * (1 - idx * 0.28), now); // upper partials quieter
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
    o.connect(g);
    g.connect(out);
    o.start(now);
    o.stop(now + 0.12);
  });
  // ground crunch: a noise burst through a bandpass -- the debris kicked up
  const ns = c.createBufferSource();
  ns.buffer = noiseBuffer(c);
  const bp = c.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.value = MECH_LAND.crunchF;
  bp.Q.value = 0.6;
  const ng = c.createGain();
  ng.gain.setValueAtTime(MECH_LAND.crunch, now);
  ng.gain.exponentialRampToValueAtTime(0.001, now + MECH_LAND.decay);
  ns.connect(bp);
  bp.connect(ng);
  ng.connect(out);
  ns.start(now);
  ns.stop(now + Math.max(0.22, MECH_LAND.decay)); // outlast the thump (0.2) so out disconnects last
  ns.onended = () => {
    try {
      out.disconnect();
    } catch (e) {
      void e;
    }
  };
}

// ── MECH footstep ───────────────────────────────────────────────────────────────
// The walker (mech) footfall, fired per gait foot-plant (surfaceWorld's walkPh half-cycle). A short
// CC0 mech-step sample (Freesound #211957, trimmed to the impact, baked to mech-step.wav), played
// once per stride. Kept quiet (it fires often) and scaled by stride speed; a touch of per-step
// pitch variance avoids a machine-gun. Loads on first need; self-disconnects when the sample ends.
const MECH_STEP_FILE = 'mech-step';
const MECH_STEP_GAIN = 0.06; // low -- it fires every stride (lowered again by request)

/**
 * Fire the mech (walker) footstep one-shot.
 * @param {number} speed  current stride speed: scales the level
 */
export function playMechStep(speed) {
  if (!ensureCtx()) return;
  const c = _ctx;
  const buf = _buffers.get(MECH_STEP_FILE);
  if (!buf) {
    loadBed(MECH_STEP_FILE); // load on first need -- the first stride or two are silent
    return;
  }
  const i = Math.max(0.4, Math.min(1, (speed || 0) / 45)); // slow walk .. sprint
  const src = c.createBufferSource();
  src.buffer = buf;
  src.playbackRate.value = 0.94 + Math.random() * 0.12; // slight per-step variance -- no machine-gun
  const out = c.createGain();
  out.gain.value = MECH_STEP_GAIN * i;
  src.connect(out);
  out.connect(_master);
  src.start();
  src.stop(c.currentTime + 0.5); // cap the one-shot (the ~0.36s sample plays in full)
  src.onended = () => {
    try {
      out.disconnect();
    } catch (e) {
      void e;
    }
  };
}

// ── Morph transformation ─────────────────────────────────────────────────────────
// The vehicle reconfiguring between forms (rover <-> walker <-> ship), fired when a morph begins. A
// CC0 transform sample (AudioPapkin "Morph transforms 9", Freesound #440397, trimmed to drop the
// whirling tail, baked to morph-transform.wav). A single voice: re-morphing mid-transform fades the
// old one out so they don't stack. Preloaded in resumeAmbience so the first transform isn't silent.
const MORPH_FILE = 'morph-transform';
const MORPH_GAIN = 0.4; // the transform level (tuned by ear)

let _morphVoice = null; // the current morph one-shot, so a quick re-morph restarts rather than stacks

/**
 * Fire the morph transformation one-shot. A single voice -- a re-morph fades the previous out.
 */
export function playMorph() {
  if (!ensureCtx()) return;
  const c = _ctx;
  const buf = _buffers.get(MORPH_FILE);
  if (!buf) {
    loadBed(MORPH_FILE); // load on first need (resumeAmbience usually warms this first)
    return;
  }
  // single voice: fade + stop any transform still ringing so a quick re-morph doesn't stack
  if (_morphVoice) {
    const old = _morphVoice;
    try {
      old.out.gain.setValueAtTime(old.out.gain.value, c.currentTime);
      old.out.gain.linearRampToValueAtTime(0, c.currentTime + 0.05);
      old.src.stop(c.currentTime + 0.06);
    } catch (e) {
      void e;
    }
  }
  const src = c.createBufferSource();
  src.buffer = buf;
  const out = c.createGain();
  out.gain.value = MORPH_GAIN;
  src.connect(out);
  out.connect(_master);
  src.start();
  const voice = { src, out };
  _morphVoice = voice;
  src.onended = () => {
    try {
      out.disconnect();
    } catch (e) {
      void e;
    }
    if (_morphVoice === voice) _morphVoice = null;
  };
}
